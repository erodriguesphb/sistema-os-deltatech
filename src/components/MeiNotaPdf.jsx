// "Preencher com o PDF da nota": lê a nota, mostra o que vai mudar e grava tudo de uma vez
// (cadastro da empresa, cliente da OS, nota e Dados da Empresa). Regras em src/servidor/notaPdf.js.
import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { useEmpresa } from '../context/EmpresaContext';

const dataBR = s => (s || '').split('-').reverse().join('/');

function Lista({ titulo, itens }) {
  if (!itens.length) return null;
  return (
    <div>
      <p className="font-semibold text-slate-700">{titulo}</p>
      <ul className="text-slate-600 break-words">
        {itens.map(m => <li key={m.campo}>{m.rotulo}: <strong className="whitespace-pre-line">{m.para}</strong>{m.de && m.campo !== 'observacoes' ? <span className="text-slate-400"> (era {m.de})</span> : null}</li>)}
      </ul>
    </div>
  );
}

export default function MeiNotaPdf({ dados, onMudou }) {
  const { recarregar } = useEmpresa();
  const arquivo = useRef(null);
  const [nota, setNota] = useState(null);
  const [ordemId, setOrdemId] = useState('');
  const [todas, setTodas] = useState(false);
  const [plano, setPlano] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState('');

  function fechar() { setNota(null); setOrdemId(''); setTodas(false); setPlano(null); setErro(''); }

  async function escolher(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    fechar(); setFeito(''); setOcupado(true);
    try {
      const { lerNotaPdf } = await import('../utils/lerNotaPdf');
      const n = await lerNotaPdf(f);
      if (!n) setErro('Não consegui ler esta nota. Use o PDF da NFS-e nacional, ou preencha os campos abaixo.');
      else {
        setNota(n);
        // Já marca a OS quando só uma combina: a que tem esta nota, ou a única com o mesmo valor e sem nota
        const com = dados.ordens.filter(o => o.nf_numero === n.numero && (!o.nf_data || o.nf_data === n.emitida_em));
        const iguais = com.length ? com : dados.ordens.filter(o => !o.nf_empresa && Math.abs(o.valor - n.valor) < 0.01);
        if (iguais.length === 1) setOrdemId(String(iguais[0].id));
      }
    } catch { setErro('Não consegui abrir este arquivo. Confira se é o PDF da nota e se há internet.'); }
    setOcupado(false);
  }

  useEffect(() => {
    setPlano(null);
    if (!nota || !ordemId) return;
    let vale = true;
    setErro('');
    api.post('/mei/nota-pdf/previa', { nota, ordem_id: ordemId, todas })
      .then(r => vale && setPlano(r.data)).catch(e => vale && setErro(e.response?.data?.erro || 'Não foi possível conferir.'));
    return () => { vale = false; };
  }, [nota, ordemId, todas]);

  async function gravar() {
    setOcupado(true);
    try {
      const r = await api.post('/mei/nota-pdf', { nota, ordem_id: ordemId, todas });
      setFeito(`Pronto: ${r.data.os.numero} está em nome de ${r.data.cliente_final}, com a nota ${nota.numero}.`);
      fechar(); recarregar(); onMudou(dados.ano);
    } catch (e) { setErro(e.response?.data?.erro || 'Não foi possível gravar.'); }
    setOcupado(false);
  }

  return (
    <div className="space-y-3 text-sm">
      <input ref={arquivo} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="PDF da nota fiscal" onChange={escolher} />
      <button type="button" className="btn-primary" disabled={ocupado} onClick={() => arquivo.current?.click()}><FileUp size={15} /> {ocupado && !nota ? 'Lendo...' : 'Preencher com o PDF da nota'}</button>
      {feito && <p role="status" className="text-emerald-700 font-semibold">{feito}</p>}
      {erro && <p role="alert" className="text-red-600">{erro}</p>}
      {nota && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-3">
          <p className="text-slate-700"><strong>{nota.tomador.nome}</strong> · nota {nota.numero} de {dataBR(nota.emitida_em)} · {fmt.moeda(nota.valor)}</p>
          <div><label className="label" htmlFor="nota-os">Qual é a OS desta nota?</label>
            <select id="nota-os" className="input-field bg-white" value={ordemId} onChange={e => { setTodas(false); setOrdemId(e.target.value); }}>
              <option value="">Escolha</option>
              {[...dados.ordens].reverse().map(o => <option key={o.id} value={o.id}>{o.numero} · {o.cliente_nome || '—'} · {fmt.moeda(o.valor)}</option>)}
            </select></div>
          {plano && (
            <>
              {plano.avisos.map(a => <p key={a} className="text-amber-700 font-semibold">{a}</p>)}
              {plano.outras > 0 && (
                <label className="flex items-start gap-2 text-slate-700">
                  <input type="checkbox" className="mt-0.5" checked={todas} onChange={e => setTodas(e.target.checked)} />
                  <span>{plano.cliente_atual} é só o contato da empresa. Passar também {plano.outras === 1 ? 'a outra OS dele(a)' : `as outras ${plano.outras} OS dele(a)`}.</span>
                </label>
              )}
              <p className="text-slate-700">
                {!plano.troca ? `A OS já está em nome de ${plano.cliente_final}.`
                  : plano.modo === 'transformar' ? `O cadastro de ${plano.cliente_atual} vira o da empresa.`
                  : plano.modo === 'existente' ? `A empresa já está cadastrada. A OS passa para ${plano.cliente_final}.`
                  : `A empresa será cadastrada, e a OS passa para ela.`} A data do pagamento não muda.
              </p>
              <Lista titulo="Cadastro da empresa" itens={plano.mudancas} />
              <Lista titulo="Dados da sua loja que faltavam" itens={plano.empresa} />
            </>
          )}
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn-primary" disabled={!plano || ocupado} onClick={gravar}>Confirmar e gravar tudo</button>
            <button type="button" className="btn-secondary" onClick={fechar}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
