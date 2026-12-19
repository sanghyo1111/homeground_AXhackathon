import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { exportReceipts, rangeFilename } from '../../lib/excel';
import { dot, kst, signed, won } from '../../lib/money';
import { STATUS_BADGE, STATUS_LABEL, isConfirmed, type Status } from '../../lib/reconcile';
import { saveQueue, useAdminData } from '../../lib/useAdminData';
import { Icon } from '../../components/Icon';
import { TopNav } from '../../components/TopNav';
import { ClosingPanel } from '../../components/ClosingPanel';

const ORDER: Status[] = ['mismatch', 'review', 'duplicate', 'noErp', 'ok'];
type Filter = 'all' | Status;

export default function AdminList() {
  const nav = useNavigate();
  const { rows, loading, error, accounts, projects, vouchers, replace } = useAdminData();
  const [tab, setTab] = useState<Filter>(() => (sessionStorage.getItem('adminTab') as Filter) || 'all');
  const [checked, setChecked] = useState<'pending' | 'confirmed' | ''>(() => (sessionStorage.getItem('adminChecked') as never) ?? 'pending');
  const [q, setQ] = useState('');

  const done = (x: { r: import('../../lib/types').Receipt; a: import('../../lib/reconcile').Analysis }) => (isConfirmed(x.r, x.a) ? 'confirmed' : 'pending');
  const count = (s: Filter) => rows.filter((x) => (checked ? done(x) === checked : true) && (s === 'all' || x.a.status === s)).length;
  const list = useMemo(() => rows
    .filter((x) => (tab === 'all' || x.a.status === tab) && (!checked || done(x) === checked))
    .filter((x) => !q || `${x.r.merchantName}${x.r.businessNumber}${x.r.approvalNumber}${x.r.employeeName}`.includes(q.replace(/-/g, '')))
    .sort((a, b) => ORDER.indexOf(a.a.status) - ORDER.indexOf(b.a.status) || (b.r.transactionDate ?? '').localeCompare(a.r.transactionDate ?? '')), [rows, tab, checked, q]);

  const open = (id: string) => { saveQueue(list.map((x) => x.r.id)); nav(`/admin/${id}`); };
  const pick = (t: Filter) => { setTab(t); sessionStorage.setItem('adminTab', t); };
  const pickChecked = (c: typeof checked) => { setChecked(c); sessionStorage.setItem('adminChecked', c); };

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content">
        <div className="title-row">
          <h1>영수증 검증</h1>
          <button className="btn btn-secondary" disabled={!list.length} onClick={() => exportReceipts(list.map((x) => x.r), accounts, projects, rangeFilename('검증결과', list.map((x) => x.r.transactionDate)), (r) => {
            const a = rows.find((x) => x.r.id === r.id)!.a;
            return { 대사결과: STATUS_LABEL[a.status], ERP전표번호: a.match.voucher?.voucherNo ?? '', 'ERP-영수증 차액': a.gap ?? '', 사유: a.reasons.join(' / '), 검증: isConfirmed(r, a) ? `확인(${r.review.reviewer} ${kst(r.review.reviewedAt)})` : '미확인', 검토메모: r.review.memo ?? '' };
          })}><Icon name="download" size={18} />검증결과 다운로드</button>
        </div>
        {!loading && !error && <ClosingPanel rows={rows} vouchers={vouchers} open={(id) => { saveQueue([id]); nav(`/admin/${id}`); }} onSaved={replace} />}
        <div className="row between wrap gap">
          <div className="tabs">
            <button className={tab === 'all' ? 'on' : ''} onClick={() => pick('all')}>전체 {count('all')}</button>
            {ORDER.map((s) => <button key={s} className={tab === s ? 'on' : ''} onClick={() => pick(s)}>{STATUS_LABEL[s]} {count(s)}</button>)}
          </div>
          <div className="row gap">
            <div className="tabs">
              {([['pending', '미확인'], ['confirmed', '확인 완료'], ['', '전체']] as const).map(([v, l]) => <button key={l} className={checked === v ? 'on' : ''} onClick={() => pickChecked(v)}>{l}</button>)}
            </div>
            <div className="search"><Icon name="search" /><input className="input" placeholder="거래처·사업자번호·승인번호·사원" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
        </div>
        <section className="panel table-wrap mt">
          <div className="unit muted small">(단위: 원 · 차액 = ERP − 영수증)</div>
          {error ? <p className="empty">{error}</p> : loading ? <p className="empty">불러오는 중</p> : !list.length ? <p className="empty">조회 조건에 해당하는 내역이 없습니다.</p> : (
            <table className="grid clickable">
              <thead><tr><th>대사 결과</th><th>결제일</th><th>사원 / 부서</th><th>거래처</th><th>지역</th><th className="r">영수증</th><th className="r">ERP</th><th className="r">차액</th><th>검증</th></tr></thead>
              <tbody>
                {list.map(({ r, a }) => (
                  <tr key={r.id} onClick={() => open(r.id)}>
                    <td><span className={`badge ${STATUS_BADGE[a.status]}`}>{STATUS_LABEL[a.status]}</span>{a.reasons.length > 1 && <span className="muted small"> 외 {a.reasons.length - 1}건</span>}</td>
                    <td className="num">{dot(r.transactionDate)}</td>
                    <td>{r.employeeName} <span className="muted">/ {r.dept}</span></td>
                    <td>{r.merchantNameKo ?? r.merchantName}{r.editedFields?.length ? <span className="badge badge-warning ml" title={`사원이 AI 인식값과 다르게 입력: ${r.editedFields.join(", ")}`}>수동 입력 {r.editedFields.length}</span> : null}</td>
                    <td>{r.isOverseas ? '해외' : r.region ?? '—'}</td>
                    <td className="r">{won(r.totalAmount)}{r.isOverseas && <span className="muted small"> {r.currency}</span>}</td>
                    <td className="r">{won(a.match.voucher?.totalAmount)}</td>
                    <td className={`r ${a.gap ? 'diff' : ''}`}>{a.gap == null ? '—' : a.gap === 0 ? '0' : signed(a.gap)}</td>
                    <td>{isConfirmed(r, a) ? <span className="badge badge-success">확인 완료</span> : r.review.status === 'confirmed' ? <span className="badge badge-warning">재검증</span> : <span className="muted">미확인</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
