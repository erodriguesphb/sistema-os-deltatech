// Atualizar a OS por voz: a pessoa diz o campo, fala o texto e a tela da OS é preenchida na hora.
// Nada é gravado sem clique: no fim, "Salvar a OS". Fica no canto, para a OS continuar visível. O que entende está em utils/vozAtualizar.js.
import { useEffect, useRef, useState } from 'react';
import { Mic, X, Keyboard, Save, Undo2 } from 'lucide-react';
import { LuzVoz } from './OrbeVoz';
import { STATUS_LABELS } from '../utils/api';
import { CONFIRMAR_STATUS } from './FluxoStatus';
import { falar, ouvir, calar, navegadorOuve } from '../utils/voz';
import { comando, escolhaFalada, acharClientes } from '../utils/vozOS';
import { CAMPOS_VOZ, entenderAtualizacao, statusFalado, juntarTexto, arrumar } from '../utils/vozAtualizar';
import { procurar, parecidos } from '../assistente/pecas';

const STATUS_VOZ = ['em_andamento', 'aguardando_peca', 'aguardando_cliente', 'finalizado'];
const BOTOES = ['diagnostico', 'solucao', 'item', 'status', 'equip_obs', 'tecnico_id'];

export default function VozAtualizarOS({ os, inicial, tecnicos, usuario, servicos, produtos, temEstoque, salvando, onCampo, onItem, onTirarItem, onStatus, onSalvar, onFechar }) {
  const [pergunta, setPergunta] = useState('');
  const [passo, setPasso] = useState({ tipo: 'campo' });   // campo | texto (com .campo) | fim
  const [fase, setFase] = useState('parado');
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState('');
  const [digitado, setDigitado] = useState('');
  const [opcoes, setOpcoes] = useState(null);   // [{ texto, detalhe, usar }]
  const [feito, setFeito] = useState([]);       // o que a voz mudou, para conferir e desfazer
  // A conversa atravessa esperas: lê sempre o valor atual, e `vez` descarta a pergunta que já foi trocada
  const vez = useRef(0), vivo = useRef({}), opcoesRef = useRef(null), passoRef = useRef(passo), feitoRef = useRef([]), vazios = useRef(0), frase = useRef('');
  vivo.current = { os, tecnicos, usuario, servicos, produtos, temEstoque };

  const anotar = l => { feitoRef.current = l; setFeito(l); };
  async function perguntar(p, texto, { lista = null, escutar = true } = {}) {
    const minha = ++vez.current;
    passoRef.current = p; opcoesRef.current = lista; vazios.current = 0; frase.current = texto;
    setPasso(p); setOpcoes(lista); setPergunta(texto); setErro(''); setParcial(''); setDigitado(''); setFase('falando');
    await falar(texto);
    if (minha !== vez.current) return;
    if (escutar && navegadorOuve()) escuta(); else setFase('parado');
  }
  async function escuta() {
    const minha = ++vez.current;
    setErro(''); setParcial(''); setFase('ligando');
    const r = await ouvir({ longo: !!CAMPOS_VOZ[passoRef.current.campo]?.longo, onComecou: () => minha === vez.current && setFase('ouvindo'), onParcial: t => minha === vez.current && setParcial(t) });
    if (minha !== vez.current || r.parado) return;
    if (r.textos) { responder(r.textos); return; }
    if (r.vazio && ++vazios.current < 2) { escuta(); return; }
    setFase('parado'); setErro(r.erro || 'Não ouvi nada. Clique em "Falar" ou digite.');
  }

  const mais = (antes = '') => perguntar({ tipo: 'campo' }, `${antes} Mais alguma coisa?`.trim());
  const terminar = () => perguntar({ tipo: 'fim' }, feitoRef.current.length ? 'Confira na tela e clique em salvar.' : 'Nada foi mudado.', { escutar: false });
  const pedirCampo = campo => perguntar({ tipo: 'texto', campo }, CAMPOS_VOZ[campo].pede, campo === 'status' ? { lista: STATUS_VOZ.map(s => ({ texto: STATUS_LABELS[s], usar: () => mudarStatus(s) })) } : {});

  function gravarCampo(campo, valor, mostra = valor) {
    const antes = vivo.current.os[campo] ?? '', novo = CAMPOS_VOZ[campo].longo || CAMPOS_VOZ[campo].junta ? juntarTexto(campo, antes, valor) : valor;
    onCampo(campo, novo);
    anotar([...feitoRef.current, { campo, valor, mostra, antes, novo }]);
    mais(`${novo !== valor ? 'Acrescentei' : 'Anotei'} em ${CAMPOS_VOZ[campo].nome}.`);
  }
  function mudarStatus(s) {
    // Finalizar e fechar pedem a confirmação de sempre, que já salva a OS inteira
    if (CONFIRMAR_STATUS.includes(s)) { calar(); vez.current++; onStatus(s); return; }
    gravarCampo('status', s, STATUS_LABELS[s]);
  }
  function usarItem(tipo, c) {
    if (tipo === 'produto' && !vivo.current.temEstoque(c)) { mais(`${c.nome} está sem estoque e não foi lançado.`); return; }
    onItem(tipo, c);
    anotar([...feitoRef.current, { campo: 'item', mostra: c.nome, tipo, id: c.id }]);
    mais(`${c.nome} lançado. Confira a quantidade e o valor na tela.`);
  }
  function acharItem(textos, tipo) {
    const { produtos: ps, servicos: ss } = vivo.current;
    const lista = [...(tipo === 'servico' ? [] : ps.map(c => ({ ...c, _tipo: 'produto' }))), ...(tipo === 'produto' ? [] : ss.map(c => ({ ...c, _tipo: 'servico' })))];
    const certos = textos.map(t => procurar(lista, t)).find(l => l.length) || [];
    if (certos.length === 1) { usarItem(certos[0]._tipo, certos[0]); return; }
    const l = certos.length ? certos : parecidos(lista, textos[0]).lista, p = { tipo: 'texto', campo: 'item', do: tipo };
    if (!l.length) { perguntar(p, `Não achei ${textos[0]} no cadastro. Fale de outro jeito, ou diga voltar.`); return; }
    const itens = l.slice(0, 6).map(c => ({ texto: c.nome, detalhe: c._tipo === 'servico' ? 'Serviço' : `Peça · ${c.estoque ?? 0} em estoque`, usar: () => usarItem(c._tipo, c) }));
    perguntar(p, certos.length ? `Achei ${l.length}. Qual é o número?` : itens.length === 1 ? `Não achei igual. É ${itens[0].texto}?` : 'Não achei igual. É algum destes? Diga o número.', { lista: itens });
  }
  function acharTecnico(textos) {
    const { tecnicos: l, usuario: u } = vivo.current, eu = l.find(x => x.id === u?.id);
    if (eu && /^(?:sou |e |é )?(?:eu|eu mesm[oa]|mim)$/i.test(textos[0].trim())) { gravarCampo('tecnico_id', eu.id, eu.nome); return; }
    const a = textos.map(t => acharClientes(t, l)).find(x => x.lista.length), lista = a?.lista || l;
    if (a?.certo) { gravarCampo('tecnico_id', a.certo.id, a.certo.nome); return; }
    perguntar({ tipo: 'texto', campo: 'tecnico_id' }, a && lista.length === 1 ? `É ${lista[0].nome}?` : 'Qual destes? Diga o número.', { lista: lista.slice(0, 6).map(x => ({ texto: x.nome, usar: () => gravarCampo('tecnico_id', x.id, x.nome) })) });
  }
  function preencher(campo, textos, tipo) {
    if (campo === 'item') { acharItem(textos, tipo); return; }
    if (campo === 'tecnico_id') { acharTecnico(textos); return; }
    if (campo === 'status') {
      const s = textos.map(statusFalado).find(Boolean) || (STATUS_LABELS[textos[0]] ? textos[0] : null);
      if (s) mudarStatus(s); else pedirCampo('status');
      return;
    }
    gravarCampo(campo, arrumar(textos[0]));
  }
  // Desfaz só o último, e só se ninguém mexeu nele na tela depois
  function desfazer() {
    const u = feitoRef.current.at(-1);
    if (!u) { mais('Não há nada para desfazer.'); return; }
    if (u.campo === 'item') onTirarItem(u.tipo, u.id);
    else if (String(vivo.current.os[u.campo] ?? '') !== String(u.novo)) { mais('Esse campo já mudou na tela. Corrija por lá.'); return; }
    else onCampo(u.campo, u.antes);
    anotar(feitoRef.current.slice(0, -1));
    mais('Desfeito.');
  }
  function trocar() {
    const u = feitoRef.current.at(-1);
    if (!u || u.novo === u.valor || u.campo === 'item' || String(vivo.current.os[u.campo] ?? '') !== String(u.novo)) { mais('Não há texto antigo para trocar.'); return; }
    onCampo(u.campo, u.valor);
    anotar([...feitoRef.current.slice(0, -1), { ...u, novo: u.valor }]);
    mais('Troquei o texto antigo.');
  }

  function responder(textos) {
    calar(); vez.current++;
    const p = passoRef.current, c = comando(textos[0]), lista = opcoesRef.current;
    if (c === 'cancelar') { onFechar(); return; }
    if (c === 'repetir') { perguntar(p, frase.current, { lista }); return; }
    if (lista) {
      for (const t of textos) {
        const e = escolhaFalada(t, lista.map(i => i.texto));
        if (e === 'nenhum') { if (p.duvida) mais(); else pedirCampo(p.campo); return; }
        if (e !== null) { lista[e].usar(); return; }
      }
    }
    if (p.tipo === 'texto') {
      if (c === 'voltar') { mais(); return; }
      const e = entenderAtualizacao(textos[0]);   // "diagnóstico: placa oxidada" mesmo depois de já ter dito o campo
      preencher(p.campo, e?.campo === p.campo && e.valor && p.campo !== 'status' ? [e.valor] : textos, p.do);
      return;
    }
    const e = entenderAtualizacao(textos[0]);
    if (!e) { mais('Não entendi.'); return; }
    if (e.fim) { terminar(); return; }
    if (e.desfazer) { desfazer(); return; }
    if (e.trocar) { trocar(); return; }
    if (e.duvida) {
      perguntar({ tipo: 'campo', duvida: true }, 'Onde eu anoto isso? Diga o número.', { lista: ['diagnostico', 'solucao', 'equip_obs'].map(k => ({ texto: CAMPOS_VOZ[k].nome, detalhe: `“${e.duvida}”`, usar: () => gravarCampo(k, e.duvida) })) });
      return;
    }
    if (e.valor) preencher(e.campo, [e.valor], e.tipo);
    else if (e.campo === 'item') perguntar({ tipo: 'texto', campo: 'item', do: e.tipo }, e.tipo === 'servico' ? 'Qual serviço?' : e.tipo === 'produto' ? 'Qual peça?' : CAMPOS_VOZ.item.pede);
    else pedirCampo(e.campo);
  }

  useEffect(() => {
    if (CAMPOS_VOZ[inicial]) pedirCampo(inicial); else perguntar({ tipo: 'campo' }, 'O que você quer atualizar?');
    return () => { vez.current++; calar(); };
  }, []);
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape' && !e.defaultPrevented && document.querySelectorAll('[role=dialog]').length === 1) { e.preventDefault(); onFechar(); } };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });

  const ultimo = feito.at(-1);
  return (
    <>
      <LuzVoz fase={fase}/>
      <section role="dialog" aria-label="Atualizar a OS por voz" className="fixed right-4 bottom-4 !mt-0 z-40 w-[400px] max-w-[calc(100vw-2rem)] max-h-[80vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Mic size={17} className="text-green-700"/> Atualizar a {os.numero}</h2>
          <button type="button" onClick={onFechar} title="Fechar" aria-label="Fechar" className="text-slate-400 hover:text-slate-600"><X size={19}/></button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <p className="text-lg font-semibold text-slate-800" aria-live="polite">{pergunta}</p>
          {parcial && <p className="text-green-800">“{parcial}”</p>}
          {erro && <p className="text-sm text-red-600" role="alert">{erro}</p>}
          {opcoes && opcoes.map((o, i) => (
            <button key={i} type="button" onClick={() => { calar(); vez.current++; o.usar(); }} className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-blue-50 flex items-center gap-2">
              <b className="w-4 text-blue-700">{i + 1}</b><span className="min-w-0"><span className="block font-medium">{o.texto}</span>{o.detalhe && <span className="block text-xs text-slate-500 truncate">{o.detalhe}</span>}</span>
            </button>
          ))}
          {passo.tipo === 'campo' && !opcoes && (
            <div className="flex flex-wrap gap-1.5">
              {BOTOES.map(k => <button key={k} type="button" onClick={() => { calar(); pedirCampo(k); }} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50">{CAMPOS_VOZ[k].nome}</button>)}
            </div>
          )}
          <div className="flex items-center gap-2">
            {fase === 'ouvindo' ? <span className="text-sm font-semibold text-green-700 flex items-center gap-1.5"><Mic size={16} className="animate-pulse"/> Ouvindo…</span>
              : fase === 'ligando' ? <span className="text-sm text-slate-600">Ligando…</span>
              : passo.tipo !== 'fim' && <button type="button" disabled={!navegadorOuve()} onClick={() => { calar(); vazios.current = 0; escuta(); }} className="btn-primary"><Mic size={16}/> Falar</button>}
            {passo.tipo !== 'fim' && (
              <form className="flex-1 relative" onSubmit={e => { e.preventDefault(); if (digitado.trim()) responder([digitado.trim()]); }}>
                <Keyboard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input aria-label="Digitar a resposta" className="input-field pl-9" placeholder="Ou digite e Enter" value={digitado}
                  onChange={e => { if (fase !== 'parado') { calar(); vez.current++; setFase('parado'); setParcial(''); } setDigitado(e.target.value); }}/>
              </form>
            )}
          </div>

          {feito.length > 0 && (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
              {feito.map((f, i) => (
                <div key={i} className="px-3 py-2">
                  <span className="text-xs text-slate-500">{CAMPOS_VOZ[f.campo].nome}</span>
                  <p className="text-slate-800 break-words">{f.mostra}</p>
                </div>
              ))}
            </div>
          )}
          {ultimo && (
            <div className="flex gap-3 text-xs font-semibold text-blue-700">
              <button type="button" onClick={() => { calar(); desfazer(); }} className="hover:underline flex items-center gap-1"><Undo2 size={13}/> Desfazer o último</button>
              {ultimo.campo !== 'item' && ultimo.novo !== ultimo.valor && <button type="button" onClick={() => { calar(); trocar(); }} className="hover:underline">Trocar o texto antigo por este</button>}
            </div>
          )}
          {feito.length > 0 && <button type="button" disabled={salvando} onClick={() => { calar(); vez.current++; setFase('parado'); onSalvar(); }} className="btn-primary w-full justify-center"><Save size={15}/> {salvando ? 'Salvando...' : 'Salvar a OS'}</button>}
          <p className="text-xs text-slate-500">Nada é gravado antes de Salvar. Diga “pronto” para terminar ou “desfazer”. Não fale senhas.</p>
        </div>
      </section>
    </>
  );
}
