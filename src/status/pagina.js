// Página pública de acompanhamento da OS.
// O código vem depois do # no link (o navegador NÃO envia essa parte para nenhum servidor).
import { textosTaxa } from '../utils/taxaBancada';
import { normalizarTelefone } from '../utils/telefone';
import './pagina.css';
import { nomeArquivo, destrancar, normalizarCodigo, REPO_STATUS } from './cripto';

const app = document.getElementById('app');
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Ícones (traço simples, estilo profissional)
const I = {
  inbox:  '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  busca:  '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  chave:  '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  caixa:  '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  fala:   '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  check:  '<path d="M20 6 9 17l-5-5"/>',
  checkC: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  carteira:'<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  maos:   '<path d="M20.42 4.58a5.4 5.4 0 0 0-7.65 0l-.77.78-.77-.78a5.4 5.4 0 0 0-7.65 0C1.46 6.7 1.33 10.28 4 13l8 8 8-8c2.67-2.72 2.54-6.3.42-8.42z"/>',
  x:      '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  disp:   '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  doc:    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  cadeado:'<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  zap:    '<path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88a9.82 9.82 0 0 1 6.99 2.9 9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88M20.46 3.49A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.94L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.48-8.41" fill="currentColor" stroke="none"/>',
};
const svg = (n, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${I[n]}</svg>`;

// Como cada status aparece para o cliente
const ST = {
  recebido:             { t: 'Recebido na loja',        d: 'Seu aparelho chegou e já está registrado conosco.',                                  cor: '#2563eb', ic: 'inbox',    etapa: 0 },
  aberto:               { t: 'Recebido na loja',        d: 'Seu aparelho está na fila e logo será analisado pelo técnico.',                     cor: '#2563eb', ic: 'inbox',    etapa: 0 },
  orcamento:            { t: 'Em análise',              d: 'Estamos avaliando o defeito para preparar o orçamento.',                            cor: '#64748b', ic: 'busca',    etapa: 1 },
  em_andamento:         { t: 'Em reparo',               d: 'Nosso técnico está trabalhando no seu aparelho.',                                   cor: '#7c3aed', ic: 'chave',    etapa: 1 },
  aguardando_peca:      { t: 'Aguardando peça',         d: 'Estamos aguardando a chegada de uma peça para concluir o reparo.',                  cor: '#8b5a2b', ic: 'caixa',    etapa: 1 },
  aguardando_cliente:   { t: 'Aguardando seu retorno',  d: 'Precisamos falar com você para seguir com o serviço. Fale conosco pelo WhatsApp.', cor: '#db2777', ic: 'fala',     etapa: 1 },
  finalizado:           { t: 'Pronto para retirada',    d: 'Seu aparelho está pronto! Já pode vir buscar.',                                     cor: '#0891b2', ic: 'checkC',   etapa: 2 },
  aguardando_pagamento: { t: 'Aguardando pagamento',    d: 'O serviço foi concluído e está aguardando o pagamento.',                            cor: '#ca8a04', ic: 'carteira', etapa: 2 },
  entregue:             { t: 'Entregue',                d: 'Aparelho entregue. Obrigado pela confiança!',                                       cor: '#16a34a', ic: 'maos',     etapa: 3 },
  sem_reparo:           { t: 'Finalizado sem reparo',   d: 'Infelizmente não foi possível realizar o reparo. Em caso de dúvida, fale conosco.', cor: '#1e293b', ic: 'x',        etapa: 3 },
};
const ETAPAS = ['Recebido', 'Em reparo', 'Pronto', 'Entregue'];

const fmtData = iso => {
  if (!iso) return '—';
  const so = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = so ? new Date(+so[1], +so[2] - 1, +so[3]) : new Date(iso);
  return d.toLocaleDateString('pt-BR');
};
const fmtQuando = iso => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};
const linkZap = (tel, msg) => {
  const n = normalizarTelefone(tel);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
};

// Busca um arquivo público do repositório de status (sempre a versão mais nova).
// 1º a API do GitHub: entrega o dado novo na hora (testado em 22/12/2026: não guarda resposta no meio do caminho).
//    Sem login, ela tem limite de 60 consultas por hora POR REDE (Wi-Fi da loja = uma rede só), e a resposta
//    304 "não mudou" também conta. Por isso a página consulta com moderação (veja "Quando atualizar" abaixo).
// 2º raw.githubusercontent, só se a API falhar ou o limite acabar: ele guarda o arquivo por até 5 min e ignora ?t=.
const etags = {}, guardados = {};
async function baixar(caminho) {
  const { dono, nome, ramo } = REPO_STATUS;
  try {
    const headers = { Accept: 'application/vnd.github.raw' };
    if (etags[caminho]) headers['If-None-Match'] = etags[caminho];
    const r = await fetch(`https://api.github.com/repos/${dono}/${nome}/contents/${caminho}?ref=${ramo}`, { headers, cache: 'no-store' });
    if (r.status === 304) return guardados[caminho];
    if (r.status === 404) return null;
    if (r.ok) {
      const texto = await r.text();
      const et = r.headers.get('ETag');
      if (et) { etags[caminho] = et; guardados[caminho] = texto; }
      return texto;
    }
  } catch { /* tenta pelo outro caminho */ }
  const r2 = await fetch(`https://raw.githubusercontent.com/${dono}/${nome}/${ramo}/${caminho}`, { cache: 'no-store' });
  if (r2.status === 404) return null;
  if (!r2.ok) throw new Error('falha');
  return r2.text();
}

