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

/**
 * 부가세 포함 금액(gross)에서 나올 수 있는 부가세. 오차 허용은 없다(재무팀 확인):
 * 매장 단말기가 쓰는 계산법(공급가 반올림·올림·내림, 부가세 반올림·내림) 중 하나와 정확히 같아야 맞는 값으로 본다.
 */
export function vatCandidates(gross: number): number[] {
  // 정수 연산만(gross/1.1 은 부동소수점 오차로 1원 큰 후보가 생긴다): 공급가 = gross×10/11 을 반올림·올림·내림, 부가세 = gross/11 반올림·내림
  const s = (gross * 10) / 11;
  return [...new Set([gross - Math.round(s), gross - Math.ceil(s), gross - Math.floor(s), Math.round(gross / 11), Math.floor(gross / 11)])];
}

/** 부가세가 공급가액과 맞지 않는 금액. 표준 계산법 중 하나와 정확히 같으면 0, 아니면 반올림 기준과의 차이 */
export function vatGap(r: Pick<ReceiptFields, 'taxableSupplyAmount' | 'vatAmount'>): number | null {
  if (r.taxableSupplyAmount == null || r.vatAmount == null) return null;
  if (vatCandidates(r.taxableSupplyAmount + r.vatAmount).includes(r.vatAmount)) return 0;
  return r.vatAmount - Math.round(r.taxableSupplyAmount * 0.1);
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

/**
 * 봉투값·면세 상품 자동 분리 (재무팀 인터뷰: 가장 흔한 오류).
 * 영수증이 따로 표시하지 않아도 품목에서 찾은 봉투값은 부가세 계산에서 빼고, 면세 상품은 면세로 옮긴다.
 * 인쇄된 부가세가 새 과세분에서 나올 수 있는 값(vatCandidates)과 정확히 같으면 그대로 쓰고, 아니면 다시 계산한다.
 * 품목 합계가 결제금액과 1원이라도 다르거나 판단 못 한 품목이 있으면 손대지 않고 확인만 요청한다.
 */
export interface TaxSplitInput { total: number | null; printedVat: number | null; printedExempt: number | null; bag: number | null; exemptItems: number | null; itemsTotal?: number | null; hasUnknown?: boolean }
export interface TaxSplit { supply: number; vat: number; exempt: number; bag: number; notes: string[] }
export function splitTax(i: TaxSplitInput): TaxSplit | { skipped: string } | null {
  const bag = i.bag ?? 0, exI = i.exemptItems ?? 0;
  if (i.total == null || (bag <= 0 && exI <= 0)) return null;
  if (i.hasUnknown) return { skipped: '과세·면세를 판단하기 어려운 품목이 있어 자동으로 나누지 않았습니다. 원본을 확인해 주세요.' };
  if ('itemsTotal' in i && i.itemsTotal == null) return { skipped: '금액이 안 읽힌 품목이 있어 봉투값·면세를 자동으로 나누지 않았습니다. 원본을 확인해 주세요.' };
  // 인쇄된 면세금액에 봉투값이 이미 들어 있는지 알 수 없으면 두 번 빼지 않도록 멈춘다
  if (bag > 0 && (i.printedExempt ?? 0) > 0) return { skipped: '영수증에 면세금액이 따로 찍혀 있어 봉투값이 포함됐는지 확인이 필요합니다. 원본을 확인해 주세요.' };
  if (i.itemsTotal != null && i.itemsTotal !== i.total) return { skipped: '품목 합계가 결제금액과 달라 봉투값·면세를 자동으로 나누지 않았습니다. 원본을 확인해 주세요.' };
  const exempt = Math.max(i.printedExempt ?? 0, exI);
  const gross = i.total - exempt - bag;
  if (gross < 0) return { skipped: '봉투값·면세 금액이 결제금액보다 커서 자동으로 나누지 않았습니다.' };
  const expectVat = Math.round(gross / 11);
  const vat = i.printedVat != null && vatCandidates(gross).includes(i.printedVat) ? i.printedVat : expectVat;
  const notes = [
    bag > 0 && `봉투값 ${won(bag, true)}은 부가세 계산에서 뺐습니다`,
    exI > (i.printedExempt ?? 0) && `면세 상품 ${won(exI, true)}을 면세로 분리했습니다`,
    i.printedVat != null && i.printedVat !== vat && `영수증 부가세 ${won(i.printedVat, true)} → ${won(vat, true)}`,
  ].filter(Boolean) as string[];
  return { supply: gross - vat, vat, exempt, bag, notes };
}
