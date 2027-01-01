// Ordens de Serviço: cartão "OS em aberto" (o que fazer em cada uma) e cartão "Aparelhos e ranking".
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ClipboardList, MessageCircle } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';
import { diasDeLoja } from '../utils/horarioLoja';
import { dataLocal } from '../utils/mesLoja';
import { normalizarTelefone } from '../utils/telefone';
import { textoOrcamentoWhatsApp } from '../utils/taxaBancada';
import { abrirWhatsAppLembrete, tipoTemplatePorSituacao } from '../utils/whatsapp';
import { IconeAparelho } from '../utils/iconeAparelho';
import { linkDaOS } from '../servidor/linkStatus';
import { useEmpresa } from '../context/EmpresaContext';
import { avisoDaOS, AVISO } from './OSCartao';
import { abrirWhatsApp as avisarPronto } from './EquipamentoPronto';
import { CartaoRanking, JanelaRanking } from './Ranking';
import Janela from './Janela';

const aparelho = o => [o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ');
const NA_LOJA = ['orcamento', 'aberto', 'em_andamento', 'aguardando_peca'];   // a previsão de entrega só vale para estes
const zero = v => { const d = dataLocal(v); if (d) d.setHours(0, 0, 0, 0); return d; };

// O que a loja precisa fazer agora nesta OS
function oQueFazer(o) {
  const temValor = Number(o.valor_total) > 0;
  switch (o.status) {
    case 'orcamento':            return temValor ? 'Enviar o orçamento ou cobrar a resposta' : 'Orçamento ainda sem valor';
    case 'aberto':               return 'Começar o serviço';
    case 'em_andamento':         return 'Terminar o serviço';
    case 'aguardando_peca':      return 'Ver se a peça chegou';
    case 'aguardando_cliente':   return 'Falar com o cliente';
    case 'finalizado':           return o.situacao === 'avisado' ? 'Cliente avisado, esperando retirada' : o.situacao === 'lembrar' ? 'Lembrar o cliente de retirar' : 'Avisar que está pronto';
    case 'aguardando_pagamento': return o.situacao === 'sem_data' ? 'Combinar a data do pagamento' : o.situacao === 'atrasado' ? 'Cobrar o pagamento' : 'Esperar o pagamento combinado';
    default: return '';
  }
}

// Tempo parado. Usa o aviso do cartão do Painel; só o da peça e o do orçamento contam desde o status.
function tempoDaOS(o) {
  const prev = zero(o.data_previsao), hoje = zero(new Date().toISOString());
  if (!NA_LOJA.includes(o.status) || prev) {
    const a = avisoDaOS(o);
    return o.status === 'finalizado' && o.situacao !== 'avisar' ? { ...a, texto: a.texto.replace(/ · avisar.*/, '') } : a;
  }
  const desde = zero(o.status_desde), n = desde ? diasDeLoja(desde, hoje) : 0;
  return { cor: 'cinza', texto: n ? `parada há ${n} ${n === 1 ? 'dia' : 'dias'}` : desde && desde < hoje ? `desde ${desde.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : 'desde hoje' };
}

async function chamarNoWhatsApp(o, empresa) {
  const loja = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  if (o.status === 'finalizado') return avisarPronto(o, empresa);
  if (o.status === 'aguardando_pagamento') return abrirWhatsAppLembrete(o, tipoTemplatePorSituacao(o.situacao), loja);
  const link = await linkDaOS(o).then(i => i?.url || '').catch(() => '');
  let texto;
  if (o.status === 'orcamento' && Number(o.valor_total) > 0) {
    const { data } = await api.get(`/ordens/${o.id}`);
    texto = textoOrcamentoWhatsApp(data, data.itens, empresa, link);
  } else {
    const nome = String(o.cliente_nome || '').trim().split(' ')[0], equip = aparelho(o);
    const L = [`Olá${nome ? `, ${nome}` : ''}! Aqui é da *${loja}*.`, ''];
    L.push(`${o.status === 'aguardando_cliente' ? 'Estamos aguardando o seu retorno sobre a' : 'Estou falando sobre a'} ${o.numero}${equip ? ` (${equip})` : ''}.`);
    if (o.status === 'aguardando_cliente') L.push('Podemos dar continuidade?');
    if (link) L.push('', 'Acompanhe sua OS:', link);
    texto = L.join('\n');
  }
  window.open(`https://wa.me/${normalizarTelefone(o.cliente_telefone)}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
}

function JanelaAbertas({ lista, onFechar }) {
  const { empresa } = useEmpresa();
  return (
    <Janela titulo="OS em aberto" icone={ClipboardList} larga="max-w-3xl" onFechar={onFechar}>
      <div className="overflow-y-auto">
        {!lista.length && <p className="text-center text-sm text-slate-400 py-12">Nenhuma OS em aberto.</p>}
        <div className="divide-y divide-slate-100">
          {lista.map(o => {
            const t = tempoDaOS(o);
            return (
              <div key={o.id} className="flex items-center gap-2 px-4 py-3 hover:bg-slate-50">
                <Link to={`/ordens/${o.id}`} className="flex-1 min-w-0" title="Abrir a OS">
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-700">{o.numero}</span>
                    <span className={STATUS_COLORS[o.status]}>{STATUS_LABELS[o.status]}</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${AVISO[t.cor]}`}>{t.texto}</span>
                  </span>
                  <span className="block text-sm font-semibold text-slate-800 mt-1">{oQueFazer(o)}</span>
                  <span className="block text-xs text-slate-500 truncate">{[o.cliente_nome || 'Sem cliente', aparelho(o)].filter(Boolean).join(' · ')}{Number(o.valor_total) > 0 ? ` · ${fmt.moeda(o.valor_total)}` : ''}</span>
                  {NA_LOJA.includes(o.status) && !o.data_previsao && <span className="block text-xs text-amber-700">Sem previsão de entrega</span>}
                </Link>
                {normalizarTelefone(o.cliente_telefone)
                  ? <button type="button" title="Falar com o cliente no WhatsApp" aria-label={`WhatsApp da ${o.numero}`}
                      onClick={() => chamarNoWhatsApp(o, empresa).catch(() => alert('Não foi possível montar a mensagem. Tente de novo.'))}
                      className="flex-shrink-0 inline-flex items-center gap-1.5 bg-green-700 hover:bg-green-800 text-white text-xs font-semibold px-3 py-2 rounded-lg"><MessageCircle size={14}/><span className="hidden sm:inline">WhatsApp</span></button>
                  : <span className="text-xs text-red-600 flex-shrink-0">Sem telefone</span>}
                <ChevronRight size={16} className="text-slate-300 flex-shrink-0 hidden sm:block"/>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-slate-500 px-4 py-3 border-t flex-shrink-0">Da mais parada para a mais nova. Os dias contam só com a loja aberta. O WhatsApp abre com a mensagem pronta; quem envia é você.</p>
    </Janela>
  );
}

export function CartaoAbertas({ sinal }) {
  const [lista, setLista] = useState(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    let vivo = true;
    const ler = () => Promise.all(['/ordens/abertas', '/ordens/prontas', '/ordens/cobrancas'].map(u => api.get(u).then(r => r.data || [])))
      .then(([todas, ...extras]) => {
        const sit = new Map(extras.flat().map(x => [x.id, x.situacao]));
        if (vivo) setLista(todas.map(o => ({ ...o, situacao: sit.get(o.id) })));
      }).catch(() => {});
    ler();
    window.addEventListener('os-atualizada', ler);
    return () => { vivo = false; window.removeEventListener('os-atualizada', ler); };
  }, [sinal]);
  // O número é o mesmo "OS em Aberto" do Painel: as prontas aparecem à parte
  const prontas = (lista || []).filter(o => o.status === 'finalizado').length, n = (lista?.length || 0) - prontas;
  const primeira = lista?.[0];
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} title="Ver o que fazer em cada OS"
        className="w-full sm:w-96 text-left bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
        <span className="p-3 rounded-xl flex-shrink-0 bg-blue-600"><ClipboardList size={18} className="text-white"/></span>
        <span className="min-w-0 flex-1">
          <span className="block text-slate-500 text-xs font-medium">OS em aberto <span className="text-slate-400 font-normal">· o que fazer</span></span>
          <span className="block text-xl font-bold mt-0.5 text-slate-800">{lista ? `${n} ${n === 1 ? 'aberta' : 'abertas'}` : '…'}{prontas > 0 && <span className="text-sm font-semibold text-cyan-700"> + {prontas} {prontas === 1 ? 'pronta' : 'prontas'}</span>}</span>
          <span className="block text-xs font-medium mt-0.5 text-slate-400 truncate">{primeira ? `Mais parada: ${primeira.numero}` : 'Nenhuma parada'}</span>
        </span>
      </button>
      {aberto && <JanelaAbertas lista={lista || []} onFechar={() => setAberto(false)}/>}
    </>
  );
}

// ── Aparelhos que mais chegam, por tipo ou marca (sem valores: todos podem ver) ──
export function RankingAparelhos({ sinal }) {
  const [aberto, setAberto] = useState(false);
  const [por, setPor] = useState('tipo');
  const [tudo, setTudo] = useState(null);
  const [icones, setIcones] = useState({});
  const buscar = (p, periodo) => api.get(`/ordens/ranking-aparelhos?por=${p}&periodo=${periodo}`).then(r => r.data);
  useEffect(() => { buscar('tipo', 'tudo').then(setTudo).catch(() => {}); }, [sinal]);
  useEffect(() => { api.get('/configuracoes/tipos-equipamento').then(r => setIcones(r.data.icones || {})).catch(() => {}); }, []);
  const primeiro = tudo?.lista[0], total = tudo?.total || 0;
  const figura = (p, tam, cls) => (
    <div className={`${cls} flex items-center justify-center bg-blue-50 text-blue-700`}>
      {por === 'tipo' ? <IconeAparelho tipo={p.nome} escolhidos={icones} size={tam}/> : <span className="font-bold" style={{ fontSize: tam * 0.8 }}>{p.nome[0].toUpperCase()}</span>}
    </div>
  );
  const nota = d => `Conta as OS novas pela data de entrada, sem os retornos em garantia. Cada OS conta uma vez.${d?.sem ? ` ${d.sem} OS sem ${por === 'tipo' ? 'tipo' : 'marca'} no cadastro não ${d.sem === 1 ? 'entra' : 'entram'} na lista.` : ''}`;
  return (
    <>
      <CartaoRanking titulo="Aparelhos e ranking" quantidade={`${total} OS ${total === 1 ? 'recebida' : 'recebidas'}`} primeiro={primeiro && `Mais recebido: ${primeiro.nome}`} vazio="Nenhum aparelho ainda" onClick={() => setAberto(true)}/>
      {aberto && (
        <JanelaRanking titulo="Aparelhos que mais chegam" ler={p => buscar(por, p)} sinal={por} contar={['OS', 'OS']} vazio="Nenhum aparelho neste período." nota={nota} figura={figura}
          detalhe={p => p.mais ? `${por === 'tipo' ? 'Marca' : 'Tipo'} mais comum: ${p.mais}` : ''} onFechar={() => setAberto(false)}>
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 max-w-xs">
            {[['tipo', 'Por tipo'], ['marca', 'Por marca']].map(([k, nome]) => (
              <button key={k} type="button" onClick={() => setPor(k)} aria-pressed={por === k}
                className={`rounded-md py-1.5 text-sm font-semibold ${por === k ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>{nome}</button>
            ))}
          </div>
        </JanelaRanking>
      )}
    </>
  );
}
