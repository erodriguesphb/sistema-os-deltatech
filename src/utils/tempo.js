// Previsão do tempo de Parnaíba (PI), direto do navegador, pela MET Norway (api.met.no).
// - Licença CC BY 4.0: uso comercial permitido, sem chave, com o crédito à vista no painel.
//   (A Open-Meteo grátis não permite uso comercial.)
// - Não toca no banco nem na sincronização: guarda só uma cópia no localStorage deste aparelho.
// - Falhou? Fica a última previsão guardada; sem nenhuma, o botão nem aparece.
const LUGAR = 'lat=-2.9055&lon=-41.7769';
const API = 'https://api.met.no/weatherapi/';
const CHAVE = 'tempo_parnaiba_v1';
const MIN = 60 * 1000, HORA = 60 * MIN, DIA = 24 * HORA;
const FUSO = -3 * HORA;                       // Parnaíba não tem horário de verão
const VALIDADE_MAX = 24 * HORA;               // previsão mais velha que isso não aparece

// ── Datas no fuso de Parnaíba, seja qual for o relógio do aparelho ──
const local = t => new Date(t + FUSO);
export const horaLocal = t => local(t).getUTCHours();
export const chaveDia = t => local(t).toISOString().slice(0, 10);
export const hhmm = t => (t ? local(t).toISOString().slice(11, 16) : '—');
const inicioDoDia = t => Date.parse(chaveDia(t) + 'T00:00:00-03:00');

// ── Leitura da resposta ──
export function lerPontos(json) {
  return (json?.properties?.timeseries || []).map(({ time, data }) => {
    const d = data.instant?.details || {}, h1 = data.next_1_hours, h6 = data.next_6_hours;
    return {
      t: Date.parse(time),
      temp: d.air_temperature, sens: d.apparent_air_temperature, umid: d.relative_humidity,
      vento: d.wind_speed, dir: d.wind_from_direction, nuvens: d.cloud_area_fraction,
      pressao: d.air_pressure_at_sea_level, orvalho: d.dew_point_temperature, uv: d.ultraviolet_index_clear_sky,
      c1: h1?.summary?.symbol_code, p1: h1?.details?.precipitation_amount,
      c6: h6?.summary?.symbol_code, p6: h6?.details?.precipitation_amount,
      max6: h6?.details?.air_temperature_max, min6: h6?.details?.air_temperature_min,
      c12: data.next_12_hours?.summary?.symbol_code,
    };
  }).filter(p => Number.isFinite(p.t) && Number.isFinite(p.temp));
}

// A resposta só traz de agora em diante. Guarda as horas de hoje que já passaram, para a máxima e a mínima do dia.
export function juntarComHoje(antigos, novos, agora = Date.now()) {
  if (!novos.length) return antigos || [];
  const ini = inicioDoDia(agora);
  return [...(antigos || []).filter(p => p.t >= ini && p.t < novos[0].t), ...novos];
}

// ── Resumo para a tela ──
const mistura = (a, b, f) => (Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * f : a);

function agoraDe(pontos, agora) {
  let i = pontos.findIndex(p => p.t > agora) - 1;
  if (i === -2) return null;                  // tudo já passou
  if (i < 0) i = 0;
  const a = pontos[i], b = pontos[i + 1] || a;
  const f = b.t > a.t ? Math.min(1, Math.max(0, (agora - a.t) / (b.t - a.t))) : 0;
  const r = { codigo: a.c1 || a.c6 || 'cloudy', dir: a.dir };
  for (const k of ['temp', 'sens', 'umid', 'vento', 'nuvens', 'pressao', 'orvalho', 'uv']) r[k] = mistura(a[k], b[k], f);
  return r;
}

