// Gera uma imagem PNG do cupom térmico (58mm) desenhando direto no <canvas>.
// Usada para enviar o cupom junto com o lembrete de pagamento no WhatsApp.
// Não depende de nenhuma biblioteca externa.

import { fmt } from './api';
import { dataBR } from './whatsapp';
import { barras as barrasCode128 } from './code128';

const LARGURA = 384;          // largura lógica (~58mm a 203dpi)
const ESCALA  = 2;            // dobra a resolução para ficar nítido no WhatsApp
const MARGEM  = 18;
const FONTE   = '"Courier New", Courier, monospace';
const TAM     = { normal: 17, pequeno: 15, titulo: 22, sub: 19 };
const ALTURA_LINHA = 1.35;

function fonte(tam, negrito) {
  return `${negrito ? 'bold ' : ''}${tam}px ${FONTE}`;
}

// Quebra um texto em linhas que caibam em `largura` (respeita \n e palavras longas)
function quebrarTexto(ctx, texto, largura) {
  const linhas = [];
  String(texto ?? '').split(/\r?\n/).forEach(paragrafo => {
    const palavras = paragrafo.split(' ');
    let atual = '';
    palavras.forEach(palavra => {
      // Palavra maior que a linha inteira → corta por caractere
      while (ctx.measureText(palavra).width > largura) {
        let i = 1;
        while (i < palavra.length && ctx.measureText(palavra.slice(0, i + 1)).width <= largura) i++;
        if (atual) { linhas.push(atual); atual = ''; }
        linhas.push(palavra.slice(0, i));
        palavra = palavra.slice(i);
      }
      const teste = atual ? `${atual} ${palavra}` : palavra;
      if (ctx.measureText(teste).width <= largura) {
        atual = teste;
      } else {
        linhas.push(atual);
        atual = palavra;
      }
    });
    linhas.push(atual);
  });
  return linhas;
}

function carregarImagem(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = () => resolve(null);   // sem logo não é erro — o cupom sai sem ele
    img.src = src;
  });
}

