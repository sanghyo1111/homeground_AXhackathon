import type { ReceiptFields } from './types';

export const won = (n: number | null | undefined, unit = false) =>
  n == null ? '—' : `${n.toLocaleString('ko-KR')}${unit ? '원' : ''}`;

export const signed = (n: number) => (n > 0 ? `+${n.toLocaleString('ko-KR')}` : n.toLocaleString('ko-KR'));

export const dot = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).replaceAll('-', '.') : '—');

/** 비용처리금액: 국내는 총액-부가세, 해외는 전액 */
export function expenseOf(r: Pick<ReceiptFields, 'isOverseas' | 'totalAmount' | 'vatAmount'>): number | null {
  if (r.totalAmount == null) return null;
  return r.isOverseas ? r.totalAmount : r.totalAmount - (r.vatAmount ?? 0);
}

/** 총액 = 과세 공급가액 + 면세 + 부가세 검산. 값이 비어 있으면 null(판단 불가) */
export function sumGap(r: Pick<ReceiptFields, 'totalAmount' | 'taxableSupplyAmount' | 'exemptAmount' | 'vatAmount'>): number | null {
  if (r.totalAmount == null || r.taxableSupplyAmount == null || r.vatAmount == null) return null;
  return r.totalAmount - (r.taxableSupplyAmount + (r.exemptAmount ?? 0) + r.vatAmount);
}

/** 부가세가 공급가액의 10%에서 벗어난 금액 (원 단위 반올림 차이 1원은 허용) */
export function vatGap(r: Pick<ReceiptFields, 'taxableSupplyAmount' | 'vatAmount'>): number | null {
  if (r.taxableSupplyAmount == null || r.vatAmount == null) return null;
  const gap = r.vatAmount - Math.round(r.taxableSupplyAmount * 0.1);
  return Math.abs(gap) <= 1 ? 0 : gap;
}

/** 공급가액/부가세가 인쇄되지 않은 영수증: 과세분에서 역산 (총액-면세)/11 */
export function deriveTax(r: ReceiptFields): { taxableSupplyAmount: number; vatAmount: number } | null {
  if (r.isOverseas || r.totalAmount == null) return null;
  if (r.taxableSupplyAmount != null && r.vatAmount != null) return null;
  const taxable = r.totalAmount - (r.exemptAmount ?? 0);
  const vat = r.vatAmount ?? (r.taxableSupplyAmount != null ? taxable - r.taxableSupplyAmount : Math.round(taxable / 11));
  const supply = r.taxableSupplyAmount ?? taxable - vat;
  // 역산 결과가 음수면 인식값이 서로 맞지 않는 것: 자동으로 채우지 않고 사용자가 고치게 둔다
  if (vat < 0 || supply < 0) return null;
  return { taxableSupplyAmount: supply, vatAmount: vat };
}

/** 서버는 UTC(ISO)로 저장, 화면은 한국 시간으로 'YYYY-MM-DD HH:mm' */
export const kst = (iso?: string | null) => (iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '');
