// Assistente de voz do topo (só no computador, sem IA e sem custo). O que ele sabe fazer está em src/assistente/fichas.js.
// Só ouve depois do clique (ou F2) e para sozinho no silêncio: nunca fica escutando a loja.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, X, Keyboard, ArrowRight, ChevronRight, Maximize2 } from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { usePermissoes } from '../context/PermissoesContext';
import { ehComputador, navegadorOuve, falar, ouvir, calar } from '../utils/voz';
import { comando, escolhaFalada } from '../utils/vozOS';
import { OrbeVoz, LuzVoz } from './OrbeVoz';
import { FICHAS, fichasDe, temAcesso, produtoFalado } from '../assistente/fichas';
import { VARIACOES } from '../assistente/variacoes';
import { seguir, trocarAlvo, lembrar, leitura, limpo, SECRETO } from '../assistente/conversa';
import { acharFicha, aproximar, parecidas, preparar } from '../assistente/entender';

const PC = ehComputador();
const ABRIR = 'assistente-voz';
const ORDINAL = /^(?:(?:abr\w*|quero|e|eh) )?(?:o |a )?(?:(?:numero|opcao) )?(?:[1-6]|um|uma|dois|duas|tres|quatro|cinco|seis|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa])$/;

export function BotaoAssistente({ compacto }) {
  if (!PC) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(ABRIR))} title="Assistente de voz (F2)" aria-label="Assistente de voz"
      className={compacto ? 'p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100' : 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700'}>
      <Mic size={compacto ? 18 : 16}/>{!compacto && ' Assistente'}
    </button>
  );
}

