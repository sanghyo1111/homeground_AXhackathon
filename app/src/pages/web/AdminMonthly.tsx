import { useEffect, useMemo, useState } from 'react';
import { exportErpForm } from '../../lib/excel';
import { api } from '../../lib/api';
import { won } from '../../lib/money';
import { MOBILE_COLUMNS, tally, type MobileColumn } from '../../lib/monthly';
import type { Account, Project, Receipt } from '../../lib/types';
import { toast } from '../../components/Toast';
import { Icon } from '../../components/Icon';
import { TopNav } from '../../components/TopNav';

const thisMonth = () => new Date().toISOString().slice(0, 7);
const COLS_KEY = 'monthlyColumns';
const loadCols = (): MobileColumn[] => {
  try { const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? ''); if (Array.isArray(v)) return MOBILE_COLUMNS.filter((c) => v.includes(c)); } catch { /* 처음이면 전체 */ }
  return [...MOBILE_COLUMNS];
};

export default function AdminMonthly() {
  const [rows, setRows] = useState<Receipt[] | null>(null);
  const [error, setError] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [month, setMonth] = useState(thisMonth());
  const [cols, setCols] = useState<MobileColumn[]>(loadCols);
  const [pickCols, setPickCols] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => { fetch('/api/closed-months').then((r) => (r.ok ? r.json() : [])).then(setClosed).catch(() => {}); }, []);
  const isClosed = closed.includes(month);
  // 월 마감: 마감한 달의 영수증은 사원이 등록·수정·삭제할 수 없다 (서버가 막음)
  const toggleClose = async () => {
    const r = await fetch(`/api/closed-months/${month}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ closed: !isClosed }) });
    if (!r.ok) { toast('마감 처리에 실패했습니다', 'danger'); return; }
    setClosed(await r.json());
    toast(isClosed ? `${month} 마감을 해제했습니다` : `${month}을 마감했습니다. 사원은 이 달 영수증을 더 고칠 수 없습니다`);
  };

  useEffect(() => {
    api.receipts().then((r) => {
      setRows(r);
      // 이번 달 영수증이 없으면 영수증이 있는 가장 최근 달을 연다
      const months = r.filter((x) => !x.isOverseas && x.transactionDate).map((x) => x.transactionDate!.slice(0, 7));
      if (months.length && !months.includes(thisMonth())) setMonth(months.sort().at(-1)!);
    }).catch((e) => setError(e.message));
    api.accounts().then(setAccounts).catch(() => {});
    api.projects().then(setProjects).catch(() => {});
  }, []);

  const list = useMemo(() => (rows ?? []).filter((r) => !r.isOverseas && (r.transactionDate ?? '').startsWith(month))
    .sort((a, b) => (a.transactionDate ?? '').localeCompare(b.transactionDate ?? '')), [rows, month]);
  const people = tally(list, 'person');
  const depts = tally(list, 'dept');

  const toggle = (c: MobileColumn) => {
    const next = MOBILE_COLUMNS.filter((x) => (x === c ? !cols.includes(c) : cols.includes(x)));
    setCols(next);
    localStorage.setItem(COLS_KEY, JSON.stringify(next));
  };

  const exportErp = () => exportErpForm(list, accounts, projects, `ERP입력_${month.replace('-', '')}.xlsx`, cols);

  const table = (title: string, items: ReturnType<typeof tally>) => (
    <section className="panel table-wrap">
      <h2 className="unit-title">{title}</h2>
      <table className="grid">
        <thead><tr><th>{title === '사람별' ? '사원' : '부서'}</th><th className="r">건수</th><th className="r">결제금액</th></tr></thead>
        <tbody>
          {items.map((t) => <tr key={t.key}><td>{t.label}</td><td className="r num">{t.count}</td><td className="r">{won(t.total)}</td></tr>)}
          <tr><td className="strong">합계</td><td className="r num strong">{list.length}</td><td className="r strong">{won(list.reduce((s, r) => s + (r.totalAmount ?? 0), 0))}</td></tr>
        </tbody>
      </table>
    </section>
  );

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content">
        <div className="title-row">
          <h1>월말 정리</h1>
          <div className="row gap">
            <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="정리할 달" />
            {isClosed && <span className="badge badge-neutral">마감됨</span>}
            <button className="btn btn-secondary" onClick={toggleClose}>{isClosed ? '마감 해제' : '이 달 마감'}</button>
            <button className="btn btn-secondary" onClick={() => setPickCols((x) => !x)}>내보낼 열 {cols.length}/{MOBILE_COLUMNS.length}</button>
            <button className="btn btn-primary" disabled={!list.length || !cols.length} onClick={exportErp}><Icon name="download" size={18} />ERP 입력용 엑셀</button>
          </div>
        </div>
        {pickCols && (
          <section className="panel chips">
            {MOBILE_COLUMNS.map((c) => (
              <label key={c} className={`chip ${cols.includes(c) ? 'on' : ''}`}><input type="checkbox" checked={cols.includes(c)} onChange={() => toggle(c)} />{c}</label>
            ))}
          </section>
        )}
        {error ? <section className="panel"><p className="empty">{error}</p></section>
          : rows == null ? <section className="panel"><p className="empty">불러오는 중</p></section>
          : !list.length ? <section className="panel"><p className="empty">{month.replace('-', '년 ')}월 국내 영수증이 없습니다</p></section>
          : <div className="two-col">{table('사람별', people)}{table('부서별', depts)}</div>}
      </main>
    </div>
  );
}
