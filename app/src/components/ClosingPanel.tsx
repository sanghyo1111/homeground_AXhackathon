import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { buildClosingReport, CLOSING_LABEL, type ClosingDone, type ClosingStatus } from '../lib/closing';
import { dot, won } from '../lib/money';
import type { Row } from '../lib/useAdminData';
import type { Voucher } from '../lib/types';
import { originalEvidence, runAudit, scannedReceipts, type OriginalEvidence, type TxnReview } from '../lib/auditSession';
import type { AuditResult } from '../lib/audit';
import { api, imageUrl } from '../lib/api';
import { isConfirmed, voucherSig } from '../lib/reconcile';
import type { Receipt } from '../lib/types';
import { toast } from './Toast';
import { Icon } from './Icon';
import './ClosingPanel.css';

const badge = { ready: 'badge-success', pending: 'badge-info', missing: 'badge-danger', exception: 'badge-warning' };
const statuses: ClosingStatus[] = ['ready', 'pending', 'missing', 'exception'];

export function ClosingPanel({ rows, vouchers, open, onSaved }: { rows: Row[]; vouchers: Voucher[]; open: (id: string) => void; onSaved: (r: Receipt) => void }) {
  const [results, setResults] = useState<AuditResult[]>([]);
  const [reviews, setReviews] = useState<Record<string, TxnReview>>({});
  const [units, setUnits] = useState<Record<string, string>>({}); // 이미지 단위 id → 이미지 파일
  const [side, setSide] = useState<string | null>(null); // 오른쪽에 띄운 전표 거래 id(원본 파일)
  const [sideR, setSideR] = useState<string | null>(null); // 오른쪽에 띄운 모바일 영수증 id
  const mob = sideR ? rows.find((x) => x.r.id === sideR) ?? null : null;
  async function reviewMobile(status: 'confirmed' | 'pending') {
    if (!mob) return;
    try {
      const next = await api.patchReceipt(mob.r.id, { review: status === 'confirmed' ? { status, memo: '', voucherSig: voucherSig(mob.a.match.voucher), seenAt: mob.r.updatedAt ?? mob.r.createdAt } : { status, memo: '' } } as Partial<Receipt>);
      onSaved(next);
      toast(status === 'confirmed' ? '검증 완료로 표시했습니다' : '검증 완료를 취소했습니다');
    } catch (e) { toast((e as Error).message, 'danger'); }
  }
  // 전표 검증 화면에서 원본 파일로 대조해 둔 결과도 증빙으로 센다
  useEffect(() => {
    fetch('/api/audit/session').then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j?.session) return;
      setResults(runAudit(j.session.ledger, j.session.files, scannedReceipts(j.session.files, j.scans ?? {}, j.session.receiptFixes ?? {})).results);
      setReviews(j.reviews ?? {});
      setUnits(Object.fromEntries(j.session.files.flatMap((f: { units: { id: string; image: string }[] }) => f.units.map((u) => [u.id, u.image]))));
    }).catch(() => { /* 원본 대조 결과가 없으면 모바일 영수증만으로 판정 */ });
  }, []);
  const originals = useMemo<Map<string, OriginalEvidence>>(() => originalEvidence(results, reviews), [results, reviews]);
  const cur = side ? results.find((x) => x.txn?.id === side) ?? null : null;
  async function review(status: 'confirmed' | 'pending') {
    if (!cur?.txn) return;
    const res = await fetch(`/api/audit/reviews/${cur.txn.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status, verdict: cur.verdict, memo: '' }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { toast(j.error ?? '저장하지 못했습니다', 'danger'); return; }
    setReviews((m) => { const n = { ...m }; if (status === 'pending') delete n[cur.txn!.id]; else n[cur.txn!.id] = j; return n; });
    toast(status === 'confirmed' ? '검증 완료로 표시했습니다' : '검증 완료를 취소했습니다');
  }
  const [done, setDone] = useState<Record<string, ClosingDone>>({});
  useEffect(() => { fetch('/api/closing-done').then((r) => (r.ok ? r.json() : {})).then(setDone).catch(() => toast('결산 확인 기록을 불러오지 못했습니다', 'danger')); }, []);
  const report = useMemo(() => buildClosingReport(vouchers, rows, originals, done), [vouchers, rows, originals, done]);
  // 예외·증빙 미연결도 재무팀이 확인했으면 검증 대기를 거치지 않고 바로 검증 완료로(수정 기록에 남음)
  async function markDone(no: string, on: boolean) {
    const memo = on ? (window.prompt('검증 완료 사유 (예: 증빙 별도 수령, 차이 확인함)', '') ?? null) : '';
    if (memo === null) return;
    const res = await fetch(`/api/closing-done/${encodeURIComponent(no)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ done: on, memo }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { toast(j.error ?? '저장하지 못했습니다', 'danger'); return; }
    setDone(j);
    toast(on ? '검증 완료로 넘겼습니다' : '검증 완료를 취소했습니다');
  }
  const [filter, setFilter] = useState<ClosingStatus | 'unlinked' | null>(null);
  const select = (next: typeof filter) => setFilter((prev) => prev === next ? null : next);
  const percent = vouchers.length ? Math.round(report.counts.ready / vouchers.length * 100) : 0;


  const download = () => {
    const wb = XLSX.utils.book_new();
    const tasks = report.entries.filter((e) => e.status !== 'ready').map(({ voucher: v, status, rows: linked, reason, action, original }) => ({
      전표번호: v.voucherNo, 결제일: v.transactionDate, 거래처: v.merchantName, 전표금액: v.totalAmount,
      상태: CLOSING_LABEL[status], 사원: linked.map(({ r }) => r.employeeName || r.employeeId).join(', ') || v.employeeId || '',
      영수증ID: linked.map(({ r }) => r.id).join(', ') || (original ? '원본(전표 검증)' : ''), 사유: reason, 후속조치: action,
    }));
    const orphans = report.unlinked.map(({ r, a }) => ({
      영수증ID: r.id, 결제일: r.transactionDate, 거래처: r.merchantName, 금액: r.totalAmount, 통화: r.currency,
      사원: r.employeeName, 부서: r.dept, 사유: a.reasons.join(' · '), 후속조치: 'ERP 전표 등록 여부 및 식별정보 확인',
    }));
    const append = (name: string, data: object[], headers: string[]) => {
      const sheet = XLSX.utils.json_to_sheet(data, { header: headers });
      sheet['!cols'] = headers.map((key) => ({ wch: key === '사유' || key === '후속조치' ? 50 : 20 }));
      XLSX.utils.book_append_sheet(wb, sheet, name);
    };
    append('전표 후속조치', tasks, ['전표번호', '결제일', '거래처', '전표금액', '상태', '사원', '영수증ID', '사유', '후속조치']);
    append('전표 미연결 영수증', orphans, ['영수증ID', '결제일', '거래처', '금액', '통화', '사원', '부서', '사유', '후속조치']);
    XLSX.writeFile(wb, '결산_후속조치.xlsx');
  };

  return (
    <section className="panel closing-panel" aria-label="결산 준비 현황">
      <div className="row between wrap gap">
        <div><h2>결산 준비 현황</h2><p className="muted small">불러온 ERP 전표 전체 · 모바일 영수증과 원본 영수증(전표 검증)으로 역방향 대사</p></div>
        <button className="btn btn-secondary" onClick={download} disabled={!vouchers.length && !rows.length}><Icon name="download" size={18} />후속조치 엑셀</button>
      </div>
      <div className="closing-overview">
        <div>
          <div className="row between"><span className="small strong">결산 준비율</span><strong className="metric">{vouchers.length ? percent + '%' : '—'}</strong></div>
          <div className="closing-progress" role="progressbar" aria-label="검증 완료 전표 비율" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            {statuses.map((s) => <span key={s} className={s} style={{ flexGrow: report.counts[s] }} />)}
          </div>
          <p className="muted small">{report.counts.ready} / {vouchers.length}건 · 일치 및 관리자 확인 완료</p>
        </div>
        <div><span className="small strong">검토 대상 전표 금액</span><div className="metric">{won(report.reviewAmount, true)}</div><p className="muted small">미완료 전표의 절대금액 합계</p></div>
      </div>
      <div className="closing-metrics">
        {statuses.map((s) => <button key={s} className={filter === s ? 'active' : ''} aria-pressed={filter === s} onClick={() => select(s)}><span className={'badge ' + badge[s]}>{CLOSING_LABEL[s]}</span><strong>{report.counts[s]}건</strong></button>)}
        <button className={filter === 'unlinked' ? 'active' : ''} aria-pressed={filter === 'unlinked'} onClick={() => select('unlinked')}><span className="badge badge-neutral">전표 미연결 영수증</span><strong>{report.unlinked.length}건</strong></button>
      </div>
      {filter && <div className="closing-results">
        <div className="row between"><h3>{filter === 'unlinked' ? '전표 미연결 영수증' : CLOSING_LABEL[filter]}</h3><button className="link" onClick={() => setFilter(null)}>접기</button></div>
        {filter === 'unlinked' ? (
          report.unlinked.length ? <table className="grid"><thead><tr><th>등록자</th><th>거래처</th><th>결제일</th><th>금액</th><th>후속조치</th></tr></thead><tbody>
            {report.unlinked.map(({ r }) => <tr key={r.id}><td>{r.employeeName}</td><td>{r.merchantName}</td><td>{dot(r.transactionDate)}</td><td>{won(r.totalAmount)} {r.currency}</td><td><button className="link" onClick={() => setSideR(r.id)}>원본 확인</button></td></tr>)}
          </tbody></table> : <p className="empty">해당 내역이 없습니다.</p>
        ) : (
          report.counts[filter] ? <table className="grid"><thead><tr><th>ERP 전표</th><th>거래처</th><th className="r">전표금액</th><th>사유 및 후속조치</th><th>영수증</th><th></th></tr></thead><tbody>
            {report.entries.filter((e) => e.status === filter).map(({ voucher: v, rows: linked, reason, action, original, manual }, i) => <tr key={v.voucherNo + '-' + i}><td>{v.voucherNo}<div className="muted small">{dot(v.transactionDate)}</div></td><td>{v.merchantName}</td><td className="r">{won(v.totalAmount)}</td><td>{reason}<div className="muted small">{action}</div></td><td>{linked.map(({ r }) => <button key={r.id} className="link" onClick={() => setSideR(r.id)}>원본 확인</button>)}{!linked.length && (original ? <button className="link" onClick={() => setSide(v.voucherNo)}>원본 확인</button> : <span className="muted small">{v.employeeId || '담당자 확인 필요'}</span>)}</td>
              <td>{(filter === 'exception' || filter === 'missing') && <button className="btn btn-secondary small" onClick={() => markDone(v.voucherNo, true)}>바로 검증 완료</button>}
                {manual && <button className="link" onClick={() => markDone(v.voucherNo, false)}>검증 취소</button>}</td></tr>)}
          </tbody></table> : <p className="empty">해당 내역이 없습니다.</p>
        )}
      </div>}
      {mob && (
        <>
          <div className="side-drawer-backdrop" onClick={() => setSideR(null)} />
          <aside className="side-drawer" role="dialog" aria-label="원본 영수증 확인">
            <div className="row between"><h3>원본 영수증 · {mob.r.employeeName}</h3><button className="link" onClick={() => setSideR(null)}>닫기</button></div>
            <p className="small">{mob.r.merchantName} · {dot(mob.r.transactionDate)} · 전표 {mob.a.match.voucher?.voucherNo ?? '없음'}</p>
            {mob.a.reasons.length > 0 && <p className="muted small">{mob.a.reasons.join(' · ')}</p>}
            {mob.a.match.voucher && <table className="grid compare">
              <thead><tr><th>항목</th><th className="r">전표</th><th className="r">영수증</th><th className="r">차이</th></tr></thead>
              <tbody>{mob.a.rows.map((x) => <tr key={x.key} className={x.ok ? '' : 'bad'}><td>{x.label}</td><td className="r">{x.erp}</td><td className="r">{x.receipt}</td><td className="r">{x.diff ? `${x.diff > 0 ? '+' : ''}${won(x.diff)}` : ''}</td></tr>)}</tbody>
            </table>}
            <div className="row gap mt">
              {isConfirmed(mob.r, mob.a) ? <><span className="muted small">검증 완료</span><button className="btn btn-secondary" onClick={() => reviewMobile('pending')}>검증 취소</button></>
                : <button className="btn btn-primary" disabled={!mob.a.match.voucher} onClick={() => reviewMobile('confirmed')}>검증 완료</button>}
              <button className="link" onClick={() => open(mob.r.id)}>값 수정하기</button>
            </div>
            {mob.r.imageFile && <img className="side-img" src={imageUrl(mob.r.imageFile)} alt="원본 영수증" />}
          </aside>
        </>
      )}
      {side && (
        <>
          <div className="side-drawer-backdrop" onClick={() => setSide(null)} />
          <aside className="side-drawer" role="dialog" aria-label="원본 영수증 확인">
            <div className="row between"><h3>원본 영수증 · {side}</h3><button className="link" onClick={() => setSide(null)}>닫기</button></div>
            {!cur ? <p className="empty">이 거래의 원본 대조 결과가 없습니다.</p> : <>
              <p className="small">{cur.txn?.merchant} · {dot(cur.txn?.date ?? null)} <span className={`badge ${cur.verdict === 'match' ? 'badge-success' : cur.verdict === 'mismatch' ? 'badge-danger' : 'badge-warning'}`}>{cur.verdict === 'match' ? '일치' : cur.verdict === 'mismatch' ? '불일치' : '확인 필요'}</span></p>
              <p className="muted small">{cur.summary}</p>
              {cur.fields.length > 0 && <table className="grid compare">
                <thead><tr><th>항목</th><th className="r">전표</th><th className="r">영수증</th><th className="r">차이</th></tr></thead>
                <tbody>{cur.fields.map((f) => <tr key={f.key} className={f.ok === false && f.key !== 'merchant' ? 'bad' : ''}><td>{f.label}</td>
                  <td className="r">{typeof f.ledger === 'number' ? won(f.ledger) : f.ledger ?? '—'}</td>
                  <td className="r">{f.receipt == null ? <span className="muted">못 읽음</span> : typeof f.receipt === 'number' ? won(f.receipt) : f.receipt}</td>
                  <td className="r">{f.diff ? `${f.diff > 0 ? '+' : ''}${won(f.diff)}` : f.ok === null ? '—' : '0'}</td></tr>)}</tbody>
              </table>}
              <div className="row gap mt">
                {reviews[side] ? <><span className="muted small">검증 완료 · {reviews[side].reviewer}</span><button className="btn btn-secondary" onClick={() => review('pending')}>검증 취소</button></>
                  : <button className="btn btn-primary" onClick={() => review('confirmed')}>검증 완료</button>}
              </div>
              {cur.receipt && <p className="muted small mt">{cur.receipt.fileName} · {cur.receipt.location}</p>}
              {cur.receipt && units[cur.receipt.unitId] && <img className="side-img" src={imageUrl(units[cur.receipt.unitId])} alt="원본 영수증" />}
            </>}
          </aside>
        </>
      )}
    </section>
  );
}
