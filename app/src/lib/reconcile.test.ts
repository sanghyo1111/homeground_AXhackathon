import { buildClosingReport } from './closing';
import { expect, test } from 'vitest';
import { analyze, findVoucher, voucherSig } from './reconcile';
import { extractRegion } from './region';
import { deriveTax, expenseOf, sumGap, vatGap } from './money';
import type { Receipt, Voucher } from './types';

const base: Receipt = {
  id: 'R1', createdAt: '', employeeId: 'E1', employeeName: '', dept: '', imageFile: '', imageHash: 'h1',
  isOverseas: false, currency: 'KRW', receiptType: '신용카드매출전표', merchantName: '(주)한우마을 판교점', merchantNameKo: null,
  businessNumber: '2208162517', transactionDate: '2026-12-15', transactionTime: null, approvalNumber: '30018542',
  totalAmount: 132000, taxableSupplyAmount: 120000, exemptAmount: 0, vatAmount: 12000, foreignTax: null, address: '경기도 성남시 분당구 판교역로 1',
  items: [], expenseAmount: 120000, region: '성남시', attendees: [], accountCode: '', subCode: '', projectCode: '', ai: null, editedFields: [],
  review: { status: 'pending' },
};
const v: Voucher = { voucherNo: 'V1', transactionDate: '2026-12-15', approvalNumber: '30018542', businessNumber: '220-81-62517', merchantName: '한우마을 판교점',
  totalAmount: 132000, taxableSupplyAmount: 120000, exemptAmount: 0, vatAmount: 12000, expenseAmount: 120000 };

test('모든 값이 같으면 정상', () => expect(analyze(base, [v], [base]).status).toBe('ok'));

test('금액이 달라도 승인번호로 전표를 찾고 불일치로 표시', () => {
  const a = analyze(base, [{ ...v, totalAmount: 135000, vatAmount: 15000 }], [base]);
  expect(a.match.voucher?.voucherNo).toBe('V1');
  expect(a.status).toBe('mismatch');
  expect(a.gap).toBe(3000);
});

test('엑셀에서 앞자리 0이 빠진 승인번호도 매칭', () => {
  const r = { ...base, approvalNumber: '00982311' };
  expect(findVoucher(r, [{ ...v, approvalNumber: '982311' }]).basis).toBe('승인번호·결제일·사업자번호 일치');
  expect(findVoucher(r, [{ ...v, approvalNumber: '11111111', totalAmount: 1 }]).voucher).toBeNull();
});

test('전표 없음, 중복 의심', () => {
  expect(analyze(base, [], [base]).status).toBe('noErp');
  expect(analyze(base, [v], [base, { ...base, id: 'R2' }]).status).toBe('duplicate');
});

test('같은 승인번호 전표가 여러 건이면 확인 필요', () => {
  expect(analyze(base, [v, { ...v, voucherNo: 'V2', businessNumber: '1248100998' }, { ...v, voucherNo: 'V3', businessNumber: '1248100998' }], [base]).match.voucher?.voucherNo).toBe('V1');
  const r = { ...base, businessNumber: null };
  expect(analyze(r, [v, { ...v, voucherNo: 'V2' }], [r]).status).toBe('review');
});

test('금액 검산, 부가세, 비용처리금액', () => {
  expect(sumGap({ totalAmount: 65000, taxableSupplyAmount: 50000, exemptAmount: 10000, vatAmount: 5000 })).toBe(0);
  expect(sumGap({ totalAmount: 58000, taxableSupplyAmount: 50000, exemptAmount: 0, vatAmount: 5000 })).toBe(3000);
  expect(vatGap({ taxableSupplyAmount: 52727, vatAmount: 5273 })).toBe(0);
  expect(expenseOf({ isOverseas: false, totalAmount: 65000, vatAmount: 5000 })).toBe(60000);
  expect(expenseOf({ isOverseas: true, totalAmount: 120, vatAmount: null })).toBe(120);
  expect(deriveTax({ ...base, taxableSupplyAmount: null, vatAmount: null, totalAmount: 58000 })).toEqual({ taxableSupplyAmount: 52727, vatAmount: 5273 });
});

test('시 단위 지역 추출', () => {
  expect(extractRegion('서울 강남구 역삼동')).toBe('서울특별시');
  expect(extractRegion('경기도 수원시 영통구')).toBe('수원시');
  expect(extractRegion('제주특별자치도 서귀포시 중문')).toBe('서귀포시');
  expect(extractRegion('(06236) 부산광역시 해운대구')).toBe('부산광역시');
  expect(extractRegion('경기도 양평군 양평읍')).toBe('양평군');
  expect(extractRegion(null)).toBeNull();
});

test('승인번호가 서로 다르면 금액이 같아도 매칭하지 않음', () => {
  expect(findVoucher({ ...base, approvalNumber: '11111111' }, [v]).voucher).toBeNull();
  expect(findVoucher({ ...base, approvalNumber: null }, [v]).basis).toContain('승인번호 없음');
});

