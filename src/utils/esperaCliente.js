// Espera do cliente (regra do dono em 26/12/2026, caso da OS 0032): o tempo em "Aguardando cliente"
// é do cliente, não da loja. Ele sai do tempo de reparo, das outras etapas e do alerta de OS parada.
// `desde` é a data que a loja informa quando a espera começou antes de alguém mudar o status.
import { horasDeLoja, diasDeLoja, HORAS_DIA } from './horarioLoja.js';

export const ESPERA = 'aguardando_cliente';
export const deUtc = s => new Date(String(s).replace(' ', 'T') + 'Z');
const deLocal = s => new Date(String(s).replace(' ', 'T'));

// Quando a espera começou de verdade (a data informada só pode adiantar o início)
export function inicioEspera(linha) {
  const troca = deUtc(linha.inicio);
  if (!linha.desde) return troca;
  const informada = new Date(`${linha.desde}T00:00:00`);
  return informada < troca ? informada : troca;
}

// Períodos de espera, sem sobreposição. `linhas` = histórico em ordem; o último status vai até `fim`.
export function periodosDeEspera(linhas, fim) {
  const lista = [];
  linhas.forEach((l, i) => {
    if (l.status !== ESPERA) return;
    lista.push([inicioEspera(l), linhas[i + 1] ? deUtc(linhas[i + 1].inicio) : fim]);
  });
  lista.sort((a, b) => a[0] - b[0]);
  const junto = [];
  for (const [a, b] of lista) {
    const ult = junto[junto.length - 1];
    if (ult && a <= ult[1]) { if (b > ult[1]) ult[1] = b; } else junto.push([a, b]);
  }
  return junto;
}

// Mede [de, ate] com `medir` e desconta os períodos de espera que caem dentro
function semEspera(medir, de, ate, periodos) {
  let total = medir(de, ate);
  for (const [a, b] of periodos) {
    const ini = a > de ? a : de, fim = b < ate ? b : ate;
    if (fim > ini) total -= medir(ini, fim);
  }
  return Math.max(0, total);
}
export const horasSemEspera = (de, ate, periodos) => semEspera(horasDeLoja, de, ate, periodos);

// Para o SQL: datas locais e o histórico em texto "status|inicio|desde|id;..." (ver servidor/espera.js)
const lerHist = t => String(t || '').split(';').filter(Boolean)
  .map(x => { const [status, inicio, desde, id] = x.split('|'); return { status, inicio, desde, id: Number(id) }; })
  .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id));
const medirSql = medir => (a, b, hist) => {
  if (a == null || b == null) return null;
  const de = deLocal(a), ate = deLocal(b);
  return semEspera(medir, de, ate, periodosDeEspera(lerHist(hist), ate));
};
const horasSql = medirSql(horasDeLoja);
export const sqlDiasReparo = (a, b, hist) => { const h = horasSql(a, b, hist); return h == null ? null : h / HORAS_DIA; };
export const sqlDiasLojaSemEspera = medirSql(diasDeLoja);