function diasDe(pontos, agora) {
  const mapa = new Map();
  const dia = t => {
    const k = chaveDia(t);
    if (!mapa.has(k)) mapa.set(k, { dia: k, max: -Infinity, min: Infinity, chuva: 0, uv: 0, vento: 0, pontos: [] });
    return mapa.get(k);
  };
  for (const p of pontos) {
    const d = dia(p.t);
    d.pontos.push(p);
    d.max = Math.max(d.max, p.temp); d.min = Math.min(d.min, p.temp);
    d.uv = Math.max(d.uv, p.uv || 0); d.vento = Math.max(d.vento, p.vento || 0);
    if (Number.isFinite(p.p1)) d.chuva += p.p1;
    else if (Number.isFinite(p.p6)) {         // blocos de 6 h: divide se atravessar a meia-noite
      const parte = Math.min(1, (inicioDoDia(p.t) + DIA - p.t) / (6 * HORA));
      d.chuva += p.p6 * parte;
      if (parte < 1) dia(p.t + 6 * HORA - 1).chuva += p.p6 * (1 - parte);
      if (parte === 1) { d.max = Math.max(d.max, p.max6 ?? -Infinity); d.min = Math.min(d.min, p.min6 ?? Infinity); }
    }
  }
  const hoje = chaveDia(agora);
  return [...mapa.values()]
    .filter(d => d.dia >= hoje && d.pontos.length && (d.dia === hoje || horaLocal(d.pontos.at(-1).t) >= 15))
    .map(({ pontos: ps, ...d }) => {
      const manha = ps.find(p => horaLocal(p.t) >= 6 && horaLocal(p.t) <= 12 && p.c12);
      const restam = ps.filter(p => p.t > agora - HORA);
      const p = d.dia === hoje ? (restam[0] || ps.at(-1)) : (manha || ps[Math.floor(ps.length / 2)]);
      const codigo = (d.dia === hoje ? (p.c6 || p.c1) : (p.c12 || p.c6 || p.c1)) || 'cloudy';
      return { ...d, codigo: d.dia === hoje ? codigo : codigo.replace('_night', '_day'), hoje: d.dia === hoje, desde: horaLocal(ps[0].t) };
    });
}

export function resumir(guardado, agora = Date.now()) {
  if (!guardado?.pontos?.length || agora - guardado.em > VALIDADE_MAX) return null;
  const { pontos } = guardado;
  const atual = agoraDe(pontos, agora);
  if (!atual) return null;
  const horas = pontos.filter(p => p.c1 && p.t > agora - HORA && p.t <= agora + DIA)
    .map(p => ({ t: p.t, temp: p.temp, codigo: p.c1, chuva: p.p1 || 0, vento: p.vento }));
  const dias = diasDe(pontos, agora);
  const molhada = horas.find(h => h.chuva >= 0.2);
  const chuva24 = horas.reduce((s, h) => s + h.chuva, 0);
  let aviso = 'Sem chuva prevista para as próximas 24 horas.';
  if (molhada) {
    const quando = molhada.t <= agora ? 'agora' : `${chaveDia(molhada.t) === chaveDia(agora) ? '' : 'amanhã '}por volta das ${horaLocal(molhada.t)}h`;
    aviso = `Chuva prevista ${quando}.`;
  }
  return { atual, horas, dias, chuva24, aviso, vaiChover: !!molhada, astros: guardado.astros?.dia === chaveDia(agora) ? guardado.astros : null, em: guardado.em };
}

