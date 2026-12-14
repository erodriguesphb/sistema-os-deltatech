// Cartão "Link de acompanhamento" na tela da OS: copiar, abrir e enviar pelo WhatsApp.
import { useEffect, useState } from 'react';
import { Link2, Copy, Check, MessageCircle, ExternalLink, AlertTriangle } from 'lucide-react';
import { linkDaOS, estadoLink } from '../servidor/linkStatus';
import { useEmpresa } from '../context/EmpresaContext';

export default function LinkAcompanhamento({ os }) {
  const [info, setInfo] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const ctxEmpresa = useEmpresa();

  useEffect(() => {
    let vivo = true;
    linkDaOS(os).then(i => { if (vivo) setInfo(i); }).catch(() => {});
    return () => { vivo = false; };
  }, [os?.created_at, os?.status, os?.data_saida]);

  if (!info) return null;   // OS cancelada (ou ainda sem a chave da loja)

  if (info.expirado) {
    return (
      <div className="card">
        <h2 className="font-semibold text-slate-700 flex items-center gap-2"><Link2 size={16} /> Link de acompanhamento</h2>
        <p className="text-sm text-slate-500 mt-2">Expirou em {new Date(info.expiraEm).toLocaleDateString('pt-BR')} (fim da garantia).</p>
      </div>
    );
  }

  const copiar = async () => {
    try { await navigator.clipboard.writeText(info.url); }
    catch { window.prompt('Copie o link:', info.url); }
    setCopiado(true); setTimeout(() => setCopiado(false), 2000);
  };

  const primeiro = String(os.cliente_nome || '').trim().split(' ')[0];
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ');
  const emp = ctxEmpresa?.empresa || ctxEmpresa || {};
  const loja = String(emp.nome_fantasia || emp.nome_sistema || emp.razao_social || 'DELTATECHPHB').trim();
  const segmento = String(emp.segmento || 'Assistência Técnica').trim();
  const msg = [
    `Olá${primeiro ? `, ${primeiro}` : ''}! Aqui é da *${loja} ${segmento}* 🔧`,
    '',
    `Acompanhe o andamento ${equip ? `do seu *${equip}* ` : ''}(*${os.numero}*) pelo nosso link oficial:`,
    info.url,
    '',
    'Qualquer dúvida, é só responder esta mensagem.',
  ].join('\n');
  let tel = String(os.cliente_telefone || '').replace(/\D/g, '');
  if (tel && tel.length <= 11) tel = '55' + tel;
  // Sem telefone no cadastro: abre o WhatsApp com a mensagem pronta e você escolhe o contato
  const zap = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold text-slate-700 flex items-center gap-2 border-b pb-2"><Link2 size={16} /> Link de acompanhamento</h2>
      <p className="text-xs text-slate-500">O cliente abre e vê o status e a linha do tempo da OS{info.expiraEm ? `. Válido até ${new Date(info.expiraEm).toLocaleDateString('pt-BR')}` : ''}.</p>
      <div className="bg-slate-50 border rounded-lg px-3 py-2 text-xs text-slate-600 break-all select-all">{info.url}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copiar} className="btn-secondary flex items-center gap-1.5 text-sm">
          {copiado ? <><Check size={15} className="text-emerald-600" /> Copiado!</> : <><Copy size={15} /> Copiar link</>}
        </button>
        {(
          <a href={zap} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold bg-green-600 hover:bg-green-700 text-white rounded-lg px-3 py-2">
            <MessageCircle size={15} /> Enviar pelo WhatsApp
          </a>
        )}
        <a href={info.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800 px-2 py-2">
          <ExternalLink size={15} /> Ver como o cliente
        </a>
      </div>
      {!tel && (
        <p className="text-xs text-slate-500">Cliente sem telefone no cadastro: o WhatsApp vai abrir para você escolher o contato.</p>
      )}
      {estadoLink.erro && (
        <p className="text-xs text-amber-700 flex items-start gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {estadoLink.erro}</p>
      )}
    </div>
  );
}
