import type { LedgerTxn, LedgerVoucher } from './ledger';

/** 원본 파일에서 읽은 영수증 한 장 (카드번호·소유자는 받지도 저장하지도 않는다) */
export interface ScannedReceipt {
  id: string;
  voucherNo: string | null;      // 파일명 대괄호 번호
  fileName: string;
  location: string;              // "3쪽 · 오른쪽 위" 같은 사람이 찾을 수 있는 위치
  unitId: string;                // 이미지(쪽/슬라이드 그림) id
  merchant: string | null;
  bizNo: string | null;
  date: string | null;           // yyyy-mm-dd
  time: string | null;
  approvalNo: string | null;
  total: number | null;
  supply: number | null;         // 과세 공급가액(과세물품가액)
  vat: number | null;
  exempt: number | null;         // 면세물품가액
  other: number | null;          // 봉투값 등 과세·면세 밖 금액
  autoNote?: string;             // 봉투값·면세 자동 분리 내역
  unreadable: string[];          // 흐려서 못 읽은 항목
  canceled?: boolean;            // 승인취소 영수증
  editedBy?: string;             // 재무팀이 판독값을 고쳤으면 고친 사람
}

export type Verdict = 'match' | 'mismatch' | 'review';
export type Reason = 'missingReceipt' | 'missingLedger' | 'duplicate' | 'ambiguous' | 'unreadable' | 'diff' | 'cardVat';

export interface FieldCompare {
  key: 'date' | 'merchant' | 'total' | 'supply' | 'vat';
  label: string;
  ledger: string | number | null;
  receipt: string | number | null;
  diff: number | null;            // 전표 − 영수증 (금액만)
  ok: boolean | null;             // null = 영수증 값을 못 읽음
}

export interface Recommendation { rowNo: string; column: string; from: number; to: number; note: string }

export interface AuditResult {
  id: string;
  voucherNo: string;
  verdict: Verdict;
  reasons: Reason[];
  txn: LedgerTxn | null;
  receipt: ScannedReceipt | null;
  candidates: ScannedReceipt[];
  fields: FieldCompare[];
  recommendations: Recommendation[];
  summary: string;
}

export interface VoucherCheck { voucherNo: string; payableTotal: number | null; ledgerSum: number; receiptSum: number; ok: boolean }

// ---- 이름 비교: 브랜드 표기 차이(CU=씨유, GS25=지에스25)와 (주)·공백 무시
const ALIASES: [RegExp, string][] = [
  [/씨유|cu/gi, 'cu'], [/지에스25|gs25/gi, 'gs25'], [/세븐일레븐|7-?eleven/gi, '7eleven'],
  [/이마트24|emart24/gi, 'emart24'], [/\(주\)|주식회사|㈜/g, ''],
];
export function normMerchant(s: string | null | undefined): string {
  let t = (s ?? '').toLowerCase();
  for (const [re, to] of ALIASES) t = t.replace(re, to);
  return t.replace(/[\s()\-.,·_]/g, '');
}
export function sameMerchant(a: string | null, b: string | null): boolean | null {
  const x = normMerchant(a), y = normMerchant(b);
  if (!x || !y) return null;
  if (x.includes(y) || y.includes(x)) return true;
  // 앞 4글자(브랜드+지점 앞부분)가 같으면 같은 가게로 본다: "이마트에브리데이 용" vs "이마트에브리데이 용인점"
  return x.slice(0, 4) === y.slice(0, 4) && Math.min(x.length, y.length) >= 4;
}

const ymd = (d: string | null) => (d ? d.replace(/\D/g, '').slice(0, 8) : '');

/** 거래 후보 점수: 날짜·금액·거래처·사업자번호. 금액 하나만 같으면 후보가 아니다 */
export function matchScore(t: LedgerTxn, r: ScannedReceipt): number {
  let s = 0;
  const dateOk = !!t.date && !!r.date && ymd(t.date) === ymd(r.date);
  if (dateOk) s += 4;
  const m = sameMerchant(t.merchant, r.merchant);
  if (m) s += 3;
  if (t.bizNo && r.bizNo && t.bizNo === r.bizNo.replace(/\D/g, '')) s += 3;
  if (r.total != null && t.total === r.total) s += 3;
  else if (r.total != null && Math.abs(t.total - r.total) <= Math.max(1000, r.total * 0.15)) s += 1;
  return s;
}
const MIN_SCORE = 6; // 날짜+거래처, 날짜+금액, 거래처+금액+사업자번호 ...

