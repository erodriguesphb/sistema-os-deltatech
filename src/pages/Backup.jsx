import { useState, useEffect, useRef } from 'react';
import {
  DatabaseBackup, Download, Upload, Trash2, RefreshCw,
  CheckCircle, AlertTriangle, Clock, HardDrive, Shield,
  Info, RotateCcw, AlertCircle, FileCheck, Image, Archive,
  CalendarClock, Settings, ShieldCheck, ShieldX, Zap
} from 'lucide-react';
import api, { fmt } from '../utils/api';
import { useAuth } from '../context/AuthContext';

function fmtBytes(b) {
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function diasDesde(iso) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

function StatusBadge({ dias }) {
  if (dias === null) return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
      <AlertCircle size={11}/> Nunca realizado
    </span>
  );
  if (dias <= 7) return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
      <CheckCircle size={11}/> Em dia ({dias === 0 ? 'hoje' : `${dias}d atrás`})
    </span>
  );
  if (dias <= 30) return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
      <Clock size={11}/> {dias} dias atrás
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
      <AlertTriangle size={11}/> {dias} dias sem backup!
    </span>
  );
}

function TipoBadge({ tipo }) {
  const map = {
    download:   'bg-blue-100 text-blue-700',
    local:      'bg-violet-100 text-violet-700',
    automatico: 'bg-emerald-100 text-emerald-700',
  };
  const labels = { download: 'Download', local: 'Local', automatico: '🤖 Automático' };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${map[tipo] || 'bg-slate-100 text-slate-600'}`}>
      {labels[tipo] || tipo}
    </span>
  );
}

function IntegridadeBadge({ integridade }) {
  if (!integridade) return null;
  if (integridade.ok) return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
      <ShieldCheck size={12}/> Integridade OK · {integridade.fotos_count} fotos · {fmtBytes(integridade.tamanho)}
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded-full">
      <ShieldX size={12}/> Falhou: {integridade.erro}
    </span>
  );
}

const DIAS_SEMANA = [
  { value: 'domingo',  label: 'Domingo'  },
  { value: 'segunda',  label: 'Segunda'  },
  { value: 'terca',    label: 'Terça'    },
  { value: 'quarta',   label: 'Quarta'   },
  { value: 'quinta',   label: 'Quinta'   },
  { value: 'sexta',    label: 'Sexta'    },
  { value: 'sabado',   label: 'Sábado'   },
];

export default function Backup() {
  const [status, setStatus]           = useState(null);
  const [carregando, setCarregando]   = useState(true);
  const [criando, setCriando]         = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [msg, setMsg]                 = useState(null);
  const [ultimaIntegridade, setUltimaIntegridade] = useState(null);
  const [verificando, setVerificando] = useState(null); // nome do arquivo sendo verificado

  // Config do backup automático
  const [cfg, setCfg] = useState({
    intervalo: 'semanal', hora: '02:00', diaSemana: 'domingo', manter: 10,
  });

  const fileRef = useRef();
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';

  const hoje             = new Date();
  const ultimoDia        = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  const diasRestantesMes = ultimoDia - hoje.getDate();
  const dias             = status ? diasDesde(status.ultimo_backup) : null;
  // Nos últimos 3 dias do mês o aviso só aparece se ainda não houve backup nesse período
  const ultimoBk         = status?.ultimo_backup ? new Date(status.ultimo_backup) : null;
  const backupFimDoMes   = !!ultimoBk
    && ultimoBk.getFullYear() === hoje.getFullYear()
    && ultimoBk.getMonth() === hoje.getMonth()
    && ultimoBk.getDate() >= ultimoDia - 3;
  const alertaMensal     = dias === null || dias >= 28 || (diasRestantesMes <= 3 && !backupFimDoMes);

  function mostrarMsg(tipo, texto, duracao = 6000) {
    setMsg({ tipo, texto });
    if (duracao) setTimeout(() => setMsg(null), duracao);
  }

  async function carregarStatus() {
    setCarregando(true);
    try {
      const r = await api.get('/backup/status');
      setStatus(r.data);
      if (r.data.config) setCfg(r.data.config);
    } catch {
      mostrarMsg('erro', 'Não foi possível carregar as informações de backup.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => { carregarStatus(); }, []);

  async function salvarConfig() {
    setSalvandoConfig(true);
    try {
      const r = await api.post('/backup/config', cfg);
      setStatus(s => ({ ...s, config: r.data.config, proxima_execucao: r.data.proxima_execucao }));
      mostrarMsg('ok', cfg.intervalo === 'desativado'
        ? 'Backup automático desativado.'
        : `Backup automático salvo! Próximo: ${r.data.proxima_execucao ? new Date(r.data.proxima_execucao).toLocaleString('pt-BR') : '—'}`
      );
    } catch {
      mostrarMsg('erro', 'Erro ao salvar configuração.');
    } finally {
      setSalvandoConfig(false);
    }
  }

  async function criarBackupLocal() {
    setCriando(true);
    setUltimaIntegridade(null);
    try {
      const r = await api.post('/backup/criar');
      setUltimaIntegridade(r.data.integridade);
      const limpos = r.data.excluidos_antigos > 0 ? ` · ${r.data.excluidos_antigos} antigo(s) removido(s)` : '';
      mostrarMsg('ok', `Backup criado: ${r.data.arquivo} (${fmtBytes(r.data.tamanho)})${limpos}`);
      await carregarStatus();
    } catch (err) {
      mostrarMsg('erro', err.response?.data?.erro || 'Erro ao criar backup local.');
    } finally {
      setCriando(false);
    }
  }

  async function baixarBackup() {
    try {
      setUltimaIntegridade(null);
      mostrarMsg('aviso', 'Gerando backup completo (banco + fotos)... aguarde.', 0);
      const r   = await api.get('/backup/download', { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([r.data], { type: 'application/zip' }));
      const a   = document.createElement('a');
      a.href    = url;
      a.download = `deltatech-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(null);
      mostrarMsg('ok', 'Download iniciado! O backup foi verificado e está íntegro. Salve em local seguro.');
      await carregarStatus();
    } catch (err) {
      setMsg(null);
      mostrarMsg('erro', err.response?.data?.erro || 'Erro ao gerar o download do backup.');
    }
  }

  async function baixarLocal(nome) {
    try {
      const r   = await api.get(`/backup/download-local/${nome}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([r.data], { type: 'application/zip' }));
      const a   = document.createElement('a');
      a.href    = url;
      a.download = nome;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      mostrarMsg('erro', 'Erro ao baixar o arquivo.');
    }
  }

  async function verificarArquivo(nome) {
    setVerificando(nome);
    try {
      const r = await api.get(`/backup/verificar/${nome}`);
      const v = r.data;
      mostrarMsg(
        v.ok ? 'ok' : 'erro',
        v.ok
          ? `✅ ${nome}: íntegro · banco válido · ${v.fotos_count} fotos · ${v.avatares_count} avatares · ${v.notas_fiscais_count || 0} notas fiscais · ${fmtBytes(v.tamanho)}`
          : `❌ ${nome}: ${v.erro}`
      );
    } catch {
      mostrarMsg('erro', 'Erro ao verificar o arquivo.');
    } finally {
      setVerificando(null);
    }
  }

  async function limparHistorico() {
    if (!confirm('Limpar todo o histórico de backups?\nOs arquivos de backup salvos NÃO serão apagados.')) return;
    try {
      await api.delete('/backup/historico');
      mostrarMsg('ok', 'Histórico de backups limpo.');
      await carregarStatus();
    } catch (err) {
      mostrarMsg('erro', err.response?.data?.erro || 'Erro ao limpar o histórico.');
    }
  }

  async function limparHistoricoEArquivos() {
    const qtd = status?.backups_locais?.length || 0;
    const resp = prompt(
      `ATENÇÃO: isto limpa o histórico E APAGA ${qtd} arquivo(s) de backup salvos neste computador.\n` +
      'Esta ação não pode ser desfeita. Se não tiver uma cópia em outro lugar, você ficará sem backup.\n\n' +
      'Para confirmar, digite APAGAR:'
    );
    if (resp === null) return;
    if (resp.trim().toUpperCase() !== 'APAGAR') { mostrarMsg('erro', 'Confirmação incorreta. Nada foi apagado.'); return; }
    try {
      const { data } = await api.delete('/backup/historico?apagar_arquivos=1');
      mostrarMsg('ok', `Histórico limpo e ${data.arquivos_apagados} arquivo(s) de backup apagado(s).`);
      await carregarStatus();
    } catch (err) {
      mostrarMsg('erro', err.response?.data?.erro || 'Erro ao apagar os backups.');
    }
  }

  async function excluirLocal(nome) {
    if (!confirm(`Excluir o backup "${nome}"?\nEsta ação não pode ser desfeita.`)) return;
    try {
      await api.delete(`/backup/local/${nome}`);
      mostrarMsg('ok', 'Backup excluído.');
      await carregarStatus();
    } catch {
      mostrarMsg('erro', 'Erro ao excluir o backup.');
    }
  }

  async function restaurarBackup(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    fileRef.current.value = '';
    if (!arquivo.name.endsWith('.zip')) {
      mostrarMsg('erro', 'Selecione um arquivo .zip gerado pelo sistema DELTATECH PHB.');
      return;
    }
    const confirmar = confirm(
      `⚠️ ATENÇÃO — Restaurar Backup Completo\n\n` +
      `Arquivo: ${arquivo.name}\n` +
      `Tamanho: ${fmtBytes(arquivo.size)}\n\n` +
      `Serão restaurados:\n` +
      `  ✔ Banco de dados (clientes, OS, peças, serviços...)\n` +
      `  ✔ Fotos das ordens de serviço\n` +
      `  ✔ Avatares dos usuários\n\n` +
      `Os dados atuais serão SUBSTITUÍDOS.\n` +
      `Um backup automático do banco atual é criado antes.\n\n` +
      `Deseja continuar?`
    );
    if (!confirmar) return;
    setRestaurando(true);
    mostrarMsg('aviso', 'Enviando e restaurando arquivos... não feche o sistema.', 0);
    try {
      const form = new FormData();
      form.append('arquivo', arquivo);
      const r = await api.post('/backup/restaurar', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      });
      setMsg(null);
      mostrarMsg('aviso', `✅ ${r.data.msg}`, 0);
    } catch (err) {
      setMsg(null);
      mostrarMsg('erro', err.response?.data?.erro || 'Erro ao restaurar o backup.');
    } finally {
      setRestaurando(false);
    }
  }

  if (carregando) return (
    <div className="flex items-center justify-center py-20">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-700"/>
    </div>
  );

  const proximaExecucao = status?.proxima_execucao;

  return (
    <div className="space-y-5 max-w-4xl">

      {/* Cabeçalho */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <DatabaseBackup size={22}/> Backup e Restauração
        </h1>
        <button onClick={carregarStatus} className="btn-secondary">
          <RefreshCw size={14}/> Atualizar
        </button>
      </div>

      {/* Alerta mensal */}
      {alertaMensal && (
        <div className={`rounded-xl border px-5 py-4 flex items-start gap-4 ${dias === null || dias >= 30 ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
          <AlertTriangle size={22} className={`flex-shrink-0 mt-0.5 ${dias === null || dias >= 30 ? 'text-red-500' : 'text-amber-500'}`}/>
          <div className="flex-1">
            <p className={`font-semibold text-sm ${dias === null || dias >= 30 ? 'text-red-700' : 'text-amber-700'}`}>
              {dias === null ? '⚠️ Nenhum backup foi realizado ainda!'
                : dias >= 30 ? `⚠️ Último backup há ${dias} dias — faça um agora!`
                : `📅 Últimos dias do mês — hora do backup mensal!`}
            </p>
            <p className="text-xs mt-1 text-slate-500">O backup salva tudo: clientes, OS, peças, serviços, usuários e fotos.</p>
          </div>
          <button onClick={baixarBackup} className="btn-primary flex-shrink-0"><Download size={14}/> Fazer backup agora</button>
        </div>
      )}

      {/* Feedback */}
      {msg && (
        <div className={`rounded-xl px-5 py-4 flex items-start gap-3 border ${
          msg.tipo === 'ok'    ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
          msg.tipo === 'aviso' ? 'bg-amber-50 border-amber-200 text-amber-800' :
                                 'bg-red-50 border-red-200 text-red-800'
        }`}>
          {msg.tipo === 'ok' ? <CheckCircle size={18} className="flex-shrink-0 mt-0.5"/> :
           msg.tipo === 'aviso' ? <Info size={18} className="flex-shrink-0 mt-0.5"/> :
           <AlertCircle size={18} className="flex-shrink-0 mt-0.5"/>}
          <p className="text-sm font-medium flex-1">{msg.texto}</p>
          <button onClick={() => setMsg(null)} className="text-xs underline opacity-60 hover:opacity-100 flex-shrink-0">fechar</button>
        </div>
      )}

      {/* Cards de status */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-blue-600 flex-shrink-0"><Shield size={16} className="text-white"/></div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium">Último Backup</p>
            <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{status?.ultimo_backup ? fmt.dataHora(status.ultimo_backup) : 'Nunca'}</p>
            <div className="mt-1.5"><StatusBadge dias={dias}/></div>
          </div>
        </div>
        <div className="card flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-slate-600 flex-shrink-0"><HardDrive size={16} className="text-white"/></div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Banco de Dados</p>
            <p className="text-lg font-bold text-slate-800">{fmtBytes(status?.tamanho_banco)}</p>
            <p className="text-xs text-slate-400 mt-0.5">Clientes, OS, peças</p>
          </div>
        </div>
        <div className="card flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-violet-600 flex-shrink-0"><Image size={16} className="text-white"/></div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Fotos & Avatares</p>
            <p className="text-lg font-bold text-slate-800">{(status?.fotos_count || 0) + (status?.avatar_count || 0)}</p>
            <p className="text-xs text-slate-400 mt-0.5">{fmtBytes(status?.fotos_tamanho)}</p>
          </div>
        </div>
        <div className="card flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-600 flex-shrink-0"><CalendarClock size={16} className="text-white"/></div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 font-medium">Próximo Automático</p>
            {cfg.intervalo === 'desativado'
              ? <p className="text-xs font-bold text-slate-400 mt-0.5">Desativado</p>
              : proximaExecucao
                ? <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{new Date(proximaExecucao).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })}</p>
                : <p className="text-xs text-slate-400 mt-0.5">—</p>
            }
            <p className="text-xs text-slate-400 mt-0.5 capitalize">{cfg.intervalo !== 'desativado' ? cfg.intervalo : ''}</p>
          </div>
        </div>
      </div>

      {/* Configuração do Backup Automático */}
      <div className="card space-y-4">
        <h2 className="font-bold text-slate-800 flex items-center gap-2 text-base">
          <Settings size={18} className="text-emerald-600"/> Backup Automático
          {cfg.intervalo !== 'desativado' && (
            <span className="ml-auto text-xs bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full font-semibold flex items-center gap-1">
              <Zap size={11}/> Ativo
            </span>
          )}
          {cfg.intervalo === 'desativado' && (
            <span className="ml-auto text-xs bg-slate-100 text-slate-500 px-2.5 py-1 rounded-full font-semibold">Desativado</span>
          )}
        </h2>
        <p className="text-xs text-slate-500 -mt-2">Roda em segundo plano automaticamente — sem precisar lembrar. Inclui verificação de integridade e limpeza de arquivos antigos.</p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="label">Frequência</label>
            <select className="input-field" value={cfg.intervalo} onChange={e => setCfg(c => ({ ...c, intervalo: e.target.value }))}>
              <option value="diario">Diário</option>
              <option value="semanal">Semanal</option>
              <option value="mensal">Mensal (dia 1)</option>
              <option value="desativado">Desativado</option>
            </select>
          </div>
          <div>
            <label className="label">Horário</label>
            <input type="time" className="input-field" value={cfg.hora}
              onChange={e => setCfg(c => ({ ...c, hora: e.target.value }))}
              disabled={cfg.intervalo === 'desativado'}/>
          </div>
          {cfg.intervalo === 'semanal' && (
            <div>
              <label className="label">Dia da semana</label>
              <select className="input-field" value={cfg.diaSemana} onChange={e => setCfg(c => ({ ...c, diaSemana: e.target.value }))}>
                {DIAS_SEMANA.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Manter últimos</label>
            <select className="input-field" value={cfg.manter} onChange={e => setCfg(c => ({ ...c, manter: Number(e.target.value) }))}
              disabled={cfg.intervalo === 'desativado'}>
              {[3, 5, 10, 15, 20, 30].map(n => <option key={n} value={n}>{n} backups</option>)}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-3 pt-1 border-t">
          <p className="text-xs text-slate-400">
            {cfg.intervalo !== 'desativado' && proximaExecucao
              ? `Próximo backup: ${new Date(proximaExecucao).toLocaleString('pt-BR')} · Mantém os ${cfg.manter} mais recentes`
              : cfg.intervalo !== 'desativado' ? `Mantém os ${cfg.manter} backups mais recentes` : 'Backup automático desativado'}
          </p>
          <button onClick={salvarConfig} disabled={salvandoConfig} className="btn-primary">
            {salvandoConfig ? <><RefreshCw size={14} className="animate-spin"/> Salvando...</> : <><CheckCircle size={14}/> Salvar configuração</>}
          </button>
        </div>
      </div>

      {/* Ações manuais */}
      <div className="grid sm:grid-cols-2 gap-4">

        {/* Fazer backup */}
        <div className="card space-y-4">
          <div>
            <h2 className="font-bold text-slate-800 flex items-center gap-2 text-base">
              <Download size={18} className="text-blue-600"/> Backup Manual
            </h2>
            <p className="text-xs text-slate-500 mt-1">Gera um <strong>.zip</strong> com banco + fotos + avatares. Verificação de integridade automática.</p>
          </div>
          {ultimaIntegridade && <div><IntegridadeBadge integridade={ultimaIntegridade}/></div>}
          <div className="space-y-2">
            <button onClick={baixarBackup} className="w-full btn-primary justify-center py-3">
              <Download size={16}/> Download Backup Completo (.zip)
            </button>
            <p className="text-xs text-slate-400 text-center">Salve em HD externo, pendrive ou nuvem</p>
          </div>
          <div className="border-t pt-3 space-y-2">
            <button onClick={criarBackupLocal} disabled={criando} className="w-full btn-secondary justify-center py-2.5">
              {criando ? <><RefreshCw size={14} className="animate-spin"/> Criando e verificando...</> : <><HardDrive size={14}/> Salvar backup local</>}
            </button>
            <p className="text-xs text-slate-400 text-center">Salva em <code className="bg-slate-100 px-1 rounded">data/backups/</code> do sistema</p>
          </div>
        </div>

        {/* Restaurar */}
        <div className="card space-y-4">
          <div>
            <h2 className="font-bold text-slate-800 flex items-center gap-2 text-base">
              <RotateCcw size={18} className="text-amber-600"/> Restaurar Backup
            </h2>
            <p className="text-xs text-slate-500 mt-1">Importa um <strong>.zip</strong> e restaura banco, fotos e avatares.</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-800 space-y-1">
            <p className="font-semibold flex items-center gap-1.5"><AlertTriangle size={12}/> Importante</p>
            <ul className="space-y-0.5 pl-4 list-disc">
              <li>Dados atuais serão <strong>substituídos</strong></li>
              <li>Fotos atuais são substituídas pelas do backup</li>
              <li>Backup automático do banco é criado antes</li>
              <li>Após enviar, <strong>reinicie o sistema</strong></li>
            </ul>
          </div>
          <div>
            <input type="file" accept=".zip" ref={fileRef} onChange={restaurarBackup} className="hidden"/>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={restaurando}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-medium text-sm border-2 border-dashed border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100 transition-colors disabled:opacity-60"
            >
              {restaurando ? <><RefreshCw size={16} className="animate-spin"/> Restaurando...</> : <><Upload size={16}/> Selecionar arquivo .zip</>}
            </button>
          </div>
        </div>
      </div>

      {/* Histórico */}
      {status?.historico?.length > 0 && (
        <div className="card p-0 overflow-hidden">
          <div className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between">
            <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2"><Clock size={15}/> Histórico de Backups</h3>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">{status.historico.length} registros</span>
              {isAdmin && (
                <button onClick={limparHistorico} className="inline-flex items-center gap-1 text-xs font-medium text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded transition-colors">
                  <Trash2 size={12}/> Limpar histórico
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-5 py-2.5 text-xs font-semibold text-slate-500">Data / Hora</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Arquivo</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Tipo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {status.historico.map((h, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 text-slate-700 text-xs font-medium">{fmt.dataHora(h.data)}</td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs font-mono truncate max-w-xs">{h.arquivo}</td>
                    <td className="px-4 py-2.5"><TipoBadge tipo={h.tipo}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Backups locais */}
      {status?.backups_locais?.length > 0 && (
        <div className="card p-0 overflow-hidden">
          <div className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between">
            <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2"><Archive size={15}/> Backups Salvos Localmente</h3>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">{status.backups_locais.length} arquivo(s) · pasta data/backups/</span>
              {isAdmin && (
                <button onClick={limparHistoricoEArquivos} className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 px-2 py-1 rounded transition-colors">
                  <Trash2 size={12}/> Limpar e apagar todos
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-5 py-2.5 text-xs font-semibold text-slate-500">Arquivo</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Data</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Tamanho</th>
                  <th className="px-4 py-2.5 text-xs font-semibold text-slate-500 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {status.backups_locais.map((b, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-mono text-xs text-slate-700 truncate max-w-xs">{b.nome}</td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs hidden sm:table-cell">{fmt.dataHora(b.data)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-500 text-xs hidden md:table-cell">{fmtBytes(b.tamanho)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button onClick={() => verificarArquivo(b.nome)} disabled={verificando === b.nome}
                          className="text-emerald-600 hover:text-emerald-800 p-1.5 rounded hover:bg-emerald-50" title="Verificar integridade">
                          {verificando === b.nome ? <RefreshCw size={13} className="animate-spin"/> : <ShieldCheck size={13}/>}
                        </button>
                        <button onClick={() => baixarLocal(b.nome)}
                          className="text-blue-600 hover:text-blue-800 p-1.5 rounded hover:bg-blue-50" title="Download">
                          <Download size={13}/>
                        </button>
                        <button onClick={() => excluirLocal(b.nome)}
                          className="text-red-500 hover:text-red-700 p-1.5 rounded hover:bg-red-50" title="Excluir">
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Boas práticas */}
      <div className="card bg-slate-50 border-slate-200">
        <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2 mb-3"><Info size={15}/> Boas Práticas</h3>
        <ul className="text-xs text-slate-500 space-y-1.5">
          <li className="flex items-start gap-2"><CheckCircle size={12} className="text-emerald-500 flex-shrink-0 mt-0.5"/> Use o backup <strong>automático semanal</strong> para proteção constante sem esforço.</li>
          <li className="flex items-start gap-2"><CheckCircle size={12} className="text-emerald-500 flex-shrink-0 mt-0.5"/> Faça também o <strong>download mensal</strong> e salve em HD externo, pendrive ou Google Drive/OneDrive.</li>
          <li className="flex items-start gap-2"><CheckCircle size={12} className="text-emerald-500 flex-shrink-0 mt-0.5"/> Antes de instalar em outra máquina, faça um backup e restaure na nova.</li>
          <li className="flex items-start gap-2"><CheckCircle size={12} className="text-emerald-500 flex-shrink-0 mt-0.5"/> Use o botão <strong>🛡 verificar</strong> nos backups locais para confirmar que estão íntegros antes de precisar deles.</li>
          <li className="flex items-start gap-2"><CheckCircle size={12} className="text-emerald-500 flex-shrink-0 mt-0.5"/> Para restaurar: selecione o <code className="bg-white border rounded px-1">.zip</code>, confirme e <strong>reinicie o sistema</strong>.</li>
        </ul>
      </div>

    </div>
  );
}
