import { isConfirmed, STATUS_LABEL } from './reconcile';
import type { Row } from './useAdminData';
import type { Voucher } from './types';
import type { OriginalEvidence } from './auditSession';

export type ClosingStatus = 'ready' | 'pending' | 'missing' | 'exception';
export const CLOSING_LABEL: Record<ClosingStatus, string> = {
  ready: '검증 완료', pending: '검증 대기', missing: '증빙 미연결', exception: '예외 확인',
};

export interface ClosingEntry {
  voucher: Voucher;
  status: ClosingStatus;
  rows: Row[];
  reason: string;
  action: string;
  original?: boolean; // 모바일 영수증 대신 전표 검증의 원본 영수증으로 판정
  manual?: boolean;   // 재무팀이 예외·증빙 미연결을 바로 검증 완료로 넘김
  was?: ClosingStatus; // 넘기기 전 상태
}

/**
 * ERP 전표를 기준으로 역방향 대사한다. 후보 연결도 남겨 누락으로 오판하지 않는다.
 * 모바일 영수증이 없으면 전표 검증 화면에서 원본 파일로 대조한 결과(originals, 거래 id 기준)를 증빙으로 본다.
 */
export interface ClosingDone { by: string; at: string; memo: string }
export function buildClosingReport(vouchers: Voucher[], rows: Row[], originals: Map<string, OriginalEvidence> = new Map(), done: Record<string, ClosingDone> = {}) {
  const entries: ClosingEntry[] = vouchers.map((voucher) => {
    const e = judgeVoucher(voucher, rows, originals);
    const d = done[voucher.voucherNo];
    // 예외·증빙 미연결도 재무팀이 확인했으면 검증 대기를 거치지 않고 바로 검증 완료
    return d && e.status !== 'ready' ? { ...e, status: 'ready' as const, reason: `재무팀 확인 완료 (${d.by}${d.memo ? ` · ${d.memo}` : ''})`, action: '', manual: true, was: e.status } : e;
  });
  const unlinked = rows.filter(({ a }) => !a.match.voucher && !a.match.candidates.length);
  const counts = { ready: 0, pending: 0, missing: 0, exception: 0 };
  let reviewAmount = 0;
  for (const entry of entries) {
    counts[entry.status]++;
    if (entry.status !== 'ready') reviewAmount += Math.abs(entry.voucher.totalAmount);
  }
  return { entries, unlinked, counts, reviewAmount };
}

function judgeVoucher(voucher: Voucher, rows: Row[], originals: Map<string, OriginalEvidence>): ClosingEntry {
    const related = rows.filter(({ a }) => a.match.voucher === voucher || a.match.candidates.includes(voucher));
    const result = (status: ClosingStatus, reason: string, action: string): ClosingEntry =>
      ({ voucher, status, rows: related, reason, action });
    const ev = originals.get(voucher.voucherNo);
    if (!related.length && ev?.hasReceipt) {
      const orig = (status: ClosingStatus, reason: string, action: string) => ({ ...result(status, reason, action), original: true });
      if (ev.verdict !== 'match') return orig('exception', `원본 영수증 ${ev.reason || '확인 필요'}`, '전표 검증에서 원본과 ERP 차이 확인');
      return ev.confirmed ? orig('ready', '원본 영수증 일치 및 관리자 확인 완료', '')
        : orig('pending', '원본 영수증 일치, 관리자 확인 대기', '전표 검증에서 검증 완료 처리');
    }
    if (!related.length) return result('missing', ev ? '원본 파일에도 영수증 없음' : '연결된 영수증 없음', '전표 담당자에게 증빙 제출 요청');
    if (related.length > 1) return result('exception', '한 전표에 영수증 여러 건 연결', '중복 제출 또는 전표 연결 오류 확인');
    const [{ r, a }] = related;
    if (a.match.voucher !== voucher) return result('exception', '영수증 연결 후보가 여러 건', '원본 영수증과 전표 식별정보 확인');
    if (a.status !== 'ok') return result('exception', a.reasons.join(' · ') || STATUS_LABEL[a.status], '영수증 원본 및 ERP 차이 확인');
    if (!isConfirmed(r, a)) return result('pending', '일치 판정 후 관리자 확인 대기', '원본 확인 후 검증 완료 처리');
    return result('ready', '전표와 영수증 일치 및 관리자 확인 완료', '');
}
