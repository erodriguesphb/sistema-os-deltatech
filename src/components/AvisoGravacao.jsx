// Avisos sobre os dados deste aparelho (Versão 10.8):
// - não consegui guardar (memória cheia) ou não consegui abrir os dados;
// - o sistema está aberto em mais de uma aba (sem internet, uma aba pode desfazer o que a outra fez).
import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import * as banco from '../servidor/banco';

// Só a primeira aba consegue a trava; as outras ficam na fila e, quando ela fecha, o aviso some
let outraAba = false;
const ouvintes = new Set();
const mudar = v => { outraAba = v; ouvintes.forEach(f => f(v)); };
if (typeof navigator !== 'undefined' && navigator.locks) {
  const segurar = () => { mudar(false); return new Promise(() => {}); };
  navigator.locks.request('sistema-os-aberto', { ifAvailable: true }, trava => {
    if (trava) return segurar();
    mudar(true);
    navigator.locks.request('sistema-os-aberto', segurar).catch(() => {});
  }).catch(() => {});
}

export default function AvisoGravacao() {
  const [falha, setFalha] = useState(banco.falhaAoGravar);
  const [aba, setAba] = useState(outraAba);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    const ver = () => setFalha(banco.falhaAoGravar);
    window.addEventListener('gravacao-no-aparelho', ver);
    ouvintes.add(setAba); setAba(outraAba); ver();
    return () => { window.removeEventListener('gravacao-no-aparelho', ver); ouvintes.delete(setAba); };
  }, []);

  if (!falha && (!aba || fechado)) return null;
  return (
    <div role="alert" className={`fixed top-0 inset-x-0 z-[9998] px-4 py-2 text-sm flex items-center justify-center gap-2 shadow ${falha ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900 border-b border-amber-300'}`}>
      <AlertTriangle size={16} className="flex-shrink-0" />
      <span>{falha
        ? (falha.banco ? falha.message : 'Não consegui guardar as mudanças neste aparelho (memória cheia?). Não feche o sistema: libere espaço e espere este aviso sumir.')
        : 'O sistema já está aberto em outra aba deste aparelho. Use uma só.'}</span>
      {!falha && <button type="button" aria-label="Fechar aviso" onClick={() => setFechado(true)} className="p-1 rounded hover:bg-amber-200"><X size={14} /></button>}
    </div>
  );
}
