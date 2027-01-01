// Nova OS por voz: entende cada resposta falada (sem IA e sem custo). Só contas, sem navegador, para dar para testar.
import { normalizar } from './texto.js';
import { MESMO_TIPO } from './tiposEquipamento.js';

const limpar = t => String(t ?? '').normalize('NFC').replace(/[.,;:!?"]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim();
const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);

// Ordens que valem em qualquer pergunta (só quando a resposta é apenas isso)
export function comando(texto) {
  const t = normalizar(limpar(texto));
  if (/^(repetir|repete|repita|de novo|repetir a pergunta|nao entendi)$/.test(t)) return 'repetir';
  if (/^(voltar|volta|corrigir|corrige|errado|esta errado)$/.test(t)) return 'voltar';
  if (/^(cancelar|cancela|parar|fechar)$/.test(t)) return 'cancelar';
  return null;
}

// ---------- Cliente ----------
export function nomeFalado(texto) {
  const t = limpar(texto).replace(/^(?:(?:o|a)\s+)?(?:nome\s+(?:d[eoa]\s+cliente\s+)?(?:é|e)\s+|nome\s+|cliente\s+(?:é\s+|e\s+)?|é\s+)(?:(?:o|a)\s+)?/i, '');
  return t.split(' ').map((p, i) => (i && /^(de|da|do|das|dos|e)$/i.test(p) ? p.toLowerCase() : maiuscula(p))).join(' ');
}

// Nomes que soam igual e se escrevem diferente (Thiago/Tiago, Luiz/Luís, Souza/Sousa) viram a mesma coisa
const som = p => p.replace(/ph/g, 'f').replace(/h/g, '').replace(/y/g, 'i').replace(/w/g, 'v').replace(/z/g, 's')
  .replace(/c(?=[ei])/g, 's').replace(/[kq]/g, 'c').replace(/(.)\1+/g, '$1');
const partes = nome => normalizar(nome).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(p => p && !/^(de|da|do|das|dos|e)$/.test(p)).map(som);

// Até uma letra de diferença, só em nome comprido
function parecido(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

// { certo } = nome e sobrenome batem com um cliente, e não há outro parecido; senão, `lista` para a pessoa escolher.
// "João" com um único João no cadastro NÃO é certo: pode ser um João novo.
export function acharClientes(texto, clientes) {
  const fala = partes(nomeFalado(texto));
  if (!fala.length) return { certo: null, lista: [] };
  const achados = [];
  for (const c of clientes) {
    const nome = partes(c.nome);
    const iguais = fala.filter(f => nome.some(n => parecido(f, n))).length;
    if (iguais === fala.length || (iguais >= 2 && iguais >= Math.min(fala.length, nome.length) - 1)) {
      achados.push({ c, exato: fala.join(' ') === nome.join(' '), iguais });
    }
  }
  achados.sort((a, b) => b.exato - a.exato || b.iguais - a.iguais || a.c.nome.localeCompare(b.c.nome, 'pt-BR'));
  return { certo: achados.length === 1 && achados[0].exato && fala.length >= 2 ? achados[0].c : null, lista: achados.map(a => a.c) };
}

// Resposta a uma lista na tela: posição (0, 1…), 'nenhum' ou null (não entendeu)
const NUMEROS = [['1', 'um', 'uma', 'primeiro', 'primeira'], ['2', 'dois', 'duas', 'segundo', 'segunda'], ['3', 'tres', 'terceiro', 'terceira'],
  ['4', 'quatro', 'quarto', 'quarta'], ['5', 'cinco', 'quinto', 'quinta'], ['6', 'seis', 'sexto', 'sexta']];
export function escolhaFalada(texto, opcoes) {
  const t = normalizar(limpar(texto)).replace(/^(?:e |eh )?(?:o |a )?(?:numero |opcao )?/, '');
  if (/^(nenhum|nenhuma|nao|novo|nova|outro|outra)\b/.test(t)) return 'nenhum';
  if (opcoes.length === 1 && /^(sim|isso|esse|essa|e esse|e essa|mesmo|e o mesmo|o mesmo|certo|confirmo|exato)\b/.test(t)) return 0;
  const n = NUMEROS.findIndex(l => l.includes(t));
  if (n >= 0) return n < opcoes.length ? n : null;
  const fala = partes(t);
  const inteiros = opcoes.map((o, i) => (partes(o).join(' ') === fala.join(' ') ? i : -1)).filter(i => i >= 0);
  if (inteiros.length === 1) return inteiros[0];
  const batem = opcoes.map((o, i) => (fala.length && fala.every(f => partes(o).some(p => parecido(f, p))) ? i : -1)).filter(i => i >= 0);
  return batem.length === 1 ? batem[0] : null;
}

// ---------- Equipamento ----------
// Outros jeitos de falar cada tipo. `fica` = a palavra também é o modelo (iPhone, Galaxy…)
const FALAS = {
  Celular: ['celular', 'smartphone', 'smart phone', 'telefone'],
  Notebook: ['notebook', 'note book', 'laptop', 'note'],
  Tablet: ['tablet', 'tablete'],
  Videogame: ['videogame', 'video game', 'console'],
  Xbox: ['xbox', 'x box', 'xis box'],
  Smartwatch: ['smartwatch', 'smart watch', 'relogio inteligente', 'relogio'],
  TV: ['tv', 'televisao', 'televisor', 'smart tv', 'tele visao'],
  'Placa mãe': ['placa mae'],
  'Roteador/ONT': ['roteador', 'ont', 'modem', 'router'],
  CPU: [...MESMO_TIPO.CPU, 'c p u', 'ce pe u'],
  'CPU Mini': MESMO_TIPO['CPU Mini'],
  'All in One': [...MESMO_TIPO['All in One'], 'all in 1', 'ol in one', 'tudo em um'],
  ...Object.fromEntries([['2', 'dois'], ['4', 'quatro'], ['5', 'cinco']].map(([n, e]) =>
    [`PS${n}`, [n, e].flatMap(x => [`ps${x}`, `ps ${x}`, `playstation ${x}`, `play station ${x}`, `play ${x}`])])),
};
const FICA = { Celular: ['iphone', 'galaxy', 'redmi', 'moto', 'poco'], Tablet: ['ipad', 'galaxy tab'], Notebook: ['macbook', 'chromebook'],
  'All in One': ['imac'], Videogame: ['playstation', 'nintendo', 'ps3', 'ps 3', 'ps1', 'ps 1'] };
const MARCAS = ['Acer', 'AOC', 'Apple', 'Asus', 'Avell', 'Britânia', 'Compaq', 'Dell', 'Epson', 'Gigabyte', 'HP', 'Huawei', 'Infinix', 'Intelbras', 'Lenovo', 'LG',
  'Microsoft', 'Motorola', 'MSI', 'Multilaser', 'Nintendo', 'Nokia', 'Philco', 'Philips', 'Positivo', 'Realme', 'Samsung', 'Semp', 'Sony', 'TCL', 'Toshiba',
  'TP-Link', 'Vaio', 'Xiaomi', 'ZTE', 'Canon', 'Brother', 'D-Link', 'Mercusys', 'Tenda', 'Fiberhome', 'JBL', 'Amazfit', 'Itautec', 'CCE'];
const FALA_MARCA = { HP: ['hp', 'h p', 'aga pe'], LG: ['lg', 'l g', 'ele ge'], Xiaomi: ['xiaomi', 'xaomi', 'chaomi', 'shaomi'], Asus: ['asus', 'azus'], 'TP-Link': ['tp link', 'tplink'], 'D-Link': ['d link', 'dlink'] };
const MARCA_DO_MODELO = [['Apple', /\b(iphone|ipad|macbook|imac)\b/], ['Samsung', /\bgalaxy\b/], ['Motorola', /\bmoto\b/], ['Xiaomi', /\b(redmi|poco)\b/]];

// Onde a palavra aparece inteira: a primeira da frase e, no empate, a mais comprida
function procurar(texto, termos) {
  let melhor = null;
  for (const { nome, termo, fica } of termos) {
    const i = ` ${texto} `.indexOf(` ${termo} `);
    if (i < 0) continue;
    if (!melhor || i < melhor.i || (i === melhor.i && termo.length > melhor.n)) melhor = { nome, i, n: termo.length, fica };
  }
  return melhor;
}
const tirar = (t, a) => limpar(`${t.slice(0, a.i)} ${t.slice(a.i + a.n)}`);
// Mesmo tamanho do original, para cortar no lugar certo
const plano = t => [...t].map(ch => { const n = normalizar(ch); return n.length === ch.length ? n : ch; }).join('');

// "notebook Dell Inspiron 15" → { tipo: 'Notebook', marca: 'Dell', modelo: 'Inspiron 15' }. Sem tipo conhecido, tipo = ''.
export function entenderEquipamento(texto, tipos) {
  let resto = limpar(limpar(texto).replace(/[-/]/g, ' ')).replace(/^(?:(?:o\s+)?(?:equipamento|aparelho)\s+)?(?:(?:é|e)\s+)?(?:(?:um|uma|o|a)\s+)?/i, '');
  const termos = [];
  for (const nome of tipos) {
    if (nome === 'Outro') continue;
    const falas = new Set([normalizar(nome).replace(/[-/]/g, ' '), ...(FALAS[nome] || [])]);
    for (const termo of falas) termos.push({ nome, termo });
    for (const termo of FICA[nome] || []) termos.push({ nome, termo, fica: true });
  }
  const tipo = procurar(plano(resto), termos);
  if (tipo && !tipo.fica) resto = tirar(resto, tipo);
  const marcaAchada = procurar(plano(resto), MARCAS.flatMap(nome => [...new Set([normalizar(nome), ...(FALA_MARCA[nome] || [])])].map(termo => ({ nome, termo }))));
  let marca = '';
  if (marcaAchada) { marca = marcaAchada.nome; resto = tirar(resto, marcaAchada); }
  else marca = MARCA_DO_MODELO.find(([, re]) => re.test(normalizar(resto)))?.[0] || '';
  const sobra = resto.replace(/\b(?:da\s+)?marca\b|\bmodelo\b/gi, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:de|da|do|é|e)\s+)+/i, '').replace(/(?:\s+(?:de|da|do|é|e))+$/i, '').replace(/^(?:de|da|do|é|e)$/i, '');
  return { tipo: tipo?.nome || '', marca, modelo: /^i(phone|pad|mac)/i.test(sobra) ? sobra.replace(/^i(.)/i, (_, l) => `i${l.toUpperCase()}`) : maiuscula(sobra) };
}

// ---------- Orçamento × Análise Técnica ----------
// true = Análise Técnica, false = orçamento gratuito, null = não deu para saber (nunca adivinha: a análise tem taxa)
export function entenderAnalise(texto) {
  const t = normalizar(limpar(texto));
  const analise = /\banalise\b|\btecnica\b|\btaxa\b|\bbancada\b/.test(t), gratis = /\borcamento\b|\bgratuit[oa]\b|\bgratis\b/.test(t);
  if (analise === gratis || /\b(nao|sem)\b/.test(t)) return null;
  return analise;
}

// ---------- Defeito ----------
export function defeitoFalado(texto) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:o\s+)?(?:defeito|problema)\s+(?:é|e)\s+(?:que\s+)?/i, '');
  return maiuscula(t);
}
