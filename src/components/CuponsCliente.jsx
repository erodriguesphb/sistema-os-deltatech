import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TicketPercent, Gift, MessageCircle, Copy, Check, Users, X } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { usePermissoes } from '../context/PermissoesContext';
import { SITUACAO, ORIGEM, enviarWhatsApp, copiarTexto } from '../utils/cupons';

const dataBR = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const erroDe = (e, padrao) => e?.response?.data?.erro || padrao;

// Cartão de cupons na ficha do cliente: cupons pessoais, código de indicação e histórico
export default function CuponsCliente({ clienteId }) {
  const { pode } = usePermissoes();
  const [dados, setDados] = useState(null);
  const [gerarAberto, setGerarAberto] = useState(false);
  const [form, setForm] = useState({ origem: 'pessoal', tipo: 'percentual', valor: 10, validade_dias: 30 });
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(null);

  function carregar() { api.get(`/cupons/cliente/${clienteId}`).then(r => setDados(r.data)).catch(() => setDados(null)); }
  useEffect(carregar, [clienteId]);

  function abrirGerar() {
    // Valores padrão vêm das automações (se o usuário puder ler); senão fica 10% / 30 dias
    api.get('/cupons/config').then(r => {
      const p = r.data.pessoal;
      setForm({ origem: 'pessoal', tipo: p.tipo, valor: p.valor, validade_dias: p.validade_dias });
    }).catch(() => {});
    setGerarAberto(true);
  }

  async function gerar(e) {
    e.preventDefault();
    setOcupado(true);
    try {
      const { data } = await api.post(`/cupons/cliente/${clienteId}/gerar`, form);
      setGerarAberto(false);
      enviarWhatsApp(data.telefone, data.mensagem);
      carregar();
    } catch (err) { alert(erroDe(err, 'Erro ao gerar o cupom.')); }
    finally { setOcupado(false); }
  }

  async function indicacao() {
    setOcupado(true);
    try {
      const { data } = await api.post(`/cupons/cliente/${clienteId}/indicacao`);
      enviarWhatsApp(data.telefone, data.mensagem);
      carregar();
    } catch (err) { alert(erroDe(err, 'Erro ao gerar o código de indicação.')); }
    finally { setOcupado(false); }
  }

  async function reenviar(c) {
    try {
      const { data } = await api.get(`/cupons/${c.id}/mensagem`);
      enviarWhatsApp(data.telefone, data.mensagem);
    } catch (err) { alert(erroDe(err, 'Erro ao montar a mensagem.')); }
  }

  async function copiar(cod) {
    await copiarTexto(cod);
    setCopiado(cod); setTimeout(() => setCopiado(null), 1500);
  }

  if (!dados) return null;
  const podeCriar = pode('cupons', 'criar');
  const validos = dados.cupons.filter(c => c.situacao === 'ativo' || c.situacao === 'agendado');
  const outros = dados.cupons.filter(c => !validos.includes(c));

  const Codigo = ({ cod }) => (
    <button onClick={() => copiar(cod)} title="Copiar" className="font-mono font-bold text-blue-800 bg-blue-50 border border-dashed border-blue-300 rounded px-1.5 py-0.5 text-sm inline-flex items-center gap-1">
      {cod}{copiado === cod ? <Check size={12} className="text-emerald-600" /> : <Copy size={11} className="opacity-50" />}
    </button>
  );

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-700 flex items-center gap-2"><TicketPercent size={16} />Cupons</h2>
        {podeCriar && <button onClick={abrirGerar} className="btn-primary text-xs py-1.5"><Gift size={14} />Gerar cupom</button>}
      </div>

      {gerarAberto && (
        <form onSubmit={gerar} className="p-3 rounded-lg bg-slate-50 border space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-700">Novo cupom pessoal</p>
            <button type="button" onClick={() => setGerarAberto(false)} className="text-slate-400"><X size={16} /></button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select className="input-field" value={form.tipo} onChange={e => setForm(f => ({ ...f, tipo: e.target.value }))}>
              <option value="percentual">%</option><option value="fixo">R$</option>
            </select>
            <input type="number" min="0" step="0.01" className="input-field" value={form.valor} onChange={e => setForm(f => ({ ...f, valor: e.target.value }))} title="Desconto" />
            <input type="number" min="1" className="input-field" value={form.validade_dias} onChange={e => setForm(f => ({ ...f, validade_dias: e.target.value }))} title="Validade (dias)" />
          </div>
          <p className="text-[11px] text-slate-400">Desconto · validade em dias. Vale 1 uso, só para este cliente.</p>
          <button disabled={ocupado} className="btn-primary w-full justify-center"><MessageCircle size={15} />{ocupado ? 'Gerando...' : 'Gerar e enviar no WhatsApp'}</button>
        </form>
      )}

      {/* Indicação */}
      {(dados.indicacao || dados.indicacao_ativa) && (
        <div className="p-3 rounded-lg bg-violet-50 border border-violet-200">
          <p className="text-xs font-semibold text-violet-800 uppercase tracking-wide mb-1 flex items-center gap-1"><Users size={13} />Indicação</p>
          {dados.indicacao ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <Codigo cod={dados.indicacao.codigo} />
                {podeCriar && dados.indicacao_ativa && (
                  <button onClick={indicacao} disabled={ocupado} className="text-xs text-green-700 hover:underline flex items-center gap-1"><MessageCircle size={13} />Enviar convite</button>
                )}
              </div>
              <p className="text-xs text-violet-700 mt-1">
                {dados.indicacoes.length === 0 ? 'Ninguém usou ainda.' : `${dados.indicacoes.length} indicação(ões):`}
              </p>
              {dados.indicacoes.map((i, k) => (
                <p key={k} className="text-xs text-slate-600">• {i.nome} — {i.numero} {i.recompensa_cupom_id ? '🎁 recompensa gerada' : ''}</p>
              ))}
              {!dados.indicacao_ativa && <p className="text-[11px] text-slate-500 mt-1">Programa de indicação desligado.</p>}
            </>
          ) : podeCriar ? (
            <button onClick={indicacao} disabled={ocupado} className="text-sm text-violet-700 hover:underline">Criar código de indicação e enviar</button>
          ) : <p className="text-xs text-slate-500">Sem código de indicação.</p>}
        </div>
      )}

      {/* Cupons válidos */}
      {validos.length > 0 ? (
        <div className="space-y-2">
          {validos.map(c => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <Codigo cod={c.codigo} />
                <p className="text-xs text-slate-500 mt-0.5">{c.texto_desconto} · {ORIGEM[c.origem]}{c.data_fim ? ` · até ${dataBR(c.data_fim)}` : ''}</p>
              </div>
              {(podeCriar || pode('cupons', 'visualizar')) && (
                <button onClick={() => reenviar(c)} title="Enviar pelo WhatsApp" className="p-1.5 rounded hover:bg-green-50 text-green-600 shrink-0"><MessageCircle size={15} /></button>
              )}
            </div>
          ))}
        </div>
      ) : <p className="text-sm text-slate-400">Nenhum cupom válido.</p>}

      {outros.length > 0 && (
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer">Cupons usados ou vencidos ({outros.length})</summary>
          <div className="mt-1 space-y-0.5">
            {outros.map(c => (
              <p key={c.id}><span className="font-mono">{c.codigo}</span> · {c.texto_desconto} · <span className={`px-1 rounded ${SITUACAO[c.situacao]?.cls}`}>{SITUACAO[c.situacao]?.label}</span></p>
            ))}
          </div>
        </details>
      )}

      {dados.usados.length > 0 && (
        <div className="border-t pt-3">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Descontos que já recebeu</p>
          {dados.usados.map((u, k) => (
            <Link key={k} to={`/ordens/${u.ordem_id}`} className="flex justify-between text-xs text-slate-600 hover:text-blue-700 py-0.5">
              <span><span className="font-mono">{u.codigo}</span> · {u.numero}</span>
              <span className="text-rose-600">− {fmt.moeda(u.valor_desconto)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
