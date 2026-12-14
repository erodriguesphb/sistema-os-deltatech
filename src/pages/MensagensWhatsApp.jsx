import { useEffect, useState } from 'react';
import { MessageCircle, Save, RotateCcw, Info } from 'lucide-react';
import api from '../utils/api';
import { invalidarCacheTemplates, montarMensagem } from '../utils/whatsapp';

const PADROES = {
  um_dia_antes: 'Olá {cliente}, tudo bem? 👋\n\nPassando para lembrar que amanhã ({data_pagamento}) é a data combinada para o pagamento da sua OS {numero_os} no valor de {valor_total}.\n\nReferente a: {equipamento}\nProblema: {problema}\n\nQualquer dúvida estou à disposição.\n\nObrigado!\n{nome_empresa}',
  no_dia: 'Olá {cliente}, tudo bem? 👋\n\nPassando para lembrar que hoje é a data combinada para o pagamento da sua OS {numero_os} no valor de {valor_total}.\n\nReferente a: {equipamento}\nProblema: {problema}\n\nQualquer dúvida estou à disposição.\n\nObrigado!\n{nome_empresa}',
  atrasado: 'Olá {cliente}, tudo bem? 👋\n\nNotei que o pagamento da sua OS {numero_os} no valor de {valor_total} (combinado para {data_pagamento}) ainda não foi efetuado.\n\nReferente a: {equipamento}\n\nPoderia me confirmar uma nova previsão? Estou à disposição para ajudar.\n\nObrigado!\n{nome_empresa}',
};

const VARIAVEIS = [
  { tag: '{cliente}',         desc: 'Nome do cliente' },
  { tag: '{numero_os}',       desc: 'Número da OS (ex: OS-2026-0042)' },
  { tag: '{valor_total}',     desc: 'Valor total da OS formatado em R$' },
  { tag: '{data_pagamento}',  desc: 'Data prometida (DD/MM/AAAA)' },
  { tag: '{equipamento}',     desc: 'Marca + modelo do equipamento' },
  { tag: '{problema}',        desc: 'Problema descrito na OS' },
  { tag: '{nome_empresa}',    desc: 'Nome da sua empresa' },
];

const EXEMPLO_OS = {
  cliente_nome: 'João da Silva',
  numero: 'OS-2026-0042',
  valor_total: 350,
  data_pagamento_prometida: '2026-04-30',
  equip_marca: 'Samsung',
  equip_modelo: 'Galaxy A54',
  problema_descrito: 'Tela trincada e bateria viciada',
  nome_empresa: 'DELTATECHPHB',
};

function CardTemplate({ titulo, descricao, valor, onChange, onResetar, cor }) {
  const corMap = {
    amber:   { border:'border-amber-300',   header:'bg-amber-50',   text:'text-amber-800',   ring:'focus:ring-amber-400' },
    red:     { border:'border-red-300',     header:'bg-red-50',     text:'text-red-800',     ring:'focus:ring-red-400' },
    orange:  { border:'border-orange-300',  header:'bg-orange-50',  text:'text-orange-800',  ring:'focus:ring-orange-400' },
  };
  const cc = corMap[cor];
  const previa = montarMensagem(valor, EXEMPLO_OS);
  return (
    <div className={`card p-0 overflow-hidden border-2 ${cc.border}`}>
      <div className={`px-4 py-3 ${cc.header} border-b ${cc.border} flex items-center justify-between`}>
        <div>
          <h3 className={`font-semibold ${cc.text}`}>{titulo}</h3>
          <p className="text-xs text-slate-600 mt-0.5">{descricao}</p>
        </div>
        <button
          type="button"
          onClick={onResetar}
          className="text-xs flex items-center gap-1 text-slate-500 hover:text-slate-800"
          title="Restaurar mensagem padrão"
        >
          <RotateCcw size={13}/> Padrão
        </button>
      </div>
      <div className="p-4 space-y-3">
        <textarea
          value={valor}
          onChange={e => onChange(e.target.value)}
          rows={9}
          className={`input-field font-mono text-xs ${cc.ring}`}
          placeholder="Escreva sua mensagem aqui..."
        />
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <p className="text-xs font-semibold text-slate-500 mb-1">Pré-visualização (com dados de exemplo):</p>
          <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans">{previa || <span className="italic text-slate-400">— vazio —</span>}</pre>
        </div>
      </div>
    </div>
  );
}

