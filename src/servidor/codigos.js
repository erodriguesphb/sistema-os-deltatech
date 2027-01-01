// ============================================================
//  CÓDIGO INTERNO DOS PRODUTOS DA LOJA (LJ0001…), DAS PEÇAS (PE0001…) E DOS SERVIÇOS (SV0001…)
//  O número é o id da linha no "livro" (loja_codigos, produto_codigos, servico_codigos), que guarda todos os códigos já dados.
//  A linha NUNCA é apagada: quando o cadastro é excluído, ela fica sem dono e o número não volta.
//  Dois aparelhos que criam ao mesmo tempo pegam o mesmo número, e a junção (renumerar, em juntar.js) dá outro ao segundo.
//  "uid" é o que diz se duas linhas de mesmo número são a mesma (envio repetido) ou de cadastros diferentes.
// ============================================================
import db from './banco.js';

function criarLivro({ livro, tabela, coluna, prefixo }) {
  // Só letras e números: alguns leitores de mão trocam os símbolos conforme o teclado
  const sqlCodigo = `printf('${prefixo}%04d', c.id)`;
  const proximo = () => db.prepare(`SELECT COALESCE(MAX(id), 0) + 1 AS n FROM ${livro}`).get().n;
  const aposentar = id => db.prepare(`UPDATE ${livro} SET ${coluna} = NULL, excluido_em = CURRENT_TIMESTAMP WHERE ${coluna} = ?`).run(id);
  return {
    sqlCodigo,
    livro, prefixo,
    // Vale o menor: se ganhou dois códigos (dois aparelhos numeraram juntos), o outro ainda acha o cadastro na busca
    sqlDoCadastro: `(SELECT ${sqlCodigo} FROM ${livro} c WHERE c.${coluna} = ${tabela}.id ORDER BY c.id LIMIT 1)`,
    parece: v => new RegExp(`^${prefixo}\\d+$`, 'i').test(String(v ?? '').trim()),
    dar(id) {
      const uid = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      db.prepare(`INSERT INTO ${livro} (id, ${coluna}, uid) VALUES (?, ?, ?)`).run(proximo(), id, uid);
    },
    aposentar,
    // Cadastros sem código (de antes do código existir ou de um aparelho em versão antiga) ganham o seu, na ordem em que
    // foram criados, e códigos de cadastro que não existe mais são aposentados.
    // uid e data saem do próprio cadastro: se dois aparelhos numerarem juntos, as linhas saem iguais e não duplicam.
    acertar() {
      const orfaos = db.prepare(`SELECT DISTINCT ${coluna} AS id FROM ${livro} WHERE ${coluna} IS NOT NULL AND ${coluna} NOT IN (SELECT id FROM ${tabela})`).all();
      orfaos.forEach(o => aposentar(o.id));
      const sem = db.prepare(`SELECT id, created_at FROM ${tabela} WHERE id NOT IN (SELECT ${coluna} FROM ${livro} WHERE ${coluna} IS NOT NULL) ORDER BY id`).all();
      for (const p of sem) db.prepare(`INSERT INTO ${livro} (id, ${coluna}, uid, criado_em) VALUES (?, ?, ?, ?)`).run(proximo(), p.id, `p${p.id}|${p.created_at}`, p.created_at);
      return orfaos.length + sem.length > 0;
    },
  };
}

export const codigosLoja = criarLivro({ livro: 'loja_codigos', tabela: 'loja_produtos', coluna: 'produto_id', prefixo: 'LJ' });
export const codigosPeca = criarLivro({ livro: 'produto_codigos', tabela: 'produtos', coluna: 'produto_id', prefixo: 'PE' });
export const codigosServico = criarLivro({ livro: 'servico_codigos', tabela: 'servicos', coluna: 'servico_id', prefixo: 'SV' });

// Roda no fim da sincronização, já com os dados de todos
export const acertarCodigos = () => [codigosLoja, codigosPeca, codigosServico].map(c => c.acertar()).some(Boolean);
