import { useEffect, useMemo, useState } from 'react';
import { api, imageUrl } from '../../lib/api';
import { exportReceipts, rangeFilename } from '../../lib/excel';
import { dot, expenseOf, won } from '../../lib/money';
import { getUser } from '../../lib/session';
import type { Account, Project, Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';
import { TopNav } from '../../components/TopNav';
import { AmountInput } from '../../components/AmountInput';
import { toast } from '../../components/Toast';

const monthStart = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };

export default function MyExpenses() {
  const user = getUser();
  const [rows, setRows] = useState<Receipt[] | null>(null);
  const [error, setError] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState('');
  const [proj, setProj] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Receipt | null>(null);
  const [edit, setEdit] = useState<Pick<Receipt, 'transactionDate' | 'merchantName' | 'totalAmount' | 'vatAmount' | 'accountCode' | 'subCode'> | null>(null);
  const [armDelete, setArmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = (r: Receipt | null) => { setSel(r); setEdit(null); setArmDelete(false); };
  const replace = (next: Receipt | null, id: string) => setRows((p) => (p ?? []).flatMap((x) => (x.id !== id ? [x] : next ? [next] : [])));

  async function save() {
    if (!sel || !edit) return;
    setBusy(true);
    try { const next = await api.editReceipt(sel.id, user.id, edit); replace(next, sel.id); pick(next); toast('수정했습니다'); }
    catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!sel) return;
    setBusy(true);
    try { await api.deleteReceipt(sel.id, user.id); replace(null, sel.id); pick(null); toast('삭제했습니다'); }
    catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    api.receipts(user.id).then(setRows).catch((e) => setError(e.message));
    api.accounts().then(setAccounts).catch(() => {});
    api.projects().then(setProjects).catch(() => {});
  }, [user.id]);

  const list = useMemo(() => (rows ?? [])
    .filter((r) => (!from || (r.transactionDate ?? '') >= from) && (!to || (r.transactionDate ?? '') <= to))
    .filter((r) => !proj || r.projectCode === proj)
    .filter((r) => !q || `${r.merchantName}${r.merchantNameKo ?? ''}${r.approvalNumber ?? ''}`.includes(q))
    .sort((a, b) => (b.transactionDate ?? '').localeCompare(a.transactionDate ?? '')), [rows, from, to, proj, q]);

  const krw = list.filter((r) => !r.isOverseas);
  const sum = (k: (r: Receipt) => number | null) => krw.reduce((s, r) => s + (k(r) ?? 0), 0);
  const purpose = (r: Receipt) => accounts.find((a) => a.code === r.accountCode)?.subs.find((s) => s.code === r.subCode)?.name ?? '—';

  return (
    <div className="page">
      <TopNav role="employee" />
      <main className="content">
        <div className="title-row">
          <h1>내 사용내역</h1>
          <button className="btn btn-secondary" disabled={!list.length} onClick={() => exportReceipts(list, accounts, projects, rangeFilename('사용내역', list.map((r) => r.transactionDate)))}>
            <Icon name="download" size={18} />엑셀 다운로드
          </button>
        </div>
        <section className="panel filters">
          <div><label>결제기간</label><div className="row gap"><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><span className="muted">~</span><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div></div>
          <div><label>프로젝트</label><select className="input" value={proj} onChange={(e) => setProj(e.target.value)}><option value="">전체</option>{projects.map((p) => <option key={p.code} value={p.code}>{p.code} {p.name}</option>)}</select></div>
          <div className="grow"><label>검색</label><input className="input" placeholder="거래처, 승인번호" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </section>
        <p className="summary">총 <b className="num">{list.length}</b>건 · 결제금액 <b className="num">{won(sum((r) => r.totalAmount), true)}</b> · 비용처리금액 <b className="num">{won(sum(expenseOf), true)}</b>{list.length !== krw.length && <span className="muted"> (해외 {list.length - krw.length}건 제외)</span>}</p>
        <div className={`split ${sel ? 'with-side' : ''}`}>
          <section className="panel table-wrap">
            {error ? <p className="empty">{error}</p> : rows == null ? <p className="empty">불러오는 중</p> : !list.length ? <p className="empty">조회 조건에 해당하는 내역이 없습니다.</p> : (
              <table className="grid">
                <thead><tr><th>결제일</th><th>거래처</th><th>사용목적</th><th>프로젝트</th><th>인원</th><th className="r">결제금액</th><th className="r">부가세</th><th className="r">비용처리금액</th><th>상태</th></tr></thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className={sel?.id === r.id ? 'selected' : ''} onClick={() => pick(sel?.id === r.id ? null : r)}>
                      <td className="num">{dot(r.transactionDate)}</td>
                      <td>{r.merchantNameKo ?? r.merchantName}{r.isOverseas && <span className="muted small"> · {r.currency}</span>}</td>
                      <td>{purpose(r)}</td>
                      <td className="muted">{r.projectCode}</td>
                      <td className="r num">{r.attendees.length}</td>
                      <td className="r">{won(r.totalAmount)}</td>
                      <td className="r">{r.isOverseas ? '—' : won(r.vatAmount ?? 0)}</td>
                      <td className="r strong">{won(expenseOf(r))}</td>
                      <td><span className={`badge ${r.review.status === 'confirmed' ? 'badge-success' : 'badge-info'}`}>{r.review.status === 'confirmed' ? '검증 완료' : '제출'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {sel && (
            <aside className="panel side">
              <div className="row between"><h2>{sel.merchantNameKo ?? sel.merchantName}</h2><button className="icon-btn" onClick={() => pick(null)} aria-label="닫기"><Icon name="close" /></button></div>
              <img className="thumb side-img" src={imageUrl(sel.imageFile)} alt="영수증 원본" />
              <dl className="kv">
                <dt>결제일시</dt><dd className="num">{dot(sel.transactionDate)} {sel.transactionTime ?? ''}</dd>
                <dt>사업자번호</dt><dd className="num">{sel.businessNumber ?? '—'}</dd>
                <dt>승인번호</dt><dd className="num">{sel.approvalNumber ?? '—'}</dd>
                <dt>동반인원</dt><dd>{sel.attendees.map((a) => a.name).join(', ')} (총 {sel.attendees.length}명)</dd>
                <dt>지역</dt><dd>{sel.region ?? '—'}</dd>
              </dl>
              {sel.review.status === 'confirmed' ? <p className="muted small mt">검증이 끝난 영수증은 수정·삭제할 수 없습니다.</p> : edit ? (
                <div className="form">
                  <label>사용일자<input className="input" type="date" value={edit.transactionDate ?? ''} onChange={(e) => setEdit({ ...edit, transactionDate: e.target.value || null })} /></label>
                  <label>사용처<input className="input" value={edit.merchantName ?? ''} onChange={(e) => setEdit({ ...edit, merchantName: e.target.value || null })} /></label>
                  <label>결제금액<AmountInput value={edit.totalAmount} onChange={(v) => setEdit({ ...edit, totalAmount: v })} /></label>
                  <label>부가세<AmountInput value={edit.vatAmount} onChange={(v) => setEdit({ ...edit, vatAmount: v })} /></label>
                  <label>사용용도
                    <select className="input" value={`${edit.accountCode}|${edit.subCode}`} onChange={(e) => { const [accountCode, subCode] = e.target.value.split('|'); setEdit({ ...edit, accountCode, subCode }); }}>
                      {accounts.flatMap((a) => a.subs.map((s) => <option key={s.code} value={`${a.code}|${s.code}`}>{a.name} / {s.name}</option>))}
                    </select>
                  </label>
                  <div className="row gap">
                    <button className="btn btn-primary" disabled={busy || !edit.merchantName || !edit.transactionDate || edit.totalAmount == null} onClick={save}>저장</button>
                    <button className="btn btn-secondary" disabled={busy} onClick={() => setEdit(null)}>취소</button>
                  </div>
                </div>
              ) : (
                <div className="row gap mt">
                  <button className="btn btn-secondary" onClick={() => setEdit({ transactionDate: sel.transactionDate, merchantName: sel.merchantName, totalAmount: sel.totalAmount, vatAmount: sel.vatAmount ?? 0, accountCode: sel.accountCode, subCode: sel.subCode })}>수정</button>
                  {armDelete
                    ? <><button className="btn btn-danger" disabled={busy} onClick={remove}>삭제 확인</button><button className="btn btn-secondary" onClick={() => setArmDelete(false)}>취소</button></>
                    : <button className="btn btn-secondary" onClick={() => setArmDelete(true)}>삭제</button>}
                </div>
              )}
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
