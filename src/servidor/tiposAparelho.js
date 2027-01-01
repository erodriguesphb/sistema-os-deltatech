// Junta nomes diferentes do mesmo tipo de aparelho já cadastrado (Desktop → CPU, Mini PC → CPU Mini).
// Roda ao sincronizar; se um aparelho em versão antiga gravar o nome velho, a próxima rodada acerta.
import db from './banco.js';
import { padronizarTipo } from '../utils/tiposEquipamento.js';

export function acertarTipos() {
  const errados = db.prepare('SELECT DISTINCT tipo FROM equipamentos').all().filter(e => e.tipo && padronizarTipo(e.tipo) !== e.tipo);
  for (const { tipo } of errados) db.prepare('UPDATE equipamentos SET tipo = ? WHERE tipo = ?').run(padronizarTipo(tipo), tipo);
  return errados.length > 0;
}
