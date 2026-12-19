import { useState } from 'react';
import { api } from '../lib/api';
import { normalizeBizNo } from '../lib/bizno';
import type { Receipt, Voucher } from '../lib/types';
import { toast } from './Toast';

// 항목: 영수증 필드, 전표 필드(전표 수정 API 이름), 금액 여부
const ROWS: { label: string; rk: keyof Receipt; vk?: keyof Voucher; api?: string; amount?: boolean }[] = [
  { label: '사업자번호', rk: 'businessNumber', vk: 'businessNumber', api: 'bizNo' },
  { label: '거래처', rk: 'merchantName', vk: 'merchantName', api: 'merchant' },
  { label: '결제일', rk: 'transactionDate', vk: 'transactionDate', api: 'date' },
  { label: '승인번호', rk: 'approvalNumber', vk: 'approvalNumber', api: 'approval' },
  { label: '과세 공급가액', rk: 'taxableSupplyAmount', vk: 'taxableSupplyAmount', api: 'supply', amount: true },
  { label: '면세금액', rk: 'exemptAmount', vk: 'exemptAmount', api: 'exempt', amount: true },
  { label: '부가세', rk: 'vatAmount', vk: 'vatAmount', api: 'vat', amount: true },
  { label: '결제금액', rk: 'totalAmount', vk: 'totalAmount', api: 'total', amount: true },
];
const str = (v: unknown) => (v == null ? '' : String(v));
const clean = (s: string) => s.trim();
const num = (s: string) => s.trim().replace(/,/g, ''); // 쉼표는 금액에서만 뺀다(거래처명 'ABC, Inc.' 보존)

/** 재무팀이 영수증 내용과 ERP 전표 값을 고친다. 저장하면 다시 대조하고 전표 검증·결산 현황에도 반영된다 */
export function ReceiptErpEditor({ r, v, onSaved, onClose }: { r: Receipt; v: Voucher | null; onSaved: () => void; onClose: () => void }) {
  const [rc, setRc] = useState(() => Object.fromEntries(ROWS.map((x) => [x.rk, str(r[x.rk])])) as Record<string, string>);
  const [vc, setVc] = useState(() => Object.fromEntries(ROWS.filter((x) => x.vk).map((x) => [x.rk, str(v?.[x.vk!])])) as Record<string, string>);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const rPatch: Record<string, unknown> = {};
    const vPatch: Record<string, unknown> = {};
    for (const x of ROWS) {
      const now = x.amount ? num(rc[x.rk]) : clean(rc[x.rk]);
      if (now !== str(r[x.rk])) rPatch[x.rk] = now === '' ? null : x.amount ? Number(now) : x.rk === 'businessNumber' ? normalizeBizNo(now) : now;
      const vnow = x.amount ? num(vc[x.rk] ?? '') : clean(vc[x.rk] ?? '');
      if (v && x.vk && vnow !== str(v[x.vk]) && vnow !== '') {
        const n = vnow;
        vPatch[x.api!] = x.amount ? Number(n) : x.rk === 'businessNumber' ? normalizeBizNo(n) : n;
      }
    }
    if (!Object.keys(rPatch).length && !Object.keys(vPatch).length) { onClose(); return; }
    setBusy(true);
    // 전표를 먼저 저장(금액 합계 검사가 더 엄격), 그다음 영수증. 한쪽만 저장되면 다시 불러와 알린다
    let saved = '';
    try {
      if (v && Object.keys(vPatch).length) {
        const res = await fetch(`/api/audit/txns/${encodeURIComponent(v.voucherNo)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(vPatch) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error ?? `전표 저장 실패 (${res.status})`);
        saved = '전표';
      }
      if (Object.keys(rPatch).length) await api.patchReceipt(r.id, rPatch as Partial<Receipt>);
      toast('수정했습니다. 다시 대조한 결과를 보여 드립니다');
      onSaved();
      onClose();
    } catch (e) {
      toast(saved ? `${saved}만 저장되고 영수증은 저장하지 못했습니다: ${(e as Error).message}` : (e as Error).message, 'danger');
      if (saved) onSaved();
    } finally { setBusy(false); }
  };

  const input = (label: string, value: string, set: (s: string) => void, amount?: boolean, date?: boolean, empty?: boolean) => (
    <input className={`input ${amount ? 'num r' : ''} ${empty ? 'empty-cell' : ''}`} type={date ? 'date' : 'text'} inputMode={amount ? 'numeric' : undefined} value={value} aria-label={label}
      placeholder={empty ? '전표에 없음 · 입력' : undefined} onChange={(e) => set(e.target.value)} />
  );
  // 전표에 비어 있던 칸만 영수증 값으로 채운다 (있는 값은 그대로)
  const fillEmpty = () => setVc({ ...vc, ...Object.fromEntries(ROWS.filter((x) => x.vk && v && str(v[x.vk]) === '' && clean(vc[x.rk]) === '').map((x) => [x.rk, rc[x.rk]])) });
  const emptyCount = v ? ROWS.filter((x) => x.vk && str(v[x.vk]) === '').length : 0;

  return (
    <div className="audit-editor">
      <table className="grid compare">
        <thead><tr><th>항목</th><th>영수증</th><th>ERP 전표</th></tr></thead>
        <tbody>
          {ROWS.map((x) => (
            <tr key={x.rk} className={x.vk && v && clean(rc[x.rk]) !== clean(vc[x.rk]) ? 'bad' : ''}>
              <td>{x.label}</td>
              <td>{input(`영수증 ${x.label}`, rc[x.rk], (s) => setRc({ ...rc, [x.rk]: s }), x.amount, x.rk === 'transactionDate')}</td>
              <td>{x.vk && v ? input(`전표 ${x.label}`, vc[x.rk], (s) => setVc({ ...vc, [x.rk]: s }), x.amount, x.rk === 'transactionDate', str(v[x.vk]) === '') : <span className="muted">연결된 전표 없음</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row gap mt wrap">
        {v && emptyCount > 0 && <button className="btn btn-secondary" type="button" onClick={fillEmpty}>전표 빈칸 {emptyCount}개를 영수증 값으로 채우기</button>}
        {v && <button className="btn btn-secondary" type="button" onClick={() => setVc({ ...vc, ...Object.fromEntries(ROWS.filter((x) => x.vk && x.rk !== 'merchantName').map((x) => [x.rk, rc[x.rk]])) })}>영수증 값으로 전표 맞추기</button>}
        <span className="grow" />
        <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>취소</button>
        <button className="btn btn-primary" type="button" onClick={save} disabled={busy}>{busy ? '저장하는 중' : '저장'}</button>
      </div>
      <p className="muted small">영수증 금액은 공급가액+면세+부가세 = 결제금액이 맞아야 저장됩니다. 전표 수정은 전표 검증·결산 현황·작성자 사용내역에도 반영됩니다.</p>
    </div>
  );
}