export default function MensagensWhatsApp() {
  const [templates, setTemplates] = useState({ um_dia_antes:'', no_dia:'', atrasado:'' });
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando]   = useState(false);
  const [salvo, setSalvo]         = useState(false);

  useEffect(() => {
    api.get('/configuracoes/whatsapp-templates')
      .then(r => setTemplates({
        um_dia_antes: r.data?.um_dia_antes || '',
        no_dia:       r.data?.no_dia       || '',
        atrasado:     r.data?.atrasado     || '',
      }))
      .finally(() => setCarregando(false));
  }, []);

  async function salvar() {
    setSalvando(true);
    setSalvo(false);
    try {
      await api.put('/configuracoes/whatsapp-templates', templates);
      invalidarCacheTemplates();
      setSalvo(true);
      setTimeout(() => setSalvo(false), 2500);
    } catch (e) {
      alert(e.response?.data?.erro || 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700"/></div>;

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <MessageCircle size={22} className="text-emerald-600"/>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Mensagens de WhatsApp</h1>
            <p className="text-slate-500 text-sm">Personalize os lembretes automáticos de pagamento</p>
          </div>
        </div>
        <button onClick={salvar} disabled={salvando} className="btn-primary">
          <Save size={15}/> {salvando ? 'Salvando...' : 'Salvar tudo'}
        </button>
      </div>

      {salvo && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2 rounded-lg text-sm">
          ✓ Mensagens salvas com sucesso!
        </div>
      )}

      {/* Variáveis disponíveis */}
      <div className="card bg-blue-50 border-blue-200">
        <div className="flex items-start gap-3">
          <Info size={18} className="text-blue-600 flex-shrink-0 mt-0.5"/>
          <div className="flex-1">
            <h3 className="font-semibold text-blue-800 text-sm mb-2">Variáveis disponíveis</h3>
            <p className="text-xs text-blue-700 mb-3">Use estas tags entre chaves no texto. Elas serão trocadas automaticamente pelos dados de cada OS.</p>
            <div className="grid sm:grid-cols-2 gap-1.5">
              {VARIAVEIS.map(v => (
                <div key={v.tag} className="flex items-baseline gap-2 text-xs">
                  <code className="bg-white px-1.5 py-0.5 rounded border border-blue-200 text-blue-700 font-mono">{v.tag}</code>
                  <span className="text-slate-600">{v.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <CardTemplate
        cor="amber"
        titulo="Lembrete enviado 1 dia antes"
        descricao="Mensagem para o cliente quando faltar 1 dia para o vencimento"
        valor={templates.um_dia_antes}
        onChange={v => setTemplates(t => ({ ...t, um_dia_antes: v }))}
        onResetar={() => setTemplates(t => ({ ...t, um_dia_antes: PADROES.um_dia_antes }))}
      />
      <CardTemplate
        cor="red"
        titulo="Lembrete enviado no dia do pagamento"
        descricao="Mensagem para o cliente no dia combinado para pagar"
        valor={templates.no_dia}
        onChange={v => setTemplates(t => ({ ...t, no_dia: v }))}
        onResetar={() => setTemplates(t => ({ ...t, no_dia: PADROES.no_dia }))}
      />
      <CardTemplate
        cor="orange"
        titulo="Cobrança quando estiver atrasado"
        descricao="Mensagem após a data combinada se o pagamento não foi feito"
        valor={templates.atrasado}
        onChange={v => setTemplates(t => ({ ...t, atrasado: v }))}
        onResetar={() => setTemplates(t => ({ ...t, atrasado: PADROES.atrasado }))}
      />

      <div className="flex justify-end">
        <button onClick={salvar} disabled={salvando} className="btn-primary">
          <Save size={15}/> {salvando ? 'Salvando...' : 'Salvar tudo'}
        </button>
      </div>
    </div>
  );
}
