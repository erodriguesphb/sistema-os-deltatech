CREATE TABLE usuarios (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT    NOT NULL,
    email       TEXT    UNIQUE NOT NULL,
    senha       TEXT    NOT NULL,
    perfil      TEXT    DEFAULT 'tecnico' CHECK(perfil IN ('admin','tecnico')),
    ativo       INTEGER DEFAULT 1,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  , foto TEXT DEFAULT NULL);

CREATE TABLE clientes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    telefone    TEXT,
    email       TEXT,
    cpf_cnpj    TEXT,
    cep         TEXT,
    logradouro  TEXT,
    numero      TEXT,
    complemento TEXT,
    bairro      TEXT,
    cidade      TEXT,
    estado      TEXT,
    observacoes TEXT,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  , foto TEXT DEFAULT NULL, data_nascimento DATE);

CREATE TABLE equipamentos (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id        INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
    tipo              TEXT NOT NULL,
    marca             TEXT,
    modelo            TEXT,
    numero_serie      TEXT,
    imei              TEXT,
    cor               TEXT,
    senha_aparelho    TEXT,
    acessorios        TEXT,
    condicao_tela     TEXT DEFAULT 'bom',
    condicao_carcaca  TEXT DEFAULT 'bom',
    condicao_bateria  TEXT DEFAULT 'bom',
    condicao_carregador TEXT DEFAULT 'nao_informado',
    observacoes       TEXT,
    created_at        DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE itens_os (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    ordem_id        INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE,
    tipo            TEXT CHECK(tipo IN ('servico','produto')),
    item_id         INTEGER,
    descricao       TEXT NOT NULL,
    quantidade      REAL DEFAULT 1,
    valor_unitario  REAL DEFAULT 0,
    valor_total     REAL DEFAULT 0
  , valor_custo REAL DEFAULT 0);

CREATE TABLE servicos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    descricao   TEXT,
    preco       REAL DEFAULT 0,
    categoria   TEXT,
    ativo       INTEGER DEFAULT 1,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  , preco_custo REAL DEFAULT 0);

CREATE TABLE produtos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nome            TEXT NOT NULL,
    descricao       TEXT,
    codigo          TEXT,
    categoria       TEXT,
    preco_custo     REAL DEFAULT 0,
    preco_venda     REAL DEFAULT 0,
    estoque         INTEGER DEFAULT 0,
    estoque_minimo  INTEGER DEFAULT 0,
    unidade         TEXT DEFAULT 'un',
    ativo           INTEGER DEFAULT 1,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE os_fotos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ordem_id    INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    arquivo     TEXT NOT NULL,
    tamanho     INTEGER,
    criado_em   DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE configuracoes (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );

