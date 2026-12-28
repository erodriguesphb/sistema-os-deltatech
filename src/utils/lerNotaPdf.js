// Lê o PDF da NFS-e nacional (DANFSe v2.0) no próprio aparelho. A nota não é enviada para lugar nenhum.
// Na folha, cada valor fica logo abaixo do seu título, na mesma coluna: é assim que os dados são achados.
import { formatarCNPJ, cnpjValido } from './mei.js';

const simples = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const dataISO = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const dinheiro = s => (/\d/.test(s || '') ? Number(s.replace(/[^\d,]/g, '').replace(',', '.')) : 0);

// itens: [{ x, y, t }], com y crescendo de baixo para cima (como no PDF)
export function extrairNota(itens) {
  const lista = itens.map(i => ({ ...i, t: String(i.t).trim(), s: simples(i.t) })).filter(i => i.t);
  const altura = (re) => lista.find(i => re.test(i.s))?.y;
  const valor = (titulo, topo = Infinity, base = -Infinity) => {
    const r = lista.find(i => i.s === titulo && i.y <= topo + 3 && i.y > base);
    if (!r) return '';
    const v = lista.filter(i => Math.abs(i.x - r.x) < 3 && r.y - i.y > 3 && r.y - i.y < 11).sort((a, b) => b.y - a.y)[0]?.t || '';
    return v === '-' ? '' : v;
  };
  const yPrestador = altura(/^prestador \//), yTomador = altura(/^tomador \//), yServico = altura(/^servico prestado/);
  if (!yPrestador || !yTomador || !yServico) return null;

  const pessoa = (topo, base) => {
    const v = t => valor(t, topo, base);
    const [cidade = '', estado = ''] = v('municipio / sigla uf').split(' / ');
    const cep = (v('codigo ibge / cep').split(' / ')[1] || '').replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2');
    const endereco = v('endereco'), p = endereco.split(/,\s*/).filter(Boolean);
    const doc = v('cnpj / cpf / nif');
    return {
      nome: v('nome / nome empresarial'), cpf_cnpj: cnpjValido(doc) ? formatarCNPJ(doc) : doc, telefone: v('telefone'), email: v('e-mail').toLowerCase(),
      cep, cidade, estado, endereco,
      logradouro: p[0] || '', numero: p[1] || '', complemento: p.slice(2, -1).join(', '), bairro: p.length > 2 ? p[p.length - 1] : '',
    };
  };
  const nota = {
    numero: valor('numero da nfs-e'), emitida_em: dataISO(valor('data e hora da emissao da nfs-e')), situacao: valor('situacao da nfs-e'),
    valor: dinheiro(valor('valor da operacao / servico')),
    prestador: pessoa(yPrestador, yTomador), tomador: pessoa(yTomador, yServico),
  };
  return nota.numero && nota.emitida_em && nota.tomador.nome && nota.tomador.cpf_cnpj ? nota : null;
}

export async function lerNotaPdf(arquivo) {
  // Só baixa o leitor de PDF quando alguém escolhe uma nota
  const [{ default: url }, { default: worker }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs?url'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  const pdfjs = await import(/* @vite-ignore */ new URL(url, document.baseURI).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(worker, document.baseURI).href;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), verbosity: 0 });
  try {
    const pagina = await (await tarefa.promise).getPage(1);
    return extrairNota((await pagina.getTextContent()).items.map(i => ({ x: i.transform[4], y: i.transform[5], t: i.str })));
  } finally { tarefa.destroy(); }
}
