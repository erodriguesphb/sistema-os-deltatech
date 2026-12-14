// Componentes de campo definidos FORA de qualquer função React
// Isso evita o bug de perda de foco (React recriava o componente a cada tecla)

export function Field({ label, name, type = 'text', value, onChange, required = false, span = 1, placeholder = '', rows }) {
  const cls = (span === 2 ? 'sm:col-span-2 ' : '') + 'min-w-0';
  const isDate = type === 'date' || type === 'datetime-local' || type === 'time';

  // Em campos de data/hora, abre o seletor nativo ao clicar em qualquer parte
  // do input (em alguns navegadores desktop, só clicar no campo não abre).
  // O ícone visual (calendário/relógio) vem via background-image do CSS,
  // o que garante o ícone visível em iPad, iPhone, Android e desktop.
  function handleClick(e) {
    if (!isDate) return;
    const el = e.currentTarget;
    if (typeof el.showPicker === 'function') {
      try { el.showPicker(); } catch {}
    }
  }

  return (
    <div className={cls}>
      <label className="label">{label}{required && ' *'}</label>
      {rows ? (
        <textarea
          className="input-field"
          rows={rows}
          value={value ?? ''}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
        />
      ) : (
        <input
          type={type}
          className="input-field"
          value={value ?? ''}
          onChange={onChange}
          onClick={isDate ? handleClick : undefined}
          placeholder={placeholder}
          required={required}
          step={type === 'number' ? 'any' : undefined}
          onFocus={type === 'number' ? e => e.target.select() : undefined}
        />
      )}
    </div>
  );
}

export function SelectField({ label, name, value, onChange, options, span = 1 }) {
  const cls = span === 2 ? 'sm:col-span-2' : '';
  return (
    <div className={cls}>
      <label className="label">{label}</label>
      <select className="input-field" value={value ?? ''} onChange={onChange}>
        {options.map(o =>
          typeof o === 'string'
            ? <option key={o} value={o}>{o}</option>
            : <option key={o.value} value={o.value}>{o.label}</option>
        )}
      </select>
    </div>
  );
}
