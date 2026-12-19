import * as XLSX from 'xlsx';
import { expenseOf } from './money';
import type { Account, Project, Receipt, Voucher } from './types';
import { erpRows, MOBILE_COLUMNS, type MobileColumn } from './monthly';

const ymd = (d: string) => d.replaceAll('-', '');

export function exportReceipts(rows: Receipt[], accounts: Account[], projects: Project[], filename: string, extra?: (r: Receipt) => Record<string, unknown>) {
  const acc = (code: string, sub: string) => {
    const a = accounts.find((x) => x.code === code);
    return [a?.name ?? code, a?.subs.find((s) => s.code === sub)?.name ?? sub];
  };
  const data = rows.map((r) => {
    const [accName, subName] = acc(r.accountCode, r.subCode);
    return {
      결제일자: r.transactionDate, 거래처: r.merchantName, 사업자등록번호: r.businessNumber, 승인번호: r.approvalNumber,
      통화: r.currency, 총결제금액: r.totalAmount, 과세공급가액: r.taxableSupplyAmount, 면세금액: r.exemptAmount ?? 0,
      부가세: r.vatAmount ?? 0, 비용처리금액: expenseOf(r), 계정과목: accName, 세부계정: subName,
      프로젝트: `${r.projectCode} ${projects.find((p) => p.code === r.projectCode)?.name ?? ''}`.trim(),
      총인원: r.attendees.length,
      동반인원: r.attendees.map((a) => (a.type === 'employee' ? `${a.name}(${a.dept})` : `${a.name}(${a.org}, 외부)`)).join(', '),
      사용지역: r.region, 등록자: `${r.employeeName}(${r.employeeId})`, 등록일시: r.createdAt.slice(0, 16).replace('T', ' '),
      ...extra?.(r),
    };
  });
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = Object.keys(data[0] ?? { a: 1 }).map((k) => ({ wch: Math.max(10, k.length * 2 + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '사용내역');
  XLSX.writeFile(wb, filename);
}

export const rangeFilename = (prefix: string, dates: (string | null)[]) => {
  const d = dates.filter(Boolean).sort() as string[];
  return d.length ? `${prefix}_${ymd(d[0])}_${ymd(d[d.length - 1])}.xlsx` : `${prefix}.xlsx`;
};

// ERP 전표 엑셀: 머리행 이름이 조금 달라도 읽도록 동의어로 매핑한다
const SYN: Record<keyof Voucher, string[]> = {
  voucherNo: ['전표번호', '전표no', '전표'],
  transactionDate: ['결제일자', '거래일자', '승인일자', '카드승인일자', '사용일자', '결제일', '거래일'],
  approvalNumber: ['승인번호', '카드승인번호'],
  businessNumber: ['사업자등록번호', '사업자번호', '가맹점사업자번호'],
  merchantName: ['거래처', '가맹점', '가맹점명', '거래처명', '상호'],
  totalAmount: ['총결제금액', '합계금액', '합계', '결제금액', '총액', '승인금액'],
  taxableSupplyAmount: ['과세공급가액', '공급가액', '과세물품공급가액'],
  exemptAmount: ['면세금액', '면세물품가액', '면세'],
  vatAmount: ['부가세', '부가가치세', '세액'],
  expenseAmount: ['비용처리금액', '비용금액'],
  accountCode: ['계정과목', '계정코드'],
  employeeId: ['사번', '사원번호'],
};
const clean = (s: string) => s.replace(/[\s()·_-]/g, '').toLowerCase();

function toDate(v: unknown): string {
  // 엑셀 날짜 일련번호(예: 46375)와 20261219 같은 숫자 날짜를 구분한다
  if (typeof v === 'number' && v > 0 && v < 100000) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const m = /(\d{4})\D?(\d{1,2})\D?(\d{1,2})/.exec(String(v ?? ''));
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}
const toNum = (v: unknown): number | null => { const s = String(v ?? '').replace(/[^\d.-]/g, ''); return s === '' || Number.isNaN(Number(s)) ? null : Number(s); };

export async function parseVoucherExcel(file: File): Promise<{ vouchers: Voucher[]; skipped: number[] }> {
  const wb = XLSX.read(await file.arrayBuffer());
  // 안내문 시트·머리행 위의 제목 줄을 건너뛰고 '승인번호'나 '결제/거래일자'가 있는 행을 머리행으로 쓴다
  let rows: Record<string, unknown>[] = [];
  let headerRow = 0;
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '' });
    const has = (r: unknown[], re: RegExp) => r.some((c) => String(c).length < 20 && re.test(String(c)));
    const hi = grid.slice(0, 15).findIndex((r) => has(r, /일자|결제일|거래일/) && has(r, /합계|총액|금액/));
    if (hi < 0) continue;
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: '', range: hi });
    headerRow = hi;
    if (rows.length) break;
  }
  if (!rows.length) throw new Error('전표 머리행(결제일자·승인번호·금액)을 찾지 못했습니다');
  const headers = Object.keys(rows[0]);
  // 동의어 순서가 우선순위: 정확히 같은 이름 → 포함하는 이름
  const col = (k: keyof Voucher) => {
    for (const s of SYN[k]) { const h = headers.find((x) => clean(x) === clean(s)); if (h) return h; }
    for (const s of SYN[k]) { const h = headers.find((x) => clean(x).includes(clean(s))); if (h) return h; }
    return undefined;
  };
  const c = Object.fromEntries((Object.keys(SYN) as (keyof Voucher)[]).map((k) => [k, col(k)])) as Record<keyof Voucher, string | undefined>;
  if (!c.transactionDate || !c.totalAmount) throw new Error('결제일자·금액 열을 찾지 못했습니다');
  const skipped: number[] = [];
  const vouchers = rows.flatMap((r, i) => {
    const total = toNum(r[c.totalAmount!]);
    const date = toDate(r[c.transactionDate!]);
    if (total == null || !date) { skipped.push(headerRow + i + 2); return []; }
    const vat = (c.vatAmount ? toNum(r[c.vatAmount]) : 0) ?? 0;
    const exempt = (c.exemptAmount ? toNum(r[c.exemptAmount]) : 0) ?? 0;
    return [{
      voucherNo: c.voucherNo ? String(r[c.voucherNo]) : `행${i + 2}`,
      transactionDate: date,
      approvalNumber: c.approvalNumber ? String(r[c.approvalNumber]).trim() : '',
      businessNumber: c.businessNumber ? String(r[c.businessNumber]).replace(/\D/g, '') : '',
      merchantName: c.merchantName ? String(r[c.merchantName]) : '',
      totalAmount: total,
      taxableSupplyAmount: (c.taxableSupplyAmount ? toNum(r[c.taxableSupplyAmount]) : null) ?? total - vat - exempt,
      exemptAmount: exempt,
      vatAmount: vat,
      expenseAmount: (c.expenseAmount ? toNum(r[c.expenseAmount]) : null) ?? total - vat,
      accountCode: c.accountCode ? String(r[c.accountCode]) : undefined,
      employeeId: c.employeeId ? String(r[c.employeeId]) : undefined,
    }];
  });
  if (!vouchers.length) throw new Error('읽을 수 있는 전표 행이 없습니다');
  return { vouchers, skipped };
}

/** 주최측 '모바일앱입력목록' 양식 그대로(ERP 입력용) 엑셀 받기. 관리자 월말 정리·사원 앱/웹이 같이 쓴다 */
export function exportErpForm(list: Receipt[], accounts: Account[], projects: Project[], filename: string, cols: readonly MobileColumn[] = MOBILE_COLUMNS) {
  const ws = XLSX.utils.json_to_sheet(erpRows(list, accounts, projects, cols), { header: [...cols] });
  ws['!cols'] = cols.map((c) => ({ wch: Math.max(10, c.length * 2 + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '모바일앱입력목록');
  XLSX.writeFile(wb, filename);
}
