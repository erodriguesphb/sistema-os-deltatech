// Comprovante de venda da Loja: abre ao confirmar a venda e pelo histórico.
// Pagamento, cliente e CPF são opcionais: só saem impressos, não mudam a venda nem entram em relatório.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bluetooth, CheckCircle2, MessageCircle, Printer, Receipt } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { useEmpresa } from '../context/EmpresaContext';
import { BOBINAS, carregarBobina, connectBluetooth, salvarBobina, supports } from '../utils/escpos';
import { imprimirTermica, paginaTermica } from '../utils/impressaoTermica';
import { comprovanteBluetooth, corpoComprovante, documentoFormatado, ehCNPJ, soCodigo, textoComprovante, trocoDe } from '../utils/comprovanteVenda';
import { lerNumeroBR } from '../utils/numeroBR';
import { normalizar } from '../utils/iconePeca';
import { PAGAMENTOS } from './FluxoStatus';
import Janela from './Janela';

const VAZIO = { forma_pagamento: '', recebido: '', cliente: '', documento: '' };

// Campo que procura nos clientes cadastrados enquanto digita. Também aceita um nome que não está no cadastro.
function CampoCliente({ id, rotulo, max, minimo, valor, onDigitar, onEscolher }) {
  const [achados, setAchados] = useState(null);      // null = lista fechada
  const [marcado, setMarcado] = useState(0);
  const espera = useRef(null), pedido = useRef(0);
  const fechar = () => { clearTimeout(espera.current); pedido.current++; setAchados(null); };
  useEffect(() => () => { clearTimeout(espera.current); pedido.current++; }, []);
  function digitar(v) {
    onDigitar(v); fechar();
    const busca = v.trim();
    if (busca.length < minimo) return;
    const n = pedido.current;
    // "maria souza" também acha "Maria José Souza": pede pela palavra maior e confere as outras aqui
    const palavras = /[a-z]/i.test(normalizar(busca)) && !/\d/.test(busca) ? normalizar(busca).split(/\s+/) : [];
    const pedir = palavras.length ? [...palavras].sort((a, b) => b.length - a.length)[0] : busca;
    espera.current = setTimeout(() => api.get(`/clientes?busca=${encodeURIComponent(pedir)}`)
      .then(r => { if (n === pedido.current) { setMarcado(0); setAchados(r.data.filter(c => palavras.every(p => normalizar(`${c.nome} ${c.email || ''}`).includes(p))).slice(0, 6)); } }).catch(() => {}), 200);
  }
  const escolher = c => { fechar(); onEscolher(c); };
  function tecla(e) {
    if (!achados?.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setMarcado(m => (m + (e.key === 'ArrowDown' ? 1 : -1) + achados.length) % achados.length); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(achados[marcado]); }
    else if (e.key === 'Escape') { e.preventDefault(); fechar(); }
  }
  return (
    <div className="relative">
      <label className="label" htmlFor={id}>{rotulo}</label>
      <input id={id} maxLength={max} autoComplete="off" role="combobox" aria-expanded={!!achados?.length} aria-controls={`${id}-lista`} className="input-field" value={valor}
        onChange={e => digitar(e.target.value)} onKeyDown={tecla} onBlur={fechar}/>
      {achados?.length > 0 && (
        <ul id={`${id}-lista`} role="listbox" className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto py-1">
          {achados.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === marcado} onMouseDown={e => e.preventDefault()} onClick={() => escolher(c)}
              className={`px-3 py-2 cursor-pointer hover:bg-blue-50 ${i === marcado ? 'bg-blue-50' : ''}`}>
              <p className="text-sm font-semibold text-slate-700 break-words">{c.nome}</p>
              <p className="text-xs text-slate-500">{[c.cpf_cnpj ? documentoFormatado(c.cpf_cnpj) : 'Sem CPF/CNPJ no cadastro', c.telefone].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ComprovanteVenda({ grupo, nova, onFechar }) {
  const { empresa } = useEmpresa();
  const [venda, setVenda] = useState(null);
  const [campos, setCampos] = useState(VAZIO);
  const [bobina, setBobina] = useState(carregarBobina);
  const [aviso, setAviso] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [altura, setAltura] = useState(500);
  const docDoCadastro = useRef('');     // CPF/CNPJ que veio do cadastro: se o nome mudar, ele sai junto
  const gravado = useRef(JSON.stringify(VAZIO));

  useEffect(() => {
    api.get(`/loja/vendas/comprovante/${grupo}`).then(({ data }) => {
      const c = { forma_pagamento: data.forma_pagamento || '', recebido: data.recebido ? String(data.recebido).replace('.', ',') : '', cliente: data.cliente || '', documento: data.documento || '' };
      gravado.current = JSON.stringify(c);
      docDoCadastro.current = c.documento;
      setCampos(c); setVenda(data);
    }).catch(e => setErro(e.response?.data?.erro || 'Não consegui abrir o comprovante.'));
  }, [grupo]);

  const mudar = (c, v) => { setAviso(''); setCampos(x => ({ ...x, [c]: v })); };
  // Nome trocado à mão: o CPF do cliente anterior não pode ficar no comprovante
  function digitarNome(v) {
    setAviso('');
    setCampos(x => ({ ...x, cliente: v, documento: docDoCadastro.current && x.documento === docDoCadastro.current ? '' : x.documento }));
  }
  function escolherCliente(c) {
    const doc = c.cpf_cnpj ? documentoFormatado(c.cpf_cnpj) : '', antigo = docDoCadastro.current;
    docDoCadastro.current = doc;
    setAviso('');
    setCampos(x => ({ ...x, cliente: c.nome, documento: doc || (x.documento === antigo ? '' : x.documento) }));
  }
  const dados = { ...campos, recebido: campos.forma_pagamento === 'Dinheiro' ? lerNumeroBR(campos.recebido) : 0 };
  const c = venda && { ...venda, ...dados };
  const doc = soCodigo(campos.documento);
  const faltaDinheiro = c && dados.recebido > 0 && dados.recebido < c.total;
  const pagina = c && { titulo: `Comprovante ${c.numero}`, corpo: corpoComprovante(c, empresa), bobina };

  async function gravar() {
    const agora = JSON.stringify(campos);
    if (!venda || agora === gravado.current) return true;
    try { await api.put(`/loja/vendas/comprovante/${grupo}`, dados); gravado.current = agora; return true; }
    catch (e) { setErro(e.response?.data?.erro || 'Não consegui guardar o pagamento e o cliente deste comprovante.'); return false; }
  }
  async function fechar() { if (await gravar() || confirm('Não consegui guardar o que você preencheu. Fechar mesmo assim?')) onFechar(); }

  // A janela abre antes de gravar: depois de uma espera, o navegador bloqueia
  function imprimir() { imprimirTermica(pagina); gravar(); }
  function whatsapp() { window.open(`https://wa.me/?text=${encodeURIComponent(textoComprovante(c, empresa))}`, '_blank', 'noopener,noreferrer'); gravar(); }
  async function bluetooth() {
    setOcupado(true); setErro(''); setAviso('Escolha a impressora...');
    try {
      const { char } = await connectBluetooth();
      setAviso('Imprimindo...');
      await (await comprovanteBluetooth(c, empresa, bobina)).writeBluetooth(char);
      setAviso('Comprovante impresso.');
      gravar();
    } catch (e) { setAviso(''); if (e.name !== 'NotFoundError') setErro(e.message || 'Não consegui imprimir pelo Bluetooth.'); }
    setOcupado(false);
  }

  return (
    <Janela titulo="Comprovante de venda" icone={Receipt} larga="max-w-4xl" onFechar={fechar}>
      {!venda ? <p className="p-10 text-center text-sm text-slate-500">{erro || 'Abrindo...'}</p> : (
        <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-2 overflow-y-auto md:overflow-hidden">
          <div className="p-5 space-y-4 md:overflow-y-auto">
            {nova && <p className="flex items-center gap-2 text-sm font-semibold text-green-700"><CheckCircle2 size={18}/> Venda confirmada · {fmt.moeda(venda.total)}</p>}
            <div>
              <p className="label">Forma de pagamento (opcional)</p>
              <div className="flex gap-2 flex-wrap">
                {PAGAMENTOS.map(f => (
                  <button key={f} type="button" aria-pressed={campos.forma_pagamento === f} onClick={() => mudar('forma_pagamento', campos.forma_pagamento === f ? '' : f)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${campos.forma_pagamento === f ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{f}</button>
                ))}
              </div>
            </div>
            {campos.forma_pagamento === 'Dinheiro' && (
              <div>
                <label className="label" htmlFor="cv-recebido">Valor recebido (para o troco)</label>
                <div className="flex items-center gap-3">
                  <input id="cv-recebido" inputMode="decimal" className="input-field !w-32" placeholder="0,00" value={campos.recebido} onChange={e => mudar('recebido', e.target.value)}/>
                  {trocoDe(c) > 0 && <span className="text-lg font-bold text-green-700">Troco: {fmt.moeda(trocoDe(c))}</span>}
                  {faltaDinheiro && <span className="text-sm text-orange-700">Menor que o total.</span>}
                </div>
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <CampoCliente id="cv-cliente" rotulo="Cliente (opcional)" max={120} minimo={2} valor={campos.cliente} onDigitar={digitarNome} onEscolher={escolherCliente}/>
              <CampoCliente id="cv-doc" rotulo="CPF ou CNPJ (opcional)" max={20} minimo={3} valor={campos.documento} onDigitar={v => mudar('documento', v)} onEscolher={escolherCliente}/>
            </div>
            {doc && doc.length !== 11 && doc.length !== 14 && <p className="text-xs text-orange-700">Confira o número: CPF tem 11 dígitos e CNPJ tem 14.</p>}
            {ehCNPJ(doc) && <p className="text-sm text-orange-800 bg-orange-50 rounded-lg p-3 flex gap-2"><AlertTriangle size={16} className="flex-shrink-0 mt-0.5"/> Venda para empresa precisa de nota fiscal. Este comprovante não substitui a nota.</p>}
            <div>
              <p className="label">Largura da bobina</p>
              <div className="grid grid-cols-2 gap-2">
                {Object.values(BOBINAS).map(b => (
                  <button key={b.id} type="button" aria-pressed={bobina === b.id} onClick={() => { setBobina(b.id); salvarBobina(b.id); }}
                    className={`rounded-lg border py-2 text-sm font-semibold ${bobina === b.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{b.label}</button>
                ))}
              </div>
            </div>
            {erro && <p className="text-sm text-red-600" role="alert">{erro}</p>}
            {aviso && <p className="text-sm text-blue-700" role="status">{aviso}</p>}
            <div className="space-y-2">
              <button type="button" onClick={imprimir} disabled={ocupado} className="btn-primary w-full justify-center !py-3"><Printer size={16}/> Imprimir</button>
              <div className="flex gap-2">
                {supports.bluetooth() && <button type="button" onClick={bluetooth} disabled={ocupado} className="btn-secondary flex-1 justify-center"><Bluetooth size={16}/> Bluetooth</button>}
                <button type="button" onClick={whatsapp} disabled={ocupado} className="btn-secondary flex-1 justify-center"><MessageCircle size={16}/> WhatsApp</button>
              </div>
              <button type="button" onClick={fechar} disabled={ocupado} className="w-full text-sm text-slate-500 hover:text-slate-700 py-2">{nova ? 'Fechar sem imprimir' : 'Fechar'}</button>
            </div>
          </div>
          <div className="bg-slate-100 p-4 md:overflow-y-auto">
            <iframe title="Prévia do comprovante" srcDoc={paginaTermica({ ...pagina, previa: true })} scrolling="no" onLoad={e => setAltura(e.target.contentDocument.getElementById('cupom').offsetHeight + 8)}
              style={{ width: `${BOBINAS[bobina].papelMm}mm`, height: altura, border: 0 }} className="block mx-auto bg-white shadow-lg max-w-full"/>
          </div>
        </div>
      )}
    </Janela>
  );
}
