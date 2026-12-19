// 월말 정리: 사람·부서별 집계와 ERP 입력용(모바일앱입력목록 양식) 행 만들기
import { formatBizNo } from './bizno';
import type { Account, Project, Receipt } from './types';

export const MOBILE_COLUMNS = [
  '승인일', '휴일여부', '요일', '승인번호', '승인취소 여부', '국내외구분', '가맹점명', '가맹점 사업자번호', '가맹점종류',
  '승인금액', '부가세', '부가세환급대상여부', '부가세여부', '면세여부', '불공제여부', '합계금액', '공급가액',
  '비용계정', '비용구분', '관리항목1', '관리항목값1', '관리항목2', '관리항목값2', '카드사용자', '카드사용부서', '코스트센터',
] as const;
export type MobileColumn = (typeof MOBILE_COLUMNS)[number];

const DAYS = '일월화수목금토';
// 2026년 관공서 공휴일(대체공휴일·6/3 지방선거 포함)
// ponytail: 해마다 손으로 추가. 오래 쓰면 공공데이터포털 특일 정보 API로 교체
const HOLIDAYS = new Set([
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-01', '2026-03-02', '2026-05-05', '2026-05-24', '2026-05-25',
  '2026-06-03', '2026-06-06', '2026-08-15', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26', '2026-10-03', '2026-10-05',
  '2026-10-09', '2026-12-25',
]);

/** yyyy-mm-dd → 요일 한 글자와 휴일여부(토·일·공휴일) */
export function weekday(iso: string | null): { day: string; holiday: 'Y' | 'N' } | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return { day: DAYS[d], holiday: d === 0 || d === 6 || HOLIDAYS.has(`${m[1]}-${m[2]}-${m[3]}`) ? 'Y' : 'N' };
}

// 계정 구분: ERP 계정 이름의 (판)/(제) 접두, 없으면 계정코드 앞자리(8 판매관리비, 5 제조원가).
const kindOf = (a: Account): '판' | '제' | '경' | '' => {
  const m = `${a.name}${a.code}`.match(/\((판|제|경)\)/);
  return m ? (m[1] as '판' | '제' | '경') : a.code.startsWith('8') ? '판' : a.code.startsWith('5') ? '제' : '';
};
const COST_TYPE = { 판: '판관', 제: '제조', 경: '경상', '': '' } as const; // 재무팀: 제조=제작, 경상=경상연구개발, 판관=관리
const withPrefix = (a: Account) => { const k = kindOf(a); return k && !a.name.startsWith(`(${k})`) ? `(${k})${a.name}` : a.name; };

/** 영수증 한 건 → 양식 한 행. 모르는 값은 빈칸(추측하지 않음) */
export function toMobileRow(r: Receipt, accounts: Account[], projects: Project[] = []): Record<MobileColumn, string | number> {
  const acc = accounts.find((a) => a.code === r.accountCode);
  const sub = acc?.subs.find((s) => s.code === r.subCode)?.name ?? '';
  const w = weekday(r.transactionDate);
  const vat = r.vatAmount ?? 0;
  const total = r.totalAmount ?? '';
  const hasVat = vat > 0 ? 'Y' : 'N';
  const kind = acc ? kindOf(acc) : '';
  // 코스트센터: (제)조원가 계정은 프로젝트명, (판)관비는 부서 (주최측 샘플 기준)
  const project = projects.find((p) => p.code === r.projectCode)?.name ?? r.projectCode ?? '';
  // (경) 경상연구개발은 사원별로 매핑되는 코스트센터(재무팀 확인). 매핑표를 받기 전까지는 부서
  // ponytail: 사원→코스트센터 매핑표가 오면 기준정보에 추가하고 여기서 찾는다
  const costCenter = kind === '제' ? project : r.dept;
  return {
    승인일: r.transactionDate ?? '', 휴일여부: w?.holiday ?? '', 요일: w?.day ?? '', 승인번호: r.approvalNumber ?? '',
    '승인취소 여부': 'N', 국내외구분: r.isOverseas ? '해외' : '국내', 가맹점명: r.merchantName ?? '',
    '가맹점 사업자번호': r.businessNumber ? formatBizNo(r.businessNumber) : '', 가맹점종류: '',
    승인금액: total, 부가세: vat, 부가세환급대상여부: hasVat, 부가세여부: hasVat, 면세여부: '', 불공제여부: '',
    합계금액: total, 공급가액: r.taxableSupplyAmount ?? (r.totalAmount != null && vat > 0 ? r.totalAmount - vat : 0),
    비용계정: acc ? withPrefix(acc) : '', 비용구분: COST_TYPE[kind],
    관리항목1: '거래처', 관리항목값1: r.merchantName ?? '', 관리항목2: '계정세목', 관리항목값2: sub,
    카드사용자: r.employeeName, 카드사용부서: r.dept, 코스트센터: costCenter,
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

/** 주최측 '모바일앱입력목록' 양식(26열, 고른 열만) 엑셀 파일 */
export function erpRows(list: Receipt[], accounts: Account[], projects: Project[], cols: readonly MobileColumn[] = MOBILE_COLUMNS) {
  return list.map((r) => { const full = toMobileRow(r, accounts, projects); return Object.fromEntries(cols.map((c) => [c, full[c]])); });
}
