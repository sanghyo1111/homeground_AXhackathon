import { formatBizNo } from '../../lib/bizno';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { dot, kst, won } from '../../lib/money';
import type { Account, Project, Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';

/** 모바일: 등록한 영수증 상세 · 검증 상태 · 수정 · 삭제 */
export default function MobileReceipt() {
  const nav = useNavigate();
  const { id } = useParams();
  const [r, setR] = useState<Receipt | null | undefined>(undefined);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [arm, setArm] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => { fetch('/api/closed-months').then((x) => (x.ok ? x.json() : [])).then(setClosed).catch(() => {}); }, []);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    api.receipts().then((all) => setR(all.find((x) => x.id === id) ?? null)).catch(() => setR(null));
    api.accounts().then(setAccounts).catch(() => {});
    api.projects().then(setProjects).catch(() => {});
  }, [id]);

  async function remove() {
    if (!r) return;
    setBusy(true);
    try { await api.deleteReceipt(r.id); toast('삭제했습니다'); nav('/m', { replace: true }); }
    catch (e) { toast((e as Error).message, 'danger'); setBusy(false); }
  }

  if (r === undefined) return <div className="m"><p className="empty">불러오는 중</p></div>;
  if (!r) return <div className="m"><p className="empty">영수증을 찾을 수 없습니다</p><button className="btn btn-secondary full" onClick={() => nav('/m')}>목록으로</button></div>;

  const acc = accounts.find((a) => a.code === r.accountCode);
  const done = r.review.status === 'confirmed';
  const locked = !!r.transactionDate && closed.includes(r.transactionDate.slice(0, 7));
  return (
    <div className="m">
      <header className="m-top">
        <button className="icon-btn" onClick={() => nav('/m')} aria-label="뒤로"><Icon name="back" /></button>
        <h1 className="m-title">영수증 상세</h1>
        <span />
      </header>

      <section className="panel">
        <div className="m-head">
          {r.imageFile ? <img className="thumb" src={imageUrl(r.imageFile)} alt="영수증 원본" width={120} height={100} onClick={() => setZoom(true)} /> : <span className="thumb thumb-empty" aria-hidden />}
          <div className="grow">
            <div className="m-merchant">{r.merchantName ?? '거래처 미확인'}</div>
            <div className="metric">{won(r.totalAmount)}<span className="unit">{r.currency && r.currency !== 'KRW' ? ` ${r.currency}` : '원'}</span></div>
            <span className={`badge ${done ? 'badge-success' : 'badge-info'}`}>{done ? '검증 완료' : '검증 대기'}</span>
          </div>
        </div>
        {done && <p className="notice">재무팀 {r.review.reviewer ?? ''} · {kst(r.review.reviewedAt)}{r.review.memo ? ` · ${r.review.memo}` : ''}</p>}
      </section>

      <section className="panel">
        <dl className="kv">
          <dt>결제일시</dt><dd className="num">{dot(r.transactionDate)} {r.transactionTime ?? ''}</dd>
          <dt>사업자번호</dt><dd className="num">{r.businessNumber ? formatBizNo(r.businessNumber) : '—'}</dd>
          <dt>승인번호</dt><dd className="num">{r.approvalNumber ?? '—'}</dd>
          <dt>과세 공급가액</dt><dd className="num">{won(r.taxableSupplyAmount)}</dd>
          <dt>면세금액</dt><dd className="num">{won(r.exemptAmount)}</dd>
          <dt>부가세</dt><dd className="num">{won(r.vatAmount)}</dd>
          <dt>비용처리금액</dt><dd className="num strong">{won(r.expenseAmount)}</dd>
          <dt>동반인원</dt><dd>{r.attendees.map((a) => a.type === 'external' ? `${a.name}(${a.org})` : a.name).join(', ')} · 총 {r.attendees.length}명</dd>
          <dt>사용목적</dt><dd>{acc ? `${acc.name} / ${acc.subs.find((s) => s.code === r.subCode)?.name ?? ''}` : '—'}</dd>
          <dt>프로젝트</dt><dd>{projects.find((p) => p.code === r.projectCode)?.name ?? (r.projectCode || '—')}</dd>
          <dt>사용지역</dt><dd>{r.region ?? '—'}</dd>
        </dl>
      </section>

      <div className="m-bottom sticky">
        {locked ? <p className="muted small center">{r.transactionDate?.slice(0, 7).replace('-', '년 ')}월은 마감되어 수정·삭제할 수 없습니다. 바꿔야 하면 재무팀에 요청해 주세요.</p> : done ? <p className="muted small center">검증이 끝난 영수증은 수정·삭제할 수 없습니다. 바꿔야 하면 재무팀에 요청해 주세요.</p> : arm ? (
          <div className="two">
            <button className="btn btn-secondary" onClick={() => setArm(false)}>취소</button>
            <button className="btn btn-danger" disabled={busy} onClick={remove}>삭제 확인</button>
          </div>
        ) : (
          <div className="two">
            <button className="btn btn-secondary" onClick={() => setArm(true)}>삭제</button>
            <button className="btn btn-primary" onClick={() => nav(`/m/receipts/${r.id}/edit`)}>수정</button>
          </div>
        )}
      </div>
      {zoom && <div className="backdrop" onClick={() => setZoom(false)}><img src={imageUrl(r.imageFile)} alt="영수증 원본" className="zoomed" /></div>}
    </div>
  );
}
