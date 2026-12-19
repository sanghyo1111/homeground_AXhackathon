import { useEffect, useState } from 'react';

// 금액 입력: 편집 중에는 입력한 글자를 그대로 두고, 값은 숫자(null = 비어 있음)로 올린다
const show = (v: number | null, decimal?: boolean) =>
  v == null ? '' : v.toLocaleString('ko-KR', { maximumFractionDigits: decimal ? 2 : 0 });

export function AmountInput({ value, onChange, invalid, id, disabled, decimal }: { value: number | null; onChange: (v: number | null) => void; invalid?: boolean; id?: string; disabled?: boolean; decimal?: boolean }) {
  const [text, setText] = useState(show(value, decimal));
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(show(value, decimal)); }, [value, decimal, editing]);
  return (
    <input
      id={id}
      className={`input num amount ${invalid ? 'error' : ''}`}
      inputMode={decimal ? 'decimal' : 'numeric'}
      disabled={disabled}
      value={text}
      onFocus={() => setEditing(true)}
      onBlur={() => { setEditing(false); setText(show(value, decimal)); }}
      onChange={(e) => {
        const raw = e.target.value.replace(decimal ? /[^\d.]/g : /[^\d]/g, '');
        const clean = decimal ? raw.replace(/(\..*)\./g, '$1').replace(/(\.\d{2})\d+/, '$1') : raw;
        setText(clean);
        onChange(clean === '' || clean === '.' ? null : Number(clean));
      }}
    />
  );
}
