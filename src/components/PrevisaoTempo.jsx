// Previsão do tempo de Parnaíba: botão pequeno ao lado do relógio (ícone + temperatura); clicar abre o painel completo.
// Os dados vêm de src/utils/tempo.js. Sem previsão (sem internet na primeira vez, por exemplo), não mostra nada.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Droplets, Wind, Sun, Gauge, Cloud, Umbrella, Sunrise, Moon, MapPin } from 'lucide-react';
import IconeTempo from './IconeTempo';
import { acompanharTempo, tempoAtual, descrever, kmh, direcao, forcaVento, nivelUV, faseLua, hhmm, horaLocal } from '../utils/tempo';

const grau = n => (Number.isFinite(n) ? `${Math.round(n)}°` : '—');
const mm = n => `${n.toFixed(1).replace('.', ',')} mm`;
const pct = n => (Number.isFinite(n) ? `${Math.round(n)}%` : '—');

function fundo(codigo) {
  if (/rain|thunder|sleet/.test(codigo)) return 'linear-gradient(135deg, #334155, #1e5f8a)';
  if (codigo.endsWith('_night')) return 'linear-gradient(135deg, #0f172a, #3730a3)';
  if (/cloudy|fog/.test(codigo) && !codigo.startsWith('partly')) return 'linear-gradient(135deg, #475569, #4b7ba6)';
  return 'linear-gradient(135deg, #1d4ed8, #0e7fb8)';
}

