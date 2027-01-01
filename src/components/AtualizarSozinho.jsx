// Quando chegam dados novos de outro aparelho, atualiza a tela sozinho (só o conteúdo, sem piscar).
// Só espera se a pessoa estiver no meio de um cadastro (digitando, janela aberta ou tela "Nova OS"),
// para não perder o que estava sendo digitado. Nesse caso mostra o aviso e atualiza assim que puder.
import { useEffect, useState } from 'react';
import { telaOS } from '../utils/edicaoOS';

let ultimaDigitacao = 0;
const marcar = () => { ultimaDigitacao = Date.now(); };

function estaEditando() {
  if (telaOS.temNaoSalvo?.()) return true;   // OS aberta com texto não salvo: a própria tela da OS avisa
  const a = document.activeElement;
  // A busca da Loja já abre com o cursor nela, à espera do leitor: vazia, não é alguém digitando
  const esperaLeitor = a?.hasAttribute?.('data-leitor') && !a.value;
  if (a && !esperaLeitor && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
  if (Date.now() - ultimaDigitacao < 60 * 1000) return true;              // digitou no último minuto
  if (/^#\/ordens\/nova/.test(location.hash)) return true;                // tela de Nova OS
  // alguma janela aberta (as janelas do sistema têm fundo escurecido: bg-black/...)
  if ([...document.querySelectorAll('[role="dialog"], .fixed.inset-0')].some(e => e.getAttribute('role') === 'dialog' || /bg-black\//.test(e.className))) return true;
  return false;
}

export default function AtualizarSozinho({ onAtualizar }) {
  const [pendente, setPendente] = useState(false);

  useEffect(() => {
    document.addEventListener('input', marcar, true);
    document.addEventListener('change', marcar, true);
    const chegou = () => setPendente(true);
    window.addEventListener('dados-sincronizados', chegou);
    return () => {
      document.removeEventListener('input', marcar, true);
      document.removeEventListener('change', marcar, true);
      window.removeEventListener('dados-sincronizados', chegou);
    };
  }, []);

  useEffect(() => {
    if (!pendente) return;
    const tentar = () => {
      if (document.visibilityState === 'visible' && !estaEditando()) { setPendente(false); onAtualizar?.(); }
    };
    tentar();
    const t = setInterval(tentar, 3000);
    return () => clearInterval(t);
  }, [pendente, onAtualizar]);

  if (!pendente || telaOS.temNaoSalvo?.()) return null;
  return (
    <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[9998] bg-slate-900 text-white text-sm rounded-xl shadow-xl px-4 py-3 flex items-center gap-3">
      <span>🔄 Chegaram dados novos. A tela atualiza quando você terminar o que está fazendo.</span>
      <button className="bg-blue-600 hover:bg-blue-700 rounded-lg px-3 py-1 font-semibold" onClick={() => {
        if (telaOS.temNaoSalvo?.() && !confirm('O que você escreveu nesta OS ainda não foi salvo e será perdido. Atualizar mesmo assim?')) return;
        setPendente(false); onAtualizar?.();
      }}>Atualizar agora</button>
    </div>
  );
}
