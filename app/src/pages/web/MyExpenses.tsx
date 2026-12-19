import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { exportErpForm, exportReceipts, rangeFilename } from '../../lib/excel';
import { dot, expenseOf, won } from '../../lib/money';
import { getUser } from '../../lib/session';
import type { Account, Project, Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';
import { TopNav } from '../../components/TopNav';
import { toast } from '../../components/Toast';

interface LedgerLine { id: string; voucherNo: string; date: string | null; merchant: string; account: string; subAccount: string; memo: string; total: number; vat: number; review: { reviewer: string; reviewedAt: string } | null }

/** ERP 전표 중 내가 작성한 법인카드 거래와 재무팀 검증 결과 */
function LedgerSection() {
  const [lines, setLines] = useState<LedgerLine[] | null>(null);
  useEffect(() => { fetch('/api/my-ledger').then((r) => r.json()).then(setLines).catch(() => setLines([])); }, []);
  if (!lines?.length) return null;
  const done = lines.filter((l) => l.review).length;
  return (
    <section className="panel mt ledger-panel">
      <div className="row between wrap gap"><h2>재무팀 전표 검증 결과</h2><span className="muted small">검증 완료 {done} / {lines.length}건 (단위: 원)</span></div>
      <p className="muted small">내가 기표한 ERP 전표의 법인카드 거래를 재무팀이 원본 증빙과 대조한 결과입니다. 앱으로 등록한 영수증 목록과는 별개입니다.</p>
      <div className="table-wrap"><table className="grid">
        <thead><tr><th>전표번호</th><th>결제일</th><th>거래처</th><th>계정</th><th className="r">결제금액</th><th>재무팀 검증</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td className="num">{l.voucherNo}</td><td className="num">{dot(l.date ?? '')}</td><td>{l.merchant}</td><td className="small">{l.account}{l.subAccount ? ` · ${l.subAccount}` : ''}</td>
              <td className="r">{won(l.total)}</td>
              <td>{l.review ? <><span className="badge badge-success">검증 완료</span><div className="muted small">{l.review.reviewer}</div></> : <span className="muted small">검증 대기</span>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}

export default function MyExpenses() {
  const user = getUser();
  const nav = useNavigate();
  const [rows, setRows] = useState<Receipt[] | null>(null);
  const [error, setError] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [proj, setProj] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Receipt | null>(null);
  const [armDelete, setArmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = (r: Receipt | null) => { setSel(r); setArmDelete(false); };
  const replace = (next: Receipt | null, id: string) => setRows((p) => (p ?? []).flatMap((x) => (x.id !== id ? [x] : next ? [next] : [])));

  async function remove() {
    if (!sel) return;
    setBusy(true);
    try { await api.deleteReceipt(sel.id); replace(null, sel.id); pick(null); toast('삭제했습니다'); }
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
          <div className="row gap">
          <button className="btn btn-secondary" onClick={() => nav('/m/bulk')} title="사진·PDF·PPT 여러 개를 한 번에"><Icon name="upload" size={18} />영수증 여러 장 올리기</button>
          <button className="btn btn-secondary" disabled={!list.length} onClick={() => exportReceipts(list, accounts, projects, rangeFilename('사용내역', list.map((r) => r.transactionDate)))}>
            <Icon name="download" size={18} />엑셀 다운로드
          </button>
          <button className="btn btn-primary" disabled={!krw.length} title="주최측 모바일앱입력목록 양식(26열)"
            onClick={() => exportErpForm(krw, accounts, projects, rangeFilename('ERP입력', krw.map((r) => r.transactionDate)))}>
            <Icon name="download" size={18} />ERP 입력용 엑셀
          </button>
          </div>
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
              {sel.imageFile ? <img className="thumb side-img" src={imageUrl(sel.imageFile)} alt="영수증 원본" /> : <p className="muted small">영수증 사진 없음 (ERP 양식 자료)</p>}
              <dl className="kv">
                <dt>결제일시</dt><dd className="num">{dot(sel.transactionDate)} {sel.transactionTime ?? ''}</dd>
                <dt>사업자번호</dt><dd className="num">{sel.businessNumber ?? '—'}</dd>
                <dt>승인번호</dt><dd className="num">{sel.approvalNumber ?? '—'}</dd>
                <dt>동반인원</dt><dd>{sel.attendees.map((a) => a.name).join(', ')} (총 {sel.attendees.length}명)</dd>
                <dt>지역</dt><dd>{sel.region ?? '—'}</dd>
                <dt>공급가액</dt><dd className="num">{won(sel.taxableSupplyAmount)}</dd>
                <dt>면세</dt><dd className="num">{won(sel.exemptAmount)}</dd>
                <dt>부가세</dt><dd className="num">{won(sel.vatAmount)}</dd>
                <dt>사용목적</dt><dd>{purpose(sel)}</dd>
                <dt>프로젝트</dt><dd>{projects.find((p) => p.code === sel.projectCode)?.name ?? (sel.projectCode || '—')}</dd>
                <dt>검증</dt><dd>{sel.review.status === 'confirmed' ? `완료 · ${sel.review.reviewer ?? ''}${sel.review.memo ? ` · ${sel.review.memo}` : ''}` : '검증 대기'}</dd>
              </dl>
              {sel.review.status === 'confirmed' ? <p className="muted small mt">검증이 끝난 영수증은 수정·삭제할 수 없습니다.</p> : (
                <div className="row gap mt">
                  <button className="btn btn-secondary" onClick={() => nav(`/m/receipts/${sel.id}/edit`)}>수정</button>
                  {armDelete
                    ? <><button className="btn btn-danger" disabled={busy} onClick={remove}>삭제 확인</button><button className="btn btn-secondary" onClick={() => setArmDelete(false)}>취소</button></>
                    : <button className="btn btn-secondary" onClick={() => setArmDelete(true)}>삭제</button>}
                </div>
              )}
            </aside>
          )}
        </div>
        <LedgerSection />
      </main>
    </div>
  );
}
