import { isValidBizNo, normalizeBizNo } from './bizno';
import { expenseOf, sumGap, vatGap, won, signed } from './money';
import type { Receipt, Voucher } from './types';

export type Status = 'mismatch' | 'review' | 'duplicate' | 'noErp' | 'ok';
export const STATUS_LABEL: Record<Status, string> = {
  mismatch: '불일치', review: '확인 필요', duplicate: '중복 의심', noErp: '전표 없음', ok: '정상',
};
export const STATUS_BADGE: Record<Status, string> = {
  mismatch: 'badge-danger', review: 'badge-warning', duplicate: 'badge-warning', noErp: 'badge-neutral', ok: 'badge-success',
};
const STATUS_ORDER: Status[] = ['mismatch', 'review', 'duplicate', 'noErp', 'ok'];

/** 엑셀에서 숫자로 읽혀 앞자리 0이 빠진 승인번호도 같은 것으로 본다 */
export const normApr = (s: string | number | null | undefined) => String(s ?? '').trim().replace(/^0+(?=\d)/, '');

const normName = (s: string | null | undefined) =>
  (s ?? '').replace(/\(주\)|㈜|주식회사|\s|[()]/g, '').toLowerCase();

export interface Match { voucher: Voucher | null; basis: string; candidates: Voucher[] }

/** 전표 찾기: 금액은 조건에 넣지 않는다(금액 불일치를 찾아야 하므로) */
export function findVoucher(r: Receipt, vouchers: Voucher[]): Match {
  const apr = normApr(r.approvalNumber);
  const bno = normalizeBizNo(r.businessNumber ?? '');
  const sameDay = vouchers.filter((v) => v.transactionDate === r.transactionDate);
  if (apr) {
    const byApr = sameDay.filter((v) => normApr(v.approvalNumber) === apr);
    const strong = byApr.filter((v) => bno && normalizeBizNo(v.businessNumber) === bno);
    if (strong.length === 1) return { voucher: strong[0], basis: '승인번호·결제일·사업자번호 일치', candidates: strong };
    if (byApr.length === 1) return { voucher: byApr[0], basis: '승인번호·결제일 일치', candidates: byApr };
    if (byApr.length > 1) return { voucher: null, basis: '같은 승인번호 전표가 여러 건입니다', candidates: byApr };
  }
  // 양쪽 승인번호가 모두 있는데 다르면 다른 거래로 본다
  const byAmt = sameDay.filter((v) => (!apr || !normApr(v.approvalNumber)) && bno && normalizeBizNo(v.businessNumber) === bno && v.totalAmount === r.totalAmount);
  if (byAmt.length === 1) return { voucher: byAmt[0], basis: '사업자번호·결제일·금액 일치 (승인번호 없음)', candidates: byAmt };
  if (byAmt.length > 1) return { voucher: null, basis: '조건이 같은 전표가 여러 건입니다', candidates: byAmt };
  return { voucher: null, basis: '맞는 ERP 전표를 찾지 못했습니다', candidates: [] };
}

export interface Row { key: string; label: string; receipt: string; erp: string; diff: number | null; ok: boolean; amount: boolean }

