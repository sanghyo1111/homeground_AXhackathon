import { isConfirmed, STATUS_LABEL } from './reconcile';
import type { Row } from './useAdminData';
import type { Voucher } from './types';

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
}

/** ERP 전표를 기준으로 역방향 대사한다. 후보 연결도 남겨 누락으로 오판하지 않는다. */
export function buildClosingReport(vouchers: Voucher[], rows: Row[]) {
  const entries: ClosingEntry[] = vouchers.map((voucher) => {
    const related = rows.filter(({ a }) => a.match.voucher === voucher || a.match.candidates.includes(voucher));
    const result = (status: ClosingStatus, reason: string, action: string): ClosingEntry =>
      ({ voucher, status, rows: related, reason, action });
    if (!related.length) return result('missing', '연결된 영수증 없음', '전표 담당자에게 증빙 제출 요청');
    if (related.length > 1) return result('exception', '한 전표에 영수증 여러 건 연결', '중복 제출 또는 전표 연결 오류 확인');
    const [{ r, a }] = related;
    if (a.match.voucher !== voucher) return result('exception', '영수증 연결 후보가 여러 건', '원본 영수증과 전표 식별정보 확인');
    if (a.status !== 'ok') return result('exception', a.reasons.join(' · ') || STATUS_LABEL[a.status], '영수증 원본 및 ERP 차이 확인');
    if (!isConfirmed(r, a)) return result('pending', '일치 판정 후 관리자 확인 대기', '원본 확인 후 검증 완료 처리');
    return result('ready', '전표와 영수증 일치 및 관리자 확인 완료', '');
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
