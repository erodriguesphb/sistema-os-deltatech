// Ícone de cada tipo de aparelho (cartões de OS e escolha de ícone ao criar um tipo novo).
// 1) Se o tipo foi criado com um ícone escolhido, vale o escolhido (configuracoes 'tipos_equipamento_icones').
// 2) Senão, o ícone é adivinhado pelo nome do tipo (e pela marca/modelo, se o tipo não ajudar).
import {
  Smartphone, Laptop, Tablet, Gamepad2, Watch, Tv, Monitor, PcCase, Router, Printer, Speaker, Headphones,
  Camera, Cctv, Projector, Keyboard, Mouse, HardDrive, MemoryStick, CircuitBoard, Plug, BatteryCharging,
  Server, Fan, Refrigerator, WashingMachine, Microwave, AirVent, ScanLine, Webcam, Radio, Car, Wrench,
} from 'lucide-react';

// Ícones que dá para escolher (chave gravada → ícone e nome)
export const ICONES_APARELHO = {
  celular:      { I: Smartphone,      nome: 'Celular' },
  notebook:     { I: Laptop,          nome: 'Notebook' },
  tablet:       { I: Tablet,          nome: 'Tablet' },
  cpu:          { I: PcCase,          nome: 'CPU / gabinete' },
  monitor:      { I: Monitor,         nome: 'Monitor' },
  tv:           { I: Tv,              nome: 'TV' },
  videogame:    { I: Gamepad2,        nome: 'Videogame / controle' },
  relogio:      { I: Watch,           nome: 'Relógio' },
  roteador:     { I: Router,          nome: 'Roteador / ONT' },
  impressora:   { I: Printer,         nome: 'Impressora' },
  som:          { I: Speaker,         nome: 'Caixa de som' },
  fone:         { I: Headphones,      nome: 'Fone' },
  camera:       { I: Camera,          nome: 'Câmera' },
  cftv:         { I: Cctv,            nome: 'CFTV / DVR' },
  projetor:     { I: Projector,       nome: 'Projetor' },
  teclado:      { I: Keyboard,        nome: 'Teclado' },
  mouse:        { I: Mouse,           nome: 'Mouse' },
  hd:           { I: HardDrive,       nome: 'HD / SSD' },
  memoria:      { I: MemoryStick,     nome: 'Memória / pendrive' },
  placa:        { I: CircuitBoard,    nome: 'Placa' },
  fonte:        { I: Plug,            nome: 'Fonte / carregador' },
  bateria:      { I: BatteryCharging, nome: 'Bateria / nobreak' },
  servidor:     { I: Server,          nome: 'Servidor' },
  ventilador:   { I: Fan,             nome: 'Ventilador' },
  geladeira:    { I: Refrigerator,    nome: 'Geladeira' },
  lavadora:     { I: WashingMachine,  nome: 'Máquina de lavar' },
  microondas:   { I: Microwave,       nome: 'Micro-ondas' },
  ar:           { I: AirVent,         nome: 'Ar-condicionado' },
  scanner:      { I: ScanLine,        nome: 'Scanner' },
  webcam:       { I: Webcam,          nome: 'Webcam' },
  radio:        { I: Radio,           nome: 'Rádio' },
  carro:        { I: Car,             nome: 'Automotivo' },
  outro:        { I: Wrench,          nome: 'Outro' },
};

// Palavras → ícone (a ordem importa: o primeiro que bater vale)
const REGRAS = [
  ['notebook',   /note ?book|laptop|macbook|chromebook|ultrabook|netbook/],
  ['tablet',     /tablet|ipad|tab ?s\d|galaxy tab/],
  ['relogio',    /smart ?watch|relogio|apple watch|mi band|smartband|pulseira/],
  ['videogame',  /video ?game|console|playstation|\bps ?[1-5]\b|\bpsp\b|ps vita|xbox|nintendo|switch(?!.*(rede|porta|giga|poe))|wii|sega|super nes|\bsnes\b|controle|joystick|gamepad/],
  ['fone',       /\bfones?\b|headset|headphone|earphone|earbud|airpod|auricular/],
  ['celular',    /celular|smart ?phone|iphone|telefone|galaxy|redmi|xiaomi|motorola|\bmoto\b/],
  ['cpu',        /\bcpu\b|gabinete|desktop|computador|\bpc\b|torre|mini ?pc|workstation/],
  ['servidor',   /servidor|server|\bnas\b/],
  ['monitor',    /monitor|all[ -]?in[ -]?one|\baio\b|imac|tela/],
  ['tv',         /\btv\b|televis|smart ?tv/],
  ['projetor',   /projetor|data ?show/],
  ['roteador',   /roteador|router|\bont\b|modem|wi-?fi|repetidor|switch.*(rede|porta|giga|poe)|access point/],
  ['cftv',       /cftv|\bdvr\b|\bnvr\b|camera de seguranca|camera ip/],
  ['webcam',     /webcam/],
  ['camera',     /camera|filmadora|gopro|dslr/],
  ['impressora', /impressora|multifuncional|printer|plotter/],
  ['scanner',    /scanner/],
  ['som',        /caixa de som|caixa acustica|speaker|soundbar|\bsom\b|amplificador|mesa de som|jbl|microfone/],
  ['radio',      /radio/],
  ['teclado',    /teclado|keyboard/],
  ['mouse',      /mouse/],
  ['hd',         /\bhd\b|\bssd\b|hd externo|disco/],
  ['memoria',    /memoria|pen ?drive|cartao de memoria|\bram\b/],
  ['placa',      /placa|motherboard|processador|chip/],
  ['bateria',    /bateria|nobreak|no-break|estabilizador|power ?bank/],
  ['fonte',      /fonte|carregador|cabo|adaptador/],
  ['ventilador', /ventilador|cooler/],
  ['geladeira',  /geladeira|freezer|refrigerador/],
  ['lavadora',   /maquina de lavar|lavadora|lava ?e ?seca/],
  ['microondas', /micro-?ondas/],
  ['ar',         /ar condicionado|ar-condicionado|split/],
  ['carro',      /automotiv|carro|som automotivo|central multimidia/],
];

const normalizar = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

export function adivinharIcone(...textos) {
  for (const texto of textos) {
    const t = normalizar(texto);
    if (!t) continue;
    for (const [chave, re] of REGRAS) if (re.test(t)) return chave;
  }
  return 'outro';
}

// Chave do ícone de um aparelho: o escolhido para o tipo, ou o adivinhado
export function chaveIcone(tipo, escolhidos = {}, ...extras) {
  const k = normalizar(tipo);
  const escolhido = Object.entries(escolhidos || {}).find(([nome]) => normalizar(nome) === k)?.[1];
  if (escolhido && ICONES_APARELHO[escolhido]) return escolhido;
  return adivinharIcone(tipo, ...extras);
}

export function IconeAparelho({ tipo, escolhidos, extras = [], size = 15, className }) {
  const { I } = ICONES_APARELHO[chaveIcone(tipo, escolhidos, ...extras)] || ICONES_APARELHO.outro;
  return <I size={size} className={className} />;
}
