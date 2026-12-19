import { expect, test } from 'vitest';
import { formatBizNo, isValidBizNo } from './bizno';

test('실제 사업자번호는 통과', () => {
  expect(isValidBizNo('124-81-00998')).toBe(true); // 삼성전자
  expect(isValidBizNo('2208162517')).toBe(true);   // 네이버
});
test('검증번호가 틀리거나 자릿수가 다르면 실패', () => {
  expect(isValidBizNo('124-81-00997')).toBe(false);
  expect(isValidBizNo('124-81-0099')).toBe(false);
  expect(isValidBizNo('')).toBe(false);
});
test('하이픈 포맷', () => expect(formatBizNo('1248100998')).toBe('124-81-00998'));