function topo(emp) {
  const nome = emp?.nome || 'Assistência Técnica';
  return `
    <header class="topo"><div class="marca">
      <div class="marca-logo">${emp?.logo ? `<img src="${esc(emp.logo)}" alt="">` : `<span>${esc(nome[0])}</span>`}</div>
      <div><div class="marca-nome">${esc(nome)}</div><div class="marca-seg">${esc(emp?.segmento || 'Assistência Técnica')}</div></div>
    </div></header>`;
}

function telaAviso(emp, titulo, texto) {
  const zap = linkZap(emp?.telefone, 'Olá! Gostaria de saber sobre o andamento da minha OS.');
  app.innerHTML = `${topo(emp)}
    <main class="conteudo">
      <section class="cartao centro">
        <div class="aviso-icone">${svg('alerta')}</div>
        <h1>${esc(titulo)}</h1><p>${esc(texto)}</p>
      </section>
      ${zap ? `<a class="zap" href="${zap}" target="_blank" rel="noopener">${svg('zap')} Falar com a loja no WhatsApp</a>` : ''}
    </main>`;
}

function telaStatus(emp, os) {
  const atual = ST[os.status] || ST.aberto;
  const etapaAtual = atual.etapa;
  document.documentElement.style.setProperty('--cor', atual.cor);
  document.documentElement.style.setProperty('--cor-clara', atual.cor + '1f');
  document.title = `${os.numero} · ${atual.t}`;
  const final = os.status === 'entregue' || os.status === 'sem_reparo';
  const ultimo = os.linha?.[os.linha.length - 1];

  const etapas = ETAPAS.map((nome, i) => {
    const rotulo = i === 3 && os.status === 'sem_reparo' ? 'Finalizado' : nome;
    const cls = i < etapaAtual || (final && i === etapaAtual) ? 'feita' : i === etapaAtual ? 'atual' : '';
    return `<div class="etapa ${cls}"><div class="etapa-bola">${cls === 'feita' ? svg('check', 'stroke-width="3"') : ''}</div><div class="etapa-nome">${rotulo}</div></div>`;
  }).join('');

  // Linha do tempo: o que já aconteceu + próximos passos esperados
  const eventos = (os.linha || []).map((e, i, l) => ({ nome: (ST[e.s] || ST.aberto).t, em: e.em, cls: i === l.length - 1 ? 'agora' : 'feito' }));
  if (!final) {
    const vistos = new Set((os.linha || []).map(e => e.s));
    if (etapaAtual < 2 && !vistos.has('finalizado')) eventos.push({ nome: 'Pronto para retirada', cls: 'futuro' });
    eventos.push({ nome: 'Entregue', cls: 'futuro' });
  }
  const tempo = eventos.map(e => `
    <li class="${e.cls}"><span class="ponto"></span>
      <div class="t-nome">${esc(e.nome)}</div>
      ${e.em ? `<div class="t-quando">${fmtQuando(e.em)}</div>` : e.cls === 'futuro' ? '<div class="t-quando">Próxima etapa</div>' : ''}
    </li>`).join('');

  const zap = linkZap(emp?.telefone, `Olá! Gostaria de saber sobre a ${os.numero}${os.equipamento ? ` (${os.equipamento})` : ''}.`);
  const primeiro = String(os.nome || '').split(' ')[0];

  app.innerHTML = `${topo(emp)}
    <main class="conteudo">
      <section class="cartao">
        <p class="ola">Olá${primeiro ? ',' : ''}<b>${esc(os.nome || 'cliente')}</b></p>
        <div class="os-linha">
          <span class="chip">${svg('doc')} ${esc(os.numero)}</span>
          ${os.equipamento ? `<span class="chip">${svg('disp')} ${esc(os.equipamento)}</span>` : ''}
        </div>
        <div class="status">
          <div class="status-icone ${final ? '' : 'vivo'}">${svg(atual.ic)}</div>
          <div>
            <div class="status-rotulo">Situação atual</div>
            <div class="status-titulo">${esc(atual.t)}</div>
            <div class="status-desc">${esc(atual.d)}</div>
            ${ultimo?.em ? `<div class="status-quando">Atualizado em ${fmtQuando(ultimo.em)}</div>` : ''}
          </div>
        </div>
        <div class="etapas">${etapas}</div>
      </section>

      <section class="cartao">
        <div class="datas">
          <div class="data"><div class="data-rot">Entrada</div><div class="data-val">${fmtData(os.entrada)}</div></div>
          ${os.saida && (final || os.status === 'aguardando_pagamento')
            ? `<div class="data"><div class="data-rot">${os.status === 'sem_reparo' ? 'Finalizado' : 'Entrega'}</div><div class="data-val">${fmtData(os.saida)}</div></div>`
            : `<div class="data"><div class="data-rot">Previsão</div><div class="data-val">${os.previsao ? fmtData(os.previsao) : 'A definir'}</div></div>`}
        </div>
        ${os.garantiaAte ? `
          <div class="garantia" style="margin-top:12px">${svg('escudo')}
            <div><b>Garantia até ${fmtData(os.garantiaAte)}</b><span>90 dias de garantia a partir da entrega</span></div>
          </div>` : ''}
      </section>

      ${os.problema || os.diagnostico || os.problema === null ? `
      <section class="cartao">
        <div class="secao-titulo">Detalhes do atendimento</div>
        <div class="detalhe">
          <div class="detalhe-rot">Problema relatado</div>
          <div class="detalhe-txt">${os.problema ? esc(os.problema) : '<span class="vazio">Não informado</span>'}</div>
        </div>
        ${os.motivo ? `<div class="detalhe">
          <div class="detalhe-rot">Motivo de não ter reparo</div>
          <div class="detalhe-txt">${esc(os.motivo)}</div>
        </div>` : ''}
        <div class="detalhe">
          <div class="detalhe-rot">Diagnóstico técnico</div>
          <div class="detalhe-txt">${os.diagnostico ? esc(os.diagnostico) : '<span class="vazio">Em análise pelo técnico</span>'}</div>
        </div>
        ${os.solucao ? `<div class="detalhe">
          <div class="detalhe-rot">Solução aplicada</div>
          <div class="detalhe-txt">${esc(os.solucao)}</div>
        </div>` : ''}
      </section>` : ''}

      ${os.taxa ? (t => `
      <section class="cartao">
        <div class="secao-titulo">Análise técnica</div>
        <div class="detalhe">
          <div class="detalhe-rot">Taxa de bancada: ${esc(t.valor)}</div>
          <div class="detalhe-txt">${esc(os.status === 'sem_reparo' ? (os.analise > 0 ? 'Reparo não realizado: foi cobrada somente a taxa.' : os.analise === 0 ? 'Taxa dispensada: nada foi cobrado.' : t.quandoPaga) : os.status === 'entregue' ? 'Já incluída no valor total do serviço.' : `${t.quandoPaga} ${t.quandoInclui}`)}</div>
        </div>
      </section>`)(textosTaxa(os.taxa)) : ''}

      <section class="cartao">
        <div class="secao-titulo">Linha do tempo</div>
        <ol class="tempo">${tempo}</ol>
      </section>

      ${zap ? `<a class="zap" href="${zap}" target="_blank" rel="noopener">${svg('zap')} Falar com a loja no WhatsApp</a>` : ''}

      <footer class="rodape" style="margin-top:16px">
        ${emp?.endereco ? `<div>${esc(emp.endereco)}</div>` : ''}
        <div class="seguro">${svg('cadeado')} Página exclusiva da sua OS · atualizada automaticamente</div>
        ${os.expiraEm ? `<div>Link válido até ${fmtData(os.expiraEm)}</div>` : ''}
      </footer>
    </main>`;
}

