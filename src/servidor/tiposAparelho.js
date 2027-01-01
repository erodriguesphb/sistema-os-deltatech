// Junta nomes diferentes do mesmo tipo de aparelho já cadastrado (Desktop → CPU, Mini PC → CPU Mini).
// Roda ao sincronizar; se um aparelho em versão antiga gravar o nome velho, a próxima rodada acerta.
import db from './banco.js';
import { padronizarTipo } from '../utils/tiposEquipamento.js';

// Cadastros com o tipo errado, corrigidos a pedido do dono em 01/01/2027: [número da OS, tipo errado, tipo certo].
// Só mexe se o tipo ainda for o errado, então não desfaz uma mudança feita depois na tela.
const CORRECOES = [
  ['OS-2026-0008', 'Outro', 'Roteador/ONT'],
  ['OS-2026-0047', 'Positivo', 'Notebook'],
  ['OS-2026-0066', 'Videogamer', 'Xbox'],
];

export function acertarTipos() {
  let mudou = false;
  for (const [numero, errado, certo] of CORRECOES) {
    const e = db.prepare('SELECT e.id FROM equipamentos e JOIN ordens_servico os ON os.equipamento_id = e.id WHERE os.numero = ? AND TRIM(e.tipo) = ?').get(numero, errado);
    if (e) { db.prepare('UPDATE equipamentos SET tipo = ? WHERE id = ?').run(certo, e.id); mudou = true; }
  }
  const errados = db.prepare('SELECT DISTINCT tipo FROM equipamentos').all().filter(e => e.tipo && padronizarTipo(e.tipo) !== e.tipo);
  for (const { tipo } of errados) db.prepare('UPDATE equipamentos SET tipo = ? WHERE tipo = ?').run(padronizarTipo(tipo), tipo);
  return mudou || errados.length > 0;
}
