// Ícones coloridos do tempo, a partir do código da MET Norway (ex.: "lightrainshowers_day")
export default function IconeTempo({ codigo = '', size = 24, className = '' }) {
  const noite = codigo.endsWith('_night');
  const c = codigo.replace(/_(day|night|polartwilight)$/, '');
  const limpo = c === 'clearsky';
  const chuva = /rain|sleet|snow/.test(c), raio = c.includes('thunder'), nevoa = c === 'fog';
  const astro = limpo || c === 'fair' || c === 'partlycloudy' || c.includes('showers');
  const nuvem = !limpo;
  const gotas = !chuva ? 0 : c.startsWith('light') ? 2 : 3;
  const escura = raio || c.startsWith('heavy');
  // Com nuvem, o astro fica menor e no canto
  const posAstro = limpo ? 'translate(16 16)' : c === 'fair' ? 'translate(14 13)' : 'translate(11 10.5) scale(.78)';
  const posNuvem = c === 'fair' ? 'translate(13 14.5) scale(.62)' : `translate(${astro ? 5 : 3} ${chuva || nevoa ? 4 : 7})`;

  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} aria-hidden="true" style={{ flexShrink: 0 }}>
      {astro && (
        <g transform={posAstro}>
          {noite
            ? <path d="M3.2 -8.4 A8.6 8.6 0 1 0 8.4 3.4 A7 7 0 0 1 3.2 -8.4Z" fill="#fcd34d" />
            : <>
                <g stroke="#f59e0b" strokeWidth="2" strokeLinecap="round">
                  {[0, 45, 90, 135, 180, 225, 270, 315].map(a => <line key={a} x1="0" y1="-10" x2="0" y2="-12.4" transform={`rotate(${a})`} />)}
                </g>
                <circle r="7" fill="#fbbf24" />
              </>}
        </g>
      )}
      {nuvem && (
        <path transform={posNuvem} d="M7 18 a5.5 5.5 0 0 1 -.4 -11 a7.5 7.5 0 0 1 14.3 1.6 a4.8 4.8 0 0 1 -.4 9.4 Z"
          fill={escura ? '#64748b' : chuva ? '#94a3b8' : '#cbd5e1'} stroke="#fff" strokeWidth=".8" />
      )}
      {gotas > 0 && (
        <g stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round">
          {(gotas === 2 ? [12, 19] : [10, 16, 22]).map(x => <line key={x} x1={x + 1} y1="24.5" x2={x - .6} y2="28.5" />)}
        </g>
      )}
      {raio && <path d="M18 18 L13.5 24.5 H17 L15 30 L21 22.5 H17.5 L19.5 18Z" fill="#facc15" stroke="#fff" strokeWidth=".5" />}
      {nevoa && <g stroke="#94a3b8" strokeWidth="2" strokeLinecap="round"><line x1="7" y1="25" x2="25" y2="25" /><line x1="10" y1="29" x2="22" y2="29" /></g>}
    </svg>
  );
}
