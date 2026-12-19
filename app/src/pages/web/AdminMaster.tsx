import { api } from '../../lib/api';
import { useEffect, useRef, useState } from 'react';
import type { Account, Project } from '../../lib/types';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { TopNav } from '../../components/TopNav';

// 세부계정 코드 = 계정코드 + 두 자리 순번. 지운 번호는 다시 쓰지 않도록 가장 큰 번호 + 1
const nextSubCode = (a: Account) => `${a.code}${String(Math.max(0, ...a.subs.map((s) => Number(s.code.slice(a.code.length)) || 0)) + 1).padStart(2, '0')}`;

/** 재무팀: 사원이 고르는 프로젝트·사용목적(계정과목/세부계정) 목록 관리. 저장 즉시 모바일 등록 화면에 반영된다 */
const TOP = 10;
/** 프로젝트가 많아(수백 개) 기본은 최신 번호 10개만. 새로 추가한 빈 줄은 늘 위에, 검색하면 전체에서 찾는다. [프로젝트, 원래 순번] */
function projectRows(list: Project[], q: string, all: boolean): [Project, number][] {
  const rows = list.map((p, i) => [p, i] as [Project, number]);
  const fresh = rows.filter(([p]) => !p.code);
  const rest = rows.filter(([p]) => p.code).sort(([a], [b]) => b.code.localeCompare(a.code));
  const t = q.trim().toLowerCase();
  if (t) return [...fresh, ...rest.filter(([p]) => `${p.code} ${p.name}`.toLowerCase().includes(t))];
  return [...fresh, ...(all ? rest : rest.slice(0, TOP))];
}

