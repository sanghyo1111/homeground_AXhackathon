import { expect, test } from 'vitest';
import { groupLedger, voucherNoFromName, type LedgerRow } from './ledger';
import { auditVoucher, sameMerchant, type ScannedReceipt } from './audit';

// 가상 전표: 편의점 식대(면세인데 부가세를 나눔), 편의점(봉투 100원), 식당(정상), 미지급금 합계
const row = (n: string, account: string, item2: string | number, debit: number, merchant: string, memo = '', item3 = '', credit = 0): LedgerRow =>
  ({ rowNo: `20990101-0001-${n}`, voucherNo: '20990101-0001', account, item2, debit, credit, memo, merchant, merchantBizNo: '', item3, writer: '가상', writerId: '1', dept: '테스트팀' });
const rows = [
  row('001', '(제)여비교통비', '국내식비', 7455, '가상편의점A', '2099-01-02 식대'),
  row('002', '부가세대급금', 7455, 745, '가상편의점A', '', '2099-01-02'),
  row('003', '(제)여비교통비', '국내식비', 7464, '세븐일레븐 가상점', '2099-01-03 식대'),
  row('004', '부가세대급금', 7464, 736, '세븐일레븐 가상점', '', '2099-01-03'),
  row('005', '(판)복리후생비', '석식대', 18000, '가상식당', '2099-01-04 석식'),
  row('006', '미지급금원화-법인카드', '', 0, '카드', '', '', 34400),
];
const rc = (id: string, p: Partial<ScannedReceipt>): ScannedReceipt =>
  ({ id, voucherNo: '20990101-0001', fileName: 'f', location: id, unitId: 'u', merchant: null, bizNo: null, date: null, time: null, approvalNo: null, total: null, supply: null, vat: null, exempt: null, other: null, unreadable: [], ...p });

test('비용행과 부가세행을 한 거래로 묶고 미지급금은 합계로만 본다', () => {
  const [v] = groupLedger(rows);
  expect(v.txns.map((t) => [t.total, t.supply, t.vat])).toEqual([[8200, 7455, 745], [8200, 7464, 736], [18000, 0, 0]]);
  expect(v.payableTotal).toBe(34400);
  expect(voucherNoFromName('[20990101-0001] 영수증.pdf')).toBe('20990101-0001');
});

test('면세 영수증·봉투값 차이는 불일치와 권장값, 정상 거래는 일치', () => {
  const [v] = groupLedger(rows);
  const res = auditVoucher(v, [
    rc('a', { merchant: '가상편의점A', date: '2099-01-02', total: 8200, supply: 0, vat: 0 }),
    rc('b', { merchant: '7-ELEVEN 가상점', date: '2099-01-03', total: 8200, supply: 7364, vat: 736, other: 100 }),
    rc('c', { merchant: '가상식당', date: '2099-01-04', total: 18000, supply: null, vat: 0 }),
  ]);
  const by = (n: string) => res.find((r) => r.txn?.id.endsWith(n))!;
  expect(by('001').verdict).toBe('mismatch');
  expect(by('001').recommendations.map((x) => x.to)).toEqual([8200, 0, 0]);
  expect(by('003').recommendations).toEqual([expect.objectContaining({ rowNo: '20990101-0001-004', to: 7364 })]);
  expect(by('005').verdict).toBe('match');
});

test('못 읽은 값은 0으로 채우지 않고 확인 필요, 영수증 없는 거래는 누락 의심', () => {
  const [v] = groupLedger(rows);
  const res = auditVoucher(v, [rc('a', { merchant: '가상편의점A', date: '2099-01-02', total: 8200, vat: null, unreadable: ['부가세'] })]);
  expect(res.find((r) => r.txn?.id.endsWith('001'))!.verdict).toBe('review');
  expect(res.find((r) => r.txn?.id.endsWith('005'))!.reasons).toContain('missingReceipt');
});

test('승인번호가 같은 영수증 두 장은 중복 의심, 승인번호 없이 같은 금액 반복은 중복 아님', () => {
  const [v] = groupLedger(rows);
  const same = { merchant: '가상식당', date: '2099-01-04', total: 18000, vat: 0 };
  expect(auditVoucher(v, [rc('a', { ...same, approvalNo: '123' }), rc('b', { ...same, approvalNo: '123' })]).some((r) => r.reasons.includes('duplicate'))).toBe(true);
  expect(auditVoucher(v, [rc('a', same), rc('b', same)]).some((r) => r.reasons.includes('duplicate'))).toBe(false);
  expect(sameMerchant('씨유(CU)보라점', 'CU 보라점')).toBe(true);
});

test('같은 날·같은 금액이라도 다른 가게 영수증은 사본으로 숨기지 않고 전표 누락 의심', () => {
  const [v] = groupLedger(rows);
  const res = auditVoucher(v, [
    rc('a', { merchant: '가상식당', date: '2099-01-04', total: 18000, vat: 0 }),
    rc('b', { merchant: '다른카페', date: '2099-01-04', total: 18000, vat: 0 }),
  ]);
  expect(res.some((r) => r.receipt?.id === 'b' && r.reasons.includes('missingLedger'))).toBe(true);
});

test('못 읽었다고 한 값은 우연히 같아도 확인 필요, 권장값도 내지 않는다', () => {
  const [v] = groupLedger(rows);
  const res = auditVoucher(v, [rc('a', { merchant: '가상식당', date: '2099-01-04', total: 18000, vat: 0, unreadable: ['total'] })]);
  const r = res.find((x) => x.txn?.id.endsWith('005'))!;
  expect(r.verdict).toBe('review');
  expect(r.recommendations).toEqual([]);
});

test('한 영수증에 똑같이 맞는 전표 행이 둘이면 확인 필요', () => {
  const twin = [row('001', '(판)복리후생비', '석식대', 10000, '가상식당', '2099-01-04 석식'), row('002', '(판)복리후생비', '석식대', 10500, '가상식당', '2099-01-04 석식')];
  const [v] = groupLedger(twin);
  const res = auditVoucher(v, [rc('a', { merchant: '가상식당', date: '2099-01-04', total: 10200, vat: 0 })]);
  expect(res.find((x) => x.receipt?.id === 'a')!.reasons).toContain('ambiguous');
});

test('카드사 일괄 부가세: 결제금액은 같고 전표 부가세가 일괄 1/10이면 구분한다', async () => {
  const { cardVat } = await import('./audit');
  const t = { vatRow: {}, total: 11000, vat: 1000, supply: 10000 } as never;
  const r = { total: 11000, supply: 10500, vat: 500 } as never;
  expect(cardVat(t, r, ['supply', 'vat'])).toBe(true);
  expect(cardVat(t, { total: 12000, supply: 10500, vat: 500 } as never, ['total', 'supply', 'vat'])).toBe(false);
  expect(cardVat({ vatRow: {}, total: 11000, vat: 700, supply: 10300 } as never, r, ['supply', 'vat'])).toBe(false);
  expect(cardVat({ vatRow: {}, total: 11000, vat: 1100, supply: 9900 } as never, r, ['supply', 'vat'])).toBe(true); // 결제금액에 바로 1/10
  expect(cardVat({ vatRow: null, total: 11000, vat: 1000, supply: 10000 } as never, r, ['supply', 'vat'])).toBe(false);
});
