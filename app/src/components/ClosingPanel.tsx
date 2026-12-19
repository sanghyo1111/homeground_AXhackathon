import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { buildClosingReport, CLOSING_LABEL, type ClosingStatus } from '../lib/closing';
import { dot, won } from '../lib/money';
import type { Row } from '../lib/useAdminData';
import type { Voucher } from '../lib/types';
import { originalEvidence, runAudit, scannedReceipts, type OriginalEvidence } from '../lib/auditSession';
import { Icon } from './Icon';
import './ClosingPanel.css';

const badge = { ready: 'badge-success', pending: 'badge-info', missing: 'badge-danger', exception: 'badge-warning' };
const statuses: ClosingStatus[] = ['ready', 'pending', 'missing', 'exception'];

export function ClosingPanel({ rows, vouchers, open }: { rows: Row[]; vouchers: Voucher[]; open: (id: string) => void }) {
  const [originals, setOriginals] = useState<Map<string, OriginalEvidence>>(new Map());
  // 전표 검증 화면에서 원본 파일로 대조해 둔 결과도 증빙으로 센다
  useEffect(() => {
    fetch('/api/audit/session').then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j?.session) return;
      const { results } = runAudit(j.session.ledger, j.session.files, scannedReceipts(j.session.files, j.scans ?? {}));
      setOriginals(originalEvidence(results, j.reviews ?? {}));
    }).catch(() => { /* 원본 대조 결과가 없으면 모바일 영수증만으로 판정 */ });
  }, []);
  const report = useMemo(() => buildClosingReport(vouchers, rows, originals), [vouchers, rows, originals]);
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
            {report.unlinked.map(({ r }) => <tr key={r.id}><td>{r.employeeName}</td><td>{r.merchantName}</td><td>{dot(r.transactionDate)}</td><td>{won(r.totalAmount)} {r.currency}</td><td><button className="link" onClick={() => open(r.id)}>영수증 확인</button></td></tr>)}
          </tbody></table> : <p className="empty">해당 내역이 없습니다.</p>
        ) : (
          report.counts[filter] ? <table className="grid"><thead><tr><th>ERP 전표</th><th>거래처</th><th className="r">전표금액</th><th>사유 및 후속조치</th><th>영수증</th></tr></thead><tbody>
            {report.entries.filter((e) => e.status === filter).map(({ voucher: v, rows: linked, reason, action, original }, i) => <tr key={v.voucherNo + '-' + i}><td>{v.voucherNo}<div className="muted small">{dot(v.transactionDate)}</div></td><td>{v.merchantName}</td><td className="r">{won(v.totalAmount)}</td><td>{reason}<div className="muted small">{action}</div></td><td>{linked.map(({ r }) => <button key={r.id} className="link" onClick={() => open(r.id)}>{r.employeeName || r.id} 확인</button>)}{!linked.length && (original ? <Link className="link" to="/admin/audit">원본 확인</Link> : <span className="muted small">{v.employeeId || '담당자 확인 필요'}</span>)}</td></tr>)}
          </tbody></table> : <p className="empty">해당 내역이 없습니다.</p>
        )}
      </div>}
    </section>
  );
}
