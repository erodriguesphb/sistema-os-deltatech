// Nova OS por voz: quatro perguntas (cliente, equipamento, orçamento ou análise, defeito), conferência e só então cria.
// Nada é gravado sem clique. O resto da OS é preenchido depois, na tela dela. Dá para digitar qualquer resposta.
import { useEffect, useRef, useState } from 'react';
import { Mic, Volume2, Check, Pencil, UserPlus, ShieldCheck, Keyboard } from 'lucide-react';
import Janela from './Janela';
import { LuzVoz } from './OrbeVoz';
import { EXPLICA_TIPO, padronizarTipo } from '../utils/tiposEquipamento';
import api from '../utils/api';
import { normalizar } from '../utils/texto';
import { falar, ouvir, calar, navegadorOuve } from '../utils/voz';
import { comando, nomeFalado, acharClientes, escolhaFalada, entenderEquipamento, entenderAnalise, defeitoFalado } from '../utils/vozOS';

const PASSOS = ['cliente', 'equipamento', 'analise', 'problema'];
const TITULO = { cliente: 'Cliente', equipamento: 'Equipamento', analise: 'Orçamento', problema: 'Defeito relatado' };
const EXEMPLO = { cliente: 'Nome e sobrenome', equipamento: 'Ex.: notebook Dell Inspiron 15', analise: '"Orçamento gratuito" ou "análise técnica"', problema: 'Fale à vontade. Termina quando você ficar em silêncio.' };
const VAZIO = { cliente: null, tipo: '', marca: '', modelo: '', equipamento_id: '', equipamento_label: '', analise: null, problema: '' };

const respondido = (d, p) => (p === 'cliente' ? !!d.cliente : p === 'equipamento' ? !!(d.tipo || d.equipamento_id) : p === 'analise' ? d.analise !== null : !!d.problema.trim());
const nomeEquip = d => d.equipamento_label || [d.tipo, d.marca, d.modelo].filter(Boolean).join(' ');

