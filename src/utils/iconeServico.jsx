// Ícone e cor do serviço, adivinhados pelo nome (e, se o nome não ajudar, pela categoria).
// Para um nome novo cair no ícone certo, acrescente a palavra em REGRAS (sem acento, minúsculas).
import {
  MonitorDown, ShieldCheck, ScreenShare, MapPin, Microscope, Cpu, Laptop, Keyboard, Monitor, Gamepad2, Router, CircuitBoard,
  HardDrive, MemoryStick, BatteryFull, Power, Plug, DatabaseBackup, Fan, Printer, Smartphone, Wrench,
} from 'lucide-react';
import { normalizar } from './iconePeca';

const T = {
  formatacao: { I: MonitorDown,    nome: 'Formatação',       cor: '#1d4ed8' },
  seguranca:  { I: ShieldCheck,    nome: 'Segurança',        cor: '#15803d' },
  remoto:     { I: ScreenShare,    nome: 'Acesso remoto',    cor: '#0891b2' },
  visita:     { I: MapPin,         nome: 'Visita',           cor: '#be185d' },
  analise:    { I: Microscope,     nome: 'Análise técnica',  cor: '#7c3aed' },
  bios:       { I: Cpu,            nome: 'BIOS',             cor: '#6d28d9' },
  carcaca:    { I: Laptop,         nome: 'Carcaça',          cor: '#475569' },
  teclado:    { I: Keyboard,       nome: 'Teclado',          cor: '#334155' },
  tela:       { I: Monitor,        nome: 'Tela',             cor: '#0369a1' },
  videogame:  { I: Gamepad2,       nome: 'Videogame',        cor: '#7e22ce' },
  rede:       { I: Router,         nome: 'Rede',             cor: '#4f46e5' },
  disco:      { I: HardDrive,      nome: 'Armazenamento',    cor: '#0f766e' },
  memoria:    { I: MemoryStick,    nome: 'Memória',          cor: '#15803d' },
  bateria:    { I: BatteryFull,    nome: 'Bateria',          cor: '#16a34a' },
  botao:      { I: Power,          nome: 'Botão',            cor: '#dc2626' },
  energia:    { I: Plug,           nome: 'Energia',          cor: '#b45309' },
  placa:      { I: CircuitBoard,   nome: 'Placa',            cor: '#047857' },
  backup:     { I: DatabaseBackup, nome: 'Backup',           cor: '#0369a1' },
  limpeza:    { I: Fan,            nome: 'Manutenção',       cor: '#0891b2' },
  impressora: { I: Printer,        nome: 'Impressora',       cor: '#334155' },
  celular:    { I: Smartphone,     nome: 'Celular',          cor: '#c2410c' },
  outro:      { I: Wrench,         nome: 'Serviço',          cor: '#2563eb' },
};

// A ordem importa: vale a primeira que bater. "Formatação com backup" é formatação; "Troca de tela Xiaomi" é tela.
const REGRAS = [
  ['formatacao', /formata|windows|\blinux\b|sistema operacional/],
  ['seguranca',  /\bvirus|antivirus|malware|seguranca/],
  ['remoto',     /remoto/],
  ['visita',     /visita|extern[oa]|domicilio/],
  ['analise',    /analise|diagnostico/],
  ['bios',       /\bbios\b|regrava|firmware/],
  ['carcaca',    /dobradica|carcaca|moldura|\btampa/],
  ['teclado',    /teclado/],
  ['tela',       /\btelas?\b|display|\blcd\b|frontal/],
  ['videogame',  /xbox|playstation|\bps ?[1-5]\b|video ?game|nintendo|controle|joystick/],
  ['impressora', /impressora|cartucho|toner/],
  ['rede',       /roteador|\bon[tu]s?\b|telecom|wi-?fi|\bredes?\b/],
  ['disco',      /\bssd\b|\bhd\b|nvme/],
  ['memoria',    /memoria|\bram\b/],
  ['bateria',    /bateria/],
  ['botao',      /botao|\bpower\b/],
  ['energia',    /conector|\bfontes?\b|\bcarga\b|\bjack\b/],
  ['placa',      /\bplacas?\b|\bmb\b|solda|\bbga\b|curto/],
  ['backup',     /backup|recupera/],
  ['limpeza',    /manutencao|preventiva|limpeza|pasta termica|cooler/],
  ['celular',    /celular|smartphone|iphone|android|tablet/],
];

export function tipoDoServico(servico) {
  for (const texto of [servico.nome, servico.categoria]) {
    const t = normalizar(texto);
    const achou = t && REGRAS.find(([, re]) => re.test(t));
    if (achou) return T[achou[0]];
  }
  return T.outro;
}

// A moldura (tamanho, cantos) vem em className.
export function IconeServico({ servico, icone = 22, className = '' }) {
  const { I, nome, cor } = tipoDoServico(servico);
  return (
    <div className={`flex items-center justify-center flex-shrink-0 ${className}`} title={nome}
      style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${cor} 20%, var(--card-bg)), color-mix(in srgb, ${cor} 7%, var(--card-bg)))` }}>
      <I size={icone} strokeWidth={1.6} style={{ color: `color-mix(in srgb, ${cor} 75%, #94a3b8)` }} aria-hidden="true" />
    </div>
  );
}
