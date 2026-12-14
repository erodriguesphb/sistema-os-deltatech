/**
 * LembreteCupomModal.jsx
 * Envia o lembrete de pagamento pelo WhatsApp junto com a imagem do cupom térmico.
 *
 * Como o link wa.me só aceita texto, o fluxo no PC é:
 *   1. Gera a imagem do cupom (canvas)
 *   2. Copia a imagem para a área de transferência
 *   3. Abre a conversa do cliente com o texto pronto → usuário aperta Ctrl+V
 * Se a cópia não for possível (ex.: acesso via http://IP), a imagem é baixada.
 *
 * Props:
 *   os + itens  → usa os dados já carregados (tela da OS)
 *   osId        → busca a OS completa na API (Dashboard / sino)
 *   situacao    → 'amanha' | 'hoje' | 'atrasado' | ... (define o template)
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, CheckCircle2, AlertCircle, Download, ImageIcon, ExternalLink } from 'lucide-react';
import api from '../utils/api';
import { montarLembrete, tipoTemplatePorSituacao } from '../utils/whatsapp';
import { gerarImagemCupom } from '../utils/cupomImagem';

function podeCopiarImagem() {
  return window.isSecureContext && !!navigator.clipboard?.write && typeof window.ClipboardItem !== 'undefined';
}

export default function LembreteCupomModal({ os: osProp, itens: itensProp, osId, situacao, empresa, onClose }) {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro]             = useState('');
  const [osDados, setOsDados]       = useState(null);
  const [imagem, setImagem]         = useState(null);   // { blob, url }
  const [lembrete, setLembrete]     = useState(null);   // { msg, url }
  const [etapa, setEtapa]           = useState('pronto'); // pronto | enviando | copiado | baixado
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';

  useEffect(() => {
    let cancelado = false;
    let urlCriada = null;
    (async () => {
      try {
        let os = osProp, itens = itensProp;
        if (!os) {
          const { data } = await api.get(`/ordens/${osId}`);
          os = data;
          itens = data.itens || [];
        }
        const [lemb, img] = await Promise.all([
          montarLembrete(os, tipoTemplatePorSituacao(situacao), nomeEmpresa),
          gerarImagemCupom(os, itens, empresa),
        ]);
        urlCriada = img.url;
        if (cancelado) { URL.revokeObjectURL(img.url); return; }
        if (!lemb) throw new Error('Cliente sem telefone cadastrado. Cadastre o número antes de enviar o lembrete.');
        setOsDados(os);
        setLembrete(lemb);
        setImagem(img);
      } catch (e) {
        if (!cancelado) setErro(e.response?.data?.erro || e.message || 'Não foi possível gerar o cupom.');
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();
    return () => {
      cancelado = true;
      if (urlCriada) URL.revokeObjectURL(urlCriada);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fecha com ESC
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function baixarImagem() {
    const a = document.createElement('a');
    a.href = imagem.url;
    a.download = `cupom-${osDados?.numero || 'OS'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function abrirWhatsApp() {
    const win = window.open(lembrete.url, '_blank');
    if (win) win.opener = null;
  }

  async function enviar() {
    if (etapa === 'enviando') return;
    setEtapa('enviando');
    let copiou = false;
    if (podeCopiarImagem()) {
      try {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': imagem.blob })]);
        copiou = true;
      } catch (_) { /* cai para o download */ }
    }
    if (!copiou) baixarImagem();
    setEtapa(copiou ? 'copiado' : 'baixado');
    abrirWhatsApp();
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[90vh]">

        {/* Título */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <ImageIcon size={16} className="text-emerald-600"/>
            Lembrete + cupom {osDados?.numero ? `— ${osDados.numero}` : ''}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={18}/></button>
        </div>

        {/* Conteúdo */}
        <div className="overflow-y-auto flex-1 p-4 bg-slate-100 space-y-3">
          {carregando && (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-sm gap-2">
              <Loader2 size={24} className="animate-spin"/> Gerando imagem do cupom...
            </div>
          )}

          {!carregando && erro && (
            <div className="px-3 py-2 rounded-lg text-sm flex items-start gap-2 bg-red-50 text-red-700 border border-red-200">
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0"/> <span>{erro}</span>
            </div>
          )}

          {!carregando && !erro && imagem && (
            <>
              <img src={imagem.url} alt="Cupom" className="mx-auto w-56 rounded shadow-md bg-white"/>
              <div>
                <p className="text-xs font-semibold text-slate-500 mb-1">Mensagem que vai no WhatsApp:</p>
                <pre className="whitespace-pre-wrap break-words text-xs text-slate-700 bg-white rounded-lg p-3 border border-slate-200 font-sans">{lembrete.msg}</pre>
              </div>
            </>
          )}
        </div>

        {/* Instruções após enviar */}
        {(etapa === 'copiado' || etapa === 'baixado') && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg text-sm flex items-start gap-2 bg-green-50 text-green-800 border border-green-200">
            <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0"/>
            {etapa === 'copiado' ? (
              <span>
                <strong>Imagem copiada!</strong> Na conversa que abriu no WhatsApp:<br/>
                1. Aperte <strong>Enter</strong> para enviar o texto.<br/>
                2. Aperte <strong>Ctrl+V</strong> para colar o cupom e <strong>Enter</strong> de novo.
              </span>
            ) : (
              <span>
                <strong>Imagem salva em Downloads</strong> ({`cupom-${osDados?.numero || 'OS'}.png`}).<br/>
                Na conversa que abriu, envie o texto e depois anexe a imagem pelo clipe 📎.
              </span>
            )}
          </div>
        )}

        {/* Botões */}
        {!carregando && !erro && imagem && (
          <div className="p-4 space-y-2 border-t border-slate-100 mt-2">
            <button
              onClick={enviar}
              disabled={etapa === 'enviando'}
              className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1DA851] disabled:opacity-50 text-white font-semibold rounded-xl py-2.5 text-sm transition-colors shadow-sm"
            >
              {etapa === 'enviando' ? <Loader2 size={16} className="animate-spin"/> : <ExternalLink size={16}/>}
              {podeCopiarImagem() ? 'Copiar cupom e abrir WhatsApp' : 'Baixar cupom e abrir WhatsApp'}
            </button>
            <p className="text-center text-[11px] text-slate-400">
              Abrirá a conversa com <strong>{osDados?.cliente_nome || 'o cliente'}</strong>
            </p>
            <div className="flex gap-2">
              <button
                onClick={baixarImagem}
                className="flex-1 flex items-center justify-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium rounded-xl py-2 text-xs transition-colors"
              >
                <Download size={14}/> Só baixar a imagem
              </button>
              {(etapa === 'copiado' || etapa === 'baixado') && (
                <button
                  onClick={abrirWhatsApp}
                  className="flex-1 flex items-center justify-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-medium rounded-xl py-2 text-xs transition-colors"
                >
                  <ExternalLink size={14}/> Abrir WhatsApp de novo
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