export default function AdminMaster() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [pq, setPq] = useState('');
  const [allProjects, setAllProjects] = useState(false);
  const tags = useRef<Record<string, string>>({}); // 불러온 목록의 버전. 그사이 다른 사람이 저장했으면 서버가 409로 거절

  const load = <T,>(path: string, set: (v: T) => void) =>
    fetch(path).then(async (r) => { tags.current[path] = r.headers.get('etag') ?? ''; set(await r.json()); }).catch(() => toast('목록을 불러오지 못했습니다', 'danger'));
  useEffect(() => { load('/api/projects', setProjects); load('/api/accounts', setAccounts); }, []);

  async function save<T>(path: string, body: T, set: (v: T) => void, msg: string) {
    setBusy(true);
    try {
      const r = await fetch(path, { method: 'PUT', headers: { 'content-type': 'application/json', 'if-match': tags.current[path] ?? '' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.error ?? '저장하지 못했습니다', 'danger'); if (r.status === 409) await load(path, set); return; }
      tags.current[path] = r.headers.get('etag') ?? ''; set(j); toast(msg);
    } finally { setBusy(false); }
  }
  const setP = (i: number, k: keyof Project, v: string) => setProjects((ps) => ps!.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  // 주최측 ERP 비용 계정·세부항목으로 덮어쓴다(부가세대급금·미지급금 제외)
  const syncErp = () => api.syncAccounts().then((a) => { setAccounts(a); load('/api/accounts', setAccounts); toast(`ERP 계정과목 ${a.length}개를 불러왔습니다`); }).catch((e) => toast(e.message, 'danger'));
  const setA = (i: number, next: Account) => setAccounts((as) => as!.map((a, j) => (j === i ? next : a)));

  return (
    <div className="page">
      <TopNav />
      <main className="content">
        <div className="title-row"><h1>기준정보</h1></div>
        <p className="muted">여기서 바꾼 목록이 사원의 영수증 등록 화면(사용목적·프로젝트)에 바로 나옵니다. 이미 등록된 영수증의 값은 바뀌지 않습니다.</p>
        <fieldset className="split mt plain" disabled={busy}>
          <section className="panel">
            <div className="row between"><h2>프로젝트</h2>
              <button className="btn btn-secondary" disabled={!projects} onClick={() => setProjects((ps) => [...ps!, { code: '', name: '' }])}><Icon name="plus" size={16} />추가</button></div>
            {projects && <input className="input mt" placeholder="코드·이름으로 찾기" value={pq} onChange={(e) => setPq(e.target.value)} aria-label="프로젝트 찾기" />}
            {!projects ? <p className="empty">불러오는 중</p> : (
              <table className="grid">
                <thead><tr><th>코드</th><th>이름</th><th /></tr></thead>
                <tbody>{projectRows(projects, pq, allProjects).map(([p, i]) => (
                  <tr key={i}>
                    <td><input className="input num" value={p.code} placeholder="PJ-2027-001" onChange={(e) => setP(i, 'code', e.target.value.trim())} aria-label="프로젝트 코드" /></td>
                    <td><input className="input" value={p.name} onChange={(e) => setP(i, 'name', e.target.value)} aria-label="프로젝트 이름" /></td>
                    <td><button className="icon-btn" aria-label={`${p.name || '프로젝트'} 삭제`} onClick={() => setProjects((ps) => ps!.filter((_, j) => j !== i))}><Icon name="close" /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
            {projects && !pq && projects.length > TOP && (
              <button className="btn btn-secondary mt" style={{ width: '100%' }} onClick={() => setAllProjects((v) => !v)}>
                {allProjects ? `최근 ${TOP}개만 보기` : `전체 보기 (${projects.length}개)`}</button>
            )}
            <button className="btn btn-primary mt" disabled={busy || !projects} onClick={() => save('/api/projects', projects!, setProjects, '프로젝트 목록을 저장했습니다')}>프로젝트 저장</button>
          </section>

          <section className="panel">
            <div className="row between"><h2>사용목적 (계정과목 / 세부계정)</h2>
              <div className="row"><button className="btn btn-secondary" onClick={syncErp}>ERP에서 불러오기</button>
              <button className="btn btn-secondary" disabled={!accounts} onClick={() => setAccounts((as) => [...as!, { code: '', name: '', subs: [] }])}><Icon name="plus" size={16} />계정 추가</button></div></div>
            {!accounts ? <p className="empty">불러오는 중</p> : accounts.map((a, i) => (
              <div key={i} className="master-acc">
                <div className="row gap">
                  <input className="input num" style={{ width: 110 }} value={a.code} placeholder="계정코드" onChange={(e) => setA(i, { ...a, code: e.target.value.trim() })} aria-label="계정코드" />
                  <input className="input grow" value={a.name} placeholder="계정과목" onChange={(e) => setA(i, { ...a, name: e.target.value })} aria-label="계정과목" />
                  <button className="icon-btn" aria-label={`${a.name || '계정'} 삭제`} onClick={() => setAccounts((as) => as!.filter((_, j) => j !== i))}><Icon name="close" /></button>
                </div>
                <div className="chips">
                  {a.subs.map((s, k) => (
                    <span key={k} className="chip on">
                      <input className="chip-input" value={s.name} onChange={(e) => setA(i, { ...a, subs: a.subs.map((x, m) => (m === k ? { ...x, name: e.target.value } : x)) })} aria-label="세부계정 이름" />
                      <button aria-label={`${s.name} 삭제`} onClick={() => setA(i, { ...a, subs: a.subs.filter((_, m) => m !== k) })}><Icon name="close" size={14} /></button>
                    </span>
                  ))}
                  <button className="chip" onClick={() => setA(i, { ...a, subs: [...a.subs, { code: nextSubCode(a), name: '' }] })}><Icon name="plus" size={14} />세부계정</button>
                </div>
              </div>
            ))}
            <button className="btn btn-primary mt" disabled={busy || !accounts || accounts.some((a) => !a.code || !a.name || a.subs.some((s) => !s.name))}
              onClick={() => save('/api/accounts', accounts!, setAccounts, '사용목적 목록을 저장했습니다')}>사용목적 저장</button>
          </section>
        </fieldset>
      </main>
    </div>
  );
}
