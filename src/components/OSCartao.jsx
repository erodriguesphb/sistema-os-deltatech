// Cartão de OS da visão em blocos (Painel): branco e compacto, com a cor do status só nos detalhes
// (ponto na foto, etiqueta, ícone do aparelho e barra de etapas) e um aviso de prazo que muda sozinho.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Laptop, Smartphone, Tablet, Printer, Monitor, Gamepad2, Tv, Watch, Headphones, Camera, Speaker, Cpu, Wrench } from 'lucide-react';
import { STATUS_LABELS, fmt, urlUpload } from '../utils/api';
import { dataLocal } from '../utils/mesLoja';
import GarantiaBadge from './GarantiaBadge';

// Cor de cada status (mesmos tons das etiquetas de "OS por Status")
const COR = {
  orcamento:            { ponto: 'bg-cyan-500',   suave: 'bg-cyan-100 text-cyan-800',     icone: 'bg-cyan-100 text-cyan-700',     barra: 'bg-cyan-500' },
  aberto:               { ponto: 'bg-blue-500',   suave: 'bg-blue-100 text-blue-800',     icone: 'bg-blue-100 text-blue-700',     barra: 'bg-blue-500' },
  em_andamento:         { ponto: 'bg-amber-500',  suave: 'bg-amber-100 text-amber-800',   icone: 'bg-amber-100 text-amber-700',   barra: 'bg-amber-500' },
  aguardando_peca:      { ponto: 'bg-orange-500', suave: 'bg-orange-100 text-orange-800', icone: 'bg-orange-100 text-orange-700', barra: 'bg-orange-500' },
  aguardando_cliente:   { ponto: 'bg-purple-500', suave: 'bg-purple-100 text-purple-800', icone: 'bg-purple-100 text-purple-700', barra: 'bg-purple-500' },
  finalizado:           { ponto: 'bg-green-500',  suave: 'bg-green-100 text-green-800',   icone: 'bg-green-100 text-green-700',   barra: 'bg-green-500' },
  aguardando_pagamento: { ponto: 'bg-yellow-500', suave: 'bg-yellow-100 text-yellow-800', icone: 'bg-yellow-100 text-yellow-700', barra: 'bg-yellow-500' },
  entregue:             { ponto: 'bg-slate-400',  suave: 'bg-slate-100 text-slate-700',   icone: 'bg-slate-100 text-slate-600',   barra: 'bg-slate-400' },
  sem_reparo:           { ponto: 'bg-stone-400',  suave: 'bg-stone-200 text-stone-700',   icone: 'bg-stone-100 text-stone-600',   barra: 'bg-stone-400' },
  cancelado:            { ponto: 'bg-red-500',    suave: 'bg-red-100 text-red-800',       icone: 'bg-red-100 text-red-700',       barra: 'bg-red-400' },
};

// Etapas: Entrada → Bancada → Pronto → Entregue
const ETAPA = { orcamento: 1, aberto: 1, em_andamento: 2, aguardando_peca: 2, aguardando_cliente: 2, finalizado: 3, aguardando_pagamento: 3, entregue: 4, sem_reparo: 4, cancelado: 1 };

const AVISO = {
  verde:    'bg-green-100 text-green-800',
  vermelho: 'bg-red-100 text-red-800',
  amarelo:  'bg-amber-100 text-amber-800',
  cinza:    'bg-slate-100 text-slate-600',
};

function IconeAparelho({ tipo, className }) {
  const t = String(tipo || '').toLowerCase();
  const I = /note|laptop|macbook|chromebook/.test(t) ? Laptop
    : /celular|smart|iphone|telefone|fone celular/.test(t) ? Smartphone
    : /tablet|ipad/.test(t) ? Tablet
    : /impress|multifunc/.test(t) ? Printer
    : /\btv\b|televis/.test(t) ? Tv
    : /monitor|pc|desktop|computador|gabinete|all.?in.?one|imac/.test(t) ? Monitor
    : /video.?game|console|playstation|ps[2345]|xbox|nintendo|switch|controle/.test(t) ? Gamepad2
    : /rel[oó]gio|watch/.test(t) ? Watch
    : /fone|headset|headphone/.test(t) ? Headphones
    : /c[aâ]mera/.test(t) ? Camera
    : /caixa de som|som|speaker/.test(t) ? Speaker
    : /placa|processador|hd|ssd|mem[oó]ria/.test(t) ? Cpu
    : Wrench;
  return <I size={15} className={className} />;
}

const hojeZero = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const dia = v => { const d = dataLocal(v); if (!d) return null; const z = new Date(d); z.setHours(0, 0, 0, 0); return z; };
const diasEntre = (a, b) => Math.round((b - a) / 86400000);
const ddmm = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;

