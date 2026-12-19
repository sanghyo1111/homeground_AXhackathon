import { expect, test } from 'vitest';
import { tally, toMobileRow, weekday } from './monthly';
import type { Account, Receipt } from './types';

test('요일과 주말 휴일여부를 계산한다', () => {
  expect(weekday('2026-12-19')).toEqual({ day: '토', holiday: 'Y' });
  expect(weekday('2026-12-16')).toEqual({ day: '수', holiday: 'N' });
  expect(weekday(null)).toBeNull();
});

const accounts: Account[] = [{ code: '81100', name: '복리후생비', subs: [{ code: '8110001', name: '야근식대' }] }];
const base = { employeeId: 'E1', employeeName: '가상사원', dept: '테스트팀', accountCode: '81100', subCode: '8110001', isOverseas: false, approvalNumber: null, businessNumber: '2208162517', taxableSupplyAmount: null } as unknown as Receipt;

test('양식 행: 모르는 값은 빈칸, 부가세 있으면 환급대상 Y, 계정은 (판) 접두', () => {
  const row = toMobileRow({ ...base, transactionDate: '2026-12-16', merchantName: '가상식당', totalAmount: 11000, vatAmount: 1000 }, accounts);
  expect(row).toMatchObject({ 승인일: '2026-12-16', 요일: '수', 승인번호: '', '가맹점 사업자번호': '220-81-62517', 부가세환급대상여부: 'Y', 공급가액: 10000, 비용계정: '(판)복리후생비', 비용구분: '판관', 관리항목값2: '야근식대', 가맹점종류: '' });
  expect(toMobileRow({ ...base, transactionDate: '2026-12-16', merchantName: 'x', totalAmount: 5000, vatAmount: 0 }, accounts)).toMatchObject({ 부가세여부: 'N', 공급가액: 0 });
});

test('사람·부서별 건수와 합계', () => {
  const r = (id: string, dept: string, t: number) => ({ ...base, employeeId: id, dept, totalAmount: t }) as Receipt;
  expect(tally([r('A', 'X', 100), r('A', 'X', 50), r('B', 'Y', 300)], 'person').map((t) => [t.key, t.count, t.total])).toEqual([['B', 1, 300], ['A', 2, 150]]);
  expect(tally([r('A', 'X', 100), r('B', 'X', 50)], 'dept')).toEqual([expect.objectContaining({ key: 'X', count: 2, total: 150 })]);
});

test('코스트센터: (제) 계정은 프로젝트명, (판) 계정은 부서 (주최측 샘플 5건 규칙)', () => {
  const erp: Account[] = [
    { code: '(제)여비교통비', name: '(제)여비교통비', subs: [{ code: '국내식비', name: '국내식비' }] },
    { code: '(판)복리후생비', name: '(판)복리후생비', subs: [{ code: '석식대', name: '석식대' }] },
  ];
  const projects = [{ code: 'ESP2604003', name: '동원시스템즈 멕시코 46 비전검사기 #1' }];
  const made = toMobileRow({ ...base, dept: 'SW개발1팀', accountCode: '(제)여비교통비', subCode: '국내식비', projectCode: 'ESP2604003', totalAmount: 8200, vatAmount: 745 } as Receipt, erp, projects);
  expect(made).toMatchObject({ 비용계정: '(제)여비교통비', 비용구분: '제조', 코스트센터: '동원시스템즈 멕시코 46 비전검사기 #1', 카드사용부서: 'SW개발1팀' });
  const sga = toMobileRow({ ...base, dept: 'P&C팀', accountCode: '(판)복리후생비', subCode: '석식대', projectCode: 'ESP2604003', totalAmount: 18000, vatAmount: 0 } as Receipt, erp, projects);
  expect(sga).toMatchObject({ 비용계정: '(판)복리후생비', 비용구분: '판관', 코스트센터: 'P&C팀' });
});

test('휴일여부: 주말과 공휴일(추석·대체공휴일)은 Y', () => {
  expect(weekday('2026-09-25')).toEqual({ day: '금', holiday: 'Y' });
  expect(weekday('2026-10-05')).toEqual({ day: '월', holiday: 'Y' });
  expect(weekday('2026-10-06')).toEqual({ day: '화', holiday: 'N' });
});
