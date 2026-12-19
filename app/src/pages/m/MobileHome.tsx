import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { markStart, startFlow } from '../../lib/flow';
import { dot, won } from '../../lib/money';
import { getUser } from '../../lib/session';
import type { Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';

export default function MobileHome() {
  const nav = useNavigate();
  const user = getUser();
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<Receipt[] | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => { api.receipts(user.id).then((r) => setRecent(r)).catch(() => setRecent([])); }, [user.id]);

  const pick = (f: File | undefined) => { if (!f) return; startFlow(f); nav('/m/register'); };

  return (
    <div className="m">
      <header className="m-top">
        <h1>영수증 등록</h1>
        <button className="link" onClick={() => setAll((x) => !x)}>{all ? '최근만' : '전체 내역'}</button>
      </header>
      <p className="m-user">{user.name} · {user.dept} · {user.id}</p>

      <section className="panel">
        <div className="row between"><h2>{all ? '전체 내역' : '최근 등록'}</h2>{recent && <span className="muted small">{recent.length}건</span>}</div>
        {recent == null ? <p className="empty">불러오는 중</p>
          : !recent.length ? <p className="empty">등록된 영수증이 없습니다</p>
          : (
            <ul className="m-list">
              {(all ? recent : recent.slice(0, 5)).map((r) => (
                <li key={r.id}>
                  <img className="thumb" src={imageUrl(r.imageFile)} alt="" width={48} height={48} />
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

      <div className="m-bottom">
        <button className="btn btn-secondary full" onClick={() => { markStart(); albumRef.current?.click(); }}><Icon name="image" />앨범에서 선택</button>
        <button className="btn btn-primary full" onClick={() => { markStart(); camRef.current?.click(); }}><Icon name="camera" />영수증 촬영</button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <input ref={albumRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}