let empresa = null;
let ultimoTexto = null;
const abertoEm = Date.now();
let jaMostrouOS = false;
async function carregar(primeira) {
  const codigo = normalizarCodigo(decodeURIComponent(location.hash.slice(1)));
  if (primeira) {
    app.innerHTML = `<main class="conteudo" style="margin-top:40px"><section class="cartao centro"><div class="giro"></div><p>Carregando o andamento da sua OS…</p></section></main>`;
    try { empresa = JSON.parse(await baixar('empresa.json') || 'null'); } catch { empresa = null; }
    if (empresa?.nome) document.title = `Acompanhe sua OS · ${empresa.nome}`;
  }
  if (codigo.length !== 16) {
    telaAviso(empresa, 'Link incompleto', 'Confira se o link foi copiado inteiro. Se precisar, peça um novo link para a loja.');
    return false;
  }
  try {
    const texto = await baixar('s/' + await nomeArquivo(codigo));
    if (!texto) {
      // OS acabou de ser criada: a loja publica a página alguns segundos depois. Nos primeiros 10 minutos
      // mostra "preparando" e continua tentando (antes dizia "expirou" e parava de tentar).
      if (!jaMostrouOS && Date.now() - abertoEm < 10 * 60000) {
        if (primeira || ultimoTexto !== null) telaAviso(empresa, 'Preparando o acompanhamento…', 'A loja acabou de registrar sua OS. Esta página se atualiza sozinha em alguns segundos.');
        ultimoTexto = null;
        return true;
      }
      ultimoTexto = null;
      telaAviso(empresa, 'Este link expirou', 'O acompanhamento desta OS não está mais disponível (o prazo de garantia terminou ou o link não existe). Fale com a loja se precisar de ajuda.');
      return false;
    }
    if (!primeira && texto === ultimoTexto) return true;   // nada mudou: não redesenha a tela
    ultimoTexto = texto;
    const os = await destrancar(codigo, texto);
    if (os.expiraEm && new Date(os.expiraEm) < new Date()) {
      telaAviso(empresa, 'Este link expirou', 'O prazo de acompanhamento desta OS terminou. Fale com a loja se precisar de ajuda.');
      return false;
    }
    telaStatus(empresa, os);
    jaMostrouOS = true;
    return true;
  } catch {
    // Sem internet na primeira abertura: avisa, mas continua tentando sozinho
    if (primeira) telaAviso(empresa, 'Não foi possível carregar', 'Verifique sua internet. A página tenta de novo sozinha.');
    return true;
  }
}

