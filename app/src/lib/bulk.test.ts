import { expect, test } from 'vitest';
import { mergePayments, registeredAs, type BulkCandidate } from './bulk';
import type { Receipt } from './types';

const c = (id: string, merchant: string, appr: string | null, total: number, supply: number, vat: number): BulkCandidate => ({
  id, imageFile: `${id}.jpg`, imageHash: id, position: '전체', source: 'a.pdf',
  fields: { merchantName: merchant, businessNumber: null, transactionDate: '2026-10-07', transactionTime: null, approvalNumber: appr, totalAmount: total, taxableSupplyAmount: supply, exemptAmount: 0, vatAmount: vat, uncertainFields: [] },
});

test('같은 승인번호·같은 거래처는 한 줄로 합산, 거래처가 다르면 별도 건', () => {
  const out = mergePayments([
    c('1', '쿠팡(주)', '12345678', 11000, 10000, 1000),
    c('2', '쿠팡 주식회사', '12345678', 5500, 5000, 500),
    c('3', '아성다이소', '12345678', 3300, 3000, 300),
  ]);
  expect(out).toHaveLength(2);
  expect(out[0]).toMatchObject({ merged: 2, fields: { totalAmount: 16500, taxableSupplyAmount: 15000, vatAmount: 1500 } });
  expect(out[1]).toMatchObject({ merged: 1, fields: { merchantName: '아성다이소', totalAmount: 3300 } });
});

test('카드전표와 상세 영수증처럼 금액까지 같은 사본은 한 번만 센다', () => {
  const out = mergePayments([c('1', '카페다', '777', 281000, 255455, 25545), c('2', '카페다', '777', 281000, 255455, 25545)]);
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ merged: 1, copies: 1, fields: { totalAmount: 281000 } });
});

test('승인번호를 못 읽은 영수증은 묶지 않는다', () => {
  expect(mergePayments([c('1', '쿠팡', null, 1000, 909, 91), c('2', '쿠팡', null, 2000, 1818, 182)])).toHaveLength(2);
});

test('이미 등록한 영수증 찾기: 승인번호+결제일+거래처', () => {
  const mine = [{ id: 'R1', transactionDate: '2026-10-07', approvalNumber: '12-345-678', merchantName: '쿠팡', totalAmount: 99 } as Receipt];
  expect(registeredAs(c('1', '쿠팡', '12345678', 11000, 10000, 1000).fields, mine)?.id).toBe('R1');
  expect(registeredAs(c('1', '다이소', '12345678', 11000, 10000, 1000).fields, mine)).toBeUndefined();
});

test('합산한 뒤 나온 사본과 같은 파일 재업로드는 더하지 않는다', () => {
  const a = c('1', '쿠팡', '9', 10000, 9091, 909), b = c('2', '쿠팡', '9', 5000, 4545, 455), copy = c('3', '쿠팡', '9', 10000, 9091, 909);
  expect(mergePayments([a, b, copy])[0]).toMatchObject({ merged: 2, copies: 1, fields: { totalAmount: 15000 } });
  expect(mergePayments([a, b, a, b])[0].fields.totalAmount).toBe(15000);
});

test('같은 날 같은 거래처 같은 금액이라도 승인번호가 다르면 다른 결제', () => {
  const mine = [{ id: 'R1', transactionDate: '2026-10-07', approvalNumber: '111', merchantName: '쿠팡', totalAmount: 11000 } as Receipt];
  expect(registeredAs(c('1', '쿠팡', '222', 11000, 10000, 1000).fields, mine)).toBeUndefined();
  expect(registeredAs(c('1', '쿠팡', null, 11000, 10000, 1000).fields, mine)?.id).toBe('R1');
});
