import * as XLSXns from 'xlsx';
// node(CJS)에서는 SSF 가 default 아래에만 있다
const XLSX = ((XLSXns as unknown as { default?: typeof XLSXns }).default ?? XLSXns) as typeof XLSXns;

/**
 * ERP 전표조회 엑셀(47열)을 거래 단위로 묶는다.
 * - 비용행 하나가 거래 하나를 시작하고, 바로 뒤 같은 거래처의 부가세대급금 행이 붙는다.
 * - 부가세대급금: 관리항목값2 = 과세 공급가액, 차변 = 부가세, 관리항목값3 = 결제일
 * - 미지급금 행은 전표 합계(대변)일 뿐 결제 건이 아니다.
 */
export interface LedgerRow {
  rowNo: string;          // 전표행번호
  voucherNo: string;      // 전표번호
  account: string;        // 계정과목
  item2: string | number; // 관리항목값2
  debit: number;          // 차변금액
  credit: number;         // 대변금액
  memo: string;           // 적요
  merchant: string;       // 거래처
  merchantBizNo: string;  // 거래처사업자번호
  item3: string;          // 관리항목값3 (yyyy-mm-dd 로 정규화)
  writer: string;         // 기표자
  writerId: string;       // 기표자사번 (문자로 통일)
  dept: string;           // 기표부서
}

export interface LedgerTxn {
  id: string;             // 비용행(없으면 부가세행)의 전표행번호
  voucherNo: string;
  expenseRow: LedgerRow | null;
  vatRow: LedgerRow | null;
  date: string | null;    // 적요 앞 날짜 → 없으면 부가세행 결제일
  merchant: string;
  bizNo: string;
  account: string;
  subAccount: string;
  memo: string;
  expense: number;        // 비용행 차변
  vat: number;            // 부가세행 차변
  supply: number;         // 부가세행 관리항목값2 (과세 공급가액)
  total: number;          // 비용 + 부가세 = 결제금액
  writer: string;
  writerId: string;
  dept: string;
  editedBy?: string;      // 재무팀이 화면에서 고쳤으면 고친 사람
}

export interface LedgerVoucher {
  voucherNo: string;
  txns: LedgerTxn[];
  payableTotal: number | null; // 미지급금 대변 합계
  payableRowNo: string | null;
  writer: string;
  dept: string;
}

const isVat = (a: string) => a.includes('부가세대급금');
const isPayable = (a: string) => a.startsWith('미지급금');
const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[,\s원]/g, '');
  return s && !Number.isNaN(Number(s)) ? Number(s) : 0;
};

export function toIsoDate(v: unknown): string {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const m = String(v ?? '').match(/(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

/** 시트 선택: '수정 전' 이 들어간 시트, 없으면 전표번호 열이 있는 첫 시트. '수정 후' 는 절대 읽지 않는다 */
export function pickLedgerSheet(wb: XLSXns.WorkBook): string {
  const names = wb.SheetNames.filter((n) => !n.includes('수정 후'));
  const before = names.find((n) => n.includes('수정 전'));
  if (before) return before;
  const withVoucher = names.find((n) => {
    const head = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, range: 0 })[0] ?? [];
    return head.some((c) => String(c).trim() === '전표번호');
  });
  if (!withVoucher) throw new Error('전표번호 열이 있는 시트를 찾지 못했습니다');
  return withVoucher;
}

export function readLedgerRows(wb: XLSXns.WorkBook): LedgerRow[] {
  const ws = wb.Sheets[pickLedgerSheet(wb)];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  const s = (v: unknown) => String(v ?? '').trim();
  return rows
    .filter((r) => s(r['전표번호']) && s(r['전표행번호']))
    .map((r) => ({
      rowNo: s(r['전표행번호']),
      voucherNo: s(r['전표번호']),
      account: s(r['계정과목']),
      item2: typeof r['관리항목값2'] === 'number' ? (r['관리항목값2'] as number) : s(r['관리항목값2']),
      debit: num(r['차변금액']),
      credit: num(r['대변금액']),
      memo: s(r['적요']),
      merchant: s(r['거래처']),
      merchantBizNo: s(r['거래처사업자번호']).replace(/\D/g, ''),
      item3: toIsoDate(r['관리항목값3']),
      writer: s(r['기표자']),
      writerId: s(r['기표자사번']).replace(/\.0$/, ''),
      dept: s(r['기표부서']),
    }));
}

const memoDate = (memo: string) => {
  const m = memo.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

function txnOf(expense: LedgerRow | null, vat: LedgerRow | null): LedgerTxn {
  const base = (expense ?? vat)!;
  const exp = expense?.debit ?? 0;
  const v = vat?.debit ?? 0;
  return {
    id: base.rowNo,
    voucherNo: base.voucherNo,
    expenseRow: expense,
    vatRow: vat,
    date: (expense && memoDate(expense.memo)) || vat?.item3 || (vat && memoDate(vat.memo)) || null,
    merchant: base.merchant,
    bizNo: base.merchantBizNo,
    account: expense?.account ?? '',
    subAccount: expense ? String(expense.item2) : '',
    memo: expense?.memo ?? vat?.memo ?? '',
    expense: exp,
    vat: v,
    supply: vat ? num(vat.item2) : 0,
    total: exp + v,
    writer: base.writer,
    writerId: base.writerId,
    dept: base.dept,
  };
}

export function groupLedger(rows: LedgerRow[]): LedgerVoucher[] {
  const byVoucher = new Map<string, LedgerRow[]>();
  for (const r of rows) byVoucher.set(r.voucherNo, [...(byVoucher.get(r.voucherNo) ?? []), r]);
  return [...byVoucher.entries()].map(([voucherNo, list]) => {
    const sorted = [...list].sort((a, b) => a.rowNo.localeCompare(b.rowNo, undefined, { numeric: true }));
    const txns: LedgerTxn[] = [];
    let open: LedgerRow | null = null; // 부가세행을 아직 못 붙인 비용행
    const payables: LedgerRow[] = [];
    const flush = () => { if (open) txns.push(txnOf(open, null)); open = null; };
    for (const r of sorted) {
      if (isPayable(r.account)) { flush(); payables.push(r); continue; }
      if (isVat(r.account)) {
        if (open && open.merchant === r.merchant && (!open.merchantBizNo || !r.merchantBizNo || open.merchantBizNo === r.merchantBizNo)) { txns.push(txnOf(open, r)); open = null; }
        else { flush(); txns.push(txnOf(null, r)); }
        continue;
      }
      flush();
      open = r;
    }
    flush();
    // 미지급금이 여러 행으로 나뉘어 있으면 모두 더한다
    return { voucherNo, txns, payableTotal: payables.length ? payables.reduce((s, p) => s + p.credit, 0) : null, payableRowNo: payables.map((p) => p.rowNo).join(', ') || null, writer: sorted[0].writer, dept: sorted[0].dept };
  });
}

export async function parseLedgerFile(file: File): Promise<LedgerVoucher[]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const vouchers = groupLedger(readLedgerRows(wb));
  if (!vouchers.length) throw new Error('전표 행이 없습니다');
  return vouchers;
}

/** 파일명 대괄호 안 전표번호: "[20261127-0015] 영수증.pptx" → 20261127-0015 */
export const voucherNoFromName = (name: string) => name.normalize('NFC').match(/\[(\d{8}-\d{4})\]/)?.[1] ?? null;
