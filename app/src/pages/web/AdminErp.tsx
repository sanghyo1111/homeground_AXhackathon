import { formatBizNo, normalizeBizNo } from '../../lib/bizno';
import { useRef, useState } from 'react';
import { api } from '../../lib/api';
import { parseVoucherExcel } from '../../lib/excel';
import { dot, won } from '../../lib/money';
import type { Voucher } from '../../lib/types';
import { useAdminData } from '../../lib/useAdminData';
import { AmountInput } from '../../components/AmountInput';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { TopNav } from '../../components/TopNav';

/** 엑셀로 불러온 전표도 웹에서 바로 고친다: 행 하나를 편집 → 저장하면 전체 목록을 다시 저장 */
export default function AdminErp() {
  const { vouchers, reload } = useAdminData();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ index: number; v: Voucher } | null>(null);
  const [armDelete, setArmDelete] = useState<number | null>(null);

  const save = async (next: Voucher[], msg: string) => {
    setBusy(true);
    try { await api.putVouchers(next); toast(msg); setEdit(null); setArmDelete(null); reload(); }
    catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(false); }
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const { vouchers: list, skipped } = await parseVoucherExcel(file);
      if (skipped.length && !window.confirm(`날짜·금액을 읽지 못한 ${skipped.length}행(${skipped.slice(0, 10).join(', ')}행)을 빼고 ${list.length}건으로 기존 전표를 바꿉니다. 계속할까요?`)) return;
      await api.putVouchers(list);
      toast(`ERP 전표 ${list.length}건을 불러왔습니다${skipped.length ? ` · ${skipped.length}행 제외` : ''}`);
      reload();
    } catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const e = edit?.v;
  const gap = e ? e.totalAmount - (e.taxableSupplyAmount + e.exemptAmount + e.vatAmount) : 0;
  const set = (patch: Partial<Voucher>) => setEdit((p) => (p ? { ...p, v: { ...p.v, ...patch } } : p));
  const commit = () => {
    if (!edit || !e) return;
    if (gap !== 0) return toast('결제금액이 공급가액·면세·부가세의 합과 맞지 않습니다', 'danger');
    const fixed = { ...e, businessNumber: normalizeBizNo(e.businessNumber), expenseAmount: e.totalAmount - e.vatAmount };
    save(vouchers.map((v, i) => (i === edit.index ? fixed : v)), `${e.voucherNo} 전표를 수정했습니다`);
  };
  const num = (k: 'taxableSupplyAmount' | 'exemptAmount' | 'vatAmount' | 'totalAmount') =>
    <AmountInput value={e![k]} onChange={(x) => set({ [k]: x ?? 0 })} invalid={gap !== 0} />;

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content">
        <div className="title-row">
          <h1>ERP 전표</h1>
          <button className="btn btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} />{busy ? '처리 중' : '전표 엑셀 불러오기'}</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(ev) => upload(ev.target.files?.[0])} />
        </div>
        <section className="panel table-wrap">
          <div className="unit muted small">총 {vouchers.length}건 (단위: 원) · 행의 수정을 눌러 바로 고칠 수 있습니다</div>
          {!vouchers.length ? <p className="empty">불러온 전표가 없습니다</p> : (
            <table className="grid">
              <thead><tr><th>전표번호</th><th>결제일</th><th>승인번호</th><th>사업자번호</th><th>거래처</th><th className="r">공급가액</th><th className="r">면세</th><th className="r">부가세</th><th className="r">결제금액</th><th /></tr></thead>
              <tbody>
                {vouchers.map((v, i) => edit?.index === i && e ? (
                  <tr key={v.voucherNo} className="selected editing">
                    <td className="num nowrap">{v.voucherNo}</td>
                    <td><input className="input" type="date" value={e.transactionDate} onChange={(ev) => set({ transactionDate: ev.target.value })} /></td>
                    <td><input className="input num" value={e.approvalNumber} onChange={(ev) => set({ approvalNumber: ev.target.value.trim() })} /></td>
                    <td><input className="input num" value={formatBizNo(e.businessNumber)} onChange={(ev) => set({ businessNumber: normalizeBizNo(ev.target.value).slice(0, 10) })} /></td>
                    <td><input className="input" value={e.merchantName} onChange={(ev) => set({ merchantName: ev.target.value })} /></td>
                    <td>{num('taxableSupplyAmount')}</td><td>{num('exemptAmount')}</td><td>{num('vatAmount')}</td><td>{num('totalAmount')}</td>
                    <td className="nowrap">
                      <button className="btn btn-primary" disabled={busy} onClick={commit}>저장</button>
                      <button className="btn btn-secondary" onClick={() => setEdit(null)}>취소</button>
                      {gap !== 0 && <div className="field-error small">합계 {won(Math.abs(gap), true)} 차이</div>}
                    </td>
                  </tr>
                ) : (
                  <tr key={v.voucherNo}>
                    <td className="num nowrap">{v.voucherNo}</td><td className="num nowrap">{dot(v.transactionDate)}</td><td className="num">{v.approvalNumber}</td><td className="num nowrap">{formatBizNo(v.businessNumber)}</td><td>{v.merchantName}</td>
                    <td className="r">{won(v.taxableSupplyAmount)}</td><td className="r">{won(v.exemptAmount)}</td><td className="r">{won(v.vatAmount)}</td><td className="r strong">{won(v.totalAmount)}</td>
                    <td className="nowrap">
                      <button className="btn btn-secondary" disabled={busy || !!edit} onClick={() => { setEdit({ index: i, v }); setArmDelete(null); }}>수정</button>
                      {armDelete === i
                        ? <button className="btn btn-danger" disabled={busy} onClick={() => save(vouchers.filter((_, j) => j !== i), `${v.voucherNo} 전표를 삭제했습니다`)}>삭제 확인</button>
                        : <button className="btn btn-secondary" disabled={busy || !!edit} onClick={() => setArmDelete(i)}>삭제</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
