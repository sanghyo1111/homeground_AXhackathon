import { formatBizNo } from '../../lib/bizno';
import { useRef, useState } from 'react';
import { api } from '../../lib/api';
import { parseVoucherExcel } from '../../lib/excel';
import { dot, won } from '../../lib/money';
import { useAdminData } from '../../lib/useAdminData';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { TopNav } from '../../components/TopNav';

export default function AdminErp() {
  const { vouchers, reload } = useAdminData();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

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

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content">
        <div className="title-row">
          <h1>ERP 전표</h1>
          <button className="btn btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} />{busy ? '불러오는 중' : '전표 엑셀 불러오기'}</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => upload(e.target.files?.[0])} />
        </div>
        <section className="panel table-wrap">
          <div className="unit muted small">총 {vouchers.length}건 (단위: 원)</div>
          {!vouchers.length ? <p className="empty">불러온 전표가 없습니다</p> : (
            <table className="grid">
              <thead><tr><th>전표번호</th><th>결제일</th><th>승인번호</th><th>사업자번호</th><th>거래처</th><th className="r">공급가액</th><th className="r">면세</th><th className="r">부가세</th><th className="r">결제금액</th></tr></thead>
              <tbody>
                {vouchers.map((v) => (
                  <tr key={v.voucherNo}>
                    <td className="num">{v.voucherNo}</td><td className="num">{dot(v.transactionDate)}</td><td className="num">{v.approvalNumber}</td><td className="num">{formatBizNo(v.businessNumber)}</td><td>{v.merchantName}</td>
                    <td className="r">{won(v.taxableSupplyAmount)}</td><td className="r">{won(v.exemptAmount)}</td><td className="r">{won(v.vatAmount)}</td><td className="r strong">{won(v.totalAmount)}</td>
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