// ── Textos ──
export function descrever(codigo = '') {
  const noite = codigo.endsWith('_night');
  const c = codigo.replace(/_(day|night|polartwilight)$/, '');
  const base = { clearsky: noite ? 'Céu limpo' : 'Ensolarado', fair: 'Poucas nuvens', partlycloudy: 'Parcialmente nublado', cloudy: 'Nublado', fog: 'Neblina' }[c];
  if (base) return base;
  const forca = c.startsWith('light') ? 0 : c.startsWith('heavy') ? 2 : 1;
  const chuva = c.includes('showers')
    ? ['Pancadas fracas de chuva', 'Pancadas de chuva', 'Pancadas fortes de chuva'][forca]
    : ['Chuva fraca', 'Chuva', 'Chuva forte'][forca];
  return c.includes('thunder') ? `${chuva} com trovoadas` : chuva;
}
export const kmh = ms => Math.round((ms || 0) * 3.6);
export const direcao = g => (Number.isFinite(g) ? ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'][Math.round(g / 45) % 8] : '');
export const forcaVento = ms => (ms < 1.6 ? 'Calmo' : ms < 5.5 ? 'Fraco' : ms < 8 ? 'Moderado' : ms < 10.8 ? 'Um pouco forte' : ms < 17.2 ? 'Forte' : 'Muito forte');
export const nivelUV = u => (u < 3 ? 'Baixo' : u < 6 ? 'Moderado' : u < 8 ? 'Alto' : u < 11 ? 'Muito alto' : 'Extremo');
export function faseLua(g) {
  if (!Number.isFinite(g)) return '—';
  return ['Nova', 'Crescente', 'Quarto crescente', 'Crescente gibosa', 'Cheia', 'Minguante gibosa', 'Quarto minguante', 'Minguante'][Math.round(g / 45) % 8];
}

// ── Busca, cópia no aparelho e aviso às telas ──
let guardado = null, resumo = null, proximaTentativa = 0, buscando = false, relogio = null;
const ouvintes = new Set();
const lerCopia = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch { return null; } };
const avisar = () => {
  try { resumo = resumir(guardado); } catch { resumo = null; }
  ouvintes.forEach(f => f(resumo));
};

async function baixar(caminho) {
  const corte = new AbortController();
  const t = setTimeout(() => corte.abort(), 15000);
  try {
    const r = await fetch(API + caminho, { signal: corte.signal, credentials: 'omit' });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return { json: await r.json(), expira: Date.parse(r.headers.get('expires')) || 0 };
  } finally { clearTimeout(t); }
}

async function astrosDeHoje(antes) {
  const dia = chaveDia(Date.now());
  if (antes?.dia === dia) return antes;
  try {
    const [sol, lua] = await Promise.all(['sun', 'moon'].map(a => baixar(`sunrise/3.0/${a}?${LUGAR}&date=${dia}&offset=-03:00`)));
    const s = sol.json.properties, l = lua.json.properties, t = x => Date.parse(x?.time) || null;
    return { dia, nascer: t(s.sunrise), por: t(s.sunset), luaNasce: t(l.moonrise), luaPoe: t(l.moonset), fase: l.moonphase };
  } catch { return null; }                    // sol e lua são extras: a previsão segue sem eles
}

async function conferir() {
  const agora = Date.now();
  const copia = lerCopia();                   // outra aba pode já ter buscado
  if (copia?.em > (guardado?.em || 0)) guardado = copia;
  avisar();
  if (buscando || document.visibilityState !== 'visible' || navigator.onLine === false) return;
  if (agora < proximaTentativa || agora < (guardado?.expira || 0)) return;
  buscando = true;
  try {
    const { json, expira } = await baixar(`locationforecast/2.0/complete?${LUGAR}`);
    const novos = lerPontos(json);
    if (!novos.length) throw new Error('resposta vazia');
    const astros = await astrosDeHoje(guardado?.astros);
    // Respeita o prazo que o serviço pede, com no mínimo 10 min e no máximo 1 h entre as buscas
    guardado = { em: Date.now(), expira: Math.min(Math.max(expira, agora + 10 * MIN), agora + HORA), pontos: juntarComHoje(guardado?.pontos, novos), astros };
    try { localStorage.setItem(CHAVE, JSON.stringify(guardado)); } catch { /* sem espaço: fica só na memória */ }
  } catch (e) {
    proximaTentativa = Date.now() + ([403, 429].includes(e.status) ? HORA : 5 * MIN);
  } finally { buscando = false; }
  avisar();
}

// Só trabalha enquanto o botão está na tela
export function acompanharTempo(f) {
  ouvintes.add(f);
  if (!relogio) {
    relogio = setInterval(conferir, MIN);
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('online', conferir);
    conferir();
  } else f(resumo);
  return () => {
    ouvintes.delete(f);
    if (ouvintes.size) return;
    clearInterval(relogio); relogio = null;
    document.removeEventListener('visibilitychange', conferir);
    window.removeEventListener('online', conferir);
  };
}
export const tempoAtual = () => resumo;