// Aviso de prazo: o que a loja precisa saber desta OS agora
export function avisoDaOS(os) {
  const hoje = hojeZero();
  const entrada = dia(os.data_entrada);
  const naLoja = entrada ? Math.max(0, diasEntre(entrada, hoje)) : null;
  const tempo = naLoja === null ? '' : naLoja === 0 ? 'hoje' : plural(naLoja, 'dia');
  const desde = dia(os.status_desde);
  const noStatus = desde ? Math.max(0, diasEntre(desde, hoje)) : null;

  switch (os.status) {
    case 'aguardando_cliente':
      return { cor: 'amarelo', texto: noStatus ? `sem resposta há ${plural(noStatus, 'dia')}` : 'aguardando resposta' };
    case 'finalizado':
      return { cor: 'amarelo', texto: noStatus ? `pronto há ${plural(noStatus, 'dia')} · avisar` : 'pronto · avisar cliente' };
    case 'aguardando_pagamento': {
      const prom = dia(os.data_pagamento_prometida);
      if (!prom) return { cor: 'cinza', texto: 'aguardando pagamento' };
      return hoje > prom ? { cor: 'vermelho', texto: `pagamento venceu ${ddmm(prom)}` } : { cor: 'cinza', texto: `pagar até ${ddmm(prom)}` };
    }
    case 'entregue': {
      const saida = dia(os.data_saida || os.updated_at);
      if (!saida) return { cor: 'cinza', texto: 'entregue' };
      const fim = new Date(saida); fim.setDate(fim.getDate() + 90);
      return hoje <= fim ? { cor: 'verde', texto: `garantia até ${ddmm(fim)}` } : { cor: 'cinza', texto: `entregue ${ddmm(saida)}` };
    }
    case 'sem_reparo': {
      const saida = dia(os.data_saida || os.updated_at);
      return { cor: 'cinza', texto: saida ? `devolvido ${ddmm(saida)}` : 'devolvido sem reparo' };
    }
    case 'cancelado':
      return { cor: 'cinza', texto: 'cancelada' };
    default: {   // orçamento, aberto, em andamento, aguardando peça: conta o tempo na loja contra a previsão
      const prev = dia(os.data_previsao);
      if (!prev) return { cor: 'cinza', texto: naLoja === null ? 'na loja' : naLoja === 0 ? 'entrou hoje' : `${tempo} na loja` };
      if (hoje > prev) return { cor: 'vermelho', texto: `${tempo} · atrasada` };
      return { cor: 'verde', texto: `${tempo} · no prazo` };
    }
  }
}

function FotoCliente({ foto, nome, cor }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <div className="relative flex-shrink-0">
      {foto && !falhou ? (
        <img src={urlUpload('fotos-clientes', foto)} alt={nome || 'Cliente'} loading="lazy" onError={() => setFalhou(true)}
          className="w-10 h-10 rounded-full object-cover" />
      ) : (
        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${cor.icone}`}>
          {String(nome || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || '?'}
        </div>
      )}
      <span className={`absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full ring-2 ring-white ${cor.ponto}`} />
    </div>
  );
}

export default function OSCartao({ os, equipamento }) {
  const cor = COR[os.status] || COR.aberto;
  const etapa = ETAPA[os.status] || 1;
  const aviso = avisoDaOS(os);
  const numeroCurto = String(os.numero || '').split('-').pop();
  const problema = String(os.problema_descrito || '').trim();

  return (
    <Link to={`/ordens/${os.id}`}
      className="flex flex-col gap-2.5 p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:shadow-md transition-all min-w-0 overflow-hidden">
      {/* Cliente + status + número */}
      <div className="flex items-center gap-2.5 min-w-0">
        <FotoCliente foto={os.cliente_foto} nome={os.cliente_nome} cor={cor} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800 truncate">{os.cliente_nome || '—'}</p>
          <div className="flex items-center gap-1 flex-wrap mt-0.5">
            <span className={`text-[11px] font-semibold px-2 py-px rounded-full ${cor.suave}`}>{STATUS_LABELS[os.status] || os.status}</span>
            <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} mini />
          </div>
        </div>
        <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md flex-shrink-0" title={os.numero}>{numeroCurto}</span>
      </div>

      {/* Aparelho */}
      <div className="flex items-center gap-2.5 bg-slate-50 rounded-lg px-2.5 py-2 min-w-0">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cor.icone}`}>
          <IconeAparelho tipo={os.equip_tipo} />
        </div>
        <div className="min-w-0">
          <p className="text-[13px] text-slate-700 truncate">{equipamento || os.equip_tipo || 'Aparelho'}</p>
          {problema && <p className="text-xs text-slate-400 truncate">{problema}</p>}
        </div>
      </div>

      {/* Etapas: Entrada · Bancada · Pronto · Entregue */}
      <div className="flex gap-1" title={['Entrada', 'Bancada', 'Pronto', 'Entregue'].slice(0, etapa).join(' → ')}>
        {[1, 2, 3, 4].map(n => <span key={n} className={`flex-1 h-1.5 rounded-full ${n <= etapa ? cor.barra : 'bg-slate-200'}`} />)}
      </div>

      {/* Prazo + valor */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full truncate ${AVISO[aviso.cor]}`}>{aviso.texto}</span>
        <span className="text-sm font-semibold text-slate-700 flex-shrink-0">{os.valor_total > 0 ? fmt.moeda(os.valor_total) : ['cancelado', 'sem_reparo'].includes(os.status) ? '—' : 'a orçar'}</span>
      </div>
    </Link>
  );
}
