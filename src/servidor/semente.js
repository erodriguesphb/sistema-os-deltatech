// ============================================================
//  DADOS INICIAIS (versão GitHub)
//  - Sempre: usuário principal, dados da empresa e mensagens de WhatsApp.
//  - Etapa 1: alguns clientes e OS INVENTADOS, só para testar as telas.
//    Na Etapa 4 eles são trocados pelos dados de verdade do sistema antigo.
// ============================================================
import bcrypt from 'bcryptjs';

export function semear(db) {
  const ins = (sql, ...p) => db.prepare(sql).run(...p).lastInsertRowid;

  // Usuários de TESTE (só valem antes de conectar ao GitHub; os dados reais trazem os usuários de verdade).
  // Senhas de teste: admin@local / admin  ·  eduardo@local / 1234  ·  mariana@local / 1234
  ins("INSERT INTO usuarios (id, nome, email, senha, perfil) VALUES (1, 'Administrador', 'admin@local', ?, 'admin')", bcrypt.hashSync('admin', 10));
  ins("INSERT INTO usuarios (id, nome, email, senha, perfil) VALUES (2, 'Eduardo Rodrigues', 'eduardo@local', ?, 'tecnico')", bcrypt.hashSync('1234', 10));
  ins("INSERT INTO usuarios (id, nome, email, senha, perfil) VALUES (3, 'Mariana Araujo', 'mariana@local', ?, 'tecnico')", bcrypt.hashSync('1234', 10));

  ins("INSERT INTO configuracoes (chave, valor) VALUES ('dados_empresa', ?)", JSON.stringify({
    nome_fantasia: 'DELTATECHPHB', razao_social: 'DELTATECHPHB', segmento: 'Assistência Técnica', nome_sistema: '',
  }));
  ins("INSERT INTO configuracoes (chave, valor) VALUES ('whatsapp_templates', ?)", JSON.stringify({
    um_dia_antes: 'Olá {cliente}, tudo bem? 👋\n\nPassando para lembrar que amanhã ({data_pagamento}) é a data combinada para o pagamento da sua OS {numero_os} no valor de {valor_total}.\n\nReferente a: {equipamento}\nProblema: {problema}\n\nQualquer dúvida estou à disposição.\n\nObrigado!\n{nome_empresa}',
    no_dia: 'Olá {cliente}, tudo bem? 👋\n\nPassando para lembrar que hoje é a data combinada para o pagamento da sua OS {numero_os} no valor de {valor_total}.\n\nReferente a: {equipamento}\nProblema: {problema}\n\nQualquer dúvida estou à disposição.\n\nObrigado!\n{nome_empresa}',
    atrasado: 'Olá {cliente}, tudo bem? 👋\n\nNotei que o pagamento da sua OS {numero_os} no valor de {valor_total} (combinado para {data_pagamento}) ainda não foi efetuado.\n\nReferente a: {equipamento}\n\nPoderia me confirmar uma nova previsão? Estou à disposição para ajudar.\n\nObrigado!\n{nome_empresa}',
  }));
  ins("INSERT INTO configuracoes (chave, valor) VALUES ('permissoes_tecnico', ?)", JSON.stringify({
    clientes:   { visualizar: true,  criar: true,  editar: true,  excluir: false },
    ordens:     { visualizar: true,  criar: true,  editar: true,  excluir: false },
    servicos:   { visualizar: true,  criar: false, editar: false, excluir: false },
    produtos:   { visualizar: true,  criar: false, editar: false, excluir: false },
    relatorios: { visualizar: true },
    valores_os: { editar: false },
    cupons:     { visualizar: false, criar: false, editar: false, excluir: false },
    cupons_os:  { editar: true },
  }));
  ins("INSERT INTO configuracoes (chave, valor) VALUES ('dados_de_teste', '1')");

  // ── Catálogo de exemplo ──
  const servicos = [
    ['Formatação completa sem backup', 100, 'Software'],
    ['Formatação completa + backup (até 200 GB)', 120, 'Software'],
    ['Limpeza de notebook + pasta térmica', 80, 'Manutenção'],
    ['Conserto de placa · simples', 180, 'Hardware'],
    ['Troca de tela de notebook (mão de obra)', 90, 'Hardware'],
  ].map(([nome, preco, cat]) => ins('INSERT INTO servicos (nome, preco, categoria) VALUES (?, ?, ?)', nome, preco, cat));

  const produtos = [
    ['SSD 480 GB', 'SSD480', 'Armazenamento', 160, 260, 4, 2],
    ['Memória RAM 8 GB DDR4', 'RAM8D4', 'Memória', 110, 190, 1, 2],
    ['Pasta térmica (aplicação)', 'PASTA', 'Insumos', 5, 15, 20, 5],
  ].map(([nome, cod, cat, custo, venda, est, min]) => ins(
    'INSERT INTO produtos (nome, codigo, categoria, preco_custo, preco_venda, estoque, estoque_minimo) VALUES (?, ?, ?, ?, ?, ?, ?)',
    nome, cod, cat, custo, venda, est, min));

  // ── Clientes e equipamentos INVENTADOS ──
  const cli = (nome, tel, cidade) => ins(
    "INSERT INTO clientes (nome, telefone, cidade, estado, observacoes) VALUES (?, ?, ?, 'PI', 'Cliente de teste (inventado)')",
    nome, tel, cidade);
  const equip = (cliente, tipo, marca, modelo) => ins(
    'INSERT INTO equipamentos (cliente_id, tipo, marca, modelo) VALUES (?, ?, ?, ?)', cliente, tipo, marca, modelo);

  const c1 = cli('Cliente Teste Um', '(86) 90000-0001', 'Parnaíba');
  const c2 = cli('Cliente Teste Dois', '(86) 90000-0002', 'Parnaíba');
  const c3 = cli('Cliente Teste Três', '(86) 90000-0003', 'Luís Correia');
  const e1 = equip(c1, 'Notebook', 'Dell', 'Inspiron 15 3520');
  const e2 = equip(c2, 'Desktop', 'Montado', 'PC Gamer');
  const e3 = equip(c3, 'Notebook', 'Lenovo', 'IdeaPad 3');

  // ── OS de teste em situações diferentes ──
  const ano = new Date().getFullYear();
  const os = (n, cliente, equipamento, status, problema, maoObra, pecas, diasAtras, extra = {}) => {
    const entrada = `datetime('now', '-${diasAtras} days')`;
    const total = maoObra + pecas;
    const id = ins(
      `INSERT INTO ordens_servico (numero, cliente_id, equipamento_id, tecnico_id, criado_por_id, status,
         data_entrada, problema_descrito, diagnostico, valor_mao_obra, valor_pecas, valor_total, forma_pagamento, data_saida)
       VALUES (?, ?, ?, 1, 1, ?, ${entrada}, ?, ?, ?, ?, ?, ?, ${extra.saida ? entrada : 'NULL'})`,
      `OS-${ano}-${String(n).padStart(4, '0')}`, cliente, equipamento, status, problema,
      extra.diagnostico || null, maoObra, pecas, total, extra.pagamento || null);
    ins(`INSERT INTO os_status_historico (ordem_id, status, inicio, usuario_id) VALUES (?, ?, ${entrada}, 1)`, id, status);
    return id;
  };
  const o1 = os(1, c1, e1, 'entregue', 'Notebook lento', 100, 0, 20,
    { diagnostico: 'Sistema com muitos programas iniciando junto', pagamento: 'pix', saida: true });
  ins("INSERT INTO itens_os (ordem_id, tipo, item_id, descricao, quantidade, valor_unitario, valor_total) VALUES (?, 'servico', ?, 'Formatação completa sem backup', 1, 100, 100)", o1, servicos[0]);
  const o2 = os(2, c2, e2, 'em_andamento', 'Esquentando e desligando sozinho', 80, 15, 3,
    { diagnostico: 'Pasta térmica ressecada' });
  ins("INSERT INTO itens_os (ordem_id, tipo, item_id, descricao, quantidade, valor_unitario, valor_total) VALUES (?, 'servico', ?, 'Limpeza de notebook + pasta térmica', 1, 80, 80)", o2, servicos[2]);
  ins("INSERT INTO itens_os (ordem_id, tipo, item_id, descricao, quantidade, valor_unitario, valor_total, valor_custo) VALUES (?, 'produto', ?, 'Pasta térmica (aplicação)', 1, 15, 15, 5)", o2, produtos[2]);
  os(3, c3, e3, 'aberto', 'Não liga', 0, 0, 0);
}
