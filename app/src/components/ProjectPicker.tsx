import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Project } from '../lib/types';

interface Props { value: string; known: Project[]; onChange: (p: Project) => void }

/**
 * 프로젝트 목록에서 고르기. 목록 = 기준정보(ERP 프로젝트를 검색어 여러 개로 모아 둔 것).
 * 검색어로 목록을 좁히고, 목록에 없으면 ERP를 직접 검색한다(ERP에는 전체 목록 API가 없고 검색만 있다).
 */
export function ProjectPicker({ value, known, onChange }: Props) {
  const [q, setQ] = useState('');
  const [erp, setErp] = useState<(Project & { done?: boolean })[]>([]);
  const [msg, setMsg] = useState('');
  const t = q.trim().toLowerCase();
  const local = useMemo(() => (t ? known.filter((p) => p.code.toLowerCase().includes(t) || p.name.toLowerCase().includes(t)) : known), [known, t]);
  useEffect(() => {
    setErp([]); setMsg('');
    if (t.length < 2 || local.length > 0) return;
    const id = setTimeout(() => {
      api.erpProjects(q.trim()).then((r) => { setErp(r); setMsg(r.length ? '' : '맞는 프로젝트가 없습니다'); }).catch((e) => setMsg(e.message));
    }, 300);
    return () => clearTimeout(id);
  }, [q, t, local.length]);
  const list = local.length ? local : erp;
  const cur = known.find((p) => p.code === value) ?? erp.find((p) => p.code === value);
  return (
    <div className="project-picker">
      {value && <p className="chips"><span className="chip on">{value} {cur?.name ?? ''}</span></p>}
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`목록에서 고르거나 검색 (전체 ${known.length}개)`} aria-label="프로젝트 검색" />
      {msg && <p className="muted small">{msg}</p>}
      {list.length > 0 && (
        <ul className="pick-list" role="listbox" aria-label="프로젝트 목록">
          {list.map((p) => (
            <li key={p.code}>
              <button type="button" role="option" aria-selected={p.code === value} className={`pick ${p.code === value ? 'on' : ''}`} onClick={() => { onChange(p); setQ(''); }}>
                <span className="num">{p.code}</span> {p.name}{'done' in p && p.done ? ' (완료)' : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
