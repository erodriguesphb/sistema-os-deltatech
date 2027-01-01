// Etiqueta do aparelho (impressora térmica): nº da OS grande, cliente, aparelho, entrada e QR Code que abre a OS no sistema.
// Cola no aparelho ou no saquinho para achar rápido na bancada. Sem telefone e sem senha (fica à vista).
import { useState } from 'react';
import { X, Bluetooth, Printer, Loader2, CheckCircle2, AlertCircle, Tag } from 'lucide-react';
import { parseSQLiteDate } from '../utils/api';
import { svgQR } from '../utils/qrcode';
import { linkEtiqueta } from '../utils/linkEtiqueta';
import { BOBINAS, carregarBobina, salvarBobina, buildEtiqueta, connectBluetooth, supports } from '../utils/escpos';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBR = d => { try { return d ? parseSQLiteDate(d).toLocaleDateString('pt-BR') : ''; } catch { return ''; } };

function dadosEtiqueta(os, empresa) {
  return {
    numero: os.numero || '',
    cliente: os.cliente_nome || '—',
    equip: [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' '),
    entrada: `Entrada ${dataBR(os.data_entrada)}`,   // sem a previsão (pedido do dono, 11.6)
    loja: empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB',
  };
}

function Preview({ os, empresa, bobina }) {
  const d = dadosEtiqueta(os, empresa);
  const largura = bobina === '80' ? 280 : 200;
  return (
    <div style={{ width: largura, margin: '0 auto', background: '#fff', padding: '8px 6px 10px', fontFamily: 'Arial, sans-serif', color: '#000', textAlign: 'center', boxShadow: '0 1px 4px rgba(0,0,0,.15)' }}>
      <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 0.5 }}>{d.numero}</div>
      <div style={{ borderTop: '1.5px dashed #000', margin: '4px 0' }} />
      <div style={{ fontWeight: 800, fontSize: 13 }}>{d.cliente}</div>
      {d.equip && <div style={{ fontSize: 11 }}>{d.equip}</div>}
      <div style={{ fontSize: 10, marginTop: 2 }}>{d.entrada}</div>
      <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 2px' }} dangerouslySetInnerHTML={{ __html: svgQR(linkEtiqueta(d.numero), { tamanho: 104 }) }} />
      <div style={{ fontSize: 9 }}>{d.loja}</div>
    </div>
  );
}