function nomeDia(d) {
  if (d.hoje) return 'Hoje';
  const data = new Date(d.dia + 'T12:00:00Z');
  const s = data.toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${s[0].toUpperCase()}${s.slice(1)} ${d.dia.slice(8)}`;
}

function Dado({ icone: Icone, nome, valor, nota }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Icone size={13} className="text-blue-600 dark:text-sky-400 flex-shrink-0" />{nome}</p>
      <p className="text-base font-bold text-slate-800 leading-tight mt-1">{valor}</p>
      {nota && <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{nota}</p>}
    </div>
  );
}

function Painel({ r, posicao, onClose }) {
  const { atual, horas, dias, astros } = r;
  const caixa = useRef(null);
  useEffect(() => {
    const antes = document.activeElement;
    caixa.current?.focus({ preventScroll: true });
    const esc = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); antes?.focus?.({ preventScroll: true }); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const hoje = dias.find(d => d.hoje);
  const menor = Math.min(...dias.map(d => d.min)), maior = Math.max(...dias.map(d => d.max));
  const faixa = Math.max(1, maior - menor);
  const idade = Math.round((Date.now() - r.em) / 60000);
  const luz = astros?.nascer && astros?.por ? Math.round((astros.por - astros.nascer) / 60000) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 lg:bg-black/10" onClick={onClose}>
      <style>{`@keyframes tempo-abre { from { opacity: 0; transform: translateY(-8px) } to { opacity: 1; transform: none } }
        .tempo-painel { animation: tempo-abre .18s ease-out; inset: 8px; }
        .tempo-painel, .tempo-painel * { scrollbar-width: thin; scrollbar-color: #94a3b8 transparent; }
        @media (min-width: 1024px) { .tempo-painel { inset: auto; left: var(--x); top: var(--y); width: 780px; max-width: calc(100vw - var(--x) - 16px); max-height: calc(100vh - var(--y) - 16px); } }
        @media (prefers-reduced-motion: reduce) { .tempo-painel { animation: none } }`}</style>
      <div ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Previsão do tempo em Parnaíba" onClick={e => e.stopPropagation()}
        style={{ '--x': `${posicao.x}px`, '--y': `${posicao.y}px` }}
        className="tempo-painel absolute bg-white rounded-2xl shadow-2xl overflow-y-auto overscroll-contain outline-none">

        {/* Agora */}
        <div className="relative text-white px-5 py-4" style={{ background: fundo(atual.codigo) }}>
          <button type="button" onClick={onClose} aria-label="Fechar" className="absolute top-3 right-3 p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"><X size={18} /></button>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-white/90"><MapPin size={14} /> Parnaíba, PI</p>
          <div className="flex items-center gap-4 flex-wrap mt-1">
            <IconeTempo codigo={atual.codigo} size={72} />
            <span className="text-6xl font-bold tracking-tight leading-none">{grau(atual.temp)}</span>
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight">{descrever(atual.codigo)}</p>
              <p className="text-sm text-white/90">Sensação de {grau(atual.sens)}</p>
              {/* Sem as horas da madrugada neste aparelho, a mínima do dia não é conhecida: diz só o que vem até a meia-noite */}
              {hoje && <p className="text-sm text-white/90">{hoje.desde <= 5 ? `Máxima ${grau(hoje.max)} · Mínima ${grau(hoje.min)}` : `Até meia-noite: de ${grau(hoje.min)} a ${grau(hoje.max)}`}</p>}
            </div>
          </div>
          <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium"><Umbrella size={15} /> {r.aviso}</p>
        </div>

        <div className="p-4 space-y-4">
          {/* Próximas horas */}
          {horas.length > 0 && (
            <section>
              <h3 className="text-sm font-bold text-slate-800 mb-2">Próximas 24 horas</h3>
              <div className="flex gap-1.5 overflow-x-auto pb-2">
                {horas.map((h, i) => (
                  <div key={h.t} title={`${descrever(h.codigo)} · vento ${kmh(h.vento)} km/h`}
                    className={`flex-shrink-0 w-[58px] rounded-xl border py-2 text-center ${i === 0 ? 'relogio-cartao' : 'bg-slate-50 border-slate-200'}`}>
                    <p className="text-[11px] font-semibold text-slate-500">{i === 0 ? 'Agora' : `${horaLocal(h.t)}h`}</p>
                    <IconeTempo codigo={h.codigo} size={28} className="mx-auto my-1" />
                    <p className="text-sm font-bold text-slate-800">{grau(i === 0 ? atual.temp : h.temp)}</p>
                    <p className={`text-[10px] font-semibold ${h.chuva > 0 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>{h.chuva > 0 ? mm(h.chuva) : '0 mm'}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            {/* Detalhes */}
            <section>
              <h3 className="text-sm font-bold text-slate-800 mb-2">Agora em detalhes</h3>
              <div className="grid grid-cols-2 gap-2">
                <Dado icone={Wind} nome="Vento" valor={`${kmh(atual.vento)} km/h`} nota={`${forcaVento(atual.vento)}, de ${direcao(atual.dir).toLowerCase()}`} />
                <Dado icone={Umbrella} nome="Chuva em 24 h" valor={mm(r.chuva24)} nota="Total previsto" />
                <Dado icone={Droplets} nome="Umidade" valor={pct(atual.umid)} nota={`Ponto de orvalho ${grau(atual.orvalho)}`} />
                <Dado icone={Sun} nome="Índice UV" valor={`${Math.round(atual.uv || 0)} · ${nivelUV(Math.round(atual.uv || 0))}`} nota={hoje?.desde <= 11 ? `Pico de hoje: ${Math.round(hoje.uv)} (com céu limpo)` : 'Com céu limpo'} />
                <Dado icone={Cloud} nome="Nuvens" valor={pct(atual.nuvens)} nota="Do céu coberto" />
                <Dado icone={Gauge} nome="Pressão" valor={`${Math.round(atual.pressao)} hPa`} nota="Ao nível do mar" />
                {astros && <Dado icone={Sunrise} nome="Sol" valor={`${hhmm(astros.nascer)} – ${hhmm(astros.por)}`} nota={luz ? `${Math.floor(luz / 60)} h ${luz % 60} min de luz` : ''} />}
                {astros && <Dado icone={Moon} nome="Lua" valor={faseLua(astros.fase)} nota={`Nasce ${hhmm(astros.luaNasce)} · se põe ${hhmm(astros.luaPoe)}`} />}
              </div>
            </section>

            {/* Próximos dias */}
            <section>
              <h3 className="text-sm font-bold text-slate-800 mb-2">Próximos dias</h3>
              <ul className="rounded-xl border border-slate-200 divide-y divide-slate-200">
                {dias.map(d => (
                  <li key={d.dia} title={`${descrever(d.codigo)} · vento até ${kmh(d.vento)} km/h`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className="w-14 font-semibold text-slate-700">{nomeDia(d)}</span>
                    <IconeTempo codigo={d.codigo} size={26} />
                    <span className={`w-14 text-[11px] font-semibold ${d.chuva >= 0.1 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>{d.chuva >= 0.1 ? mm(d.chuva) : '—'}</span>
                    <span className="w-7 text-right text-slate-500">{grau(d.min)}</span>
                    <span className="flex-1 h-1.5 rounded-full bg-slate-200 relative min-w-[36px]">
                      <span className="absolute inset-y-0 rounded-full" style={{ left: `${(d.min - menor) / faixa * 100}%`, right: `${(maior - d.max) / faixa * 100}%`, background: 'linear-gradient(90deg, #38bdf8, #f59e0b)' }} />
                    </span>
                    <span className="w-7 text-right font-bold text-slate-800">{grau(d.max)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <p className="text-[11px] text-slate-500">
            {idade < 2 ? 'Atualizado agora' : idade < 90 ? `Atualizado há ${idade} min` : `Atualizado há ${Math.round(idade / 60)} h`}. É previsão, não medição no local: a chuva pode variar de um bairro para outro.
            {' '}Dados: <a href="https://www.met.no/en" target="_blank" rel="noreferrer" className="underline">MET Norway</a>, <a href="https://creativecommons.org/licenses/by/4.0/deed.pt-br" target="_blank" rel="noreferrer" className="underline">CC BY 4.0</a>, com resumos feitos pelo sistema.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}

// noMenu = versão para o fundo escuro do menu lateral (celular); compacto = barra do topo em telas médias
export default function PrevisaoTempo({ noMenu = false, compacto = false }) {
  const [r, setR] = useState(tempoAtual);
  const [posicao, setPosicao] = useState(null);
  const botao = useRef(null);
  useEffect(() => acompanharTempo(setR), []);
  if (!r) return null;

  const abrir = () => { const b = botao.current.getBoundingClientRect(); setPosicao({ x: Math.round(b.left), y: Math.round(b.bottom + 8) }); };
  return (
    <>
      <button ref={botao} type="button" onClick={abrir} aria-haspopup="dialog"
        title={`Parnaíba: ${descrever(r.atual.codigo)}, ${grau(r.atual.temp)}. Clique para ver a previsão completa`}
        className={noMenu
          ? 'w-full flex items-center gap-3 px-4 py-2 rounded-lg text-left text-sm font-medium text-white/80 hover:bg-white/10'
          : `relogio-cartao flex items-center transition-shadow hover:shadow-md ${compacto ? 'gap-1 rounded-lg px-2 py-0.5' : 'gap-1.5 rounded-xl px-3 h-[46px]'}`}>
        <IconeTempo codigo={r.atual.codigo} size={noMenu ? 24 : compacto ? 20 : 30} />
        <span className={noMenu ? '' : `${compacto ? 'text-sm' : 'text-[17px]'} font-bold text-slate-800 tabular-nums leading-none`}>{grau(r.atual.temp)}{noMenu && ` · ${descrever(r.atual.codigo)}`}</span>
      </button>
      {posicao && <Painel r={r} posicao={posicao} onClose={() => setPosicao(null)} />}
    </>
  );
}