export function compareRows(r: Receipt, v: Voucher | null): Row[] {
  const text = (key: string, label: string, a: string | null | undefined, b: string | null | undefined, eq = (x: string, y: string) => x === y): Row => ({
    key, label, receipt: a || '—', erp: v ? b || '—' : '—', diff: null, amount: false, ok: !v || eq(a ?? '', b ?? ''),
  });
  const amt = (key: string, label: string, a: number | null, b: number | undefined): Row => ({
    key, label, receipt: won(a), erp: v ? won(b ?? null) : '—', amount: true,
    diff: v && a != null && b != null ? b - a : null,
    ok: !v || (a ?? 0) === (b ?? 0),
  });
  const rows = [
    text('businessNumber', '사업자번호', r.businessNumber, v?.businessNumber, (x, y) => normalizeBizNo(x) === normalizeBizNo(y)),
    text('merchantName', '거래처', r.merchantName, v?.merchantName, (x, y) => { const a = normName(x), b = normName(y); return !!a && !!b && (a.includes(b) || b.includes(a)); }),
    text('transactionDate', '결제일', r.transactionDate?.replaceAll('-', '.'), v?.transactionDate?.replaceAll('-', '.')),
    text('approvalNumber', '승인번호', r.approvalNumber, v ? String(v.approvalNumber) : null, (x, y) => normApr(x) === normApr(y)),
  ];
  // 해외: ERP는 원화 환산액이라 외화와 직접 빼지 않는다
  if (r.isOverseas) return [...rows, { key: 'totalAmount', label: `결제금액(${r.currency} / ERP 원화)`, receipt: won(r.totalAmount), erp: v ? won(v.totalAmount) : '—', diff: null, amount: true, ok: true }];
  return [
    ...rows,
    amt('taxableSupplyAmount', '과세 공급가액', r.taxableSupplyAmount, v?.taxableSupplyAmount),
    amt('exemptAmount', '면세금액', r.exemptAmount ?? 0, v?.exemptAmount),
    amt('vatAmount', '부가세', r.vatAmount, v?.vatAmount),
    amt('totalAmount', '결제금액', r.totalAmount, v?.totalAmount),
    amt('expenseAmount', '비용처리금액', expenseOf(r), v?.expenseAmount),
  ];
}

export interface Check { label: string; result: string; level: 'ok' | 'warn' | 'error' | 'info' }

export function receiptChecks(r: Receipt): Check[] {
  const out: Check[] = [];
  if (r.isOverseas) {
    out.push({ label: '해외 영수증', result: `${r.currency} 결제 · 부가세 없이 전액 비용처리`, level: 'info' });
  } else {
    const b = r.businessNumber;
    out.push(!b ? { label: '사업자번호', result: '영수증에서 확인되지 않음', level: 'warn' }
      : isValidBizNo(b) ? { label: '사업자번호', result: '형식·검증번호 통과', level: 'ok' }
      : { label: '사업자번호', result: '검증번호가 맞지 않습니다', level: 'error' });
    const g = sumGap(r);
    out.push(g == null ? { label: '금액 검산', result: '공급가액·부가세 미기재', level: 'warn' }
      : g === 0 ? { label: '금액 검산', result: '공급가액 + 면세 + 부가세 = 결제금액', level: 'ok' }
      : { label: '금액 검산', result: `합계가 ${won(Math.abs(g), true)} 맞지 않습니다`, level: 'error' });
    const vg = vatGap(r);
    if (vg != null) out.push(vg === 0 ? { label: '부가세율', result: '공급가액의 10%', level: 'ok' }
      : { label: '부가세율', result: `10% 기준보다 ${won(Math.abs(vg), true)} ${vg > 0 ? '많습니다' : '적습니다'}`, level: 'warn' });
    const kind = (r.exemptAmount ?? 0) > 0 ? ((r.taxableSupplyAmount ?? 0) > 0 ? '과세·면세 혼합' : '면세') : '과세';
    out.push({ label: '과세 구분', result: kind, level: 'info' });
  }
  out.push({ label: '사용 지역', result: r.region ?? '주소 없음', level: r.region ? 'info' : 'warn' });
  return out;
}

export function findDuplicates(r: Receipt, all: Receipt[]): Receipt[] {
  return all.filter((o) => o.id !== r.id && (
    o.imageHash === r.imageHash ||
    (!!r.approvalNumber && normApr(o.approvalNumber) === normApr(r.approvalNumber) && o.transactionDate === r.transactionDate && o.totalAmount === r.totalAmount)
  ));
}

export interface Analysis { status: Status; reasons: string[]; match: Match; rows: Row[]; checks: Check[]; duplicates: Receipt[]; gap: number | null }