export default function AssistenteVoz() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const { pode } = usePermissoes();
  const [aberto, setAberto] = useState(false);
  const [fase, setFase] = useState('parado');     // ligando | ouvindo | pensando | falando | parado
  const [ouvido, setOuvido] = useState('');
  const [resposta, setResposta] = useState(null);
  const [erro, setErro] = useState('');
  const [digitado, setDigitado] = useState('');
  const vez = useRef(0), ultima = useRef(null), abertoRef = useRef(false);
  const memoria = useRef({});   // do que estamos falando: continua valendo ao fechar e abrir de novo (5 min), não ao trocar de usuário
  useEffect(() => { memoria.current = {}; }, [usuario?.id]);
  const acesso = useRef(null);
  acesso.current = { usuario, pode };

  function fechar() {
    vez.current++; calar();
    abertoRef.current = false; ultima.current = null;
    setAberto(false); setFase('parado'); setResposta(null); setOuvido(''); setErro(''); setDigitado('');
  }
  function iniciar() {
    // Com uma janela aberta (venda, cadastro, OS por voz) o microfone é dela
    if (document.querySelector('[role=dialog]')) return;
    abertoRef.current = true; setAberto(true);
    if (navegadorOuve()) escutar();
  }
  const acoes = useRef({});
  acoes.current = { iniciar, fechar };
  useEffect(() => {
    if (!PC) return undefined;
    const abrir = () => acoes.current.iniciar();
    const tecla = e => {
      if (e.key === 'F2' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat) { e.preventDefault(); abrir(); }
      if (e.key === 'Escape' && abertoRef.current && !e.defaultPrevented && !document.querySelector('[role=dialog]')) acoes.current.fechar();
    };
    window.addEventListener(ABRIR, abrir); document.addEventListener('keydown', tecla);
    return () => { window.removeEventListener(ABRIR, abrir); document.removeEventListener('keydown', tecla); if (abertoRef.current) { vez.current++; calar(); } };
  }, []);

  async function escutar({ continuando } = {}) {
    const minha = ++vez.current;
    setErro(''); setFase('ligando');   // 'ouvindo' só quando o microfone liga de verdade: na 1ª vez o navegador pede permissão
    if (!continuando) { setOuvido(''); setDigitado(''); }
    const r = await ouvir({ onComecou: () => minha === vez.current && setFase('ouvindo'), onParcial: t => minha === vez.current && setOuvido(t) });
    if (minha !== vez.current) return;
    if (r.parado) { setFase('parado'); return; }
    if (r.textos) { pedir(r.textos, true); return; }
    setFase('parado');
    if (r.erro) setErro(r.erro); else if (!continuando) setErro('Não ouvi nada. Clique no microfone ou digite.');
  }

  // porVoz: responde falando e continua ouvindo. Digitado ou clicado: só mostra.
  async function mostrar(r, porVoz, { ficha, ler, devagar, solto } = {}) {
    const minha = ++vez.current;
    ultima.current = r;
    setResposta(r); setErro('');
    if (r.abrir && r.para) navigate(r.para);
    if (!solto) lembrar(memoria.current, r, ficha);   // solto = "não entendi": não apaga o assunto de antes
    if (r.abrir && (r.para?.startsWith('/ordens/nova') || r.para?.includes('?atualizar='))) { fechar(); return; }   // dali em diante, quem fala é a janela da tela
    if (!porVoz && !ler) { setFase('parado'); return; }   // "releia" fala mesmo quando o pedido foi digitado
    setFase('falando');
    const fala = ler ? leitura(r, ler) : r.fala ?? r.texto;
    if (fala) await falar(fala, { devagar });
    if (minha !== vez.current) return;
    if (porVoz) escutar({ continuando: true }); else setFase('parado');
  }

  async function executar(ficha, args, porVoz, ler) {
    const minha = ++vez.current, ctx = acesso.current;
    if (!temAcesso(ficha.permissao, ctx) || !temAcesso(ficha.permissaoDe?.(args), ctx)) {
      mostrar({ texto: 'O seu usuário não tem permissão para isso.' }, porVoz);
      return;
    }
    setFase('pensando');
    let r;
    try { r = await ficha.responder({ api, args, usuario: ctx.usuario, pode: ctx.pode, admin: ctx.usuario?.perfil === 'admin', liberadas: fichasDe(ctx) }); }
    catch (e) { r = { texto: e.response?.data?.erro || 'Não consegui consultar agora. Tente de novo.' }; }
    if (minha === vez.current) mostrar(r, porVoz, { ficha: { id: ficha.id, args }, ler });
  }

  // Continuação do que acabou de ser respondido (conversa.js). true = resolvido aqui.
  function continuar(s, porVoz) {
    const m = memoria.current, antes = m.resposta;
    if (s.ficha) executar(FICHAS.find(f => f.id === s.ficha), s.args, porVoz, s.ler && 'tudo');
    else if (s.ler) mostrar({ ...antes, abrir: false }, porVoz, { ler: s.ler, devagar: s.devagar });
    else if (s.pedir) pedir([s.pedir], porVoz);
    else if (s.valor) { const v = s.valor, secreto = v.oculto || SECRETO.test(String(v.valor)); mostrar({ texto: `${v.rotulo}:`, fala: secreto ? 'Está na tela.' : `${v.rotulo}: ${v.valor}.`, valores: [v], nota: s.base.nota, para: s.base.para, rotulo: s.base.rotulo, base: s.base }, porVoz); }
    else if (s.contar) mostrar({ ...antes, texto: `São ${s.contar}.`.replace('São 1.', 'É só 1.'), fala: undefined, abrir: false }, porVoz);
    else if (s.item) mostrar({ texto: s.item.titulo, fala: `${s.item.titulo}. ${limpo(s.item.detalhe)}`, itens: [s.item], base: m.lista }, porVoz);
    else if (s.semItem) mostrar({ texto: `A lista só tem ${m.lista.itens.length}.` }, porVoz, { solto: true });
    else if (s.filtrar) mostrar({ texto: s.filtrar.length ? `${s.filtrar.length} de ${m.lista.itens.length}.` : 'Nenhum deles.', itens: s.filtrar, base: m.lista }, porVoz);
    else if (s.mais) mostrar({ ...antes, texto: 'Os próximos:', fala: 'Veja os próximos na tela.', itens: antes.itens.slice(6) }, porVoz);
    else if (s.voltar) mostrar({ ...m.lista, fala: 'Voltei para a lista.' }, porVoz);
    else if (s.abrir) mostrar({ texto: 'Abrindo.', para: s.abrir, abrir: true }, porVoz);
    else if (s.escolherAbrir) mostrar({ texto: 'Qual deles?', fala: 'Qual deles? Diga o número.', escolher: true, itens: s.escolherAbrir }, porVoz);
    else if (s.escolher) mostrar({ texto: 'De qual delas?', fala: 'De qual delas? Diga o número.', escolher: true, itens: s.escolher }, porVoz);
    else if (s.qualOS) { m.espera = s.qualOS; mostrar({ texto: 'De qual OS? Diga o número.', pergunta: true }, porVoz); }
    else if (s.semLeitura) mostrar({ texto: 'Esta tela eu ainda não leio inteira. Pergunte o que você quer saber dela.' }, porVoz);
    else mostrar({ texto: 'Ainda não respondi nada para repetir. Faça uma pergunta primeiro.' }, porVoz);
  }

  function usarItem(item, porVoz) {
    calar(); vez.current++;
    if (item.pedir) { executar(FICHAS.find(f => f.id === item.pedir.ficha), item.pedir.args, porVoz); return; }
    if (item.para) mostrar({ ...ultima.current, texto: `Abrindo ${item.titulo}.`, fala: 'Abrindo.', valores: [], nota: '', escolher: false, para: item.para, abrir: true }, porVoz);
  }

  async function pedir(textos, porVoz) {
    calar(); vez.current++;
    setOuvido(textos[0]); setDigitado('');
    const t = preparar(textos[0]), c = comando(textos[0]), antes = ultima.current;
    if (c === 'cancelar' || /^(obrigad[oa]|valeu|tchau|isso e tudo|so isso|parar|pronto)\b|^(ja )?(acabei|acabou|terminei|chega|(pode )?(fechar|encerrar)|fecha)$/.test(t)) { fechar(); return; }
    if (antes?.para && !antes.abrir && /^(pode abrir|abre|abrir|abra|sim|abre ai|mostra|mostrar|ver na tela)$/.test(t)) { mostrar({ ...antes, texto: 'Abrindo.', fala: 'Abrindo.', valores: [], abrir: true }, porVoz); return; }
    const itens = antes?.itens?.slice(0, 6);
    if (itens?.length === 1 && !antes.para && /^(pode abrir|abre|abrir|abra|sim|abre ai|mostra|mostrar)$/.test(t)) { usarItem(itens[0], porVoz); return; }
    if (itens?.length) {
      for (const x of textos) {
        // "e a segunda?" depois de uma lista pede informação (conversa.js); "a segunda" abre
        if (!antes.escolher && (!ORDINAL.test(preparar(x)) || /^e /.test(preparar(x)))) continue;
        const i = escolhaFalada(preparar(x).replace(/^(abr\w*|quero) /, '').replace(/^(?:(?:a|o|e|da|de|do|os|ano) )+(?=20\d\d$)/, ''), itens.map(o => o.titulo));
        if (typeof i === 'number') { usarItem(itens[i], porVoz); return; }
      }
    }
    for (const x of textos) {
      const s = seguir(preparar(x), memoria.current);
      if (s) { continuar(s, porVoz); return; }
      if (acharFicha([x], FICHAS)) break;
    }
    const achou = acharFicha(textos, FICHAS);
    if (achou) { executar(achou.ficha, achou.args, porVoz); return; }
    const outro = trocarAlvo(t, memoria.current);
    if (outro) { continuar(outro, porVoz); return; }
    const { certa, sugestoes } = aproximar(textos[0], fichasDe(acesso.current), VARIACOES);
    if (certa) { executar(certa.ficha, certa.args, porVoz); return; }
    if (acesso.current.pode('produtos', 'visualizar')) {
      const minha = ++vez.current;
      setFase('pensando');
      let produto = null;
      // Primeiro o que está no cadastro, em qualquer alternativa que o navegador ouviu; só depois as buscas mais soltas
      for (const x of textos) produto = produto || await produtoFalado(api, preparar(x)).catch(() => null);
      if (!produto && !sugestoes.length) produto = await produtoFalado(api, t, true).catch(() => null);
      if (minha !== vez.current) return;
      if (produto) { executar(FICHAS.find(f => f.id === 'produto'), produto, porVoz); return; }
    }
    if (sugestoes.length) {
      mostrar({ texto: 'Não entendi bem. Você quis dizer:', fala: sugestoes.length > 1 ? 'Não entendi bem. Se for um destes, diga o número.' : 'Não entendi bem. Se for isto, diga sim.',
        itens: sugestoes.map(s => ({ titulo: s.frase[0].toUpperCase() + s.frase.slice(1), pedir: { ficha: s.ficha.id, args: s.args } })) }, porVoz, { solto: true });
      return;
    }
    mostrar({ texto: 'Não entendi este pedido. Tente de outro jeito, por exemplo:', fala: 'Não entendi. Veja alguns exemplos na tela.', frases: parecidas(textos[0], fichasDe(acesso.current)) }, porVoz, { solto: true });
  }

  if (!PC || !aberto) return null;
  const r = resposta;
  const encostado = !!r?.abrir;   // abriu uma tela: o painel desce para uma barra, para não cobrir o que a pessoa pediu para ver
  const ativo = fase === 'ouvindo' || fase === 'ligando';
  const titulo = { ligando: 'Ligando o microfone… se o navegador pedir, permita', ouvindo: 'Ouvindo… pode falar', pensando: 'Procurando…', falando: 'Respondendo…', parado: 'Assistente de voz' }[fase];
  const microfone = tamanho => (
    <button type="button" disabled={!navegadorOuve()} onClick={() => (ativo ? (vez.current++, calar(), setFase('parado')) : (calar(), escutar()))}
      title={ativo ? 'Parar de ouvir' : 'Clique para falar'} aria-label={ativo ? 'Parar de ouvir' : 'Falar'} className="relative rounded-full leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 disabled:opacity-40">
      <OrbeVoz fase={fase} fala={ouvido} tamanho={tamanho}/>
      {fase === 'parado' && <Mic aria-hidden="true" size={Math.round(tamanho * 0.36)} className="absolute inset-0 m-auto text-white drop-shadow"/>}
    </button>
  );
  const botaoFechar = <button type="button" onClick={fechar} title="Fechar (Esc)" aria-label="Fechar" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"><X size={18}/></button>;

  if (encostado) return (
    <>
      <LuzVoz fase={fase}/>
      <section key="barra" aria-label="Assistente de voz" className="painel-voz fixed bottom-5 inset-x-0 mx-auto z-40 w-[520px] max-w-[calc(100vw-2rem)] flex items-center gap-4 bg-white rounded-full border border-slate-200 shadow-2xl pl-4 pr-3 py-2.5">
        {microfone(44)}
        <div className="flex-1 min-w-0" aria-live="polite">
          <p className="text-sm font-semibold text-slate-800 truncate">{erro || titulo}</p>
          <p className="text-sm text-slate-500 truncate">{ativo && ouvido ? `“${ouvido}”` : r.texto}</p>
        </div>
        <button type="button" onClick={() => setResposta(p => ({ ...p, abrir: false }))} title="Voltar ao meio da tela" aria-label="Voltar ao meio da tela" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"><Maximize2 size={16}/></button>
        {botaoFechar}
      </section>
    </>
  );
  return (
    <>
    <div aria-hidden="true" className="fixed inset-0 z-40 bg-slate-900/30" onClick={fechar}/>
    <LuzVoz fase={fase}/>
    <div className="fixed inset-0 z-40 flex items-center justify-center p-8 pointer-events-none">
    <section key="meio" aria-label="Assistente de voz" className="painel-voz pointer-events-auto relative w-full max-w-[600px] max-h-full flex flex-col bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
      <div className="flex flex-col items-center text-center px-12 pt-8 pb-4">
        <div className="order-first mb-5">{microfone(r ? 64 : 104)}</div>
        <div className="w-full" aria-live="polite">
          <p className="text-sm font-medium text-slate-500">{titulo}</p>
          <p className="mt-1 text-xl font-semibold text-slate-800 break-words">{ouvido ? `“${ouvido}”` : 'Pergunte sobre OS, clientes, peças e dinheiro'}</p>
        </div>
      </div>
      <div className="absolute top-3 right-3">{botaoFechar}</div>

      <div className={`overflow-y-auto px-6 pb-5 space-y-3 ${r ? 'pt-4 border-t border-slate-100' : 'text-center'}`}>
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {!navegadorOuve() && <p className="text-sm text-amber-800">Este navegador não ouve a voz. Use o Chrome ou o Edge, ou digite o pedido.</p>}
        {r && (
          <>
            <p className="text-lg font-semibold text-slate-800">{r.texto}</p>
            {r.valores?.length > 0 && (
              <dl className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                {r.valores.map(v => <div key={v.rotulo} className="flex justify-between gap-3 px-3 py-2 text-sm"><dt className="text-slate-500 flex-shrink-0">{v.rotulo}</dt><dd className="min-w-0 text-right break-words font-bold text-slate-800">{v.valor}</dd></div>)}
              </dl>
            )}
            {r.nota && <p className="text-xs text-slate-500">{r.nota}</p>}
            {r.itens?.length > 0 && (
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                {r.itens.slice(0, 6).map((o, i) => (
                  <button key={i} type="button" onClick={() => usarItem(o)} className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-2.5">
                    <b className="w-4 text-sm text-blue-700">{i + 1}</b>
                    <span className="flex-1 min-w-0"><span className="block text-sm font-medium text-slate-800 truncate">{o.titulo}</span><span className="block text-xs text-slate-500 truncate">{o.detalhe}</span></span>
                    <ChevronRight size={15} className="text-slate-300 flex-shrink-0"/>
                  </button>
                ))}
                {r.itens.length > 6 && <p className="px-3 py-2 text-xs text-slate-500">E mais {r.itens.length - 6}.</p>}
              </div>
            )}
            {r.frases?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {r.frases.map(f => <button key={f} type="button" onClick={() => pedir([f])} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50">{f}</button>)}
              </div>
            )}
            {r.para && !r.abrir && <button type="button" onClick={() => mostrar({ ...r, abrir: true })} className="btn-secondary py-1.5 text-sm">{r.rotulo || 'Abrir'} <ArrowRight size={14}/></button>}
          </>
        )}
        {!r && !erro && <button type="button" onClick={() => pedir(['O que você sabe fazer?'])} className="text-sm text-blue-700 hover:underline">O que você sabe fazer?</button>}
      </div>

      <form className="border-t border-slate-100 p-3" onSubmit={e => { e.preventDefault(); if (digitado.trim()) pedir([digitado.trim()]); }}>
        <div className="relative">
          <Keyboard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input aria-label="Digitar o pedido" className="input-field pl-9" placeholder="Ou digite e aperte Enter" value={digitado}
            onChange={e => { if (fase !== 'parado') { vez.current++; calar(); setFase('parado'); } setDigitado(e.target.value); }}/>
        </div>
      </form>
    </section>
    </div>
    </>
  );
}
