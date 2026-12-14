// Minúsculo e sem acento — para buscas que ignoram "José"/"jose"/"JOSÉ"
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