test('부가세율 이상은 확인 필요, 해외는 외화-원화 차액 없음', () => {
  const r = { ...base, taxableSupplyAmount: 100000, vatAmount: 32000 };
  expect(analyze(r, [{ ...v, taxableSupplyAmount: 100000, vatAmount: 32000, expenseAmount: 100000 }], [r]).status).toBe('review');
  const o = { ...base, isOverseas: true, currency: 'USD', totalAmount: 100, vatAmount: null, taxableSupplyAmount: null };
  expect(analyze(o, [{ ...v, totalAmount: 140000 }], [o]).gap).toBeNull();
});

test('누락된 값만 역산, 경기 광주시 구분', () => {
  expect(deriveTax({ ...base, totalAmount: 11000, exemptAmount: 0, taxableSupplyAmount: 9000, vatAmount: null })).toEqual({ taxableSupplyAmount: 9000, vatAmount: 2000 });
  expect(extractRegion('광주시 경안동')).toBe('광주시');
  expect(extractRegion('광주 북구 용봉동')).toBe('광주광역시');
});

test('역산 음수면 자동 채움 안 함, 해외 매칭은 확인 필요', () => {
  expect(deriveTax({ ...base, totalAmount: 10000, exemptAmount: 0, taxableSupplyAmount: 11000, vatAmount: null })).toBeNull();
  const o = { ...base, isOverseas: true, currency: 'USD', totalAmount: 100, vatAmount: null, taxableSupplyAmount: null };
  expect(analyze(o, [{ ...v, totalAmount: 140000 }], [o]).status).toBe('review');
});


test('closing report includes both directions and only counts verified clean vouchers', () => {
  const missing = { ...v, voucherNo: 'V2', approvalNumber: '999' };
  const confirmed: Receipt = { ...base, review: { status: 'confirmed', voucherSig: voucherSig(v) } };
  const orphan: Receipt = { ...base, id: 'R2', imageHash: 'h2', approvalNumber: '888' };
  const receipts = [confirmed, orphan];
  const vouchers = [v, missing];
  const report = buildClosingReport(vouchers, receipts.map((r) => ({ r, a: analyze(r, vouchers, receipts) })));
  expect(report.counts).toEqual({ ready: 1, pending: 0, missing: 1, exception: 0 });
  expect(report.reviewAmount).toBe(missing.totalAmount);
  expect(report.unlinked.map(({ r }) => r.id)).toEqual(['R2']);
});

test('closing report flags multiple receipts for one voucher without double counting amount', () => {
  const receipts = [base, { ...base, id: 'R2', imageHash: 'h2' }];
  const report = buildClosingReport([v], receipts.map((r) => ({ r, a: analyze(r, [v], receipts) })));
  expect(report.counts.exception).toBe(1);
  expect(report.reviewAmount).toBe(v.totalAmount);
  expect(report.entries[0].rows).toHaveLength(2);
});

test('closing report preserves ambiguous vouchers as exceptions instead of missing', () => {
  const r = { ...base, businessNumber: null };
  const vouchers = [v, { ...v, voucherNo: 'V2' }];
  const report = buildClosingReport(vouchers, [{ r, a: analyze(r, vouchers, [r]) }]);
  expect(report.counts).toEqual({ ready: 0, pending: 0, missing: 0, exception: 2 });
  expect(report.unlinked).toHaveLength(0);
});

test('closing report counts original receipts from 전표 검증 as evidence', () => {
  const vs = ['A', 'B', 'C', 'D', 'E'].map((n) => ({ ...v, voucherNo: n, approvalNumber: n }));
  const originals = new Map([
    ['A', { verdict: 'match' as const, hasReceipt: true, confirmed: true, reason: '' }],
    ['B', { verdict: 'match' as const, hasReceipt: true, confirmed: false, reason: '' }],
    ['C', { verdict: 'mismatch' as const, hasReceipt: true, confirmed: false, reason: '부가세 차이' }],
    ['D', { verdict: 'mismatch' as const, hasReceipt: false, confirmed: false, reason: '영수증 없음' }],
  ]);
  const report = buildClosingReport(vs, [], originals);
  expect(report.entries.map((e) => e.status)).toEqual(['ready', 'pending', 'exception', 'missing', 'missing']);
  expect(report.entries[2].reason).toContain('부가세 차이');
});

test('재무팀이 확인한 예외·증빙 미연결 전표는 검증 대기를 거치지 않고 바로 검증 완료', () => {
  const vs = ['C', 'D'].map((n) => ({ ...v, voucherNo: n, approvalNumber: n }));
  const originals = new Map([['C', { verdict: 'mismatch' as const, hasReceipt: true, confirmed: false, reason: '부가세 차이' }]]);
  const done = { C: { by: '재무', at: '', memo: '차이 확인' }, D: { by: '재무', at: '', memo: '' } };
  const report = buildClosingReport(vs, [], originals, done);
  expect(report.entries.map((e) => [e.status, e.was, e.manual])).toEqual([['ready', 'exception', true], ['ready', 'missing', true]]);
  expect(report.reviewAmount).toBe(0);
  expect(buildClosingReport(vs, [], originals).counts).toMatchObject({ exception: 1, missing: 1 });
});
