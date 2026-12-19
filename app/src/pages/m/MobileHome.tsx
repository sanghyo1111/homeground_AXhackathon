import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { startFlow } from '../../lib/flow';
import { dot, won } from '../../lib/money';
import { getUser, signOut } from '../../lib/session';
import type { Account, Project, Receipt } from '../../lib/types';
import { exportErpForm } from '../../lib/excel';
import { expenseOf } from '../../lib/money';
import { Icon } from '../../components/Icon';

export default function MobileHome() {
  const nav = useNavigate();
  const user = getUser();
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<Receipt[] | null>(null);
  const [all, setAll] = useState(false);
  const [month, setMonth] = useState('');
  const [master, setMaster] = useState<{ accounts: Account[]; projects: Project[] }>({ accounts: [], projects: [] });

  const [ledger, setLedger] = useState<{ id: string; voucherNo: string; date: string | null; merchant: string; total: number; review: { reviewer: string; reviewedAt: string } | null }[]>([]);
  useEffect(() => {
    api.receipts(user.id).then((r) => setRecent([...r].sort((a, b) => (b.transactionDate ?? '').localeCompare(a.transactionDate ?? '') || b.createdAt.localeCompare(a.createdAt)))).catch(() => setRecent([]));
    Promise.all([api.accounts(), api.projects()]).then(([accounts, projects]) => setMaster({ accounts, projects })).catch(() => {});
    fetch('/api/my-ledger').then((r) => (r.ok ? r.json() : [])).then(setLedger).catch(() => {});
  }, [user.id]);

  // 월말 취합: 고른 달(기본은 영수증이 있는 가장 최근 달)의 내 국내 영수증
  const months = [...new Set((recent ?? []).filter((r) => !r.isOverseas).map((r) => r.transactionDate?.slice(0, 7)).filter(Boolean) as string[])].sort().reverse();
  const cur = month || months[0] || '';
  const monthList = (recent ?? []).filter((r) => !r.isOverseas && r.transactionDate?.startsWith(cur));
  const monthSum = (f: (r: Receipt) => number | null) => monthList.reduce((s, r) => s + (f(r) ?? 0), 0);

  const pick = (f: File | undefined) => { if (!f) return; startFlow(f); nav('/m/register'); };

  return (
    <div className="m">
      <header className="m-top">
        <h1>영수증 등록</h1>
        <button className="link" onClick={() => setAll((x) => !x)}>{all ? '최근만' : '전체 내역'}</button>
      </header>
      <p className="m-user row between"><span>{user.name} · {user.dept} · {user.id}</span><button type="button" className="link small" onClick={signOut}>로그아웃</button></p>

      <section className="panel">
        <div className="row between"><h2>{all ? '전체 내역' : '최근 등록'}</h2>{recent && <span className="muted small">{recent.length}건</span>}</div>
        {recent == null ? <p className="empty">불러오는 중</p>
          : !recent.length ? <p className="empty">등록된 영수증이 없습니다</p>
          : (
            <ul className="m-list">
              {(all ? recent : recent.slice(0, 5)).map((r) => (
                <li key={r.id} className="tap" role="button" tabIndex={0} onClick={() => nav(`/m/receipts/${r.id}`)} onKeyDown={(e) => e.key === 'Enter' && nav(`/m/receipts/${r.id}`)}>
                  {r.imageFile ? <img className="thumb" src={imageUrl(r.imageFile)} alt="" width={48} height={48} /> : <span className="thumb thumb-empty" aria-hidden />}
                  <div className="grow">
                    <div className="m-list-title">{r.merchantNameKo ?? r.merchantName ?? '거래처 미확인'}</div>
                    <div className="muted small">{dot(r.transactionDate)}</div>
                  </div>
                  <div className="r">
                    <div className="num strong">{won(r.totalAmount)}{r.currency === 'KRW' ? '원' : ` ${r.currency}`}</div>
                    {(() => { // 이 영수증과 같은 날짜·금액의 ERP 전표 거래가 재무팀 검증을 받았으면 그 판정을 보여 준다
                      const l = ledger.find((x) => x.review && x.date === r.transactionDate && x.total === r.totalAmount);
                      return l?.review ? <span className="badge badge-success">검증 완료</span>
                        : <span className={`badge ${r.review.status === 'confirmed' ? 'badge-success' : 'badge-info'}`}>{r.review.status === 'confirmed' ? '검증 완료' : '제출'}</span>;
                    })()}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      {months.length > 0 && (
        <section className="panel">
          <div className="row between"><h2>월말 정리</h2>
            <select className="input month-pick" value={cur} onChange={(e) => setMonth(e.target.value)} aria-label="정리할 달">
              {months.map((m) => <option key={m} value={m}>{m.replace('-', '년 ')}월</option>)}
            </select>
          </div>
          <p className="strong">{monthList.length}건 · 결제금액 {won(monthSum((r) => r.totalAmount), true)}</p>
          <p className="muted small">비용처리금액 {won(monthSum(expenseOf), true)} · 부가세 {won(monthSum((r) => r.vatAmount), true)}</p>
          <button className="btn btn-secondary full mt" disabled={!monthList.length || !master.accounts.length}
            onClick={() => exportErpForm(monthList, master.accounts, master.projects, `ERP입력_${user.name}_${cur.replace('-', '')}.xlsx`)}>
            <Icon name="download" size={18} />ERP 입력용 엑셀 받기
          </button>
        </section>
      )}

      <div className="m-bottom">
        <div className="row gap">
          <button className="btn btn-secondary full" onClick={() => albumRef.current?.click()}><Icon name="image" />앨범에서 선택</button>
          <button className="btn btn-secondary full" onClick={() => nav('/m/bulk')}><Icon name="upload" />여러 장·PDF</button>
        </div>
        <button className="btn btn-primary full" onClick={() => camRef.current?.click()}><Icon name="camera" />영수증 촬영</button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <input ref={albumRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}
