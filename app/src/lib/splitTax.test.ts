import { describe, expect, it } from 'vitest';
import { splitTax } from './money';

describe('splitTax 봉투값·면세 자동 분리', () => {
  it('봉투값이 과세에 섞인 영수증은 봉투값을 빼고 부가세를 다시 계산한다', () => {
    // 과자 11,000 + 봉투 100, 영수증은 부가세 1,009(봉투 포함)로 인쇄
    const s = splitTax({ total: 11100, printedVat: 1009, printedExempt: 0, bag: 100, exemptItems: 0, itemsTotal: 11100 });
    expect(s).toEqual({ supply: 10000, vat: 1000, exempt: 0, bag: 100, notes: ['봉투값 100원은 부가세 계산에서 뺐습니다', '영수증 부가세 1,009원 → 1,000원'] });
  });
  it('표시 없는 면세 상품은 면세로 옮기고, 맞게 인쇄된 부가세는 유지한다', () => {
    const s = splitTax({ total: 16000, printedVat: 1000, printedExempt: null, bag: 0, exemptItems: 5000, itemsTotal: 16000 });
    expect(s).toMatchObject({ supply: 10000, vat: 1000, exempt: 5000, notes: ['면세 상품 5,000원을 면세로 분리했습니다'] });
  });
  it('봉투·면세가 없으면 손대지 않는다', () => {
    expect(splitTax({ total: 11000, printedVat: 1000, printedExempt: 0, bag: 0, exemptItems: 0 })).toBeNull();
  });
  it('품목 합계가 결제금액과 다르면 자동 분리하지 않는다', () => {
    expect(splitTax({ total: 11000, printedVat: 1000, printedExempt: 0, bag: 100, exemptItems: 0, itemsTotal: 9000 })).toHaveProperty('skipped');
  });
});
