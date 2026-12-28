// Nota fiscal lida do PDF: acerta o cadastro da empresa, a OS, a nota e os Dados da Empresa de uma vez (Versão 10.4).
// planejar() só mostra o que vai mudar; aplicar() grava exatamente isso. A OS paga não é reaberta: a data do pagamento não muda.
import db from './banco.js';
import { levarAparelho } from './trocarCliente.js';
import { cnpjValido } from '../utils/mei.js';

const digitos = v => String(v || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const nomeSimples = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\b(ltda|me|epp|eireli|sa|mei)\b/g, ' ').replace(/\s+/g, ' ').trim();
const vazio = v => !String(v ?? '').trim();
const CAMPOS = [['nome', 'Nome'], ['cpf_cnpj', 'CNPJ'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['cep', 'CEP'], ['logradouro', 'Rua'],
  ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['estado', 'UF']];
const lerEmpresa = () => { try { return JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'dados_empresa'").get()?.valor || '{}') || {}; } catch { return {}; } };

export function planejar(nota, ordemId, todas) {
  const t = nota?.tomador || {}, p = nota?.prestador || {};
  if (!t.nome || !cnpjValido(t.cpf_cnpj)) return { erro: 'Esta nota não é para uma empresa com CNPJ.' };
  if (!nota.numero || !/^\d{4}-\d{2}-\d{2}$/.test(nota.emitida_em || '')) return { erro: 'Não achei o número ou a data na nota.' };
  if (/cancelad|substituid/i.test(String(nota.situacao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return { erro: `Esta nota está como "${nota.situacao}". Use a nota que vale.` };
  const empresa = lerEmpresa();
  if (!vazio(empresa.cnpj) && digitos(empresa.cnpj) !== digitos(p.cpf_cnpj)) return { erro: 'Esta nota foi emitida por outro CNPJ, e não pelo da loja (Dados da Empresa).' };

  const os = db.prepare('SELECT id, numero, cliente_id, equipamento_id, status, valor_total, (SELECT a.valor FROM os_analise_cobrada a WHERE a.ordem_id = ordens_servico.id) AS analise FROM ordens_servico WHERE id = ?').get(ordemId);
  if (!os) return { erro: 'Escolha a OS desta nota.' };
  const atual = db.prepare('SELECT * FROM clientes WHERE id = ?').get(os.cliente_id) || null;
  const outras = atual ? db.prepare('SELECT COUNT(*) AS n FROM ordens_servico WHERE cliente_id = ? AND id <> ?').get(atual.id, os.id).n : 0;

  const clientes = db.prepare('SELECT * FROM clientes ORDER BY id').all();
  const alvo = clientes.find(c => digitos(c.cpf_cnpj) === digitos(t.cpf_cnpj))
    || clientes.find(c => vazio(c.cpf_cnpj) && nomeSimples(c.nome) && nomeSimples(c.nome) === nomeSimples(t.nome)) || null;
  const mesmo = !!alvo && alvo.id === atual?.id;
  const levarTodas = !mesmo && outras > 0 && todas === true;
  // O cadastro da pessoa vira o da empresa quando ela só trouxe aparelhos da empresa e não tem documento nem aniversário próprios
  const transformar = !alvo && !!atual && vazio(atual.cpf_cnpj) && vazio(atual.data_nascimento) && (outras === 0 || levarTodas);
  const modo = alvo ? 'existente' : transformar ? 'transformar' : 'novo';
  const base = alvo || (transformar ? atual : {});

  const mudancas = CAMPOS.filter(([k]) => !vazio(t[k]) && (transformar ? String(base[k] || '') !== t[k] : vazio(base[k])))
    .map(([campo, rotulo]) => ({ campo, rotulo, de: base[campo] || '', para: t[campo] }));
  if (!mesmo && atual) {
    const contato = `Contato na empresa: ${atual.nome}${vazio(atual.telefone) || digitos(atual.telefone) === digitos(t.telefone) ? '' : `, ${atual.telefone}`}${transformar && !vazio(atual.email) && atual.email !== t.email ? `, ${atual.email}` : ''}`;
    if (!String(base.observacoes || '').includes(contato)) {
      mudancas.push({ campo: 'observacoes', rotulo: 'Observações', de: base.observacoes || '', para: [base.observacoes, contato].filter(v => !vazio(v)).join('\n') });
    }
  }

  // Dados da Empresa: só completa o que falta. Razão social igual ao nome fantasia conta como não preenchida.
  const endereco = [p.endereco, [p.cidade, p.estado].filter(Boolean).join(' - '), p.cep].filter(Boolean).join(', ');
  const semRazao = vazio(empresa.razao_social) || empresa.razao_social === empresa.nome_fantasia;
  const daLoja = [['razao_social', 'Razão social', p.nome, semRazao], ['cnpj', 'CNPJ', p.cpf_cnpj], ['endereco', 'Endereço', endereco], ['telefone', 'Telefone', p.telefone], ['email', 'E-mail', p.email]]
    .filter(([k, , v, falta]) => !vazio(v) && (falta ?? vazio(empresa[k]))).map(([campo, rotulo, para]) => ({ campo, rotulo, de: empresa[campo] || '', para }));

  const repetida = db.prepare(`SELECT os.numero FROM os_nota_empresa n JOIN ordens_servico os ON os.id = n.ordem_id
    WHERE n.ordem_id <> ? AND n.numero = ? AND n.emitida_em = ?`).get(os.id, nota.numero, nota.emitida_em);
  const avisos = [
    Math.abs((Number(nota.valor) || 0) - (Number(['sem_reparo', 'cancelado'].includes(os.status) ? os.analise : os.valor_total) || 0)) > 0.009 && 'O valor da nota é diferente do valor da OS.',
    repetida && `Esta nota já está na ${repetida.numero}.`,
  ].filter(Boolean);
  return { modo, os, outras: mesmo ? 0 : outras, cliente_atual: atual?.nome || '', cliente_final: transformar || !alvo ? t.nome : alvo.nome, alvo_id: alvo?.id || null, troca: !mesmo, levarTodas, mudancas, empresa: daLoja, avisos };
}

export function aplicar(nota, ordemId, todas, usuarioId, gravarNota) {
  const plano = planejar(nota, ordemId, todas);
  if (plano.erro) return plano;
  const { os, modo, mudancas } = plano;
  let clienteId = modo === 'transformar' ? os.cliente_id : plano.alvo_id;
  if (modo === 'novo') clienteId = db.prepare('INSERT INTO clientes (nome) VALUES (?)').run(nota.tomador.nome).lastInsertRowid;
  if (mudancas.length) {
    db.prepare(`UPDATE clientes SET ${mudancas.map(m => `${m.campo} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...mudancas.map(m => String(m.para).slice(0, 500)), clienteId);
  }
  if (clienteId !== os.cliente_id) {
    const ids = plano.levarTodas ? db.prepare('SELECT id, equipamento_id FROM ordens_servico WHERE cliente_id = ?').all(os.cliente_id) : [os];
    if (plano.levarTodas) db.prepare('UPDATE equipamentos SET cliente_id = ? WHERE cliente_id = ?').run(clienteId, os.cliente_id);
    for (const o of ids) {
      const aparelho = plano.levarTodas ? o.equipamento_id : levarAparelho(o.id, o.equipamento_id, clienteId);
      // Sem data de saída, a garantia conta de updated_at: nesse caso ele não muda
      db.prepare("UPDATE ordens_servico SET cliente_id = ?, equipamento_id = ?, updated_at = CASE WHEN NULLIF(data_saida, '') IS NULL THEN updated_at ELSE CURRENT_TIMESTAMP END WHERE id = ?").run(clienteId, aparelho, o.id);
      db.prepare('UPDATE cupom_usos SET cliente_id = ? WHERE ordem_id = ?').run(clienteId, o.id);
    }
    // Retorno em garantia só vale entre OS do mesmo cliente
    if (!plano.levarTodas) db.prepare('DELETE FROM os_retornos_garantia WHERE ordem_id = ? OR origem_id = ?').run(os.id, os.id);
  }
  gravarNota(os.id, { empresa: nota.tomador.nome, cnpj: nota.tomador.cpf_cnpj, numero: nota.numero, emitida_em: nota.emitida_em }, usuarioId);
  if (plano.empresa.length) {
    const dados = { ...lerEmpresa(), ...Object.fromEntries(plano.empresa.map(m => [m.campo, m.para])) };
    db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'dados_empresa'").run(JSON.stringify(dados));
  }
  return { ...plano, cliente_id: clienteId };
}
