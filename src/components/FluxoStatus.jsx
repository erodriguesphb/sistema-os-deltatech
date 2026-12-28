// Fluxo profissional da OS: próximo passo, confirmação antes de fechar, motivos e "Reabrir OS".
import { useEffect, useState } from 'react';
import { ArrowRight, RotateCcw, Lock, X } from 'lucide-react';
import api, { fmt, STATUS_LABELS } from '../utils/api';

// Próximos passos sugeridos para cada status
const PASSOS = {
  orcamento:            [['aguardando_cliente', 'Enviei o orçamento'], ['em_andamento', 'Cliente aprovou'], ['cancelado', 'Cliente não aprovou'], ['sem_reparo', 'Sem reparo']],
  aberto:               [['orcamento', 'Fazer orçamento'], ['em_andamento', 'Iniciar reparo'], ['sem_reparo', 'Sem reparo'], ['cancelado', 'Cliente desistiu']],
  aguardando_cliente:   [['em_andamento', 'Cliente aprovou'], ['cancelado', 'Cliente desistiu']],
  em_andamento:         [['aguardando_peca', 'Aguardando peça'], ['finalizado', 'Concluir reparo'], ['sem_reparo', 'Sem reparo']],
  aguardando_peca:      [['em_andamento', 'Peça chegou'], ['sem_reparo', 'Sem reparo'], ['cancelado', 'Cliente desistiu']],
  finalizado:           [['entregue', 'Entregar (pago)'], ['aguardando_pagamento', 'Entregar (vai pagar depois)']],
  aguardando_pagamento: [['entregue', 'Cliente pagou']],
};
export const PAGAMENTOS = ['Dinheiro','Pix','Cartão de Débito','Cartão de Crédito','Boleto','Outro'];
export const FECHADOS = ['entregue', 'sem_reparo', 'cancelado'];
export const COM_SAIDA = ['aguardando_pagamento', ...FECHADOS];   // o aparelho já saiu da loja (igual em rotas/ordens.js)
const CONFIRMAR = ['finalizado', 'aguardando_pagamento', 'entregue', 'sem_reparo', 'cancelado'];
const PEDE_MOTIVO = ['sem_reparo', 'cancelado'];
const MOTIVOS_PRONTOS = {
  sem_reparo: ['Peça não encontrada', 'Reparo não compensa (valor alto)', 'Defeito na placa sem conserto', 'Aparelho sem condições de reparo'],
  cancelado:  ['Cliente não aprovou o orçamento', 'Cliente desistiu do reparo', 'Cliente achou caro', 'Cliente não respondeu'],
};
const OCORRENCIAS = { item_corrigido: 'Item corrigido', datas_corrigidas: 'Datas corrigidas', cupom_repetido: 'Cupom usado duas vezes', analise: 'Valor da análise', aprovacao: 'Aprovação', dois_aparelhos: 'Mudou em dois aparelhos ao mesmo tempo' };
const diaLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const paraInputLocal = v => { const d = new Date(v); return isNaN(d) ? '' : `${diaLocal(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const TEXTO_CONFIRMA = {
  finalizado: 'O reparo está concluído e o aparelho fica pronto para retirada. O valor só entra no caixa e a garantia só começa quando o cliente retirar.',
  aguardando_pagamento: 'O cliente leva o aparelho e paga depois. A garantia de 90 dias começa agora; o valor entra no caixa quando ele pagar. Combine a data de pagamento na OS.',
  entregue: 'O cliente pagou e levou o aparelho. O valor entra no caixa no dia do pagamento, e a garantia de 90 dias conta da saída. A OS fica fechada e protegida.',
  sem_reparo: 'O aparelho será devolvido sem conserto. A OS fica fechada.',
  cancelado: 'O cliente desistiu. A OS fica fechada.',
};

export const CONFIRMAR_STATUS = ['finalizado', 'aguardando_pagamento', 'entregue', 'sem_reparo', 'cancelado'];

// pedido = status escolhido na lista "Status" que precisa de confirmação (vem da tela da OS)
export default function FluxoStatus({ os, statusSalvo, podeEditar, ehAdmin, onMudar, onReaberta, versao, pedido, onPedidoVisto }) {
  const [destino, setDestino] = useState(null);   // status aguardando confirmação
  const [motivo, setMotivo] = useState('');
  const [reabrindo, setReabrindo] = useState(false);
  const [taxaRecebida, setTaxaRecebida] = useState(null);   // null = ainda não respondeu
  const [forma, setForma] = useState('');   // como foi pago (OS entregue ou taxa de bancada)
  const [saida, setSaida] = useState('');   // data de saída digitada; vazia = agora
  const [pagoEm, setPagoEm] = useState('');   // data do pagamento
  const [mexeuPago, setMexeuPago] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [motivos, setMotivos] = useState([]);

  useEffect(() => { api.get(`/ordens/${os.id}/motivos`).then(r => setMotivos(r.data || [])).catch(() => {}); }, [os.id, versao]);
  useEffect(() => { if (pedido) { setErro(''); setMotivo(''); setDestino(pedido); onPedidoVisto?.(); } }, [pedido]);

  const fechada = FECHADOS.includes(statusSalvo);
  // Em "Aguardando pagamento" não há Reabrir: lá só se espera o cliente pagar
  const podeReabrir = podeEditar && (statusSalvo === 'finalizado' || (fechada && ehAdmin));
  const passos = PASSOS[statusSalvo] || [];
  // Análise Técnica que termina sem o reparo: pergunta se recebeu a taxa de bancada
  const taxa = Number(os.taxa_bancada) || 0;
  const perguntaTaxa = s => taxa > 0 && PEDE_MOTIVO.includes(s);
  // Entregue com valor: a forma de pagamento é obrigatória (o servidor também confere). Garantia sem valor não pergunta.
  const perguntaForma = s => s === 'entregue' && (Number(os.valor_total) || 0) > 0;
  // Pergunta a data só quando o aparelho sai agora. Vindo de "Aguardando pagamento" ele já saiu.
  const perguntaSaida = s => COM_SAIDA.includes(s) && !COM_SAIDA.includes(statusSalvo);
  // OS reaberta: ao fechar de novo do mesmo jeito, as datas originais já vêm preenchidas
  const antes = os.fechamento_anterior?.status === destino ? os.fechamento_anterior : null;
  useEffect(() => {
    setSaida(antes?.saida && perguntaSaida(destino) ? paraInputLocal(antes.saida) : '');
    setPagoEm(antes?.pago_em || diaLocal(new Date())); setMexeuPago(!!antes?.pago_em);
    setTaxaRecebida(null); setForma(os.forma_pagamento || '');
  }, [destino]);

  const escolher = s => {
    setErro(''); setMotivo('');
    if (CONFIRMAR.includes(s)) setDestino(s);
    else confirmar(s, '');
  };
  async function confirmar(s, m) {
    if (PEDE_MOTIVO.includes(s) && !m.trim()) { setErro('Escolha ou escreva o motivo.'); return; }
    if (perguntaTaxa(s) && taxaRecebida === null) { setErro('Diga se a taxa de bancada foi recebida ou dispensada.'); return; }
    if (perguntaTaxa(s) && taxaRecebida && !forma) { setErro('Escolha como a taxa foi paga.'); return; }
    if (perguntaForma(s) && !pagoEm) { setErro('Informe a data do pagamento.'); return; }
    if (perguntaForma(s) && !forma.trim()) { setErro('Escolha a forma de pagamento.'); return; }
    setOcupado(true);
    try {
      await onMudar(s, m.trim(), {
        ...(perguntaTaxa(s) ? { taxa_recebida: taxaRecebida, taxa_forma: taxaRecebida ? forma : undefined } : {}),
        ...(perguntaForma(s) ? { forma_pagamento: forma, pago_em: pagoEm || undefined } : {}),
        ...(perguntaSaida(s) && saida ? { data_saida: new Date(saida).toISOString() } : {}),
      });
      setDestino(null);
    }
    catch (e) { setErro(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setOcupado(false);
  }
  async function reabrir() {
    if (!motivo.trim()) { setErro('Escreva o motivo da reabertura.'); return; }
    setOcupado(true);
    try { await api.post(`/ordens/${os.id}/reabrir`, { motivo: motivo.trim() }); setReabrindo(false); setMotivo(''); onReaberta(); }
    catch (e) { setErro(e.response?.data?.erro || 'Não foi possível reabrir.'); }
    setOcupado(false);
  }

  const total = fmt.moeda(os.valor_total || 0);
  return (
    <div className="card space-y-3">
      {fechada && (
        <div className="flex items-start gap-2 text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-600">
          <Lock size={15} className="mt-0.5 flex-shrink-0" />
          <span>OS fechada ({STATUS_LABELS[statusSalvo]}). Os dados ficam protegidos. {ehAdmin ? 'Para alterar, clique em "Reabrir OS".' : 'Só o Administrador pode reabrir.'}</span>
        </div>
      )}
      {fechada && ehAdmin && podeEditar && <CorrigirDatas os={os} status={statusSalvo} onPronto={onReaberta} />}

      {podeEditar && (passos.length > 0 || podeReabrir) && (
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Próximo passo</p>
          <div className="flex flex-wrap gap-2">
            {passos.map(([s, rotulo]) => (
              <button key={s} type="button" onClick={() => escolher(s)}
                className={`text-sm font-semibold px-3 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors
                  ${PEDE_MOTIVO.includes(s) ? 'border-slate-300 text-slate-600 hover:bg-slate-50' : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'}`}>
                {rotulo} <ArrowRight size={13} />
              </button>
            ))}
            {podeReabrir && (
              <button type="button" onClick={() => { setReabrindo(true); setMotivo(''); setErro(''); }}
                className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 flex items-center gap-1.5">
                <RotateCcw size={13} /> {statusSalvo === 'finalizado' ? 'Voltar para reparo' : 'Reabrir OS'}
              </button>
            )}
          </div>
          {erro && !destino && !reabrindo && <p className="text-sm text-red-600 mt-2" role="alert">{erro}</p>}
        </div>
      )}

      {motivos.length > 0 && (
        <div className="border-t pt-2 space-y-1">
          <p className="text-xs font-semibold text-slate-500 uppercase">Ocorrências</p>
          {motivos.map(m => (
            <p key={m.id} className="text-xs text-slate-600">
              <span className="text-slate-400">{fmt.dataHora(m.criado_em)}</span> · {m.tipo === 'reaberta'
                ? <>Reaberta ({STATUS_LABELS[m.status_de]} → {STATUS_LABELS[m.status_para]})</>
                : <>{OCORRENCIAS[m.tipo] || STATUS_LABELS[m.tipo] || m.tipo}</>}
              {m.motivo ? <>: <strong className="font-medium">{m.motivo}</strong></> : ''}
              {m.usuario_nome ? <span className="text-slate-400"> · {m.usuario_nome}</span> : ''}
            </p>
          ))}
        </div>
      )}

      {/* Janela de confirmação */}
      {(destino || reabrindo) && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !ocupado && (setDestino(null), setReabrindo(false))}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800">
                {reabrindo ? `Reabrir ${os.numero}?` : `Mudar ${os.numero} para "${STATUS_LABELS[destino]}"?`}
              </h3>
              <button type="button" onClick={() => { setDestino(null); setReabrindo(false); }} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            {reabrindo
              ? <p className="text-sm text-slate-600">A OS volta para o status anterior{['entregue', 'sem_reparo', 'cancelado'].includes(statusSalvo) ? ', o valor sai do caixa até fechar de novo (as datas originais ficam guardadas)' : ''} e a reabertura fica registrada com o motivo.</p>
              : <p className="text-sm text-slate-600">{TEXTO_CONFIRMA[destino]}</p>}
            {!reabrindo && (
              <div className="text-sm bg-slate-50 rounded-lg px-3 py-2 space-y-0.5">
                <p><span className="text-slate-500">Cliente:</span> {os.cliente_nome || '—'}</p>
                {!perguntaTaxa(destino) && <p><span className="text-slate-500">Valor total:</span> <strong>{total}</strong></p>}
              </div>
            )}
            {!reabrindo && PEDE_MOTIVO.includes(destino) && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">Motivo *</p>
                <div className="flex flex-wrap gap-1.5">
                  {MOTIVOS_PRONTOS[destino].map(t => (
                    <button key={t} type="button" onClick={() => setMotivo(t)}
                      className={`text-xs px-2 py-1 rounded-full border ${motivo === t ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t}</button>
                  ))}
                </div>
                <input className="input-field text-sm" placeholder="Ou escreva o motivo" value={motivo} maxLength={300} onChange={e => setMotivo(e.target.value)} />
              </div>
            )}
            {!reabrindo && perguntaTaxa(destino) && (
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 space-y-2">
                <p className="text-sm font-semibold text-violet-900">Taxa de bancada: {fmt.moeda(taxa)} *</p>
                <div className="flex gap-2">
                  {[[true, 'Recebi a taxa'], [false, 'Dispensar']].map(([v, rotulo]) => (
                    <button key={rotulo} type="button" aria-pressed={taxaRecebida === v} onClick={() => { setTaxaRecebida(v); setErro(''); }}
                      className={`flex-1 text-sm font-semibold px-3 py-1.5 rounded-lg border ${taxaRecebida === v ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{rotulo}</button>
                  ))}
                </div>
                {taxaRecebida && (
                  <select className="input-field text-sm bg-white" value={forma} aria-label="Forma de pagamento da taxa" onChange={e => { setForma(e.target.value); setErro(''); }}>
                    <option value="">Como foi paga?</option>
                    {PAGAMENTOS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                )}
                <p className="text-xs text-violet-800">Se a análise ainda não tinha começado, dispense a taxa: o serviço não foi feito. O reparo que estava no orçamento não é cobrado.</p>
              </div>
            )}
            {!reabrindo && perguntaForma(destino) && (
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">Forma de pagamento *</span>
                <select className="input-field text-sm mt-1 bg-white" value={forma} onChange={e => { setForma(e.target.value); setErro(''); }}>
                  <option value="">Como foi pago?</option>
                  {forma && !PAGAMENTOS.includes(forma) && <option value={forma}>{forma}</option>}
                  {PAGAMENTOS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            {!reabrindo && perguntaForma(destino) && (
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">Data do pagamento *</span>
                <input type="date" className="input-field text-sm mt-1" value={pagoEm} max={diaLocal(new Date())} onChange={e => { setPagoEm(e.target.value); setMexeuPago(true); setErro(''); }} />
                <span className="text-xs text-slate-500">O dia em que o dinheiro entrou.</span>
              </label>
            )}
            {!reabrindo && antes && <p className="text-xs text-blue-700">Esta OS foi reaberta. As datas originais foram mantidas.</p>}
            {!reabrindo && perguntaSaida(destino) && (
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">Data de saída</span>
                <input type="datetime-local" className="input-field text-sm mt-1" value={saida} max={`${diaLocal(new Date())}T23:59`} onChange={e => { setSaida(e.target.value); setErro(''); if (!mexeuPago) setPagoEm(e.target.value.slice(0, 10) || diaLocal(new Date())); }} />
                <span className="text-xs text-slate-500">Saiu agora? Deixe em branco. Preencha só se saiu em outro dia.</span>
              </label>
            )}
            {reabrindo && (
              <input autoFocus className="input-field text-sm" placeholder="Motivo da reabertura * (ex.: finalizei sem querer)" value={motivo} maxLength={300} onChange={e => setMotivo(e.target.value)} />
            )}
            {erro && <p className="text-sm text-red-600">{erro}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => { setDestino(null); setReabrindo(false); }} className="btn-secondary" disabled={ocupado}>Cancelar</button>
              <button type="button" onClick={() => (reabrindo ? reabrir() : confirmar(destino, motivo))} className="btn-primary" disabled={ocupado}>
                {ocupado ? 'Salvando...' : reabrindo ? 'Reabrir' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Corrige a data do pagamento ou da saída de uma OS fechada, sem reabrir (só Administrador)
function CorrigirDatas({ os, status, onPronto }) {
  const [aberto, setAberto] = useState(false);
  const [pago, setPago] = useState('');
  const [saida, setSaida] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const temDinheiro = status === 'entregue' ? Number(os.valor_total) > 0 : Number(os.valor_analise) > 0;
  function abrir() { setPago(os.pago_em || ''); setSaida(os.data_saida ? paraInputLocal(os.data_saida) : ''); setMotivo(''); setErro(''); setAberto(true); }
  async function salvar() {
    setOcupado(true); setErro('');
    try {
      const mudouSaida = saida && saida !== (os.data_saida ? paraInputLocal(os.data_saida) : '');
      await api.put(`/ordens/${os.id}/datas`, { pago_em: temDinheiro ? pago : undefined, data_saida: mudouSaida ? new Date(saida).toISOString() : undefined, motivo });
      setAberto(false); onPronto();
    } catch (e) { setErro(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setOcupado(false);
  }
  return (
    <div className="text-sm text-slate-600">
      <p>
        {temDinheiro && os.pago_em && <>Pago em <strong>{os.pago_em.split('-').reverse().join('/')}</strong> · </>}
        <button type="button" onClick={() => (aberto ? setAberto(false) : abrir())} className="text-blue-700 underline">Corrigir datas</button>
      </p>
      {aberto && (
        <div className="mt-2 rounded-lg border border-slate-200 p-3 grid sm:grid-cols-2 gap-3">
          {temDinheiro && <label className="block"><span className="text-xs font-semibold">Data do pagamento</span>
            <input type="date" className="input-field text-sm mt-1" value={pago} max={diaLocal(new Date())} onChange={e => setPago(e.target.value)} /></label>}
          <label className="block"><span className="text-xs font-semibold">Data de saída</span>
            <input type="datetime-local" className="input-field text-sm mt-1" value={saida} onChange={e => setSaida(e.target.value)} /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-semibold">Motivo *</span>
            <input className="input-field text-sm mt-1" value={motivo} maxLength={200} placeholder="Ex.: lancei no dia errado" onChange={e => setMotivo(e.target.value)} /></label>
          {erro && <p className="text-red-600 sm:col-span-2">{erro}</p>}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setAberto(false)} disabled={ocupado}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando...' : 'Salvar datas'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
