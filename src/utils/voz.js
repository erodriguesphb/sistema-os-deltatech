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

// Divide em pedaços curtos, nas pausas. Dígito solto ("1 1 2") demora como uma palavra inteira, por isso pesa mais.
// Fala comprida num pedaço só para no meio: o Chrome corta a voz do Google por volta dos 15 segundos.
const PESO = 100;
const peso = s => s.length + (s.match(/\b\d\b/g) || []).length * 7;
export function pedacosDaFala(texto, separado) {
  const pausas = String(texto).split(/(?<=[.,;:!?])\s+/).flatMap(p => (peso(p) <= PESO ? [p] : p.split(/\s+/))), saida = [];
  for (const p of pausas) {
    const junto = saida.length ? `${saida[saida.length - 1]} ${p}` : p;
    if (!separado && saida.length && peso(junto) <= PESO) saida[saida.length - 1] = junto; else if (p) saida.push(p);
  }
  return saida;
}

let falando = null;   // guarda a fala atual: sem isso o navegador pode descartá-la no meio
function falarPedaco(texto, voz, rate, aoComecar) {
  return new Promise(resolve => {
    const s = window.speechSynthesis, fala = falando = new SpeechSynthesisUtterance(texto), inicio = Date.now();
    fala.voice = voz; fala.lang = voz.lang; fala.rate = rate;
    // Às vezes o navegador não avisa que terminou. Enquanto ele disser que está falando, espera: cortar pelo relógio comia o fim do CNPJ.
    // O limite é só para não travar se o navegador se perder (bem mais do que qualquer pedaço demora).
    const vigia = setInterval(() => {
      const passou = Date.now() - inicio;
      if ((passou > 2000 && !s.speaking && !s.pending) || passou > 30000) fim();
    }, 250);
    const fim = () => { clearInterval(vigia); resolve(); };
    fala.onend = fim; fala.onerror = fim;
    aoComecar(fim);
    s.speak(fala);
  });
}

// Termina quando acaba de falar tudo. Sem voz em português, não fala: a pergunta já está escrita na tela.
export async function falar(texto, { devagar } = {}) {
  calar();
  if (!window.speechSynthesis) return;
  let cancelado = false, fim;
  const interromper = () => { cancelado = true; fim?.(); };
  parar = interromper;
  const voz = await vozBrasileira();
  if (!voz) return;
  // Devagar: para meio segundo em cada pausa, porque há voz que ignora a velocidade
  for (const [i, p] of pedacosDaFala(texto, devagar).entries()) {
    if (i && devagar) await new Promise(r => setTimeout(r, 500));
    if (cancelado) return;
    await falarPedaco(p, voz, devagar ? 0.8 : 1.1, f => { fim = f; });
  }
}

const ERROS = {
  'not-allowed': 'O microfone está bloqueado. Clique no cadeado ao lado do endereço do site e permita o microfone.',
  'service-not-allowed': 'Este navegador não deixa usar a voz. Use o Google Chrome ou o Microsoft Edge.',
  'audio-capture': 'Nenhum microfone encontrado. Confira se ele está ligado no computador.',
  network: 'O reconhecimento de voz não respondeu. Confira a internet ou digite a resposta.',
  'language-not-supported': 'Este navegador não reconhece português. Use o Google Chrome ou o Microsoft Edge.',
};

// Quanto silêncio encerra a frase, e quanto tempo a pessoa tem para começar a falar (pedido do dono em 02/01/2027:
// antes o navegador encerrava na primeira pausinha)
const PAUSA = 2000, PAUSA_LONGA = 3000, PARA_COMECAR = 15000;

// Devolve { textos } (o mais provável primeiro), { vazio } (silêncio), { erro } ou { parado }.
// Junta os trechos ditos entre as pausas. longo = resposta livre (defeito): espera uma pausa maior.
export function ouvir({ longo = false, onParcial, onComecou } = {}) {
  calar();
  return new Promise(resolve => {
    const R = Reconhecedor();
    if (!R) { resolve({ erro: ERROS['service-not-allowed'] }); return; }
    const r = new R();
    let antes = [], trechos = [], texto = '', acabou = false, fechando = false, silencio, ligou = false, tentou = false, desde = 0;
    const fim = resposta => {
      if (acabou) return;
      acabou = true;
      clearTimeout(silencio);
      if (parar === interromper) parar = null;
      try { r.abort(); } catch { /* já tinha parado */ }
      resolve(resposta);
    };
    const interromper = () => fim({ parado: true });
    const entregar = () => {
      const todos = [...antes, ...trechos].filter(x => x.opcoes[0]), principal = todos.map(x => x.opcoes[0]);
      if (!principal.length) { fim({ vazio: true }); return; }
      // As outras hipóteses do navegador, trocando um trecho por vez
      const outras = todos.flatMap((x, i) => x.opcoes.slice(1).map(o => principal.map((p, j) => (i === j ? o : p)).join(' ')));
      fim({ textos: [...new Set([principal.join(' '), ...outras])].slice(0, 5) });
    };
    // Passou a pausa: se o último trecho ainda é provisório, pede o definitivo e espera só mais um pouco
    const terminou = () => {
      if (trechos.every(x => x.final)) { entregar(); return; }
      fechando = true;
      silencio = setTimeout(entregar, 1000);
      try { r.stop(); } catch { entregar(); }
    };
    const ligar = () => { try { r.start(); } catch { entregar(); } };
    parar = interromper;
    r.lang = 'pt-BR'; r.continuous = true; r.interimResults = true; r.maxAlternatives = longo ? 1 : 5;
    r.onstart = () => { if (!ligou) { ligou = true; desde = Date.now(); onComecou?.(); } };
    r.onresult = e => {
      if (acabou) return;
      trechos = [...e.results].map(x => ({ final: x.isFinal, opcoes: [...x].map(a => a.transcript.trim()).filter(Boolean) })).filter(x => x.opcoes.length);
      const novo = [...antes, ...trechos].map(x => x.opcoes[0]).join(' ');
      if (novo) onParcial?.(novo);
      if (fechando) { if (trechos.every(x => x.final)) entregar(); return; }
      if (!novo || novo.toLowerCase() === texto) return;   // o mesmo texto confirmado não conta como fala nova
      texto = novo.toLowerCase();
      clearTimeout(silencio);
      silencio = setTimeout(terminou, longo ? PAUSA_LONGA : PAUSA);
    };
    r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') fim({ erro: ERROS[e.error] || 'Não consegui ouvir. Tente de novo ou digite a resposta.' }); };
    r.onend = () => {
      if (acabou) return;
      // Às vezes o Chrome desiste antes de ligar o microfone (visto em 02/01/2027): tenta mais uma vez
      if (!ligou && !tentou) { tentou = true; setTimeout(() => { if (!acabou) ligar(); }, 250); return; }
      if (!ligou) { fim({ erro: 'O microfone não ligou. Deixe esta aba aberta na sua frente e tente de novo.' }); return; }
      if (fechando) { entregar(); return; }
      // O navegador encerrou sozinho, mas a pessoa ainda está no meio da pausa ou nem começou: continua ouvindo
      if (texto || Date.now() - desde < PARA_COMECAR - 1000) { antes = [...antes, ...trechos]; trechos = []; setTimeout(() => { if (!acabou) ligar(); }, 100); return; }
      entregar();
    };
    try { r.start(); } catch { fim({ erro: 'Não consegui ligar o microfone. Tente de novo.' }); }
  });
}
