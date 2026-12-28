// Selo no canto da tela: "Versão Online" pulsando quando está tudo certo com o GitHub.
// Muda de cor e texto se estiver sem internet, com erro ou sem conexão com o GitHub.
import { useEffect, useState } from 'react';
import { aoMudarEstado, estado } from '../servidor/sincronizar';
import { VERSAO_SISTEMA } from '../versaoSistema';

const ESTADOS = {
  ok:            { texto: 'Versão Online',        cor: '#059669', pulsa: true  },
  sincronizando: { texto: 'Versão Online',        cor: '#059669', pulsa: true  },
  sem_internet:  { texto: 'Sem internet',         cor: '#64748b', pulsa: false },
  erro:          { texto: 'Erro ao sincronizar',  cor: '#dc2626', pulsa: false },
  desligado:     { texto: 'Não conectado',        cor: '#b45309', pulsa: false },
};

export default function SeloVersao() {
  // Já nasce com a situação de agora: começar em 'desligado' fazia o selo piscar em laranja
  const [situacao, setSituacao] = useState(() => estado.situacao);
  useEffect(() => aoMudarEstado(s => setSituacao(s.situacao)), []);
  const e = ESTADOS[situacao] || ESTADOS.desligado;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
    <div
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        background: e.cor, color: '#fff', font: '600 10px system-ui, sans-serif',
        padding: '2px 8px', borderRadius: 999, opacity: 0.95,
        boxShadow: e.pulsa ? undefined : '0 1px 3px rgba(0,0,0,.2)',
        animation: e.pulsa ? 'selo-pulso 2s ease-in-out infinite' : 'none',
      }}
      title={e.texto}
    >
      <span style={{
        width: 7, height: 7, borderRadius: '50%', background: '#fff',
        animation: e.pulsa ? 'selo-ponto 2s ease-in-out infinite' : 'none',
      }} />
      {e.texto}
      <style>{`
        @keyframes selo-pulso { 0%,100% { box-shadow: 0 0 0 0 rgba(5,150,105,.55) } 50% { box-shadow: 0 0 0 6px rgba(5,150,105,0) } }
        @keyframes selo-ponto { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
      `}</style>
    </div>
    <span title="Versão do sistema" style={{
      display: 'inline-flex', alignItems: 'center', background: '#1d4ed8', color: '#fff',
      font: '700 10px system-ui, sans-serif', padding: '2px 8px', borderRadius: 999, opacity: 0.95,
      boxShadow: '0 1px 3px rgba(0,0,0,.2)',
    }}>Versão {VERSAO_SISTEMA}</span>
    </div>
  );
}
