import type { Account, Employee, Extracted, Project, Receipt, Voucher } from './types';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  if (r.status === 401) { window.location.reload(); throw new Error('로그인이 필요합니다'); } // 세션 만료 → 로그인 화면
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? `요청 실패 (${r.status})`);
  return body as T;
}

export const api = {
  employees: (q = '') => req<Employee[]>(`/api/employees?q=${encodeURIComponent(q)}`),
  projects: () => req<Project[]>('/api/projects'),
  erpProjects: (q: string) => req<(Project & { done: boolean })[]>(`/api/erp/projects?q=${encodeURIComponent(q)}`),
  vehicles: () => req<{ plate: string; model: string; type: string }[]>('/api/erp/vehicles'),
  syncAccounts: () => req<Account[]>('/api/accounts/sync-erp', { method: 'POST' }),
  accounts: () => req<Account[]>('/api/accounts'),
  vouchers: () => req<Voucher[]>('/api/erp-vouchers'),
  putVouchers: (v: Voucher[]) => req<{ count: number }>('/api/erp-vouchers', { method: 'PUT', body: JSON.stringify(v) }),
  extract: (image: string) => req<{ imageFile: string; imageHash: string; duplicateOf: string | null; fields: Extracted }>('/api/extract', { method: 'POST', body: JSON.stringify({ image }) }),
  receipts: (employeeId?: string) => req<Receipt[]>(`/api/receipts${employeeId ? `?employeeId=${employeeId}` : ''}`),
  createReceipt: (r: Omit<Receipt, 'id' | 'createdAt' | 'review'>) => req<Receipt>('/api/receipts', { method: 'POST', body: JSON.stringify(r) }),
  patchReceipt: (id: string, patch: Partial<Receipt>) => req<Receipt>(`/api/receipts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteReceipt: (id: string) => req<{ ok: true }>(`/api/receipts/${id}`, { method: 'DELETE' }),
  putProjects: (p: Project[]) => req<Project[]>('/api/projects', { method: 'PUT', body: JSON.stringify(p) }),
  putAccounts: (a: Account[]) => req<Account[]>('/api/accounts', { method: 'PUT', body: JSON.stringify(a) }),
  biznoStatus: (bNo: string) => req<{ available: boolean; b_stt?: string; b_stt_cd?: string; tax_type?: string; end_dt?: string; error?: string }>('/api/bizno-status', { method: 'POST', body: JSON.stringify({ bNo }) }),
};

export const imageUrl = (file: string) => `/uploads/${file}`;
