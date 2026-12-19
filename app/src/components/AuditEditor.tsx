import { useState } from 'react';
import type { AuditResult } from '../lib/audit';
import type { LedgerTxn } from '../lib/ledger';
import type { ReceiptFix } from '../lib/auditSession';
import { toast } from './Toast';

type Key = 'date' | 'merchant' | 'total' | 'supply' | 'vat';
type Vals = Record<Key, string>;
const LABELS: [Key, string][] = [['date', '결제일'], ['merchant', '거래처'], ['total', '결제금액'], ['supply', '과세 공급가액'], ['vat', '부가세']];
const AMOUNT = new Set<Key>(['total', 'supply', 'vat']);

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v));
const ledgerVals = (t: LedgerTxn): Vals => ({ date: str(t.date), merchant: t.merchant, total: str(t.total), supply: str(t.supply), vat: str(t.vat) });
const receiptVals = (r: NonNullable<AuditResult['receipt']>): Vals =>
  ({ date: str(r.date), merchant: str(r.merchant), total: str(r.total), supply: str(r.vat === 0 ? 0 : r.supply), vat: str(r.vat) });

/** 바뀐 칸만 API 형식으로 */
function changes(before: Vals, after: Vals): Partial<Record<Key, string | number>> {
  const out: Partial<Record<Key, string | number>> = {};
  for (const [k] of LABELS) {
    const v = after[k].trim().replace(/,/g, '');
    if (v === before[k] || v === '') continue;
    out[k] = AMOUNT.has(k) ? Number(v) : v;
  }
  return out;
}

async function patch(url: string, body: unknown) {
  const r = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `저장 실패 (${r.status})`);
  return j;
}

/**
 * 재무팀이 전표 값이나 영수증 판독값을 직접 고친다. 저장하면 대조를 다시 하고,
 * 전표 수정은 ERP 전표 목록·결산 현황·작성자 사용내역에도 반영된다.
 */
export function AuditEditor({ r, onTxn, onReceipt, onClose }: {
  r: AuditResult; onTxn: (t: LedgerTxn) => void; onReceipt: (id: string, fix: ReceiptFix) => void; onClose: () => void;
}) {
  const t0 = r.txn ? ledgerVals(r.txn) : null;
  const r0 = r.receipt ? receiptVals(r.receipt) : null;
  const [t, setT] = useState(t0);
  const [rc, setRc] = useState(r0);
  const [busy, setBusy] = useState(false);
  const keys = LABELS.filter(([k]) => !(r.txn && !r.txn.vatRow && (k === 'supply' || k === 'vat'))); // 불공제 거래는 공급가·부가세 비교 안 함

  const save = async () => {
    const tc = t0 && t ? changes(t0, t) : {};
    const rcc = r0 && rc ? changes(r0, rc) : {};
    if (!Object.keys(tc).length && !Object.keys(rcc).length) { onClose(); return; }
    setBusy(true);
    try {
      if (Object.keys(rcc).length && r.receipt) {
        const [unitId, n] = r.receipt.id.split('#');
        const j = await patch(`/api/audit/receipts/${unitId}/${n}`, rcc);
        onReceipt(r.receipt.id, j.fix);
      }
      if (Object.keys(tc).length && r.txn) {
        const j = await patch(`/api/audit/txns/${r.txn.id}`, tc);
        if (j.txn) onTxn(j.txn);
      }
      toast('수정했습니다. 다시 대조한 결과를 보여 드립니다');
      onClose();
    } catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(false); }
  };

  const input = (k: Key, v: string, set: (v: string) => void) => (
    <input className={`input ${AMOUNT.has(k) ? 'num r' : ''}`} type={k === 'date' ? 'date' : 'text'} inputMode={AMOUNT.has(k) ? 'numeric' : undefined}
      value={v} onChange={(e) => set(e.target.value)} aria-label={LABELS.find(([x]) => x === k)![1]} />
  );

  return (
    <div className="audit-editor mt">
      <table className="grid compare">
        <thead><tr><th>항목</th>{t && <th>전표</th>}{rc && <th>영수증(판독값)</th>}</tr></thead>
        <tbody>
          {keys.map(([k, label]) => (
            <tr key={k} className={t && rc && t[k] !== rc[k] ? 'bad' : ''}>
              <td>{label}</td>
              {t && <td>{input(k, t[k], (v) => setT({ ...t, [k]: v }))}</td>}
              {rc && <td>{input(k, rc[k], (v) => setRc({ ...rc, [k]: v }))}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row gap mt wrap">
        {t && rc && <button className="btn btn-secondary" type="button" onClick={() => setT({ ...t, ...Object.fromEntries(keys.filter(([k]) => k !== 'merchant' && rc[k] !== '').map(([k]) => [k, rc[k]])) })}>영수증 값으로 전표 맞추기</button>}
        <span className="grow" />
        <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>취소</button>
        <button className="btn btn-primary" type="button" onClick={save} disabled={busy}>{busy ? '저장하는 중' : '저장'}</button>
      </div>
      <p className="muted small">전표를 고치면 ERP 전표 목록·결산 현황·작성자 사용내역에도 반영됩니다. 영수증 판독값 수정은 AI가 잘못 읽었을 때만 쓰세요.</p>
    </div>
  );
}
