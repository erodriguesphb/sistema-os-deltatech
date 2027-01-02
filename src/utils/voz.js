// Ouvir e falar com o serviço do próprio navegador (Chrome e Edge), sem chave e sem custo.
// O áudio vai do navegador para o Google ou a Microsoft virar texto; o sistema não guarda áudio nenhum.
const Reconhecedor = () => window.SpeechRecognition || window.webkitSpeechRecognition;

// Por enquanto só no computador (pedido do dono): celular e tablet ficam de fora, inclusive iPad que se diz Mac
export function ehComputador() {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return false;
  if (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1) return false;
  return window.matchMedia('(any-pointer: fine)').matches;
}
export const navegadorOuve = () => !!Reconhecedor();

let parar = null;   // só uma fala ou escuta por vez
export function calar() {
  const p = parar;
  parar = null;
  p?.();
  window.speechSynthesis?.cancel();
}

async function vozBrasileira() {
  const s = window.speechSynthesis;
  const achar = () => { const v = s.getVoices().filter(x => /^pt[-_]br/i.test(x.lang)); return v.find(x => /natural|google/i.test(x.name)) || v[0]; };
  for (let i = 0; i < 5 && !s.getVoices().length; i++) await new Promise(r => setTimeout(r, 150));   // a lista demora a chegar
  return achar();
}

// Termina quando acaba de falar. Sem voz em português, não fala: a pergunta já está escrita na tela.
export async function falar(texto, { devagar } = {}) {
  calar();
  if (!window.speechSynthesis) return;
  let cancelado = false, fim;
  parar = () => { cancelado = true; fim?.(); };
  const voz = await vozBrasileira();
  if (cancelado || !voz) return;
  await new Promise(resolve => {
    const fala = new SpeechSynthesisUtterance(texto);
    fala.voice = voz; fala.lang = voz.lang; fala.rate = devagar ? 0.8 : 1.1;
    const prazo = setTimeout(() => fim(), 4000 + texto.length * (devagar ? 170 : 110));   // às vezes o navegador não avisa que terminou
    fim = () => { clearTimeout(prazo); resolve(); };
    fala.onend = fim; fala.onerror = fim;
    window.speechSynthesis.speak(fala);
  });
}

const ERROS = {
  'not-allowed': 'O microfone está bloqueado. Clique no cadeado ao lado do endereço do site e permita o microfone.',
  'service-not-allowed': 'Este navegador não deixa usar a voz. Use o Google Chrome ou o Microsoft Edge.',
  'audio-capture': 'Nenhum microfone encontrado. Confira se ele está ligado no computador.',
  network: 'O reconhecimento de voz não respondeu. Confira a internet ou digite a resposta.',
  'language-not-supported': 'Este navegador não reconhece português. Use o Google Chrome ou o Microsoft Edge.',
};

// Devolve { textos } (o mais provável primeiro), { vazio } (silêncio), { erro } ou { parado }.
// longo = resposta livre (defeito): junta as frases e termina depois de um tempo em silêncio.
export function ouvir({ longo = false, onParcial, onComecou } = {}) {
  calar();
  return new Promise(resolve => {
    const R = Reconhecedor();
    if (!R) { resolve({ erro: ERROS['service-not-allowed'] }); return; }
    const r = new R();
    let textos = [], parcial = '', acabou = false, silencio, ligou = false, tentou = false;
    const fim = resposta => {
      if (acabou) return;
      acabou = true;
      clearTimeout(silencio);
      if (parar === interromper) parar = null;
      try { r.abort(); } catch { /* já tinha parado */ }
      resolve(resposta);
    };
    const interromper = () => fim({ parado: true });
    const entregar = () => { const t = textos.length ? textos : parcial ? [parcial] : []; fim(t.length ? { textos: t } : { vazio: true }); };
    parar = interromper;
    r.lang = 'pt-BR'; r.continuous = longo; r.interimResults = true; r.maxAlternatives = longo ? 1 : 5;
    r.onstart = () => { ligou = true; onComecou?.(); };
    r.onresult = e => {
      if (acabou) return;
      const todos = [...e.results];
      parcial = todos.map(x => x[0].transcript.trim()).join(' ').trim();
      onParcial?.(parcial);
      if (longo) {
        clearTimeout(silencio);
        silencio = setTimeout(entregar, 2500);
      } else if (todos[0].isFinal) {
        textos = [...todos[0]].map(a => a.transcript.trim()).filter(Boolean);
        entregar();
      }
    };
    r.onerror = e => { if (e.error === 'no-speech') entregar(); else if (e.error !== 'aborted') fim({ erro: ERROS[e.error] || 'Não consegui ouvir. Tente de novo ou digite a resposta.' }); };
    // Às vezes o Chrome desiste antes de ligar o microfone (visto em 02/01/2027): tenta mais uma vez
    r.onend = () => {
      if (!ligou && !tentou && !acabou) { tentou = true; setTimeout(() => { if (!acabou) try { r.start(); } catch { entregar(); } }, 250); return; }
      if (!ligou) { fim({ erro: 'O microfone não ligou. Deixe esta aba aberta na sua frente e tente de novo.' }); return; }
      entregar();
    };
    try { r.start(); } catch { fim({ erro: 'Não consegui ligar o microfone. Tente de novo.' }); }
  });
}