export function analyze(r: Receipt, vouchers: Voucher[], all: Receipt[]): Analysis {
  const match = findVoucher(r, vouchers);
  const rows = compareRows(r, match.voucher);
  const checks = receiptChecks(r);
  const duplicates = findDuplicates(r, all);
  const reasons: string[] = [];
  const statuses = new Set<Status>();
  const bad = rows.filter((x) => !x.ok);
  if (match.voucher && bad.length) { statuses.add('mismatch'); reasons.push(...bad.map((x) => `${x.label} 불일치`)); }
  if (duplicates.length) { statuses.add('duplicate'); reasons.push('같은 영수증이 이미 등록되어 있습니다'); }
  // AI가 애매하다고 한 필드는 ERP 전표와 대조되지 않았을 때만 확인 대상으로 올린다
  const unsure = !match.voucher && !!r.ai?.uncertainFields.length;
  const fx = r.isOverseas && !!match.voucher;
  const taxIssues = checks.filter((c) => c.level === 'error' || (c.level === 'warn' && (c.label === '부가세율' || c.label === '금액 검산')));
  if (taxIssues.length || match.candidates.length > 1 || unsure || fx) {
    statuses.add('review');
    reasons.push(...taxIssues.map((c) => `${c.label}: ${c.result}`));
    if (match.candidates.length > 1) reasons.push(match.basis);
    if (unsure) reasons.push('AI 인식이 불확실한 항목이 있습니다');
    if (fx) reasons.push(`환율 확인 필요: ${r.currency} ${r.totalAmount} ↔ ERP ${match.voucher!.totalAmount.toLocaleString('ko-KR')}원`);
  }
  if (!match.voucher && match.candidates.length <= 1) { statuses.add('noErp'); reasons.push(match.basis); }
  const status = STATUS_ORDER.find((s) => statuses.has(s)) ?? 'ok';
  const total = rows.find((x) => x.key === 'totalAmount');
  return { status, reasons, match, rows, checks, duplicates, gap: total?.diff ?? null };
}

/** 검증 당시 대조한 ERP 전표가 바뀌면(재업로드) 다시 미확인으로 본다 */
export const voucherSig = (v: Voucher | null) =>
  v ? [v.voucherNo, v.transactionDate, v.approvalNumber, v.businessNumber, v.merchantName, v.totalAmount, v.taxableSupplyAmount, v.exemptAmount, v.vatAmount, v.expenseAmount].join('|') : 'none';
export const isConfirmed = (r: Receipt, a: Analysis) =>
  r.review.status === 'confirmed' && r.review.voucherSig === voucherSig(a.match.voucher);

/** 관리자 상세 상단 한두 줄 요약: 계산된 차이로 문장을 만든다 */
export function summarize(a: Analysis): string {
  if (a.status === 'ok') return `${a.match.basis}. 비교한 항목이 모두 같습니다.`;
  if (a.status === 'noErp') return '승인번호·결제일로 찾은 ERP 전표가 없습니다. 전표 입력 여부를 확인해 주세요.';
  const bad = a.rows.filter((r) => !r.ok);
  const amt = bad.filter((r) => r.amount && r.diff);
  const parts = amt.map((r) => `${r.label} ${signed(r.diff!)}원`);
  const txt = bad.filter((r) => !r.amount).map((r) => r.label);
  const lines: string[] = [];
  if (a.match.voucher) lines.push(`${a.match.basis}.`);
  if (parts.length) lines.push(`ERP − 영수증 차이: ${parts.join(', ')}.`);
  if (txt.length) lines.push(`${txt.join('·')} 값이 ERP와 다릅니다.`);
  if (a.duplicates.length) lines.push('같은 영수증이 이미 등록되어 있습니다.');
  if (!lines.length) lines.push(...a.reasons.slice(0, 2));
  return lines.join(' ');
}
