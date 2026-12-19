// 월말 정리: 사람·부서별 집계와 ERP 입력용(모바일앱입력목록 양식) 행 만들기
import { formatBizNo } from './bizno';
import type { Account, Receipt } from './types';

export const MOBILE_COLUMNS = [
  '승인일', '휴일여부', '요일', '승인번호', '승인취소 여부', '국내외구분', '가맹점명', '가맹점 사업자번호', '가맹점종류',
  '승인금액', '부가세', '부가세환급대상여부', '부가세여부', '면세여부', '불공제여부', '합계금액', '공급가액',
  '비용계정', '비용구분', '관리항목1', '관리항목값1', '관리항목2', '관리항목값2', '카드사용자', '카드사용부서', '코스트센터',
] as const;
export type MobileColumn = (typeof MOBILE_COLUMNS)[number];

const DAYS = '일월화수목금토';
/** yyyy-mm-dd → 요일 한 글자. 공휴일은 판단하지 않고 토·일만 휴일로 본다 */
export function weekday(iso: string | null): { day: string; holiday: 'Y' | 'N' } | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return { day: DAYS[d], holiday: d === 0 || d === 6 ? 'Y' : 'N' };
}

// 계정코드 앞자리: 8 판매관리비, 5 제조원가
const costType = (code: string) => (code.startsWith('8') ? '판관' : code.startsWith('5') ? '제조' : '');
const costPrefix = (code: string) => (code.startsWith('8') ? '(판)' : code.startsWith('5') ? '(제)' : '');

/** 영수증 한 건 → 양식 한 행. 모르는 값은 빈칸(추측하지 않음) */
export function toMobileRow(r: Receipt, accounts: Account[]): Record<MobileColumn, string | number> {
  const acc = accounts.find((a) => a.code === r.accountCode);
  const sub = acc?.subs.find((s) => s.code === r.subCode)?.name ?? '';
  const w = weekday(r.transactionDate);
  const vat = r.vatAmount ?? 0;
  const total = r.totalAmount ?? '';
  const hasVat = vat > 0 ? 'Y' : 'N';
  return {
    승인일: r.transactionDate ?? '', 휴일여부: w?.holiday ?? '', 요일: w?.day ?? '', 승인번호: r.approvalNumber ?? '',
    '승인취소 여부': 'N', 국내외구분: r.isOverseas ? '해외' : '국내', 가맹점명: r.merchantName ?? '',
    '가맹점 사업자번호': r.businessNumber ? formatBizNo(r.businessNumber) : '', 가맹점종류: '',
    승인금액: total, 부가세: vat, 부가세환급대상여부: hasVat, 부가세여부: hasVat, 면세여부: '', 불공제여부: '',
    합계금액: total, 공급가액: r.taxableSupplyAmount ?? (r.totalAmount != null && vat > 0 ? r.totalAmount - vat : 0),
    비용계정: acc ? `${costPrefix(acc.code)}${acc.name}` : '', 비용구분: acc ? costType(acc.code) : '',
    관리항목1: '거래처', 관리항목값1: r.merchantName ?? '', 관리항목2: '계정세목', 관리항목값2: sub,
    카드사용자: r.employeeName, 카드사용부서: r.dept, 코스트센터: r.dept,
  };
}

export interface Tally { key: string; label: string; count: number; total: number }
/** 사람별·부서별 건수와 결제금액 합계 (금액 큰 순) */
export function tally(rows: Receipt[], by: 'person' | 'dept'): Tally[] {
  const map = new Map<string, Tally>();
  for (const r of rows) {
    const key = by === 'person' ? r.employeeId : r.dept;
    const label = by === 'person' ? `${r.employeeName} (${r.employeeId}) · ${r.dept}` : r.dept;
    const t = map.get(key) ?? { key, label, count: 0, total: 0 };
    map.set(key, { ...t, count: t.count + 1, total: t.total + (r.totalAmount ?? 0) });
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}
