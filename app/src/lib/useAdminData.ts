import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { analyze, type Analysis } from './reconcile';
import type { Account, Project, Receipt, Voucher } from './types';

export interface Row { r: Receipt; a: Analysis }

export function useAdminData() {
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState('');

  const reload = useCallback(() => {
    Promise.all([api.receipts(), api.vouchers()])
      .then(([r, v]) => { setReceipts(r); setVouchers(v); setError(''); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    reload();
    api.accounts().then(setAccounts).catch(() => {});
    api.projects().then(setProjects).catch(() => {});
  }, [reload]);

  const rows: Row[] = useMemo(() => (receipts ?? []).map((r) => ({ r, a: analyze(r, vouchers, receipts ?? []) })), [receipts, vouchers]);
  const replace = (next: Receipt) => setReceipts((xs) => xs?.map((x) => (x.id === next.id ? next : x)) ?? null);
  return { rows, loading: receipts == null, error, vouchers, accounts, projects, reload, replace };
}

// 목록에서 보던 순서를 상세 화면의 이전/다음에 그대로 쓴다
export const saveQueue = (ids: string[]) => sessionStorage.setItem('queue', JSON.stringify(ids));
export const loadQueue = (): string[] => { try { return JSON.parse(sessionStorage.getItem('queue') ?? '[]'); } catch { return []; } };