CREATE TABLE os_notas_fiscais (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ordem_id    INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE,
    nome        TEXT NOT NULL,
    arquivo     TEXT NOT NULL,
    tamanho     INTEGER,
    criado_em   DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE os_status_historico (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ordem_id    INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE,
    status      TEXT NOT NULL,
    inicio      DATETIME NOT NULL,
    usuario_id  INTEGER,
    parcial     INTEGER DEFAULT 0
  );

CREATE TABLE cupons (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo                TEXT NOT NULL UNIQUE COLLATE NOCASE,
    descricao             TEXT,
    tipo                  TEXT NOT NULL DEFAULT 'percentual' CHECK(tipo IN ('percentual','fixo')),
    valor                 REAL NOT NULL DEFAULT 0,
    aplica_sobre          TEXT NOT NULL DEFAULT 'total' CHECK(aplica_sobre IN ('total','mao_obra','pecas','servicos')),
    desconto_maximo       REAL,
    valor_minimo          REAL,
    data_inicio           DATE,
    data_fim              DATE,
    limite_total          INTEGER,
    limite_por_cliente    INTEGER,
    restricao             TEXT NOT NULL DEFAULT 'todos' CHECK(restricao IN ('todos','cliente','novos')),
    cliente_id            INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
    indicador_cliente_id  INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
    origem                TEXT NOT NULL DEFAULT 'manual',
    lote                  TEXT,
    origem_ordem_id       INTEGER REFERENCES ordens_servico(id) ON DELETE SET NULL,
    ativo                 INTEGER NOT NULL DEFAULT 1,
    criado_por_id         INTEGER,
    created_at            DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE cupom_usos (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    cupom_id              INTEGER NOT NULL REFERENCES cupons(id) ON DELETE CASCADE,
    ordem_id              INTEGER NOT NULL UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE,
    cliente_id            INTEGER,
    valor_desconto        REAL DEFAULT 0,
    usuario_id            INTEGER,
    recompensa_cupom_id   INTEGER,
    usado_em              DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE "ordens_servico" (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      numero          TEXT UNIQUE NOT NULL,
      cliente_id      INTEGER REFERENCES clientes(id) ON DELETE SET NULL,
      equipamento_id  INTEGER REFERENCES equipamentos(id) ON DELETE SET NULL,
      tecnico_id      INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      criado_por_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      status          TEXT DEFAULT 'aberto'
                      CHECK(status IN ('orcamento','aberto','em_andamento','aguardando_peca','aguardando_cliente','finalizado','aguardando_pagamento','entregue','sem_reparo','cancelado')),
      data_entrada    DATETIME DEFAULT CURRENT_TIMESTAMP,
      data_previsao   DATE,
      data_saida      DATETIME,
      problema_descrito TEXT,
      diagnostico     TEXT,
      solucao         TEXT,
      valor_pecas     REAL DEFAULT 0,
      valor_mao_obra  REAL DEFAULT 0,
      desconto        REAL DEFAULT 0,
      valor_total     REAL DEFAULT 0,
      forma_pagamento TEXT,
      observacoes     TEXT,
      custo_mao_obra  REAL DEFAULT 0,
      created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
    , data_pagamento_prometida DATE, obs_pagamento_cliente TEXT, lembrete_pagamento_enviado_em DATETIME, nf_pj INTEGER DEFAULT 0, cupom_id INTEGER, valor_cupom REAL DEFAULT 0);

CREATE INDEX idx_os_status_hist ON os_status_historico(ordem_id, inicio);

CREATE INDEX idx_cupons_cliente ON cupons(cliente_id);

CREATE INDEX idx_cupons_indicador ON cupons(indicador_cliente_id);

CREATE INDEX idx_cupom_usos_cupom ON cupom_usos(cupom_id);

CREATE TABLE IF NOT EXISTS os_prazos_pagamento (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ordem_id       INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE,
    data_prometida DATE NOT NULL,
    registrado_em  DATETIME DEFAULT CURRENT_TIMESTAMP,
    usuario_id     INTEGER
  );

CREATE TABLE IF NOT EXISTS cliente_selos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    cliente_id  INTEGER REFERENCES clientes(id) ON DELETE CASCADE,
    selo        TEXT NOT NULL CHECK(selo IN ('mau','bom','excelente','nenhum')),
    motivo      TEXT,
    usuario_id  INTEGER,
    criado_em   DATETIME DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE IF NOT EXISTS os_motivos (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE, tipo TEXT NOT NULL, status_de TEXT, status_para TEXT, motivo TEXT, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_retornos_garantia (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, origem_id INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_espera_cliente (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE, inicio_status TEXT NOT NULL, desde TEXT NOT NULL, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_taxa_bancada (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, valor REAL NOT NULL DEFAULT 0, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_analise_cobrada (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, valor REAL NOT NULL DEFAULT 0, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS mei_receitas (id INTEGER PRIMARY KEY AUTOINCREMENT, data DATE NOT NULL, descricao TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'servico' CHECK(tipo IN ('servico','comercio')), valor REAL NOT NULL DEFAULT 0, forma_pagamento TEXT, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_nota_empresa (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, empresa TEXT NOT NULL, cnpj TEXT, numero TEXT, emitida_em DATE, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_datas_fechamento (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, status TEXT NOT NULL, pago_em DATE, saida TEXT, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_cupom_regra (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, cupom_id INTEGER, regra TEXT NOT NULL, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS itens_condicao (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER REFERENCES ordens_servico(id) ON DELETE CASCADE, item_os_id INTEGER REFERENCES itens_os(id) ON DELETE CASCADE, condicao TEXT NOT NULL, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_aprovacao (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, nome TEXT NOT NULL, dia DATE NOT NULL, canal TEXT NOT NULL, valor REAL NOT NULL, pecas_usadas INTEGER DEFAULT 0, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_avisos_retirada (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS os_orcamento_enviado (id INTEGER PRIMARY KEY AUTOINCREMENT, ordem_id INTEGER UNIQUE REFERENCES ordens_servico(id) ON DELETE CASCADE, valor REAL, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS cliente_promocoes (id INTEGER PRIMARY KEY AUTOINCREMENT, cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE, aceita INTEGER NOT NULL, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS produto_fotos (id INTEGER PRIMARY KEY AUTOINCREMENT, produto_id INTEGER REFERENCES produtos(id) ON DELETE CASCADE, foto TEXT NOT NULL, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_produtos (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, descricao TEXT, codigo TEXT, categoria TEXT, preco_custo REAL DEFAULT 0, preco_venda REAL DEFAULT 0, estoque INTEGER DEFAULT 0, estoque_minimo INTEGER DEFAULT 0, unidade TEXT DEFAULT 'un', ativo INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_detalhes (id INTEGER PRIMARY KEY AUTOINCREMENT, produto_id INTEGER REFERENCES loja_produtos(id) ON DELETE CASCADE, marca TEXT, modelo TEXT, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_codigos (id INTEGER PRIMARY KEY AUTOINCREMENT, produto_id INTEGER REFERENCES loja_produtos(id) ON DELETE SET NULL, uid TEXT NOT NULL, excluido_em DATETIME, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS produto_codigos (id INTEGER PRIMARY KEY AUTOINCREMENT, produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL, uid TEXT NOT NULL, excluido_em DATETIME, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS servico_codigos (id INTEGER PRIMARY KEY AUTOINCREMENT, servico_id INTEGER REFERENCES servicos(id) ON DELETE SET NULL, uid TEXT NOT NULL, excluido_em DATETIME, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_vendas (id INTEGER PRIMARY KEY AUTOINCREMENT, grupo TEXT NOT NULL, produto_id INTEGER REFERENCES loja_produtos(id) ON DELETE SET NULL, nome TEXT NOT NULL, codigo TEXT, quantidade REAL NOT NULL, unidade TEXT, valor_unitario REAL NOT NULL DEFAULT 0, usuario_id INTEGER, desfeita_em DATETIME, desfeita_por INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_venda_comprovante (id INTEGER PRIMARY KEY AUTOINCREMENT, grupo TEXT NOT NULL, forma_pagamento TEXT, recebido REAL, cliente TEXT, documento TEXT, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_venda_valores (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER REFERENCES loja_vendas(id) ON DELETE CASCADE, grupo TEXT, bruto REAL NOT NULL DEFAULT 0, desconto REAL NOT NULL DEFAULT 0, custo REAL, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loja_fotos (id INTEGER PRIMARY KEY AUTOINCREMENT, produto_id INTEGER REFERENCES loja_produtos(id) ON DELETE CASCADE, foto TEXT NOT NULL, usuario_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
