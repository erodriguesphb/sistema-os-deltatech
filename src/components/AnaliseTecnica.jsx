// Escolha "Orçamento gratuito" × "Análise Técnica (taxa de bancada)", na Nova OS e na tela da OS.
import { useEffect, useState } from 'react';
import { Microscope, FileText } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { lerNumeroBR } from '../utils/numeroBR';
import { TAXA_BANCADA_PADRAO, taxaDaOS, textosTaxa } from '../utils/taxaBancada';

const paraCampo = v => Number(v || 0).toFixed(2).replace('.', ',');

export function EscolhaAnalise({ ativa, valor, onAtivar, onValor, onValorPronto, desabilitada }) {
  const t = textosTaxa(lerNumeroBR(valor));
  const botao = (ligado, cor) => `flex-1 min-w-[150px] border rounded-lg px-3 py-2 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${ligado ? cor : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`;
  return (
    <div className="space-y-2">
      <div className="flex gap-2 flex-wrap">
        <button type="button" disabled={desabilitada} aria-pressed={!ativa} onClick={() => ativa && onAtivar(false)}
          className={botao(!ativa, 'border-blue-600 bg-blue-50 text-blue-700')}><FileText size={15}/> Orçamento gratuito</button>
        <button type="button" disabled={desabilitada} aria-pressed={ativa} onClick={() => !ativa && onAtivar(true)}
          className={botao(ativa, 'border-violet-600 bg-violet-50 text-violet-700')}><Microscope size={15}/> Análise Técnica</button>
      </div>
      {ativa && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 space-y-2 text-xs text-violet-900">
          <label className="flex items-center gap-2 text-sm font-semibold">
            Taxa de bancada R$
            <input inputMode="decimal" disabled={desabilitada} className="input-field w-24 py-1 text-sm bg-white" value={valor}
              onChange={e => onValor(e.target.value.replace(/[^\d,.]/g, ''))} onBlur={() => onValorPronto?.()}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}/>
          </label>
          <p>{t.quandoPaga} {t.quandoInclui}</p>
          <p className="font-semibold">Marque só se o cliente já foi avisado da taxa e concordou. O aviso sai no cupom, no orçamento e no link do cliente.</p>
        </div>
      )}
    </div>
  );
}

// Cartão na tela da OS: grava na hora, sem mexer no que ainda não foi salvo nos outros campos
export default function AnaliseTecnicaOS({ os, podeEditar, fechada, onMudou }) {
  const taxa = taxaDaOS(os);
  const [valor, setValor] = useState(paraCampo(taxa || TAXA_BANCADA_PADRAO));
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { setValor(paraCampo(taxa || TAXA_BANCADA_PADRAO)); }, [taxa]);
  if (os.retorno_de || (fechada && !taxa)) return null;   // garantia não tem taxa

  async function gravar(novo) {
    setOcupado(true);
    try {
      const { data } = await api.put(`/ordens/${os.id}/taxa-bancada`, { valor: novo });
      window.dispatchEvent(new Event('os-atualizada'));
      onMudou(data);
    } catch (e) {
      alert(e.response?.data?.erro || 'Não foi possível salvar.');
      setValor(paraCampo(taxa || TAXA_BANCADA_PADRAO));
    }
    setOcupado(false);
  }
  function ativar(sim) {
    if (sim && !confirm('O cliente já foi avisado da taxa de bancada e concordou?\n\nPelo Código de Defesa do Consumidor, ele precisa saber da taxa ANTES da análise.')) return;
    if (!sim && !confirm('Tirar a taxa de bancada desta OS? O orçamento passa a ser gratuito.')) return;
    gravar(sim ? TAXA_BANCADA_PADRAO : 0);
  }
  function valorPronto() {
    const n = lerNumeroBR(valor);
    if (!(n > 0)) { setValor(paraCampo(taxa)); return; }
    if (Math.abs(n - taxa) > 0.004) gravar(n);
  }
  return (
    <div className="card space-y-3">
      <h2 className="font-semibold text-slate-700">Orçamento e análise</h2>
      <EscolhaAnalise ativa={taxa > 0} valor={valor} onAtivar={ativar} onValor={setValor} onValorPronto={valorPronto}
        desabilitada={!podeEditar || fechada || ocupado}/>
      {taxa > 0 && os.taxa_bancada_em && (
        <p className="text-xs text-slate-500">Taxa de {fmt.moeda(taxa)} registrada em {fmt.dataHora(os.taxa_bancada_em)}{os.taxa_bancada_por ? ` por ${os.taxa_bancada_por}` : ''}.</p>
      )}
    </div>
  );
}
