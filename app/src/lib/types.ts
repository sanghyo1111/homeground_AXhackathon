export type Attendee =
  | { type: 'employee'; id: string; name: string; dept: string; self?: boolean }
  | { type: 'external'; name: string; org: string };

export interface ExtractedItem { name: string; nameKo: string | null; amount: number | null; kind?: 'taxable' | 'exempt' | 'bag' | 'unknown' }

export interface ReceiptFields {
  isOverseas: boolean;
  currency: string;
  receiptType: string;
  merchantName: string | null;
  merchantNameKo: string | null;
  businessNumber: string | null;
  transactionDate: string | null;
  transactionTime: string | null;
  approvalNumber: string | null;
  totalAmount: number | null;
  taxableSupplyAmount: number | null;
  exemptAmount: number | null;
  vatAmount: number | null;
  foreignTax: number | null;
  address: string | null;
  items: ExtractedItem[];
}

export interface Extracted extends ReceiptFields {
  suggestedAccountCode: string | null;
  suggestedSubCode: string | null;
  uncertainFields: string[];
}

export interface Review { status: 'pending' | 'confirmed'; reviewer?: string; reviewedAt?: string; memo?: string; voucherSig?: string; seenAt?: string }

export interface Receipt extends ReceiptFields {
  autoFixes?: string[]; // 봉투값·면세 자동 분리 내역
  vehicle?: string | null; // 유류·주차·통행료일 때 ERP 차량 번호
  id: string;
  createdAt: string;
  employeeId: string;
  employeeName: string;
  dept: string;
  imageFile: string;
  imageHash: string;
  expenseAmount: number | null;
  region: string | null;
  attendees: Attendee[];
  accountCode: string;
  subCode: string;
  projectCode: string;
  ai: Extracted | null;
  editedFields: string[];
  editedByAdmin?: { name: string; at: string; fields: string[] };
  elapsedMs?: number;
  tapCount?: number;
  review: Review;
  updatedAt?: string;
}

export interface Voucher {
  voucherNo: string;
  transactionDate: string;
  approvalNumber: string;
  businessNumber: string;
  merchantName: string;
  totalAmount: number;
  taxableSupplyAmount: number;
  exemptAmount: number;
  vatAmount: number;
  expenseAmount: number;
  accountCode?: string;
  employeeId?: string;
}

export interface Employee { id: string; name: string; dept: string; position: string }
export interface SessionUser extends Employee { role: 'admin' | 'employee' }
export interface Project { code: string; name: string; done?: boolean }
export interface Account { code: string; name: string; subs: { code: string; name: string }[] }