// Página guardada no navegador (o GitHub Pages deixa até 10 min): se o site já tem versão nova,
// renova a cópia do navegador e recarrega uma vez, para o cliente ver as novidades na hora.
/* global __VERSAO__ */
const VERSAO_PAGINA = typeof __VERSAO__ !== 'undefined' ? __VERSAO__ : 'dev';
async function conferirVersao() {
  if (VERSAO_PAGINA === 'dev') return;
  try {
    const r = await fetch(`versao.json?t=${Date.now()}`, { cache: 'no-store' });
    const { versao } = await r.json();
    if (!versao || versao === VERSAO_PAGINA) return;
    const chave = 'status-recarregado:' + versao;
    if (sessionStorage.getItem(chave)) return;          // já tentou nesta aba: não fica em laço
    sessionStorage.setItem(chave, '1');
    await fetch(location.pathname, { cache: 'reload' });  // troca a cópia antiga guardada no navegador
    location.reload();
  } catch { /* sem internet ou bloqueado: segue com a página que abriu */ }
}
conferirVersao();
setInterval(() => { if (document.visibilityState === 'visible') conferirVersao(); }, 600000);

// ── Quando atualizar ──
// Rápido (a cada 20 s) nos 5 primeiros minutos depois de abrir ou de voltar para a página;
// depois, a cada 2 minutos. Ao voltar para a aba/app, busca na hora. Fica bem abaixo do limite de 60/hora.
let rapidoAte = 0, timerAtualizar = null;
function proximaAtualizacao() {
  clearTimeout(timerAtualizar);
  timerAtualizar = setTimeout(async () => {
    if (document.visibilityState === 'visible') await carregar(false);
    proximaAtualizacao();
  }, Date.now() < rapidoAte ? 20000 : 120000);
}
carregar(true).then(ok => {
  if (!ok) return;
  rapidoAte = Date.now() + 5 * 60000;
  proximaAtualizacao();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    rapidoAte = Date.now() + 5 * 60000;
    carregar(false);
    proximaAtualizacao();
  });
});
window.addEventListener('hashchange', () => carregar(false));
