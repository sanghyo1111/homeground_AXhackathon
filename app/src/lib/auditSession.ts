// 전표 검증 화면에서 저장한 자료(전표·원본 파일·판독 결과·재무팀 검증)를 대조 결과로 만든다.
// 전표 검증 화면과 결산 준비 현황이 같은 결과를 쓰도록 한 곳에 둔다
import { auditVoucher, voucherCheck, REASON_LABEL, type AuditResult, type ScannedReceipt, type Verdict } from './audit';
import type { LedgerVoucher } from './ledger';
import { splitTax } from './money';

export interface Unit { id: string; label: string; caption: string; image: string }
export interface SourceFile { name: string; voucherNo: string | null; units: Unit[] }
export interface ScanReceipt { position: string; merchant: string | null; bizNo: string | null; date: string | null; time: string | null; approvalNo: string | null; total: number | null; taxableSupply: number | null; vat: number | null; exempt: number | null; other: number | null; bagAmount?: number | null; exemptItemsAmount?: number | null; canceled: boolean; unreadable: string[] }
export type ScanState = { receipts: ScanReceipt[] } | 'pending' | 'error';
/** 재무팀이 고친 원본 영수증 판독값 (영수증 id = 쪽id#순번) */
export interface ReceiptFix { date?: string; merchant?: string; bizNo?: string; total?: number; supply?: number; vat?: number; editedBy?: string; editedAt?: string }
export interface TxnReview { status: 'confirmed'; verdict: Verdict; memo: string; reviewer: string; reviewedAt: string; sig: string }

// 서버 txnSig 와 같은 값. 전표 값이 바뀌면 기존 검증 완료는 무효
export const txnSig = (t: { date: string | null; total: number; supply: number; vat: number; bizNo: string }) => [t.date, t.total, t.supply, t.vat, t.bizNo].join('|');

// '금액·날짜 차이' 대신 실제로 다른 항목 이름을 보여 준다 (예: 과세 공급가액 차이)
export const reasonText = (r: AuditResult) => r.reasons.map((x) => {
  if (x !== 'diff') return REASON_LABEL[x];
  const bad = r.fields.filter((f) => f.ok === false && f.key !== 'merchant').map((f) => f.label);
  return bad.length ? `${bad.join('·')} 차이` : REASON_LABEL[x];
}).join(', ');

/** 검증 완료 기록이 지금 전표 값·판정과 맞을 때만 인정 */
export const validReview = (r: AuditResult, reviews: Record<string, TxnReview>): TxnReview | undefined => {
  const rv = r.txn ? reviews[r.txn.id] : undefined;
  return rv && rv.sig === txnSig(r.txn!) && rv.verdict === r.verdict ? rv : undefined;
};

export function scannedReceipts(files: SourceFile[], scans: Record<string, ScanState>, fixes: Record<string, ReceiptFix> = {}): ScannedReceipt[] {
  return files.flatMap((f) => f.units.flatMap((u) => {
    const s = scans[u.id];
    if (!s || typeof s === 'string') return [];
    return s.receipts.map((r, i) => {
      // 봉투값·면세 상품이 과세에 섞였으면 모바일 등록과 같은 규칙으로 나눠서 대조한다
      const sp = splitTax({ total: r.total, printedVat: r.vat, printedExempt: r.exempt, bag: Math.max(r.other ?? 0, r.bagAmount ?? 0), exemptItems: r.exemptItemsAmount ?? null });
      const fix = sp && 'supply' in sp ? sp : null;
      const man = fixes[`${u.id}#${i}`]; // 재무팀이 고친 값이 있으면 그 값이 우선
      const base: ScannedReceipt = {
        id: `${u.id}#${i}`, voucherNo: f.voucherNo, fileName: f.name, unitId: u.id,
        location: `${u.label}${s.receipts.length > 1 || r.position !== '전체' ? ` · ${r.position}` : ''}`,
        merchant: r.merchant, bizNo: r.bizNo, date: r.date, time: r.time, approvalNo: r.approvalNo, total: r.total,
        supply: fix ? fix.supply : r.taxableSupply, vat: fix ? fix.vat : r.vat, exempt: fix ? fix.exempt : r.exempt, other: fix ? fix.bag : r.other,
        autoNote: fix?.notes.join(', ') || undefined, unreadable: r.unreadable, canceled: r.canceled,
      };
      if (!man) return base;
      return {
        ...base, date: man.date ?? base.date, merchant: man.merchant ?? base.merchant, bizNo: man.bizNo ?? base.bizNo,
        total: man.total ?? base.total, supply: man.supply ?? base.supply, vat: man.vat ?? base.vat,
        unreadable: base.unreadable.filter((k) => !(k in man)), editedBy: man.editedBy,
      };
    });
  }));
}

/** 원본 파일이 올라온 전표만 대조한다 */
export function runAudit(ledger: LedgerVoucher[] | null, files: SourceFile[], receipts: ScannedReceipt[]) {
  if (!ledger) return { results: [] as AuditResult[], checks: [] as ReturnType<typeof voucherCheck>[] };
  const nos = new Set(files.map((f) => f.voucherNo));
  const target = ledger.filter((v) => nos.has(v.voucherNo));
  return {
    results: target.flatMap((v) => auditVoucher(v, receipts.filter((r) => r.voucherNo === v.voucherNo))),
    checks: target.map((v) => voucherCheck(v, receipts.filter((r) => r.voucherNo === v.voucherNo))),
  };
}

/** 원본 증빙 대조 결과: 전표 거래 id → 판정 */
export interface OriginalEvidence { verdict: Verdict; hasReceipt: boolean; confirmed: boolean; reason: string }

export function originalEvidence(results: AuditResult[], reviews: Record<string, TxnReview>): Map<string, OriginalEvidence> {
  const map = new Map<string, OriginalEvidence>();
  for (const r of results) {
    if (!r.txn || map.has(r.txn.id)) continue;
    map.set(r.txn.id, { verdict: r.verdict, hasReceipt: !!r.receipt, confirmed: !!validReview(r, reviews), reason: reasonText(r) });
  }
  return map;
}
