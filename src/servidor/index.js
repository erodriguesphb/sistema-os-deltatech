// Liga as rotas do servidor antigo ao "servidor" dentro do navegador
// (mesma ordem do server.js original: a primeira rota que casar responde).
import { montar } from './roteador.js';
import auth from './rotas/auth.js';
import clientes from './rotas/clientes.js';
import ordens from './rotas/ordens.js';
import fotos from './rotas/fotos.js';
import notasFiscais from './rotas/notas-fiscais.js';
import servicos from './rotas/servicos.js';
import vendasLoja from './rotas/vendas-loja.js';
import produtos, { loja } from './rotas/produtos.js';
import relatorios from './rotas/relatorios.js';
import configuracoes from './rotas/configuracoes.js';
import lembretesContas from './rotas/lembretes-contas.js';
import cupons from './rotas/cupons.js';
import mei from './rotas/mei.js';
import { Router } from './roteador.js';

montar('/auth', auth);
montar('/clientes', clientes);
montar('/ordens', ordens);
montar('/ordens', fotos);
montar('/ordens', notasFiscais);
montar('/servicos', servicos);
montar('/produtos', produtos);
montar('/loja/vendas', vendasLoja);   // antes de '/loja', senão "vendas" viraria o id de um produto
montar('/loja', loja);
montar('/relatorios', relatorios);
montar('/configuracoes', configuracoes);
montar('/lembretes-contas', lembretesContas);
montar('/cupons', cupons);
montar('/mei', mei);

const saude = Router();
saude.get('/', (req, res) => res.json({ status: 'ok', versao: 'github' }));
montar('/health', saude);

export { despachar } from './roteador.js';
export { iniciarBanco, zerarBanco } from './banco.js';