export default function VozNovaOS({ tipos, taxa, criando, onFechar, onUsar }) {
  const [dados, setDados] = useState(VAZIO);
  const [passo, setPasso] = useState('cliente');        // um dos PASSOS ou 'conferir'
  const [pergunta, setPergunta] = useState('');
  const [fase, setFase] = useState('parado');            // falando | ligando | ouvindo | parado
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState('');
  const [digitado, setDigitado] = useState('');
  const [opcoes, setOpcoes] = useState(null);            // { itens: [{ texto, detalhe, usar }], nenhum: { texto, usar } }
  const [novo, setNovo] = useState(null);                // cliente que não está no cadastro: { nome, telefone }
  const [garantias, setGarantias] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  // A conversa continua depois de esperas: lê sempre o valor atual, e `vez` descarta a pergunta que já foi trocada
  const atual = useRef(VAZIO), opcoesRef = useRef(null), passoRef = useRef('cliente'), vez = useRef(0), clientes = useRef([]), frase = useRef(''), vazios = useRef(0);

  function mudar(novos) { atual.current = { ...atual.current, ...novos }; setDados(atual.current); }
  function mostrarOpcoes(o) { opcoesRef.current = o; setOpcoes(o); }

  async function perguntar(p, texto, { escutar = true, lista = null } = {}) {
    const minha = ++vez.current;
    passoRef.current = p; frase.current = texto; vazios.current = 0;
    setPasso(p); setPergunta(texto); setErro(''); setParcial(''); setDigitado(''); setNovo(null); mostrarOpcoes(lista);
    setFase('falando');
    await falar(texto);
    if (minha !== vez.current) return;
    if (escutar) escuta(); else setFase('parado');
  }

  async function escuta() {
    const minha = ++vez.current;
    setErro(''); setParcial(''); setFase('ligando');   // 'ouvindo' só quando o microfone liga de verdade
    const r = await ouvir({ longo: passoRef.current === 'problema', onComecou: () => minha === vez.current && setFase('ouvindo'), onParcial: t => minha === vez.current && setParcial(t) });
    if (minha !== vez.current || r.parado) return;
    if (r.textos) { responder(r.textos); return; }
    if (r.vazio && ++vazios.current < 2) { escuta(); return; }
    setFase('parado');
    setErro(r.erro || 'Não ouvi nada. Clique em "Falar" ou digite a resposta.');
  }

  // Próxima pergunta sem resposta; com tudo respondido, a conferência
  function seguir(antes = '') {
    const d = atual.current, falta = PASSOS.find(p => !respondido(d, p));
    if (!falta) {
      perguntar('conferir', `${antes} Pronto. Confira na tela e clique em criar OS.`.trim(), { escutar: false });
      return;
    }
    const q = {
      cliente: 'Qual é o nome do cliente?',
      equipamento: 'Qual é o equipamento?',
      analise: 'É orçamento gratuito ou análise técnica?',
      problema: 'Qual é o defeito que o cliente relata?',
    }[falta];
    perguntar(falta, `${antes} ${q}`.trim());
  }

  function refazer(p) {
    mudar(p === 'cliente' ? { cliente: null, ...(atual.current.equipamento_id ? { equipamento_id: '', equipamento_label: '' } : {}) }
      : p === 'equipamento' ? { tipo: '', marca: '', modelo: '', equipamento_id: '', equipamento_label: '' }
      : p === 'analise' ? { analise: null } : { problema: '' });
    if (p === 'cliente') setGarantias([]);
    seguir();
  }
  function voltar() {
    if (opcoesRef.current) { refazer(passoRef.current); return; }   // desiste da lista e pergunta de novo
    const i = PASSOS.indexOf(passoRef.current);
    refazer(PASSOS[Math.max(0, i - 1)]);
  }

  // textos = o que o navegador entendeu, do mais provável ao menos (um só, quando digitado)
  function responder(textos) {
    calar();
    vez.current++;
    const p = passoRef.current, principal = textos[0];
    const c = comando(principal);
    if (c === 'cancelar') { onFechar(); return; }
    if (c === 'voltar') { voltar(); return; }
    if (c === 'repetir') { perguntar(p, frase.current, { lista: opcoesRef.current }); return; }

    const lista = opcoesRef.current;
    if (lista) {
      for (const t of textos) {
        const e = escolhaFalada(t, lista.itens.map(i => i.texto));
        if (e === 'nenhum') { lista.nenhum.usar(); return; }
        if (e !== null) { lista.itens[e].usar(); return; }
      }
      if (p !== 'cliente') { perguntar(p, 'Não entendi. Diga o número, ou diga nenhum.', { lista }); return; }
      // Na lista de clientes, outro nome vale como nova busca
    }
    if (p === 'cliente') responderCliente(textos);
    else if (p === 'equipamento') responderEquipamento(textos);
    else if (p === 'analise') {
      const a = textos.map(entenderAnalise).find(x => x !== null);
      if (a === undefined) perguntar(p, 'Não entendi. Diga orçamento gratuito, ou análise técnica.');
      else escolherAnalise(a);
    } else if (p === 'problema') {
      const t = defeitoFalado(principal);
      if (t.length < 3) { perguntar(p, 'Não entendi. Qual é o defeito?'); return; }
      mudar({ problema: t }); seguir();
    }
  }

  function responderCliente(textos) {
    const buscas = textos.map(t => acharClientes(t, clientes.current));
    const achou = buscas.find(b => b.certo) || buscas.find(b => b.lista.length);
    const nome = nomeFalado(textos[0]);
    if (achou?.certo) { escolherCliente(achou.certo); return; }
    if (!achou) { cadastrar(nome); return; }
    const itens = achou.lista.slice(0, 6).map(c => ({ texto: c.nome, detalhe: c.telefone, usar: () => escolherCliente(c) }));
    const mais = achou.lista.length > 6 ? ' Se não estiver na lista, diga o nome completo.' : '';
    perguntar('cliente', itens.length === 1 ? `Encontrei ${itens[0].texto}. É esse?` : `Encontrei ${achou.lista.length} parecidos. Qual é o número?${mais}`,
      { lista: { itens, nenhum: { texto: `Nenhum: cadastrar "${nome}"`, usar: () => cadastrar(nome) } } });
  }
  function cadastrar(nome) {
    perguntar('cliente', `${nome} não está no cadastro. Confira o nome e digite o telefone.`, { escutar: false });
    setNovo({ nome, telefone: '' });
  }
  async function salvarCliente() {
    const nome = novo.nome.trim();
    if (!nome || ocupado) return;
    calar(); setOcupado(true); setErro('');
    try {
      const envio = { nome, telefone: novo.telefone.trim() };
      const { data } = await api.post('/clientes', envio).catch(err => {
        const r = err.response?.data;
        if (!r?.repetido || !confirm(`${r.erro}\n\nCriar outro cadastro mesmo assim?`)) throw err;
        return api.post('/clientes', { ...envio, mesmo_assim: true });
      });
      const c = { id: data.id, ...envio };
      clientes.current = [...clientes.current, c];
      await escolherCliente(c);
    } catch (e) { setErro(e.response?.data?.erro || 'Não foi possível cadastrar o cliente.'); }
    setOcupado(false);
  }

  async function escolherCliente(c) {
    const minha = ++vez.current;
    calar();
    const [ficha, gar] = await Promise.all([
      api.get(`/clientes/${c.id}`).then(r => r.data).catch(() => c),
      api.get(`/ordens/garantias-ativas?cliente_id=${c.id}`).then(r => r.data || []).catch(() => []),
    ]);
    if (minha !== vez.current) return;
    setGarantias(gar);
    mudar({ cliente: ficha });
    seguir(`${ficha.nome}.`);
  }

  function responderEquipamento(textos) {
    const lidos = textos.map(t => entenderEquipamento(t, tipos));
    const e = lidos.find(x => x.tipo) || lidos[0];
    if (!e.tipo) {
      perguntar('equipamento', `Não conheço o tipo "${textos[0]}". Diga, por exemplo, notebook ou celular, ou escolha na tela.`);
      return;
    }
    // O cliente já trouxe um aparelho desse tipo? Usar o mesmo evita cadastro repetido
    const vistos = new Map();
    for (const os of atual.current.cliente?.ordens || []) {
      if (os.equipamento_id && normalizar(padronizarTipo(os.equip_tipo)) === normalizar(padronizarTipo(e.tipo))) vistos.set(os.equipamento_id, [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' '));
    }
    const usarNovo = () => { mudar({ ...e, equipamento_id: '', equipamento_label: '' }); seguir(`${nomeEquip(e)}.`); };
    if (!vistos.size) { usarNovo(); return; }
    const itens = [...vistos].slice(0, 6).map(([id, label]) => ({ texto: label, detalhe: 'já veio à loja', usar: () => { mudar({ tipo: '', marca: '', modelo: '', equipamento_id: id, equipamento_label: label }); seguir(`${label}.`); } }));
    perguntar('equipamento', itens.length === 1 ? `Este cliente já trouxe ${itens[0].texto}. É o mesmo aparelho?` : 'Este cliente já trouxe aparelhos assim. É algum destes? Diga o número.',
      { lista: { itens, nenhum: { texto: `É outro aparelho: ${nomeEquip(e)}`, usar: usarNovo } } });
  }
  function escolherAnalise(a) { calar(); mudar({ analise: a }); seguir(a ? 'Análise técnica.' : 'Orçamento gratuito.'); }

  useEffect(() => {
    let vivo = true;
    api.get('/clientes').then(r => { clientes.current = r.data || []; }).catch(() => {}).then(() => { if (vivo) seguir(); });
    return () => { vivo = false; vez.current++; calar(); };
  }, []);

  const completo = PASSOS.every(p => respondido(dados, p));
  const conferindo = passo === 'conferir';
  const campo = nome => ({ value: dados[nome], onChange: e => mudar({ [nome]: e.target.value }) });
  function fechar() {
    if (criando) return;
    if (!respondido(atual.current, 'cliente') || confirm('Fechar e perder o que foi respondido?')) onFechar();
  }

  function resposta(p) {
    if (p === 'cliente') return <>{dados.cliente.nome}{dados.cliente.telefone && <span className="text-slate-500 font-normal"> · {dados.cliente.telefone}</span>}</>;
    if (p === 'equipamento') {
      if (!conferindo || dados.equipamento_id) return nomeEquip(dados);
      return (
        <div className="grid grid-cols-3 gap-2 font-normal">
          <select aria-label="Tipo" className="input-field" {...campo('tipo')}>{tipos.map(t => <option key={t} value={t}>{t}{EXPLICA_TIPO[t] ? ` (${EXPLICA_TIPO[t]})` : ''}</option>)}</select>
          <input aria-label="Marca" placeholder="Marca" className="input-field" {...campo('marca')}/>
          <input aria-label="Modelo" placeholder="Modelo" className="input-field" {...campo('modelo')}/>
        </div>
      );
    }
    if (p === 'analise') return dados.analise
      ? <>Análise Técnica · taxa de R$ {taxa}<span className="block text-xs font-normal text-violet-800">Só crie assim se o cliente já foi avisado da taxa e concordou.</span></>
      : 'Orçamento gratuito';
    return conferindo ? <textarea aria-label="Defeito relatado" rows={3} className="input-field font-normal" {...campo('problema')}/> : dados.problema;
  }

  return (
    <Janela titulo="Nova OS por voz" icone={Mic} larga="max-w-2xl" onFechar={fechar}>
      <LuzVoz fase={fase}/>
      <div className="p-5 space-y-4 overflow-y-auto">
        <div className={`rounded-xl border p-4 space-y-3 ${fase === 'ouvindo' ? 'border-green-400 bg-green-50' : 'border-slate-200 bg-slate-50'}`}>
          <p className="text-lg font-semibold text-slate-800" aria-live="polite">{pergunta || 'Um momento…'}</p>
          {!conferindo && !novo && <p className="text-sm text-slate-500">{EXEMPLO[passo]}</p>}
          {parcial && <p className="text-base text-green-800">“{parcial}”</p>}
          {erro && <p className="text-sm text-red-600" role="alert">{erro}</p>}

          {opcoes && (
            <div className="space-y-1.5">
              {opcoes.itens.map((o, i) => (
                <button key={i} type="button" onClick={o.usar} className="w-full text-left rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-blue-50 flex items-center gap-2">
                  <b className="w-5 text-blue-700">{i + 1}</b><span className="font-medium">{o.texto}</span><span className="text-slate-500">{o.detalhe}</span>
                </button>
              ))}
              <button type="button" onClick={opcoes.nenhum.usar} className="w-full text-left rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-sm hover:bg-blue-50">{opcoes.nenhum.texto}</button>
            </div>
          )}

          {novo && (
            <form className="grid sm:grid-cols-2 gap-3" onSubmit={e => { e.preventDefault(); salvarCliente(); }}>
              <label className="label">Nome<input className="input-field mt-1" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })}/></label>
              <label className="label">Telefone<input autoFocus inputMode="tel" className="input-field mt-1" value={novo.telefone} onChange={e => setNovo({ ...novo, telefone: e.target.value })}/></label>
              <div className="sm:col-span-2 flex gap-2">
                <button type="submit" disabled={ocupado || !novo.nome.trim()} className="btn-primary"><UserPlus size={15}/> Cadastrar e continuar</button>
                <button type="button" onClick={() => refazer('cliente')} className="btn-secondary">Falar o nome de novo</button>
              </div>
            </form>
          )}

          {passo === 'analise' && !opcoes && (
            <div className="flex gap-2 flex-wrap">
              <button type="button" className="btn-secondary" onClick={() => escolherAnalise(false)}>Orçamento gratuito</button>
              <button type="button" className="btn-secondary" onClick={() => escolherAnalise(true)}>Análise Técnica (R$ {taxa})</button>
            </div>
          )}
          {passo === 'equipamento' && !opcoes && (
            <select aria-label="Escolher o tipo na lista" className="input-field" value="" onChange={e => { calar(); vez.current++; mudar({ tipo: e.target.value }); seguir(`${e.target.value}.`); }}>
              <option value="" disabled>Ou escolha o tipo na lista…</option>
              {tipos.map(t => <option key={t} value={t}>{t}{EXPLICA_TIPO[t] ? ` (${EXPLICA_TIPO[t]})` : ''}</option>)}
            </select>
          )}

          {!conferindo && !novo && (
            <div className="flex items-center gap-2 flex-wrap">
              {fase === 'ligando' ? <span className="text-sm text-slate-600">Ligando o microfone… se o navegador pedir, permita.</span> : fase === 'ouvindo'
                ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700"><Mic size={16} className="animate-pulse"/> Ouvindo… pode falar</span>
                : <button type="button" disabled={!navegadorOuve()} onClick={() => { calar(); vazios.current = 0; escuta(); }} className="btn-primary">
                    {fase === 'falando' ? <Volume2 size={16}/> : <Mic size={16}/>} {fase === 'falando' ? 'Falar agora' : 'Falar'}
                  </button>}
              <form className="flex-1 min-w-[200px] relative" onSubmit={e => { e.preventDefault(); if (digitado.trim()) responder([digitado.trim()]); }}>
                <Keyboard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input aria-label="Digitar a resposta" className="input-field pl-9" placeholder="Ou digite e aperte Enter" value={digitado}
                  onChange={e => { if (fase !== 'parado') { calar(); vez.current++; setFase('parado'); setParcial(''); } setDigitado(e.target.value); }}/>
              </form>
            </div>
          )}
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {PASSOS.map(p => (
            <div key={p} className={`flex items-start gap-3 px-4 py-2.5 text-sm ${passo === p ? 'bg-blue-50' : ''}`}>
              <span className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${respondido(dados, p) ? 'bg-green-600 text-white' : 'border border-slate-300'}`}>{respondido(dados, p) && <Check size={13}/>}</span>
              <span className="w-32 flex-shrink-0 text-slate-500">{TITULO[p]}</span>
              <div className="flex-1 min-w-0 font-semibold text-slate-800 break-words">{respondido(dados, p) || (conferindo && p !== 'cliente' && p !== 'analise') ? resposta(p) : <span className="font-normal text-slate-400">—</span>}</div>
              {respondido(dados, p) && !criando && <button type="button" onClick={() => refazer(p)} title={`Responder de novo: ${TITULO[p]}`} className="text-slate-400 hover:text-blue-600"><Pencil size={15}/></button>}
            </div>
          ))}
        </div>

        {conferindo && garantias.length > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex gap-2"><ShieldCheck size={16} className="flex-shrink-0 mt-0.5"/>
            Este cliente tem aparelho na garantia ({garantias.map(g => g.numero).join(', ')}). Se for retorno, clique em "Completar na tela" e marque a OS original.</p>
        )}
        {conferindo && (
          <div className="flex justify-end gap-2 flex-wrap">
            <button type="button" disabled={!completo || criando} onClick={() => onUsar(atual.current, false)} className="btn-secondary">Completar na tela</button>
            <button type="button" disabled={!completo || criando} onClick={() => onUsar(atual.current, true)} className="btn-primary"><Check size={16}/> {criando ? 'Criando OS...' : 'Criar OS'}</button>
          </div>
        )}
        <p className="text-xs text-slate-500">
          {navegadorOuve() ? 'Você também pode dizer "repetir", "voltar" ou "cancelar". O navegador usa a internet para transformar a voz em texto; o sistema não guarda o áudio. Não fale senhas.'
            : 'Este navegador não ouve a voz. Abra no Google Chrome ou no Microsoft Edge, ou digite as respostas.'}
        </p>
      </div>
    </Janela>
  );
}
