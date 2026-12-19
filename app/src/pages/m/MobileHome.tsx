import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { markStart, startFlow } from '../../lib/flow';
import { dot, won } from '../../lib/money';
import { getUser, signOut } from '../../lib/session';
import type { Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';

export default function MobileHome() {
  const nav = useNavigate();
  const user = getUser();
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<Receipt[] | null>(null);
  const [all, setAll] = useState(false);

  const [ledger, setLedger] = useState<{ id: string; voucherNo: string; date: string | null; merchant: string; total: number; review: { verdict: string; reviewer: string; memo: string } | null }[]>([]);
  const [showLedger, setShowLedger] = useState(false);
  useEffect(() => {
    api.receipts(user.id).then((r) => setRecent([...r].sort((a, b) => (b.transactionDate ?? '').localeCompare(a.transactionDate ?? '') || b.createdAt.localeCompare(a.createdAt)))).catch(() => setRecent([]));
    fetch('/api/my-ledger').then((r) => (r.ok ? r.json() : [])).then(setLedger).catch(() => {});
  }, [user.id]);
  const VERDICT: Record<string, string> = { match: '일치', mismatch: '불일치', review: '확인 필요' };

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
                    <span className={`badge ${r.review.status === 'confirmed' ? 'badge-success' : 'badge-info'}`}>{r.review.status === 'confirmed' ? '검증 완료' : '제출'}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      {ledger.length > 0 && (
        <section className="panel">
          <div className="row between">
            <h2>ERP 전표 검증</h2>
            <button className="link" onClick={() => setShowLedger((x) => !x)}>{showLedger ? '접기' : `${ledger.filter((l) => l.review).length}/${ledger.length}건 완료 · 보기`}</button>
          </div>
          {showLedger && (
            <ul className="m-list">
              {ledger.map((l) => (
                <li key={l.id}>
                  <div className="grow"><div className="m-list-title">{l.merchant}</div><div className="muted small">{dot(l.date ?? '')} · {l.voucherNo}{l.review?.memo ? ` · ${l.review.memo}` : ''}</div></div>
                  <div className="r"><div className="num strong">{won(l.total)}원</div>
                    <span className={`badge ${l.review ? (l.review.verdict === 'match' ? 'badge-success' : l.review.verdict === 'mismatch' ? 'badge-danger' : 'badge-warning') : 'badge-info'}`}>{l.review ? VERDICT[l.review.verdict] : '검증 대기'}</span></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="m-bottom">
        <button className="btn btn-secondary full" onClick={() => { markStart(); albumRef.current?.click(); }}><Icon name="image" />앨범에서 선택</button>
        <button className="btn btn-primary full" onClick={() => { markStart(); camRef.current?.click(); }}><Icon name="camera" />영수증 촬영</button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <input ref={albumRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}
