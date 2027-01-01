// Cartão com a quantidade e a janela com o ranking (Diamante, Ouro, Prata, Bronze).
// Usado na Loja (vendas de balcão) e em Serviços e Peças (o que saiu nas OS pagas).
import { useEffect, useState } from 'react';
import { Gem, Medal, Trophy } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { chaveMesLoja } from '../utils/mesLoja';
import { FotoPeca } from '../utils/iconePeca';
import { IconeServico } from '../utils/iconeServico';
import Janela from './Janela';

const qtd = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const MEDALHAS = [
  { nome: 'Diamante', icone: Gem,    fundo: 'linear-gradient(135deg,#cffafe,#a5b4fc)', texto: '#1e3a8a', borda: '#67e8f9' },
  { nome: 'Ouro',     icone: Trophy, fundo: 'linear-gradient(135deg,#fef3c7,#fbbf24)', texto: '#713f12', borda: '#fbbf24' },
  { nome: 'Prata',    icone: Medal,  fundo: 'linear-gradient(135deg,#f8fafc,#b6c2d1)', texto: '#1e293b', borda: '#b6c2d1' },
  { nome: 'Bronze',   icone: Medal,  fundo: 'linear-gradient(135deg,#fde6d3,#d08b5b)', texto: '#5b2c0d', borda: '#d08b5b' },
];

// Anos da loja (22/12 a 21/12), do mais novo ao primeiro com dados. O ano novo aparece sozinho em 22/12.
const PRIMEIRO_ANO = 2026;
function anosDaLoja() {
  const atual = Number(chaveMesLoja().slice(0, 4)), anos = [];
  for (let a = atual; a >= PRIMEIRO_ANO; a--) anos.push(String(a));
  return anos;
}

export function CartaoRanking({ titulo, quantidade, primeiro, vazio, onClick }) {
  return (
    <button type="button" onClick={onClick} title="Ver o ranking"
      className="w-full sm:w-96 text-left bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
      <span className="p-3 rounded-xl flex-shrink-0 bg-amber-500"><Trophy size={18} className="text-white"/></span>
      <span className="min-w-0 flex-1">
        <span className="block text-slate-500 text-xs font-medium">{titulo} <span className="text-slate-400 font-normal whitespace-nowrap">· desde o início</span></span>
        <span className="block text-xl font-bold mt-0.5 text-slate-800">{quantidade}</span>
        <span className="block text-xs font-medium mt-0.5 text-slate-400 truncate">{primeiro || vazio}</span>
      </span>
    </button>
  );
}

