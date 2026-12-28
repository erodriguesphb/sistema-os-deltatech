// Aviso do teto do MEI e da declaração anual (Painel e Relatórios, só Administrador).
// Tranquilo: uma linha discreta. Perto, passou ou declaração vencendo: destaque.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, AlertTriangle, ArrowRight } from 'lucide-react';
import api, { fmt } from '../utils/api';

export const NIVEIS = {
  ok:       { titulo: 'Tranquilo',            barra: 'bg-emerald-500', texto: 'text-emerald-700', caixa: 'border-slate-200 bg-white' },
  atencao:  { titulo: 'Atenção',              barra: 'bg-amber-500',   texto: 'text-amber-700',   caixa: 'border-amber-300 bg-amber-50' },
  perigo:   { titulo: 'Quase no teto',        barra: 'bg-orange-500',  texto: 'text-orange-700',  caixa: 'border-orange-300 bg-orange-50' },
  passou:   { titulo: 'Passou do teto',       barra: 'bg-red-500',     texto: 'text-red-700',     caixa: 'border-red-300 bg-red-50' },
  passou20: { titulo: 'Passou mais de 20%',   barra: 'bg-red-700',     texto: 'text-red-800',     caixa: 'border-red-500 bg-red-50' },
};

// Frase do que está acontecendo e do que fazer
export function fraseMEI(s) {
  if (s.nivel === 'passou20') return `Passou do teto em mais de 20%. Procure o contador agora: o imposto pode ser cobrado desde o começo do ano. Prazo para comunicar: ${s.prazo}.`;
  if (s.nivel === 'passou') return `Passou do teto de ${fmt.moeda(s.teto)}. Procure o contador: há uma diferença de imposto a pagar. Prazo para comunicar: ${s.prazo}.`;
  if (s.nivel === 'perigo') return `Faltam só ${fmt.moeda(s.falta)} para o teto. Fale com o contador antes de passar.`;
  if (s.nivel === 'atencao' && s.pct < 70) return `Nesse ritmo, o ano fecha em ${fmt.moeda(s.previsao)}, acima do teto de ${fmt.moeda(s.teto)}.`;
  if (s.nivel === 'atencao') return `Já usou boa parte do teto. Ainda cabem ${fmt.moeda(s.falta)} até dezembro.`;
  return `Você está dentro do limite. Ainda cabem ${fmt.moeda(s.falta)} até dezembro.`;
}

function Caixa({ nivel, titulo, children, onAbrir, ano }) {
  const n = NIVEIS[nivel], Icone = nivel === 'ok' ? ShieldCheck : AlertTriangle;
  const classe = `w-full text-left flex items-center gap-3 rounded-xl border px-4 py-2.5 text-sm hover:shadow-sm transition-shadow print:hidden ${n.caixa}`;
  const dentro = (<>
    <Icone size={18} className={`shrink-0 ${n.texto}`} />
    <span className="flex-1 min-w-0"><strong className={n.texto}>{titulo}</strong> <span className="text-slate-600">{children}</span></span>
    <ArrowRight size={15} className="shrink-0 text-slate-400" />
  </>);
  return onAbrir ? <button type="button" onClick={() => onAbrir(ano)} className={classe}>{dentro}</button>
    : <Link to={`/relatorios?mei=${ano}`} className={classe}>{dentro}</Link>;
}

export default function MeiAviso({ ocultarValores = false, onAbrir }) {
  const [r, setR] = useState(null);
  useEffect(() => {
    const carregar = () => api.get('/mei/resumo').then(x => setR(x.data)).catch(() => {});
    carregar();
    window.addEventListener('os-atualizada', carregar);
    window.addEventListener('dados-sincronizados', carregar);
    return () => { window.removeEventListener('os-atualizada', carregar); window.removeEventListener('dados-sincronizados', carregar); };
  }, []);
  if (!r) return null;
  const { atual, anterior, declaracao: d } = r;
  return (
    <div className="space-y-2">
      <Caixa ano={atual.ano} nivel={atual.nivel} onAbrir={onAbrir} titulo={`Teto do MEI ${atual.ano}: ${atual.pct.toFixed(0)}% usado.`}>
        {atual.nivel === 'ok' ? 'Tranquilo.' : ocultarValores ? NIVEIS[atual.nivel].titulo + '. Toque para ver.' : fraseMEI(atual)}
        {!r.data_confirmada && ' Falta informar a data de abertura do CNPJ.'}
      </Caixa>
      {anterior && (
        <Caixa ano={anterior.ano} nivel={anterior.nivel} onAbrir={onAbrir} titulo={`MEI ${anterior.ano}:`}>{ocultarValores ? 'passou do teto. Toque para ver.' : fraseMEI(anterior)}</Caixa>
      )}
      {d && (
        <Caixa ano={d.ano} nivel={d.atrasada ? 'passou' : d.dias <= 31 ? 'perigo' : 'atencao'} onAbrir={onAbrir}
               titulo={d.atrasada ? `Declaração do MEI ${d.ano} atrasada.` : `Declaração do MEI ${d.ano}: até 31 de maio.`}>
          {d.atrasada ? 'O prazo era 31 de maio. Gere o documento e leve ao contador.' : `${d.dias === 0 ? 'Vence hoje' : d.dias === 1 ? 'Vence amanhã' : `Faltam ${d.dias} dias`}. Gere o documento para o contador.`}
        </Caixa>
      )}
    </div>
  );
}