const won = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('ko-KR')}원`);

export function compareFields(t: LedgerTxn, r: ScannedReceipt): FieldCompare[] {
  const amt = (key: FieldCompare['key'], label: string, l: number, v: number | null): FieldCompare =>
    ({ key, label, ledger: l, receipt: v, diff: v == null ? null : l - v, ok: v == null ? null : l === v });
  // 영수증에 부가세가 없으면(면세·간이) 과세 공급가액도 0이 맞다
  const rSupply = r.vat === 0 ? 0 : r.supply;
  const merchantOk = sameMerchant(t.merchant, r.merchant);
  const deductible = !!t.vatRow; // 부가세대급금 행이 없으면 회사가 공제받지 않는 거래 → 과세 공급가액·부가세는 비교하지 않는다
  return [
    { key: 'date', label: '결제일', ledger: t.date, receipt: r.date, diff: null, ok: r.date ? ymd(t.date) === ymd(r.date) : null },
    { key: 'merchant', label: '거래처', ledger: t.merchant, receipt: r.merchant, diff: null, ok: merchantOk },
    amt('total', '결제금액', t.total, r.total),
    ...(deductible ? [amt('supply', '과세 공급가액', t.supply, rSupply), amt('vat', '부가세', t.vat, r.vat)] : []),
  ];
}

/** 영수증 값으로 전표 어느 칸을 무엇으로 고칠지 */
export function recommend(t: LedgerTxn, r: ScannedReceipt): Recommendation[] {
  const out: Recommendation[] = [];
  if (r.total == null || r.vat == null) return out;
  const rSupply = r.vat === 0 ? 0 : r.supply;
  const wantExpense = r.total - r.vat;
  if (!t.vatRow) return out; // 불공제 거래: 비용 = 결제금액
  if (t.expenseRow && t.expense !== wantExpense)
    out.push({ rowNo: t.expenseRow.rowNo, column: '차변금액(비용)', from: t.expense, to: wantExpense, note: `결제금액 ${won(r.total)} − 부가세 ${won(r.vat)}` });
  if (t.vatRow && t.vat !== r.vat)
    out.push({ rowNo: t.vatRow.rowNo, column: '차변금액(부가세)', from: t.vat, to: r.vat, note: r.vat === 0 ? '영수증에 부가세가 없습니다(면세·간이)' : `영수증 부가세 ${won(r.vat)}${r.autoNote ? ` (${r.autoNote})` : ''}` });
  if (t.vatRow && rSupply != null && t.supply !== rSupply)
    out.push({ rowNo: t.vatRow.rowNo, column: '관리항목값2(과세 공급가액)', from: t.supply, to: rSupply, note: r.vat === 0 ? '면세 거래라 과세 공급가액 0' : `영수증 과세물품가액 ${won(rSupply)}${r.autoNote ? ` (${r.autoNote})` : r.other ? ` (봉투 등 ${won(r.other)} 제외)` : ''}` });
  return out;
}

const receiptKey = (r: ScannedReceipt) => [ymd(r.date), normMerchant(r.merchant), r.total, r.approvalNo ?? r.time ?? ''].join('|');

export function auditVoucher(v: LedgerVoucher, receipts: ScannedReceipt[]): AuditResult[] {
  const pool = receipts.filter((r) => !r.canceled && (r.total != null || r.date != null)); // 가려져 아무것도 못 읽은 영수증 제외
  // 1) 중복: 같은 날짜·거래처·금액·승인번호(또는 시각)가 두 번 이상 → 첫 장만 매칭에 쓰고 나머지는 중복 의심
  const seen = new Map<string, ScannedReceipt>();
  const dups: { r: ScannedReceipt; first: ScannedReceipt }[] = [];
  const unique: ScannedReceipt[] = [];
  for (const r of pool) {
    const k = receiptKey(r);
    // 승인번호·시각이 없으면 같은 날 같은 금액의 반복 구매와 구분할 수 없다 → 중복으로 보지 않는다
    const first = r.total != null && r.date && (r.approvalNo || r.time) ? seen.get(k) : undefined;
    if (first) dups.push({ r, first }); else { seen.set(k, r); unique.push(r); }
  }

  // 2) 점수 높은 짝부터 1:1 배정. 같은 점수 후보가 둘 이상이면 '후보 여러 건'
  const pairs = v.txns.flatMap((t) => unique.map((r) => ({ t, r, s: matchScore(t, r) }))).filter((p) => p.s >= MIN_SCORE)
    .sort((a, b) => b.s - a.s);
  const usedT = new Set<string>(), usedR = new Set<string>();
  const results: AuditResult[] = [];
  for (const p of pairs) {
    if (usedT.has(p.t.id) || usedR.has(p.r.id)) continue;
    const rivals = pairs.filter((q) => q.t.id === p.t.id && q.s === p.s && q.r.id !== p.r.id && !usedR.has(q.r.id));
    const rivalTx = pairs.filter((q) => q.r.id === p.r.id && q.s === p.s && q.t.id !== p.t.id && !usedT.has(q.t.id));
    usedT.add(p.t.id); usedR.add(p.r.id);
    // 같은 값의 영수증·전표가 반복되면(같은 가게 같은 금액) 순서대로 짝지어도 결과가 같다 → 값이 다를 때만 모호함으로 본다
    const sameTxn = (a: ScannedReceipt, b: ScannedReceipt) => ymd(a.date) === ymd(b.date) && a.total === b.total;
    const ambiguous = rivals.some((q) => !sameTxn(q.r, p.r)) || rivalTx.some((q) => q.t.total !== p.t.total || q.t.supply !== p.t.supply);
    results.push(judge(v.voucherNo, p.t, p.r, ambiguous, rivals.map((q) => q.r)));
  }
  for (const t of v.txns) if (!usedT.has(t.id)) results.push(missing(v.voucherNo, t, unique.filter((r) => !usedR.has(r.id) && matchScore(t, r) >= 3)));
  const matched = unique.filter((r) => usedR.has(r.id));
  for (const r of unique) {
    if (usedR.has(r.id)) continue;
    // 사본 판정은 거래처가 서로 다르지 않을 때만(카드전표엔 거래처가 없을 수 있다)
    const copy = matched.find((m) => ymd(m.date) === ymd(r.date) && m.total === r.total && r.total != null && sameMerchant(m.merchant, r.merchant) !== false);
    if (copy) continue; // 같은 결제의 카드전표·영수증이 함께 들어 있는 경우(증빙 사본)
    results.push(orphan(v.voucherNo, r));
  }
  for (const d of dups) results.push(duplicate(v.voucherNo, d.r, d.first));
  return results;
}

/** 카드사가 준 전표는 부가세를 일괄 1/10(10%)로 계산한다(공급가액의 1/10, 또는 결제금액에 바로 1/10). 결제금액은 같고 공급가액·부가세만 다르면 그 경우로 본다 */
export function cardVat(t: LedgerTxn, r: ScannedReceipt, badKeys: string[]): boolean {
  if (!t.vatRow || r.supply == null || r.vat == null || r.total !== t.total) return false;
  if (!badKeys.length || badKeys.some((k) => k !== 'supply' && k !== 'vat')) return false;
  return [t.total / 11, t.total / 10].some((v) => Math.abs(t.vat - v) <= 1); // 반올림·절사 어느 쪽이든 1원 안
}

function judge(voucherNo: string, t: LedgerTxn, r: ScannedReceipt, ambiguous: boolean, rivalReceipts: ScannedReceipt[]): AuditResult {
  const fields = compareFields(t, r);
  const UNREAD_KEY: Record<string, FieldCompare['key']> = { date: 'date', total: 'total', taxableSupply: 'supply', supply: 'supply', vat: 'vat' };
  const shaky = new Set(r.unreadable.map((u) => UNREAD_KEY[u]).filter(Boolean));
  // 짝이 확실하지 않거나 금액을 흐리게 읽었으면 수정값을 권하지 않는다
  const recs = ambiguous || ['total', 'supply', 'vat'].some((k) => shaky.has(k as FieldCompare['key'])) ? [] : recommend(t, r);
  const rivals = ambiguous ? rivalReceipts : [];
  const diffs = fields.filter((f) => f.ok === false && f.key !== 'merchant');
  const bad = diffs.filter((f) => !shaky.has(f.key)); // 흐려서 자신 없는 값과의 차이는 '확인 필요'
  // 못 읽었다고 한 값은 우연히 같아도 '확인 필요'
  const unknown = fields.filter((f) => f.key !== 'merchant' && (f.ok === null || shaky.has(f.key)));
  const reasons: Reason[] = [];
  let verdict: Verdict = 'match';
  if (bad.length) { verdict = 'mismatch'; reasons.push(cardVat(t, r, bad.map((f) => f.key)) ? 'cardVat' : 'diff'); }
  if (unknown.length) { reasons.push('unreadable'); if (verdict === 'match') verdict = 'review'; }
  if (ambiguous) { reasons.push('ambiguous'); verdict = 'review'; }
  const amountBad = bad.filter((f) => f.diff != null).map((f) => `${f.label} ${f.diff! > 0 ? '+' : ''}${f.diff!.toLocaleString('ko-KR')}원`);
  const summary = reasons.includes('cardVat') && !ambiguous && !unknown.length
    ? `카드사 일괄 부가세: 전표 부가세 ${t.vat.toLocaleString('ko-KR')}원은 카드사가 부가세를 일괄 1/10(10%)로 계산한 값입니다. 영수증 기준(과세 공급가액 ${r.supply!.toLocaleString('ko-KR')}원, 부가세 ${r.vat!.toLocaleString('ko-KR')}원)으로 고치세요.`
    : verdict === 'match'
    ? (t.vatRow ? '결제일·금액·과세 공급가액·부가세가 모두 같습니다.' : '결제일·금액이 같습니다 (불공제 거래라 부가세는 비교하지 않음).')
    : [amountBad.length ? `전표가 영수증보다 ${amountBad.join(', ')}` : '',
       bad.some((f) => f.key === 'date') ? `결제일이 다릅니다 (전표 ${t.date}, 영수증 ${r.date})` : '',
       unknown.length ? `영수증의 ${unknown.map((f) => f.label).join('·')}이(가) 흐리거나 가려져 확실하지 않습니다` : '',
       ambiguous ? (rivals.length ? `같은 점수의 영수증 후보가 ${rivals.length + 1}장입니다` : '이 영수증과 똑같이 맞는 전표 행이 여러 개입니다') : '',
       recs.length ? `권장: ${recs.map((x) => `${x.rowNo.slice(-3)}행 ${x.column} ${x.to.toLocaleString('ko-KR')}원`).join(', ')}` : '',
      ].filter(Boolean).join('. ') + '.';
  return { id: `${voucherNo}:${t.id}`, voucherNo, verdict, reasons, txn: t, receipt: r, candidates: rivals, fields, recommendations: recs, summary };
}

function missing(voucherNo: string, t: LedgerTxn, near: ScannedReceipt[]): AuditResult {
  return {
    id: `${voucherNo}:${t.id}`, voucherNo, verdict: 'review', reasons: [near.length ? 'ambiguous' : 'missingReceipt'], txn: t, receipt: null, candidates: near,
    fields: [], recommendations: [],
    summary: near.length ? `날짜·거래처·금액이 함께 맞는 영수증이 없습니다. 비슷한 후보 ${near.length}장을 확인해 주세요.` : '이 전표 행에 맞는 영수증을 원본 파일에서 찾지 못했습니다(영수증 누락 의심).',
  };
}
function orphan(voucherNo: string, r: ScannedReceipt): AuditResult {
  return {
    id: `${voucherNo}:R:${r.id}`, voucherNo, verdict: 'review', reasons: ['missingLedger'], txn: null, receipt: r, candidates: [], fields: [], recommendations: [],
    summary: `영수증(${r.location}, ${r.date ?? '날짜 미상'} ${r.merchant ?? ''} ${won(r.total)})에 해당하는 전표 행이 없습니다(전표 누락 의심).`,
  };
}
function duplicate(voucherNo: string, r: ScannedReceipt, first: ScannedReceipt): AuditResult {
  return {
    id: `${voucherNo}:D:${r.id}`, voucherNo, verdict: 'review', reasons: ['duplicate'], txn: null, receipt: r, candidates: [first], fields: [], recommendations: [],
    summary: `${first.location}의 영수증과 날짜·거래처·금액이 같습니다(중복 제출 의심).`,
  };
}

export function voucherCheck(v: LedgerVoucher, receipts: ScannedReceipt[]): VoucherCheck {
  const ledgerSum = v.txns.reduce((s, t) => s + t.total, 0);
  const receiptSum = receipts.filter((r) => !r.canceled).reduce((s, r) => s + (r.total ?? 0), 0);
  return { voucherNo: v.voucherNo, payableTotal: v.payableTotal, ledgerSum, receiptSum, ok: v.payableTotal == null || v.payableTotal === ledgerSum };
}

export const VERDICT_LABEL: Record<Verdict, string> = { match: '일치', mismatch: '불일치', review: '확인 필요' };
export const REASON_LABEL: Record<Reason, string> = {
  diff: '금액·날짜 차이', cardVat: '카드사 일괄 부가세', unreadable: '판독 불가', ambiguous: '후보 여러 건', missingReceipt: '영수증 누락 의심', missingLedger: '전표 누락 의심', duplicate: '중복 의심',
};