// ler(periodo) → { lista: [{ k, nome, unidade, quantidade, entrou }], total }; periodo = 'tudo' | '2026' (ano da loja) | 'mes' | '30'
// itens vazio = mostra só o total. detalhe(p) troca a linha "Entrou R$". sinal: muda quando `ler` passa a ler outra coisa.
export function JanelaRanking({ titulo, ler, contar, itens, vazio, nota, figura, onFechar, detalhe, sinal, children }) {
  const [periodo, setPeriodo] = useState('tudo');   // começa com tudo, inclusive o que é de antes deste botão (pedido do dono)
  const [dados, setDados] = useState(null);
  useEffect(() => { ler(periodo).then(setDados).catch(() => setDados({ lista: [], total: 0 })); }, [periodo, sinal]);
  const lista = dados?.lista || [], total = dados?.total || 0, soma = lista.reduce((s, p) => s + p.quantidade, 0);
  const vendido = p => `${qtd(p.quantidade)} ${p.unidade}`;
  return (
    <Janela titulo={titulo} icone={Trophy} larga="max-w-3xl" onFechar={onFechar}>
      <div className="overflow-y-auto p-4 space-y-4">
        {children}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-2 flex-wrap">
            {[['tudo', 'Desde o início'], ...anosDaLoja().map(a => [a, a]), ['mes', 'Mês da loja'], ['30', '30 dias']].map(([p, nome]) => (
              <button key={p} type="button" onClick={() => setPeriodo(p)} aria-pressed={periodo === p}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${periodo === p ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>{nome}</button>
            ))}
          </div>
          <p className="text-sm text-slate-500"><b className="text-lg text-slate-800">{total}</b> {contar[total === 1 ? 0 : 1]}{itens && <> · <b className="text-lg text-slate-800">{qtd(soma)}</b> {itens[soma === 1 ? 0 : 1]}</>}</p>
        </div>
        {dados && !lista.length && <p className="text-center text-sm text-slate-400 py-12">{vazio}</p>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {lista.slice(0, 4).map((p, i) => {
            const m = MEDALHAS[i], Icone = m.icone;
            return (
              <div key={p.k} className="rounded-xl overflow-hidden bg-white flex flex-col min-w-0" style={{ border: `2px solid ${m.borda}` }}>
                <div className="px-3 py-2 flex items-center justify-between gap-1 text-sm font-bold" style={{ background: m.fundo, color: m.texto }}>
                  <span className="flex items-center gap-1.5"><Icone size={16}/> {m.nome}</span><span>{i + 1}º</span>
                </div>
                {figura(p, 36, 'w-full h-24')}
                <div className="p-3 flex-1 flex flex-col">
                  <p className="text-sm font-semibold text-slate-700 line-clamp-2 break-words">{p.nome}</p>
                  <p className="text-xl font-bold text-slate-800 mt-auto pt-2">{vendido(p)}</p>
                  <p className="text-xs text-slate-500">{detalhe ? detalhe(p) : `Entrou ${fmt.moeda(p.entrou)}`}</p>
                </div>
              </div>
            );
          })}
        </div>
        {lista.length > 4 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {lista.slice(4).map((p, i) => (
              <div key={p.k} className="flex items-center gap-3 px-3 py-2">
                <span className="w-8 text-sm font-bold text-slate-500">{i + 5}º</span>
                {figura(p, 18, 'w-9 h-9 rounded-lg flex-shrink-0')}
                <p className="flex-1 min-w-0 text-sm text-slate-700 break-words">{p.nome}</p>
                <div className="text-right whitespace-nowrap"><p className="text-sm font-bold text-slate-700">{vendido(p)}</p><p className="text-xs text-slate-500">{detalhe ? detalhe(p) : fmt.moeda(p.entrou)}</p></div>
              </div>
            ))}
          </div>
        )}
        {/^\d{4}$/.test(periodo) && <p className="text-xs text-slate-500">Ano da loja {periodo}: de 22/12/{periodo - 1} a 21/12/{periodo}.</p>}
        {nota && <p className="text-xs text-slate-500">{typeof nota === 'function' ? nota(dados) : nota}</p>}
      </div>
    </Janela>
  );
}


// ── Serviços e Peças / Estoque: o que saiu nas OS entregues (pagas), pela data do pagamento, igual aos Relatórios ──
const TIPOS = {
  servico: { cartao: 'Serviços e ranking', titulo: 'Serviços mais feitos', mais: 'Mais feito', itens: ['serviço', 'serviços'], vazio: 'Nenhum serviço em OS paga neste período.' },
  produto: { cartao: 'Peças e ranking', titulo: 'Peças mais usadas', mais: 'Mais usada', itens: ['peça', 'peças'], vazio: 'Nenhuma peça em OS paga neste período.' },
};
export function RankingOS({ tipo, fotos = {}, sinal }) {
  const t = TIPOS[tipo];
  const [aberto, setAberto] = useState(false);
  const [tudo, setTudo] = useState(null);
  const ler = periodo => api.get(`/relatorios/ranking-itens?tipo=${tipo}&periodo=${periodo}`).then(r => r.data);
  useEffect(() => { ler('tudo').then(setTudo).catch(() => {}); }, [sinal]);
  const soma = (tudo?.lista || []).reduce((s, p) => s + p.quantidade, 0), primeiro = tudo?.lista[0];
  const figura = (p, icone, cls) => tipo === 'servico' ? <IconeServico servico={p} icone={icone} className={cls}/> : <FotoPeca produto={p} foto={fotos[p.id]} icone={icone} className={cls}/>;
  return (
    <>
      <CartaoRanking titulo={t.cartao} quantidade={`${qtd(soma)} ${t.itens[soma === 1 ? 0 : 1]}`} primeiro={primeiro && `${t.mais}: ${primeiro.nome}`} vazio="Nenhum em OS paga ainda" onClick={() => setAberto(true)}/>
      {aberto && <JanelaRanking titulo={t.titulo} ler={ler} contar={['OS', 'OS']} itens={t.itens} vazio={t.vazio} figura={figura} onFechar={() => setAberto(false)}
        nota={`${tipo === 'servico' ? 'Cada OS conta uma vez por serviço, mesmo com vários aparelhos. ' : ''}Conta só OS entregue e paga, pela data do pagamento. O valor já é com o desconto da OS.`}/>}
    </>
  );
}
