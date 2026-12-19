import { useEffect, useState } from 'react';

interface Entry { at: string; by: string; target: string; action: string; before: Record<string, unknown>; after: Record<string, unknown> }

const LABEL: Record<string, string> = {
  date: '결제일', transactionDate: '결제일', merchant: '거래처', merchantName: '거래처', bizNo: '사업자번호', businessNumber: '사업자번호',
  approval: '승인번호', approvalNumber: '승인번호', total: '결제금액', totalAmount: '결제금액', supply: '과세 공급가액', taxableSupplyAmount: '과세 공급가액',
  vat: '부가세', vatAmount: '부가세', exempt: '면세금액', exemptAmount: '면세금액', review: '검증 상태', closed: '마감',
  accountCode: '계정과목', subCode: '세부계정', projectCode: '프로젝트', attendees: '동반인원', transactionTime: '결제시각',
};
const show = (v: unknown) => (v == null || v === '' ? '(빈칸)' : v === 'confirmed' ? '검증 완료' : v === 'pending' ? '검증 대기'
  : typeof v === 'number' ? v.toLocaleString('ko-KR') : typeof v === 'object' ? JSON.stringify(v) : String(v));
const kst = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** 재무팀 수정 기록(감사용): 누가·언제·무엇을, 원래 값 → 바꾼 값 */
export function EditLog({ targets, version = 0 }: { targets: string[]; version?: string | number }) {
  const [list, setList] = useState<Entry[] | null>(null);
  const key = targets.join(',');
  useEffect(() => {
    if (!key) return;
    fetch(`/api/edit-log?target=${encodeURIComponent(key)}`).then((r) => (r.ok ? r.json() : [])).then(setList).catch(() => setList([]));
  }, [key, version]);
  if (!list?.length) return null;
  return (
    <section className="panel mt">
      <h2>수정 기록</h2>
      <ul className="edit-log">
        {list.map((e, i) => (
          <li key={i}>
            <div className="muted small">{kst(e.at)} · {e.by} · {e.action}</div>
            {Object.keys(e.after).map((k) => <div key={k} className="small">{LABEL[k] ?? k}: <s>{show(e.before[k])}</s> → <b>{show(e.after[k])}</b></div>)}
          </li>
        ))}
      </ul>
    </section>
  );
}
