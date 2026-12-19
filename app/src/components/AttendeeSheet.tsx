import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Attendee, Employee } from '../lib/types';
import { Icon } from './Icon';

const keyOf = (a: Attendee) => (a.type === 'employee' ? a.id : `x:${a.name}:${a.org}`);

export function AttendeeSheet({ value, onClose }: { value: Attendee[]; onClose: (next: Attendee[]) => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Employee[]>([]);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Attendee[]>(value);
  const [ext, setExt] = useState({ name: '', org: '' });

  useEffect(() => {
    const t = setTimeout(() => {
      api.employees(q).then((r) => { setList(r); setError(''); }).catch(() => setError('사원 정보를 불러오지 못했습니다. 다시 검색해 주세요.'));
    }, 150);
    return () => clearTimeout(t);
  }, [q]);

  const has = (id: string) => picked.some((a) => a.type === 'employee' && a.id === id);
  const toggle = (e: Employee) => {
    const self = picked.find((a) => a.type === 'employee' && a.id === e.id && a.self);
    if (self) return;
    setPicked((p) => (has(e.id) ? p.filter((a) => !(a.type === 'employee' && a.id === e.id)) : [...p, { type: 'employee', id: e.id, name: e.name, dept: e.dept }]));
  };
  const addExternal = () => {
    if (!ext.name.trim()) return;
    const a: Attendee = { type: 'external', name: ext.name.trim(), org: ext.org.trim() || '개인' };
    setPicked((p) => (p.some((x) => keyOf(x) === keyOf(a)) ? p : [...p, a]));
    setExt({ name: '', org: '' });
  };

  return (
    <div className="backdrop sheet-backdrop" onClick={() => onClose(picked)}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="동반인원 선택">
        <div className="row between">
          <h2>동반인원</h2>
          <button className="btn btn-primary" onClick={() => onClose(picked)}>총 {picked.length}명 선택</button>
        </div>
        <div className="search">
          <Icon name="search" />
          <input className="input" placeholder="이름, 부서, 사번" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        {error && <p className="field-error">{error}</p>}
        <ul className="att-list">
          {list.map((e) => (
            <li key={e.id}>
              <label className="pick">
                <input type="checkbox" checked={has(e.id)} onChange={() => toggle(e)} />
                <span className="pick-name">{e.name}</span>
                <span className="muted">{e.dept} · {e.position} · {e.id}</span>
              </label>
            </li>
          ))}
          {!list.length && !error && <li className="empty">검색 결과가 없습니다</li>}
        </ul>
        <h3>외부 인원</h3>
        <div className="ext-row">
          <input className="input" placeholder="이름" value={ext.name} onChange={(e) => setExt({ ...ext, name: e.target.value })} />
          <input className="input" placeholder="소속" value={ext.org} onChange={(e) => setExt({ ...ext, org: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && addExternal()} />
          <button className="btn btn-secondary" onClick={addExternal}>추가</button>
        </div>
        <div className="chips">
          {picked.filter((a) => a.type === 'external').map((a) => (
            <button key={keyOf(a)} className="chip on" onClick={() => setPicked((p) => p.filter((x) => keyOf(x) !== keyOf(a)))}>
              {a.name}({a.type === 'external' ? a.org : ''}) <Icon name="close" size={14} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export const attendeeKey = keyOf;
