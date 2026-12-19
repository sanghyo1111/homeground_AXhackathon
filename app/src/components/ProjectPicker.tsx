import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Project } from '../lib/types';

interface Props { value: string; known: Project[]; onChange: (p: Project) => void }

const PAGE = 8;
const kindOf = (code: string) => code.match(/^[A-Z]+/)?.[0] ?? '기타';
/** 번호 안의 연도: ESP2405001 → 2024 */
const yearOf = (code: string) => { const m = code.match(/^[A-Z]+(\d{2})/); return m ? `20${m[1]}` : ''; };

/**
 * 프로젝트 목록에서 고르기. 최신 번호가 위, 기본은 진행 중만, 종류(번호 앞글자) 필터, 8개씩 더 보기.
 * 목록에 없으면 ERP를 직접 검색한다(ERP에는 전체 목록 API가 없고 검색만 있다).
 */
export function ProjectPicker({ value, known, onChange }: Props) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [withDone, setWithDone] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [erp, setErp] = useState<Project[]>([]);
  const [msg, setMsg] = useState('');
  const t = q.trim().toLowerCase();
  const kinds = useMemo(() => [...new Set(known.map((p) => kindOf(p.code)))].sort(), [known]);
  const local = useMemo(() => known
    .filter((p) => (!kind || kindOf(p.code) === kind) && (withDone || t || !p.done))
    .filter((p) => !t || p.code.toLowerCase().includes(t) || p.name.toLowerCase().includes(t))
    .sort((a, b) => b.code.localeCompare(a.code)), [known, kind, withDone, t]);
  useEffect(() => setShown(PAGE), [kind, withDone, t]);
  useEffect(() => {
    setErp([]); setMsg('');
    if (t.length < 2 || local.length > 0) return;
    const id = setTimeout(() => {
      api.erpProjects(q.trim()).then((r) => { setErp(r); setMsg(r.length ? 'ERP에서 찾은 결과' : '맞는 프로젝트가 없습니다'); }).catch((e) => setMsg(e.message));
    }, 300);
    return () => clearTimeout(id);
  }, [q, t, local.length]);
  const list = local.length ? local : erp;
  const cur = known.find((p) => p.code === value) ?? erp.find((p) => p.code === value);
  const pick = (p: Project) => { onChange(p); setQ(''); };
  return (
    <div className="project-picker">
      {value && (
        <div className="proj-current">
          <span className="muted small">선택됨</span>
          <strong>{cur?.name ?? value}</strong>
          <span className="num muted small">{value}</span>
        </div>
      )}
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="프로젝트 이름이나 번호로 찾기" aria-label="프로젝트 검색" />
      <div className="chips proj-filter" role="group" aria-label="프로젝트 종류">
        {['', ...kinds].map((k) => (
          <button key={k || 'all'} type="button" className={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{k || '전체'}</button>
        ))}
        <label className="proj-done"><input type="checkbox" checked={withDone} onChange={(e) => setWithDone(e.target.checked)} /> 완료 포함</label>
      </div>
      <p className="muted small">{msg || `${list.length}개${withDone || t ? '' : ' (진행 중)'}`}</p>
      {list.length > 0 && (
        <ul className="pick-list proj-list" role="listbox" aria-label="프로젝트 목록">
          {list.slice(0, shown).map((p) => (
            <li key={p.code}>
              <button type="button" role="option" aria-selected={p.code === value} className={`pick ${p.code === value ? 'on' : ''}`} onClick={() => pick(p)}>
                <span className="proj-name">{p.name}</span>
                <span className="proj-meta"><span className="num">{p.code}</span>{yearOf(p.code) && ` · ${yearOf(p.code)}`}{p.done && <span className="badge">완료</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && <button type="button" className="btn btn-secondary" style={{ width: '100%' }} onClick={() => setShown((n) => n + PAGE * 2)}>더 보기 ({list.length - shown}개 남음)</button>}
    </div>
  );
}
