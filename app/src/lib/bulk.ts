// 일괄 업로드로 찾은 영수증 후보 정리: 한 번 결제(같은 승인번호)인데 영수증이 여러 장인 경우
import type { Receipt } from './types';

export interface BulkFields {
  merchantName: string | null; businessNumber: string | null; transactionDate: string | null; transactionTime: string | null;
  approvalNumber: string | null; totalAmount: number | null; taxableSupplyAmount: number | null; exemptAmount: number | null; vatAmount: number | null;
  uncertainFields: string[]; [k: string]: unknown;
}
export interface BulkCandidate { id: string; imageFile: string; imageHash: string; position: string; source: string; fields: BulkFields }
export interface BulkItem extends BulkCandidate { merged: number; copies: number }

const apprKey = (s: string | null) => (s ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase(); // 하이픈·공백만 빼고 영문은 둔다
const merchantKey = (s: string | null) => (s ?? '').replace(/\(주\)|주식회사|㈜|\s/g, '').toLowerCase();
const add = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));

/**
 * 같은 승인번호·같은 결제일 안에서
 * - 거래처가 같으면 한 줄로 합산 (한 결제를 영수증 여러 장으로 나눠 받은 경우)
 * - 거래처가 다르면 별도 건
 * - 금액까지 똑같은 건 같은 결제의 사본(카드전표 + 상세 영수증)이라 한 번만 센다
 * 승인번호를 못 읽은 영수증은 묶지 않는다.
 */
export function mergePayments(list: BulkCandidate[]): BulkItem[] {
  const out: BulkItem[] = [];
  const byKey = new Map<string, { item: BulkItem; totals: Set<number> }>();
  const seen = new Set<string>();
  for (const c of list) {
    if (seen.has(c.id)) continue; // 같은 파일을 다시 올려도 두 번 세지 않는다
    seen.add(c.id);
    const appr = apprKey(c.fields.approvalNumber);
    const m = merchantKey(c.fields.merchantName);
    const key = appr && m ? `${appr}|${c.fields.transactionDate ?? ''}|${m}` : ''; // 승인번호나 거래처를 못 읽었으면 묶지 않는다
    const hit = key ? byKey.get(key) : undefined;
    if (!hit) {
      const item = { ...c, fields: { ...c.fields }, merged: 1, copies: 0 };
      out.push(item);
      if (key) byKey.set(key, { item, totals: new Set(c.fields.totalAmount != null ? [c.fields.totalAmount] : []) });
      continue;
    }
    // ponytail: 이미 센 영수증과 금액이 같으면 사본(카드전표 + 상세 영수증)으로 본다. 같은 금액을 두 장으로 나눠 받은 드문 경우는 관리자 확인
    if (c.fields.totalAmount != null && hit.totals.has(c.fields.totalAmount)) { hit.item.copies += 1; continue; }
    if (c.fields.totalAmount != null) hit.totals.add(c.fields.totalAmount);
    const f = hit.item.fields;
    hit.item.fields = {
      ...f,
      totalAmount: add(f.totalAmount, c.fields.totalAmount), taxableSupplyAmount: add(f.taxableSupplyAmount, c.fields.taxableSupplyAmount),
      exemptAmount: add(f.exemptAmount, c.fields.exemptAmount), vatAmount: add(f.vatAmount, c.fields.vatAmount),
      businessNumber: f.businessNumber ?? c.fields.businessNumber, transactionTime: f.transactionTime ?? c.fields.transactionTime,
      uncertainFields: [...new Set([...f.uncertainFields, ...c.fields.uncertainFields])],
    };
    hit.item.merged += 1;
  }
  return out;
}

/** 이미 등록한 영수증인지: 같은 결제일·거래처에서 승인번호(없으면 금액)가 같으면 */
export function registeredAs(f: BulkFields, mine: Receipt[]): Receipt | undefined {
  const appr = apprKey(f.approvalNumber);
  return mine.find((r) => {
    if (r.transactionDate !== f.transactionDate || merchantKey(r.merchantName) !== merchantKey(f.merchantName)) return false;
    const theirs = apprKey(r.approvalNumber);
    // 승인번호가 둘 다 있으면 승인번호로만 판단(같은 날 같은 금액을 두 번 결제한 경우), 없으면 금액으로
    return appr && theirs ? theirs === appr : r.totalAmount === f.totalAmount;
  });
}
