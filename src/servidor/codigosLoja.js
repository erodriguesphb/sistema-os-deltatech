// ============================================================
//  CÓDIGO INTERNO DOS PRODUTOS DA LOJA (LJ0001, LJ0002…)
//  O número é o id da linha em loja_codigos, o livro de todos os códigos já dados. A linha NUNCA é apagada:
//  quando o produto é excluído, ela fica sem produto e o número não volta.
//  Dois aparelhos que criam ao mesmo tempo pegam o mesmo número, e a junção (renumerar, em juntar.js) dá outro ao segundo.
//  "uid" é o que diz se duas linhas de mesmo número são a mesma (envio repetido) ou de produtos diferentes.
// ============================================================
import db from './banco.js';

// Só letras e números: alguns leitores de mão trocam os símbolos conforme o teclado
export const SQL_CODIGO = "printf('LJ%04d', c.id)";
// Vale o menor: se o produto ganhou dois códigos (dois aparelhos numeraram juntos), o outro ainda acha o produto na busca
export const SQL_CODIGO_DO_PRODUTO = `(SELECT ${SQL_CODIGO} FROM loja_codigos c WHERE c.produto_id = loja_produtos.id ORDER BY c.id LIMIT 1)`;
export const pareceInterno = v => /^LJ\d+$/i.test(String(v ?? '').trim());

const proximo = () => db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM loja_codigos').get().n;

export function darCodigo(produtoId) {
  const uid = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  db.prepare('INSERT INTO loja_codigos (id, produto_id, uid) VALUES (?, ?, ?)').run(proximo(), produtoId, uid);
}

export function aposentarCodigo(produtoId) {
  db.prepare('UPDATE loja_codigos SET produto_id = NULL, excluido_em = CURRENT_TIMESTAMP WHERE produto_id = ?').run(produtoId);
}

// Produtos sem código (criados antes da 13.6 ou num aparelho em versão antiga) ganham o seu, na ordem em que foram criados,
// e códigos de produto que não existe mais são aposentados. Roda no fim da sincronização, já com os dados de todos.
// uid e data saem do próprio produto: se dois aparelhos numerarem juntos, as linhas saem iguais e não duplicam.
export function acertarCodigos() {
  const orfaos = db.prepare('SELECT DISTINCT produto_id FROM loja_codigos WHERE produto_id IS NOT NULL AND produto_id NOT IN (SELECT id FROM loja_produtos)').all();
  orfaos.forEach(o => aposentarCodigo(o.produto_id));
  const sem = db.prepare('SELECT id, created_at FROM loja_produtos WHERE id NOT IN (SELECT produto_id FROM loja_codigos WHERE produto_id IS NOT NULL) ORDER BY id').all();
  for (const p of sem) db.prepare('INSERT INTO loja_codigos (id, produto_id, uid, criado_em) VALUES (?, ?, ?, ?)').run(proximo(), p.id, `p${p.id}|${p.created_at}`, p.created_at);
  return orfaos.length + sem.length > 0;
}