// Desenha o cupom. Se `desenhar` for false, apenas calcula a altura final.
function renderizar(ctx, { os, itens, empresa, logo }, desenhar) {
  const util = LARGURA - MARGEM * 2;
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB';
  let y = MARGEM;

  const texto = (t, { tam = TAM.normal, negrito = false, alinhar = 'left', cor = '#111' } = {}) => {
    ctx.font = fonte(tam, negrito);
    quebrarTexto(ctx, t, util).forEach(linha => {
      if (desenhar) {
        ctx.fillStyle = cor;
        ctx.textAlign = alinhar;
        const x = alinhar === 'center' ? LARGURA / 2 : MARGEM;
        ctx.fillText(linha, x, y);
      }
      y += tam * ALTURA_LINHA;
    });
  };

  // Linha com texto à esquerda e valor à direita (esquerda quebra se for longa)
  const linha = (esq, dir, { tam = TAM.normal, negrito = false } = {}) => {
    ctx.font = fonte(tam, negrito);
    const larguraDir = ctx.measureText(dir).width;
    const linhasEsq = quebrarTexto(ctx, esq, Math.max(util - larguraDir - 10, util * 0.4));
    linhasEsq.forEach((l, i) => {
      if (desenhar) {
        ctx.fillStyle = '#111';
        ctx.textAlign = 'left';
        ctx.fillText(l, MARGEM, y);
        if (i === 0) {
          ctx.textAlign = 'right';
          ctx.fillText(dir, LARGURA - MARGEM, y);
        }
      }
      y += tam * ALTURA_LINHA;
    });
  };

  const divisor = (solido = false) => {
    y += 4;
    if (desenhar) {
      ctx.save();
      ctx.strokeStyle = solido ? '#111' : '#999';
      ctx.lineWidth = solido ? 2 : 1;
      ctx.setLineDash(solido ? [] : [5, 4]);
      ctx.beginPath();
      ctx.moveTo(MARGEM, y);
      ctx.lineTo(LARGURA - MARGEM, y);
      ctx.stroke();
      ctx.restore();
    }
    y += 8;
  };

  const secao = (titulo) => { y += 2; texto(titulo, { negrito: true }); };

  // ── Cabeçalho ──
  if (logo) {
    const lado = 72;
    if (desenhar) {
      const prop = Math.min(lado / logo.width, lado / logo.height);
      const w = logo.width * prop, h = logo.height * prop;
      ctx.drawImage(logo, (LARGURA - w) / 2, y + (lado - h) / 2, w, h);
    }
    y += lado + 6;
  }
  texto(nomeEmpresa, { tam: TAM.titulo, negrito: true, alinhar: 'center' });
  if (empresa?.segmento) texto(empresa.segmento,          { tam: TAM.pequeno, alinhar: 'center', cor: '#555' });
  if (empresa?.telefone) texto(`Tel: ${empresa.telefone}`, { tam: TAM.pequeno, alinhar: 'center', cor: '#555' });
  if (empresa?.email)    texto(empresa.email,              { tam: TAM.pequeno, alinhar: 'center', cor: '#555' });
  divisor(true);

  // ── OS ──
  texto(`OS: ${os.numero || ''}`, { tam: TAM.sub, negrito: true, alinhar: 'center' });
  linha('Entrada:', fmt.dataHora(os.data_entrada));
  if (os.data_previsao) linha('Previsão:', dataBR(os.data_previsao));
  if (os.tecnico_nome)  linha('Técnico:', os.tecnico_nome);
  divisor();

  // ── Cliente ──
  secao('CLIENTE');
  texto(os.cliente_nome || '—');
  if (os.cliente_telefone) texto(`Tel: ${os.cliente_telefone}`);
  divisor();

  // ── Equipamento ──
  secao('EQUIPAMENTO');
  texto([os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ') || '—');
  if (os.numero_serie) texto(`S/N: ${os.numero_serie}`);
  if (os.imei)         texto(`IMEI: ${os.imei}`);
  divisor();

  if (os.problema_descrito) {
    secao('PROBLEMA RELATADO');
    texto(os.problema_descrito);
    divisor();
  }

  if (os.solucao) {
    secao('SOLUÇÃO APLICADA');
    texto(os.solucao);
    divisor();
  }

  if (itens?.length > 0) {
    secao('PEÇAS E SERVIÇOS');
    itens.forEach(item => {
      linha(`${item.descricao || '?'} x${item.quantidade}`, fmt.moeda(item.valor_total), { tam: TAM.pequeno });
    });
    divisor();
  }

  // ── Totais ──
  if (parseFloat(os.valor_pecas)    > 0) linha('Peças/Serviços:', fmt.moeda(os.valor_pecas));
  if (parseFloat(os.valor_mao_obra) > 0) linha('Mão de Obra:',    fmt.moeda(os.valor_mao_obra));
  if (parseFloat(os.desconto)       > 0) linha('Desconto:',       '-' + fmt.moeda(os.desconto));
  if (os.cupom_codigo && parseFloat(os.valor_cupom) > 0) linha(`Cupom ${os.cupom_codigo}:`, '-' + fmt.moeda(os.valor_cupom));
  divisor(true);
  linha(os.status === 'orcamento' ? 'ORÇAMENTO:' : 'TOTAL:', fmt.moeda(os.valor_total), { tam: TAM.sub, negrito: true });
  if (Number(os.taxa_bancada) > 0 && !['sem_reparo', 'cancelado'].includes(os.status)) texto('Taxa de bancada já incluída no total.', { tam: TAM.pequeno });
  if (os.forma_pagamento) linha('Pagamento:', os.forma_pagamento);
  if (os.data_pagamento_prometida) linha('Pagar até:', dataBR(os.data_pagamento_prometida), { negrito: true });
  divisor(true);

  // ── Volte e ganhe (cupom de fidelidade) ──
  if (os.cupom_fidelidade) {
    texto(`VOLTE E GANHE ${os.cupom_fidelidade.texto}`, { negrito: true, alinhar: 'center' });
    texto(os.cupom_fidelidade.codigo, { tam: TAM.sub, negrito: true, alinhar: 'center' });
    // Código de barras Code 128 (o cliente pode mostrar no celular para o leitor)
    const cb = barrasCode128(os.cupom_fidelidade.codigo);
    if (cb) {
      const modulo = Math.max(1, Math.floor(util / cb.total));
      const larg = cb.total * modulo, alt = 46, x0 = (LARGURA - larg) / 2;
      if (desenhar) {
        ctx.fillStyle = '#fff'; ctx.fillRect(x0, y, larg, alt);
        ctx.fillStyle = '#000';
        cb.barras.forEach(b => ctx.fillRect(x0 + b.x * modulo, y, b.w * modulo, alt));
      }
      y += alt + 6;
    }
    texto(`Válido até ${os.cupom_fidelidade.validade_br}`, { tam: TAM.pequeno, alinhar: 'center' });
    divisor(true);
  }

  // ── Rodapé ──
  texto('Garantia: 90 dias (Art. 26 CDC)', { tam: TAM.pequeno, alinhar: 'center', cor: '#555' });
  y += 4;
  texto('Obrigado pela preferência!', { negrito: true, alinhar: 'center' });
  texto(nomeEmpresa, { negrito: true, alinhar: 'center' });

  return y + MARGEM;
}

// Retorna { blob, url } — `url` é um object URL para preview (revogar ao fechar)
export async function gerarImagemCupom(os, itens, empresa) {
  const logo = await carregarImagem(empresa?.logo);
  const dados = { os, itens: itens || [], empresa, logo };

  // 1ª passada: mede a altura
  const medidor = document.createElement('canvas').getContext('2d');
  medidor.textBaseline = 'top';
  const altura = Math.ceil(renderizar(medidor, dados, false));

  // 2ª passada: desenha de verdade
  const canvas = document.createElement('canvas');
  canvas.width  = LARGURA * ESCALA;
  canvas.height = altura * ESCALA;
  const ctx = canvas.getContext('2d');
  ctx.scale(ESCALA, ESCALA);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, LARGURA, altura);
  ctx.textBaseline = 'top';
  renderizar(ctx, dados, true);

  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem do cupom.'))), 'image/png')
  );
  return { blob, url: URL.createObjectURL(blob) };
}
