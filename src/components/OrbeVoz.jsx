// Visual do assistente de voz: esfera e luz em volta da tela (estilos .orbe-voz e .luz-voz no index.css).
// Só CSS, sem imagem nem biblioteca. Não mede o volume do microfone: isso exigiria abrir o microfone duas vezes.
import { useEffect, useRef } from 'react';

// fase: ligando | ouvindo | pensando | falando | parado. `fala` = texto ouvido: a esfera pulsa a cada palavra nova.
export function OrbeVoz({ fase, fala = '', tamanho = 88 }) {
  const ref = useRef(null);
  useEffect(() => {
    if (fase !== 'ouvindo' || !fala || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ref.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  }, [fala, fase]);
  return (
    <span ref={ref} aria-hidden="true" className="orbe-voz" data-fase={fase} style={{ width: tamanho, height: tamanho }}>
      <span className="orbe-halo"/>
      <span className="orbe-bola"><i/><i/><i/><i/></span>
    </span>
  );
}

export const LuzVoz = ({ fase }) => <div aria-hidden="true" className="luz-voz" data-fase={fase}><span/></div>;
