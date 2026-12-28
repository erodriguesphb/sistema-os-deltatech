// Aviso "Nova versão do sistema": quando publicamos uma mudança no site, todo aparelho com o
// sistema aberto descobre sozinho (confere a cada 1 minuto, ao voltar para a aba e ao voltar a
// internet) e mostra este aviso. Ao tocar em "Atualizar agora", grava tudo no aparelho,
// manda as mudanças pendentes para o GitHub e só então recarrega — nada se perde.
import { useEffect, useState } from 'react';
import { salvarAgora } from '../servidor/banco';
import { sincronizar } from '../servidor/sincronizar';
import { telaOS } from '../utils/edicaoOS';

/* global __VERSAO__ */
const VERSAO_ATUAL = typeof __VERSAO__ !== 'undefined' ? __VERSAO__ : 'dev';
const ADIAR_MS = 10 * 60 * 1000; // "Depois": volta a avisar em 10 minutos

async function versaoDoSite() {
  try {
    const r = await fetch(`versao.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return (await r.json()).versao || null;
  } catch { return null; }
}

export default function AvisoVersaoNova() {
  const [nova, setNova] = useState(false);
  const [adiadoAte, setAdiadoAte] = useState(0);
  const [atualizando, setAtualizando] = useState(false);

  useEffect(() => {
    if (VERSAO_ATUAL === 'dev') return; // no computador de desenvolvimento não confere
    let vivo = true;
    const conferir = async () => {
      if (document.visibilityState !== 'visible') return;
      const v = await versaoDoSite();
      if (vivo && v && v !== VERSAO_ATUAL) setNova(true);
    };
    conferir();
    const t = setInterval(conferir, 60 * 1000);
    const aoVoltar = () => document.visibilityState === 'visible' && conferir();
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', conferir);
    window.addEventListener('online', conferir);
    return () => {
      vivo = false; clearInterval(t);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', conferir);
      window.removeEventListener('online', conferir);
    };
  }, []);

  // Depois de adiar, volta a aparecer sozinho quando o tempo passar
  const [, setTique] = useState(0);
  useEffect(() => {
    if (!adiadoAte) return;
    const t = setTimeout(() => setTique(x => x + 1), Math.max(0, adiadoAte - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [adiadoAte]);

  async function atualizar() {
    const naNovaOS = /#\/ordens\/nova/.test(location.hash);
    if ((telaOS.temNaoSalvo?.() || naNovaOS) && !confirm(naNovaOS ? 'Você está abrindo uma OS nova. O que ainda não foi salvo se perde. Atualizar mesmo assim?' : 'Esta OS tem mudanças que ainda não foram salvas. Atualizar mesmo assim?')) return;
    setAtualizando(true);
    try { await salvarAgora(); } catch (_) {}
    // Manda o que estiver pendente para o GitHub (no máximo 15 s de espera)
    try { await Promise.race([sincronizar('versao-nova'), new Promise(r => setTimeout(r, 15000))]); } catch (_) {}
    location.reload();
  }

  if (!nova || Date.now() < adiadoAte) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 sm:bottom-6 z-[9999] flex justify-center px-3 pointer-events-none">
      <div role="alertdialog" aria-live="assertive"
        className="pointer-events-auto w-full max-w-md bg-white border border-blue-200 shadow-2xl rounded-2xl p-4 flex items-start gap-3">
        <div className="text-2xl leading-none">🚀</div>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-slate-800">Nova versão do sistema disponível</p>
          <p className="text-sm text-slate-500 mt-0.5">
            Atualize para receber as melhorias. O que você já salvou não se perde.
          </p>
          <div className="flex gap-2 mt-3">
            <button onClick={atualizar} disabled={atualizando}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg px-4 py-2">
              {atualizando ? 'Atualizando…' : 'Atualizar agora'}
            </button>
            {!atualizando && (
              <button onClick={() => setAdiadoAte(Date.now() + ADIAR_MS)}
                className="text-slate-500 hover:text-slate-700 text-sm font-medium rounded-lg px-3 py-2 hover:bg-slate-100">
                Depois
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
