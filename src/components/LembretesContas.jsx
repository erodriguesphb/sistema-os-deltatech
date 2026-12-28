import { useEffect, useState } from 'react';
import { X, CalendarClock, AlertTriangle, Check } from 'lucide-react';
import api, { fmt } from '../utils/api';

// Visível só para admin e para o Eduardo Rodrigues (o backend faz a mesma checagem)
const EMAILS_LIBERADOS = []; // Lembretes de contas: só o Administrador
export function podeVerLembretesContas(usuario) {
  return usuario?.perfil === 'admin' || EMAILS_LIBERADOS.includes(String(usuario?.email || '').toLowerCase());
}

const dataBR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function textoPrazo(dias) {
  if (dias < 0)  return `atrasado há ${Math.abs(dias)} dia(s)`;
  if (dias === 0) return 'vence HOJE';
  if (dias === 1) return 'vence amanhã';
  return `vence em ${dias} dias`;
}

/* ─── Painel de configuração (abre pelo menu lateral) ────────────────────── */
export function PainelLembretesContas({ aberto, onFechar, onAtualizado }) {
  const [contas, setContas] = useState([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    api.get('/lembretes-contas').then(r => setContas(r.data.contas)).catch(() => {});
  }, [aberto]);

  function upd(chave, campo, valor) {
    setContas(cs => cs.map(c => c.chave === chave ? { ...c, [campo]: valor } : c));
  }

  async function salvar() {
    setSalvando(true);
    try {
      const { data } = await api.put('/lembretes-contas', { contas });
      onAtualizado?.(data);
      onFechar();
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao salvar lembretes.');
    } finally {
      setSalvando(false);
    }
  }

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onFechar}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><CalendarClock size={18}/> Lembretes de Contas</h2>
          <button onClick={onFechar} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-500">
            Com o lembrete ativado, um alerta aparece na tela 7 dias antes do vencimento, todo mês.
          </p>
          {contas.map(c => (
            <div key={c.chave} className={`rounded-xl border p-4 space-y-3 ${c.ativo ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">{c.nome}</span>
                <label className="flex items-center gap-2 cursor-pointer select-none text-sm">
                  <span className={c.ativo ? 'text-blue-700 font-medium' : 'text-slate-400'}>{c.ativo ? 'Ativado' : 'Desativado'}</span>
                  <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={!!c.ativo}
                    onChange={e => upd(c.chave, 'ativo', e.target.checked)}/>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Dia do vencimento</label>
                  <select className="input-field" value={c.dia} disabled={!c.ativo}
                    onChange={e => upd(c.chave, 'dia', Number(e.target.value))}>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={d}>Dia {d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Valor por mês</label>
                  <input type="number" step="any" min="0" className="input-field" value={c.valor || ''}
                    onChange={e => upd(c.chave, 'valor', e.target.value)} placeholder="0,00"/>
                </div>
              </div>
              <p className="text-xs text-slate-500">O valor é descontado nos Relatórios mesmo com o lembrete desativado.</p>
              {c.ativo && c.proxima && (
                <p className="text-xs text-slate-500">
                  Próximo vencimento: <strong>{dataBR(c.proxima.vencimento)}</strong> ({textoPrazo(c.proxima.dias)})
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="px-6 pb-5 flex justify-end gap-3">
          <button onClick={onFechar} className="btn-secondary">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="btn-primary">{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}

/* ─── Faixa de alerta no topo do conteúdo ────────────────────────────────── */
export function AlertasContas({ alertas, onAtualizado }) {
  const [marcando, setMarcando] = useState(null);

  async function marcarPago(chave, nome) {
    if (!confirm(`Confirmar que a conta de ${nome} deste mês já foi paga?`)) return;
    setMarcando(chave);
    try {
      const { data } = await api.post(`/lembretes-contas/${chave}/pago`);
      onAtualizado?.(data);
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao marcar como pago.');
    } finally {
      setMarcando(null);
    }
  }

  if (!alertas?.length) return null;

  return (
    <div className="space-y-2 mb-4">
      {alertas.map(a => {
        const critico = a.dias <= 0;
        return (
          <div key={a.chave}
            className={`flex items-center gap-3 flex-wrap rounded-xl border px-4 py-3 ${critico ? 'bg-red-50 border-red-300 text-red-700' : 'bg-amber-50 border-amber-300 text-amber-800'}`}>
            <AlertTriangle size={18} className="flex-shrink-0"/>
            <p className="flex-1 min-w-0 text-sm">
              <strong>{a.nome}</strong> {textoPrazo(a.dias)} (dia {dataBR(a.vencimento)})
              {a.valor > 0 && <> · {fmt.moeda(a.valor)}</>}
            </p>
            <button onClick={() => marcarPago(a.chave, a.nome)} disabled={marcando === a.chave}
              className={`inline-flex items-center gap-1.5 text-xs font-medium text-white px-3 py-1.5 rounded-lg ${critico ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
              <Check size={13}/> {marcando === a.chave ? 'Salvando...' : 'Já paguei'}
            </button>
          </div>
        );
      })}
    </div>
  );
}