export default function OSEtiqueta({ os, empresa = {}, onClose }) {
  const [bobina, setBobina] = useState(carregarBobina);
  const [status, setStatus] = useState('idle');
  const [mensagem, setMensagem] = useState('');
  const ocupado = status === 'connecting' || status === 'printing';
  const temBluetooth = supports.bluetooth();

  function escolherBobina(id) { setBobina(id); salvarBobina(id); }

  async function imprimirBluetooth() {
    setStatus('connecting'); setMensagem('Aguardando seleção da impressora...');
    try {
      const { device, char } = await connectBluetooth();
      setStatus('printing'); setMensagem(`Imprimindo em "${device.name || 'Impressora'}"...`);
      await buildEtiqueta(os, empresa, bobina).writeBluetooth(char);
      setStatus('success'); setMensagem('Etiqueta impressa!');
      setTimeout(onClose, 1500);
    } catch (err) {
      if (err.name === 'NotFoundError') setStatus('idle');
      else { setStatus('error'); setMensagem(err.message || 'Erro ao imprimir via Bluetooth.'); }
    }
  }

  function imprimirSistema() {
    const b = BOBINAS[bobina] || BOBINAS['58'];
    const d = dadosEtiqueta(os, empresa);
    const lateral = (b.papelMm - b.areaMm) / 2;
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><title>Etiqueta ${esc(d.numero)}</title>
<style id="page-size">@page { size: ${b.papelMm}mm 60mm; margin: 0; }</style>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family: Arial, sans-serif; color:#000; font-weight:700; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  #etq { width:${b.areaMm}mm; margin:0 ${lateral}mm; padding:1.5mm 0 3mm; text-align:center; }
  .num { font-size:${bobina === '80' ? 22 : 18}pt; font-weight:900; }
  .cli { font-size:${bobina === '80' ? 12 : 10.5}pt; font-weight:900; }
  .peq { font-size:8pt; }
  .div { border-top:1.5px dashed #000; margin:1mm 0; }
  #barra { position:fixed; top:0; left:0; right:0; background:#f1f5f9; border-bottom:1px solid #cbd5e1; padding:10px 12px; font:13px Arial; font-weight:400; }
  #barra button { background:#1d4ed8; color:#fff; border:none; border-radius:6px; padding:8px 16px; font-weight:bold; cursor:pointer; }
  @media screen { body { padding-top:70px; } }
  @media print { #barra { display:none!important; } }
</style></head><body>
<div id="barra"><button onclick="window.print()">🖨️ Imprimir</button> &nbsp; Bobina <b>${b.label}</b> · Margens: Nenhuma · Escala 100%</div>
<div id="etq">
  <div class="num">${esc(d.numero)}</div>
  <div class="div"></div>
  <div class="cli">${esc(d.cliente)}</div>
  ${d.equip ? `<div class="peq" style="font-size:9pt">${esc(d.equip)}</div>` : ''}
  <div class="peq" style="margin-top:0.5mm">${esc(d.entrada)}</div>
  <div style="display:flex;justify-content:center;margin:1mm 0 0.5mm">${svgQR(linkEtiqueta(d.numero), { tamanho: '28mm' })}</div>
  <div class="peq">${esc(d.loja)}</div>
</div>
<script>
  function ajustar(){ var el=document.getElementById('etq'); var mm=Math.ceil(el.getBoundingClientRect().height*25.4/96)+2;
    document.getElementById('page-size').textContent='@page { size: ${b.papelMm}mm '+mm+'mm; margin: 0; }'; }
  window.addEventListener('load', ajustar); window.addEventListener('beforeprint', ajustar);
</script>
</body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const win = window.open(url, '_blank');
    if (!win) alert('Popup bloqueado. Permita popups para este site e tente novamente.');
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Tag size={16} className="text-blue-600" /> Etiqueta do aparelho</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100">
          <p className="text-xs font-semibold text-slate-500 mb-1.5">Largura da bobina</p>
          <div className="grid grid-cols-2 gap-2">
            {Object.values(BOBINAS).map(opt => (
              <button key={opt.id} type="button" onClick={() => escolherBobina(opt.id)} disabled={ocupado}
                className={`rounded-lg border py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${bobina === opt.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto flex-1 py-4 px-2 bg-slate-100">
          <p className="text-center text-xs text-slate-400 mb-3">Prévia da etiqueta ({BOBINAS[bobina].label})</p>
          <Preview os={os} empresa={empresa} bobina={bobina} />
          <p className="text-center text-[11px] text-slate-400 mt-3 px-4">Aponte a câmera do celular para abrir a OS no sistema (pede o login). Sem telefone e sem senha do aparelho, porque a etiqueta fica à vista.</p>
        </div>

        {status !== 'idle' && (
          <div className={`mx-4 mt-3 px-3 py-2 rounded-lg text-sm flex items-start gap-2 ${status === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : status === 'error' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
            {status === 'success' && <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />}
            {status === 'error' && <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />}
            {ocupado && <Loader2 size={16} className="mt-0.5 flex-shrink-0 animate-spin" />}
            <span>{mensagem}</span>
          </div>
        )}

        <div className="p-4 space-y-2 border-t border-slate-100 mt-2">
          {temBluetooth && (
            <button onClick={imprimirBluetooth} disabled={ocupado}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl py-2.5 text-sm transition-colors">
              <Bluetooth size={16} /> Imprimir via Bluetooth
            </button>
          )}
          <button onClick={imprimirSistema} disabled={ocupado}
            className="w-full flex items-center justify-center gap-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-semibold rounded-xl py-2.5 text-sm transition-colors">
            <Printer size={16} /> {temBluetooth ? 'Imprimir via Sistema' : 'Imprimir'}
          </button>
        </div>
      </div>
    </div>
  );
}
