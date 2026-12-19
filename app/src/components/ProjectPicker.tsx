import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Project } from '../lib/types';

interface Props { value: string; known: Project[]; onChange: (p: Project) => void }

/** ERP 프로젝트 검색(번호·이름 일부 2자 이상). 결과가 없거나 ERP가 안 될 때는 기준정보 목록에서 고른다 */
export function ProjectPicker({ value, known, onChange }: Props) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<(Project & { done?: boolean })[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); setMsg(''); return; }
    const id = setTimeout(() => {
      api.erpProjects(t).then((r) => { setHits(r); setMsg(r.length ? '' : 'ERP에 맞는 프로젝트가 없습니다'); })
        .catch((e) => { setHits(known.filter((p) => p.code.includes(t) || p.name.includes(t))); setMsg(e.message); });
    }, 300);
    return () => clearTimeout(id);
  }, [q, known]);
  const cur = known.find((p) => p.code === value) ?? hits.find((p) => p.code === value);
  return (
    <div className="project-picker">
      {value && <p className="chips"><span className="chip on">{value} {cur?.name ?? ''}</span></p>}
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ERP 프로젝트 검색 (번호·이름 2자 이상)" aria-label="프로젝트 검색" />
      {msg && <p className="muted small">{msg}</p>}
      {hits.length > 0 && (
        <ul className="pick-list" role="listbox" aria-label="프로젝트 검색 결과">
          {hits.map((p) => (
            <li key={p.code}>
              <button type="button" className={`pick ${p.code === value ? 'on' : ''}`} onClick={() => { onChange(p); setQ(''); setHits([]); }}>
                <span className="num">{p.code}</span> {p.name}{p.done ? ' (완료)' : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
