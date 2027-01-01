// Ilustração automática da peça, adivinhada pelo título. Só aparece quando a peça não tem foto.
// Para um nome novo cair no desenho certo, acrescente a palavra em REGRAS (sem acento, minúsculas).
import {
  Cable, Usb, Monitor, MemoryStick, HardDrive, BatteryFull, Keyboard, Mouse, Plug, Fan, Droplet, CircuitBoard, Cpu,
  Camera, Speaker, Mic, Laptop, Shield, Wifi, Gamepad2, Printer, Wrench, Package, Headphones, CreditCard, Disc3, Zap,
} from 'lucide-react';

const T = {
  cabo:        { I: Cable,        nome: 'Cabo',             cor: '#0f766e' },
  usb:         { I: Usb,          nome: 'Conector',         cor: '#0369a1' },
  tela:        { I: Monitor,      nome: 'Tela',             cor: '#1d4ed8' },
  memoria:     { I: MemoryStick,  nome: 'Memória',          cor: '#15803d' },
  disco:       { I: HardDrive,    nome: 'Armazenamento',    cor: '#475569' },
  cartao:      { I: CreditCard,   nome: 'Cartão',           cor: '#475569' },
  bateria:     { I: BatteryFull,  nome: 'Bateria',          cor: '#16a34a' },
  teclado:     { I: Keyboard,     nome: 'Teclado',          cor: '#334155' },
  mouse:       { I: Mouse,        nome: 'Mouse',            cor: '#334155' },
  fonte:       { I: Plug,         nome: 'Fonte',            cor: '#b45309' },
  cooler:      { I: Fan,          nome: 'Cooler',           cor: '#0891b2' },
  pasta:       { I: Droplet,      nome: 'Pasta ou líquido', cor: '#64748b' },
  placa:       { I: CircuitBoard, nome: 'Placa',            cor: '#047857' },
  processador: { I: Cpu,          nome: 'Processador',      cor: '#7c3aed' },
  camera:      { I: Camera,       nome: 'Câmera',           cor: '#be185d' },
  som:         { I: Speaker,      nome: 'Alto-falante',     cor: '#c2410c' },
  microfone:   { I: Mic,          nome: 'Microfone',        cor: '#c2410c' },
  fone:        { I: Headphones,   nome: 'Fone',             cor: '#c2410c' },
  carcaca:     { I: Laptop,       nome: 'Carcaça',          cor: '#475569' },
  protecao:    { I: Shield,       nome: 'Capa ou película', cor: '#0284c7' },
  rede:        { I: Wifi,         nome: 'Rede',             cor: '#4f46e5' },
  controle:    { I: Gamepad2,     nome: 'Controle',         cor: '#7e22ce' },
  impressora:  { I: Printer,      nome: 'Impressora',       cor: '#334155' },
  midia:       { I: Disc3,        nome: 'Leitor de disco',  cor: '#64748b' },
  componente:  { I: Zap,          nome: 'Componente',       cor: '#ca8a04' },
  ferragem:    { I: Wrench,       nome: 'Ferragem',         cor: '#64748b' },
  outro:       { I: Package,      nome: 'Peça',             cor: '#2563eb' },
};

// A ordem importa: vale a primeira que bater. "Cabo flat da tela" é cabo; "Teclado notebook" é teclado.
const REGRAS = [
  ['cabo',        /\bcabos?\b|\bflats?\b|extensao|\bchicote/],
  ['pasta',       /pasta termica|thermal|\bcola\b|alcool|limpa contato|\bfluxo\b|silicone/],
  ['usb',         /conector|\bjack\b|\bdock\b|\bhub\b|adaptador|\bplug\b/],
  ['cartao',      /cartao|micro ?sd\b|pen ?drive/],
  ['protecao',    /pelicula|\bcapas?\b|capinha|\bcase\b/],
  ['fone',        /\bfones?\b|headset|headphone/],
  ['som',         /alto.?falante|speaker|caixa de som|buzzer|auricular/],
  ['microfone',   /microfone/],
  ['cooler',      /cooler|\bfan\b|ventoinha|ventilador|dissipador|water ?cooler/],
  ['bateria',     /bateria|\bpilhas?\b|\bcmos\b|cr ?2032|nobreak/],
  ['teclado',     /teclado|keyboard|keycap/],
  ['mouse',       /mouse|touch ?pad|trackpad/],
  ['camera',      /camera|webcam/],
  ['placa',       /\bplacas?\b|motherboard|\bgpu\b|\brtx\b|\bgtx\b/],
  ['memoria',     /memoria|\bram\b|\bddr ?\d?l?\b|so-?dimm/],
  ['disco',       /\bssd\b|\bhd\b|\bhdd\b|nvme|\bm\.?2\b|disco rigido/],
  ['processador', /processador|\bcpu\b|ryzen|\bcore i\d|\bi[3579]-\d|pentium|celeron|xeon/],
  ['componente',  /capacitor|resistor|mosfet|transistor|\bdiodo|\bfusivel|\bbios\b|\bchips?\b|\bci\b|indutor|\brele\b/],
  ['tela',        /\btelas?\b|display|\blcd\b|\bled\b|\boled\b|frontal|\btouch\b|monitor/],
  ['fonte',       /\bfontes?\b|carregador|power ?bank/],
  ['controle',    /controle|joystick|analogico|gamepad|dualshock|dualsense/],
  ['rede',        /wi-?fi|antena|roteador|repetidor|\brede\b|bluetooth|\brj ?45\b/],
  ['impressora',  /toner|cartucho|impressora|cabecote|\btinta\b/],
  ['midia',       /\bdvd\b|blu-?ray|leitor|drive optico/],
  ['ferragem',    /parafuso|dobradica|suporte|caddy|\bmola|gaveta/],
  ['carcaca',     /carcaca|tampa|moldura|gabinete|\bbase\b|palmrest|\baro\b/],
];

export const normalizar = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function tipoDaPeca(nome, categoria) {
  for (const texto of [nome, categoria]) {
    const t = normalizar(texto);
    const achou = t && REGRAS.find(([, re]) => re.test(t));
    if (achou) return achou[0];
  }
  return 'outro';
}

// Foto da peça; sem foto, a ilustração. A moldura (tamanho, cantos) vem em className.
export function FotoPeca({ produto, foto, icone = 40, className = '' }) {
  if (foto) return (
    <div className={`overflow-hidden flex items-center justify-center ${className}`} style={{ background: '#fff' }}>
      <img src={foto} alt={`Foto de ${produto.nome || 'peça'}`} className="w-full h-full object-contain" draggable={false} />
    </div>
  );
  const { I, nome, cor } = T[tipoDaPeca(produto.nome, produto.categoria)];
  return (
    <div className={`flex items-center justify-center ${className}`} title={nome}
      style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${cor} 20%, var(--card-bg)), color-mix(in srgb, ${cor} 7%, var(--card-bg)))` }}>
      <I size={icone} strokeWidth={1.5} style={{ color: `color-mix(in srgb, ${cor} 75%, #94a3b8)` }} aria-hidden="true" />
    </div>
  );
}
