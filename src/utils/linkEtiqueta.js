// Endereço do QR Code da etiqueta: abre a OS dentro do sistema (pede o login).
// Leva só o número da OS. Não é o link do cliente (linkDaOS, em servidor/linkStatus.js).
// Sempre o site publicado: a etiqueta é lida pelo celular, que não enxerga o "localhost" deste computador.
const SITE = 'https://erodriguesphb.github.io/sistema-os-deltatech/';

export const linkEtiqueta = numero => (numero ? `${SITE}#/etiqueta/${encodeURIComponent(numero)}` : '');
