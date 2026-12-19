import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { parseLedgerFile, voucherNoFromName, type LedgerVoucher } from '../../lib/ledger';
import { auditVoucher, voucherCheck, REASON_LABEL, VERDICT_LABEL, type AuditResult, type ScannedReceipt, type Verdict } from '../../lib/audit';
import { imageUrl } from '../../lib/api';
import { dot, kst, splitTax, won } from '../../lib/money';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { TopNav } from '../../components/TopNav';

interface Unit { id: string; label: string; caption: string; image: string }
interface SourceFile { name: string; voucherNo: string | null; units: Unit[] }
interface ScanReceipt { position: string; merchant: string | null; bizNo: string | null; date: string | null; time: string | null; approvalNo: string | null; total: number | null; taxableSupply: number | null; vat: number | null; exempt: number | null; other: number | null; bagAmount?: number | null; exemptItemsAmount?: number | null; canceled: boolean; unreadable: string[] }
type ScanState = { receipts: ScanReceipt[] } | 'pending' | 'error';
interface TxnReview { status: 'confirmed'; verdict: Verdict; memo: string; reviewer: string; reviewedAt: string; sig: string }
// 서버 txnSig 와 같은 값. 전표 값이 바뀌면 기존 검증 완료는 무효
const txnSig = (t: { date: string | null; total: number; supply: number; vat: number; bizNo: string }) => [t.date, t.total, t.supply, t.vat, t.bizNo].join('|');
// '금액·날짜 차이' 대신 실제로 다른 항목 이름을 보여 준다 (예: 과세 공급가액 차이)
const reasonText = (r: AuditResult) => r.reasons.map((x) => {
  if (x !== 'diff') return REASON_LABEL[x];
  const bad = r.fields.filter((f) => f.ok === false && f.key !== 'merchant').map((f) => f.label);
  return bad.length ? `${bad.join('·')} 차이` : REASON_LABEL[x];
}).join(', ');
const ORDER: Record<Verdict, number> = { mismatch: 0, review: 1, match: 2 };

const BADGE: Record<Verdict, string> = { match: 'badge-success', mismatch: 'badge-danger', review: 'badge-warning' };
const TONE: Record<Verdict, string> = { match: 'success', mismatch: 'danger', review: 'warning' };
const CONCURRENCY = 4; // 사내 LLM 일 때는 서버가 1건씩 줄을 세운다

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `요청 실패 (${r.status})`);
  return j as T;
}
async function put<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `요청 실패 (${r.status})`);
  return j as T;
}
const toBase64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });

export default function AdminAudit() {
  const [ledger, setLedger] = useState<LedgerVoucher[] | null>(null);
  const [ledgerName, setLedgerName] = useState('');
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [scans, setScans] = useState<Record<string, ScanState>>({});
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState<Verdict | 'all'>('all');
  const [sel, setSel] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, TxnReview>>({});

  // 서버에 저장해 둔 전표·영수증을 다시 띄운다 (판독 결과는 서버 캐시라 바로 나온다)
  useEffect(() => {
    fetch('/api/audit/session').then((r) => r.json()).then(({ session, reviews: rv, scans: cached }) => {
      setReviews(rv ?? {});
      if (!session) return;
      setLedger(session.ledger); setLedgerName(session.ledgerName); setFiles(session.files); setScans(cached ?? {});
      const rest = session.files.flatMap((f: SourceFile) => f.units).filter((u: Unit) => !cached?.[u.id]);
      if (rest.length) scanUnits(rest).finally(() => setBusy(''));
    }).catch(() => toast('저장된 검증 자료를 불러오지 못했습니다', 'danger'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSession = (l: LedgerVoucher[] | null, name: string, fs: SourceFile[]) => {
    if (l) put('/api/audit/session', { ledgerName: name, ledger: l, files: fs }).catch((e) => toast((e as Error).message, 'danger'));
  };

  async function review(r: AuditResult, status: 'confirmed' | 'pending', memo: string) {
    if (!r.txn) return;
    try {
      const saved = await put<TxnReview>(`/api/audit/reviews/${r.txn.id}`, { status, verdict: r.verdict, memo });
      setReviews((m) => { const n = { ...m }; if (status === 'pending') delete n[r.txn!.id]; else n[r.txn!.id] = saved; return n; });
      toast(status === 'confirmed' ? '검증 완료로 표시했습니다. 작성자 사용내역에도 반영됩니다' : '검증 완료를 취소했습니다');
      if (status === 'confirmed') { const next = shown.find((x) => x.txn && x.id !== r.id && !reviewOf(x)); if (next) setSel(next.id); }
    } catch (e) { toast((e as Error).message, 'danger'); }
  }
  const ledgerRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);

  async function loadLedger(f?: File) {
    if (!f) return;
    try { const v = await parseLedgerFile(f); setLedger(v); setLedgerName(f.name); saveSession(v, f.name, files); toast(`전표 ${v.length}건, 거래 ${v.reduce((s, x) => s + x.txns.length, 0)}건을 불러왔습니다`); }
    catch (e) { toast((e as Error).message, 'danger'); }
    finally { if (ledgerRef.current) ledgerRef.current.value = ''; }
  }

  async function scanUnits(units: Unit[]) {
    const queue = [...units];
    let done = 0;
    const worker = async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        setScans((s) => ({ ...s, [u!.id]: 'pending' }));
        try { const r = await post<{ receipts: ScanReceipt[] }>('/api/audit/scan', { unitId: u.id }); setScans((s) => ({ ...s, [u!.id]: r })); }
        catch { setScans((s) => ({ ...s, [u!.id]: 'error' })); }
        setBusy(`영수증 읽는 중 ${++done}/${units.length}`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  async function loadFiles(list: FileList | null) {
    if (!list?.length) return;
    const added: SourceFile[] = [];
    try {
      for (const f of Array.from(list)) {
        setBusy(`${f.name} 나누는 중`);
        const { units } = await post<{ units: Unit[] }>('/api/audit/files', { name: f.name, data: await toBase64(f) });
        added.push({ name: f.name.normalize('NFC'), voucherNo: voucherNoFromName(f.name), units });
      }
      const next = [...files.filter((p) => !added.some((a) => a.name === p.name)), ...added];
      setFiles(next); saveSession(ledger, ledgerName, next);
      await scanUnits(added.flatMap((a) => a.units));
      toast('영수증 읽기를 마쳤습니다');
    } catch (e) { toast((e as Error).message, 'danger'); }
    finally { setBusy(''); if (filesRef.current) filesRef.current.value = ''; }
  }

  const receipts = useMemo<ScannedReceipt[]>(() => files.flatMap((f) => f.units.flatMap((u) => {
    const s = scans[u.id];
    if (!s || typeof s === 'string') return [];
    return s.receipts.map((r, i) => {
      // 봉투값·면세 상품이 과세에 섞였으면 모바일 등록과 같은 규칙으로 나눠서 대조한다
      const sp = splitTax({ total: r.total, printedVat: r.vat, printedExempt: r.exempt, bag: Math.max(r.other ?? 0, r.bagAmount ?? 0), exemptItems: r.exemptItemsAmount ?? null });
      const fix = sp && 'supply' in sp ? sp : null;
      return {
      id: `${u.id}#${i}`, voucherNo: f.voucherNo, fileName: f.name, unitId: u.id,
      location: `${u.label}${s.receipts.length > 1 || r.position !== '전체' ? ` · ${r.position}` : ''}`,
      merchant: r.merchant, bizNo: r.bizNo, date: r.date, time: r.time, approvalNo: r.approvalNo, total: r.total,
      supply: fix ? fix.supply : r.taxableSupply, vat: fix ? fix.vat : r.vat, exempt: fix ? fix.exempt : r.exempt, other: fix ? fix.bag : r.other,
      autoNote: fix?.notes.join(', ') || undefined, unreadable: r.unreadable, canceled: r.canceled,
    }; });
  })), [files, scans]);

  const { results, checks } = useMemo(() => {
    if (!ledger) return { results: [] as AuditResult[], checks: [] };
    const nos = new Set(files.map((f) => f.voucherNo));
    const target = ledger.filter((v) => nos.has(v.voucherNo));
    return {
      results: target.flatMap((v) => auditVoucher(v, receipts.filter((r) => r.voucherNo === v.voucherNo))),
      checks: target.map((v) => voucherCheck(v, receipts.filter((r) => r.voucherNo === v.voucherNo))),
    };
  }, [ledger, files, receipts]);

  const unknownFiles = ledger ? files.filter((f) => !f.voucherNo || !ledger.some((v) => v.voucherNo === f.voucherNo)) : [];
  const count = (v: Verdict | 'all') => (v === 'all' ? results.length : results.filter((r) => r.verdict === v).length);
  const shown = results.filter((r) => filter === 'all' || r.verdict === filter).sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict]);
  // 검증 뒤 전표 값이나 판정이 바뀌었으면 완료로 치지 않고 '재검증 필요'로 보여 준다
  const rawReview = (r: AuditResult) => (r.txn ? reviews[r.txn.id] : undefined);
  const reviewOf = (r: AuditResult) => { const rv = rawReview(r); return rv && rv.sig === txnSig(r.txn!) && rv.verdict === r.verdict ? rv : undefined; };
  const stale = (r: AuditResult) => !!rawReview(r) && !reviewOf(r);
  const readingOf = (voucherNo: string) => files.some((f) => f.voucherNo === voucherNo && f.units.some((u) => !scans[u.id] || scans[u.id] === 'pending'));
  const unconfirmed = results.filter((r) => r.txn && !reviewOf(r)).length;
  const reading = Object.values(scans).filter((s) => s === 'pending').length;
  const cur = results.find((r) => r.id === sel) ?? null;
  const unitOf = (id?: string) => files.flatMap((f) => f.units).find((u) => u.id === id);
  const failed = Object.values(scans).filter((s) => s === 'error').length;

  function exportXlsx() {
    const rows = results.map((r) => ({
      전표번호: r.voucherNo, 전표행번호: r.txn ? [r.txn.expenseRow?.rowNo, r.txn.vatRow?.rowNo].filter(Boolean).join(', ') : '',
      판정: VERDICT_LABEL[r.verdict], 사유: reasonText(r), 설명: r.summary, 자동분리: r.receipt?.autoNote ?? '',
      결제일_전표: r.txn?.date ?? '', 결제일_영수증: r.receipt?.date ?? '', 거래처_전표: r.txn?.merchant ?? '', 거래처_영수증: r.receipt?.merchant ?? '',
      결제금액_전표: r.txn?.total ?? '', 결제금액_영수증: r.receipt?.total ?? '', 과세공급가액_전표: r.txn?.supply ?? '', 과세공급가액_영수증: r.receipt?.supply ?? '',
      부가세_전표: r.txn?.vat ?? '', 부가세_영수증: r.receipt?.vat ?? '',
      권장수정: r.recommendations.map((x) => `${x.rowNo} ${x.column} ${x.from}→${x.to}`).join(' / '),
      영수증위치: r.receipt ? `${r.receipt.fileName} ${r.receipt.location}` : '',
      검증: reviewOf(r) ? '완료' : '미확인', 검증자: reviewOf(r)?.reviewer ?? '', 검증일시: kst(reviewOf(r)?.reviewedAt), 메모: reviewOf(r)?.memo ?? '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '검증결과');
    XLSX.writeFile(wb, `영수증검증_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content">
        <div className="title-row">
          <h1>전표 검증</h1>
          <div className="row gap">
            <button className="btn btn-secondary" disabled={!!busy} onClick={() => ledgerRef.current?.click()}><Icon name="upload" size={18} />{ledger ? '전표 다시 불러오기' : 'ERP 전표 엑셀'}</button>
            <button className="btn btn-primary" disabled={!ledger || !!busy} onClick={() => filesRef.current?.click()}><Icon name="upload" size={18} />{busy || '영수증 원본 파일'}</button>
            <button className="btn btn-secondary" disabled={!results.length} onClick={exportXlsx}><Icon name="download" size={18} />결과 다운로드</button>
          </div>
          <input ref={ledgerRef} type="file" accept=".xlsx,.xls" hidden onChange={(e) => loadLedger(e.target.files?.[0])} />
          <input ref={filesRef} type="file" accept=".pdf,.pptx,.xlsx,.jpg,.jpeg,.png" multiple hidden onChange={(e) => loadFiles(e.target.files)} />
        </div>

        {ledger && <p className="summary">전표 <b>{ledgerName}</b> · 원본 파일 {files.length}개 · 영수증 {receipts.length}장{failed ? ` · 읽기 실패 ${failed}장` : ''} · 검증 미확인 <b>{unconfirmed}</b>건</p>}
        {reading > 0 && <p className="notice">영수증 {reading}장을 읽는 중입니다. 다 읽기 전의 판정은 바뀔 수 있습니다.</p>}
        {unknownFiles.map((f) => <p key={f.name} className="notice warning">{f.name}: 파일명 대괄호의 전표번호와 맞는 전표가 없습니다</p>)}
        {checks.filter((c) => !c.ok).map((c) => <p key={c.voucherNo} className="notice warning">{c.voucherNo}: 미지급금 합계 {won(c.payableTotal)}원이 거래 합계 {won(c.ledgerSum)}원과 다릅니다</p>)}

        {!ledger ? <section className="panel"><p className="empty">ERP 전표 엑셀을 먼저 불러와 주세요</p></section> : (
          <>
            <div className="tabs">
              {(['all', 'mismatch', 'review', 'match'] as const).map((v) => (
                <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{v === 'all' ? '전체' : VERDICT_LABEL[v]} {count(v)}</button>
              ))}
            </div>
            <div className={`split mt ${cur ? 'with-detail' : ''}`}>
              <section className="panel table-wrap">
                <div className="unit muted small">(단위: 원)</div>
                {!shown.length ? <p className="empty">{files.length ? '해당하는 거래가 없습니다' : '영수증 원본 파일을 올려 주세요'}</p> : (
                  <table className="grid clickable">
                    <thead><tr><th>판정</th><th>전표행번호</th><th>결제일</th><th>거래처</th><th className="r">전표</th><th className="r">영수증</th><th>사유</th><th>검증</th></tr></thead>
                    <tbody>
                      {shown.map((r) => (
                        <tr key={r.id} className={r.id === sel ? 'selected' : ''} onClick={() => setSel(r.id)}>
                          <td><span className={`badge ${BADGE[r.verdict]}`}>{VERDICT_LABEL[r.verdict]}</span></td>
                          <td className="num">{r.txn ? r.txn.id : '—'}</td>
                          <td className="num">{dot(r.txn?.date ?? r.receipt?.date ?? '')}</td>
                          <td>{r.txn?.merchant ?? r.receipt?.merchant ?? '—'}</td>
                          <td className="r">{r.txn ? won(r.txn.total) : '—'}</td>
                          <td className="r">{r.receipt?.total != null ? won(r.receipt.total) : '—'}</td>
                          <td className="small">{reasonText(r) || '—'}</td>
                          <td className="nowrap">{reviewOf(r) ? <span className="badge badge-success">완료</span> : stale(r) ? <span className="badge badge-warning">재검증</span> : <span className="muted small">미확인</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
              {cur && <Detail key={cur.id} r={cur} unit={unitOf(cur.receipt?.unitId)} rv={reviewOf(cur)} stale={stale(cur)} reading={readingOf(cur.voucherNo)} onReview={(s, m) => review(cur, s, m)} onClose={() => setSel(null)} />}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Detail({ r, unit, rv, stale, reading, onReview, onClose }: { r: AuditResult; unit?: Unit; rv?: TxnReview; stale: boolean; reading: boolean; onReview: (s: 'confirmed' | 'pending', memo: string) => void; onClose: () => void }) {
  const [memo, setMemo] = useState(rv?.memo ?? '');
  return (
    <section className="panel audit-detail">
      <div className="row between"><h2>{r.txn?.id ?? r.receipt?.location}</h2><button className="icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" /></button></div>
      <div className={`verdict ${TONE[r.verdict]}`}><strong>{VERDICT_LABEL[r.verdict]}</strong><p>{r.summary}</p></div>
      {r.receipt?.autoNote && <p className="notice info">봉투값·면세 자동 분리: {r.receipt.autoNote}</p>}
      {r.fields.length > 0 && (
        <table className="grid compare">
          <thead><tr><th>항목</th><th className="r">전표</th><th className="r">영수증</th><th className="r">차이</th></tr></thead>
          <tbody>
            {r.fields.map((f) => (
              <tr key={f.key} className={f.ok === false && f.key !== 'merchant' ? 'bad' : ''}>
                <td>{f.label}</td>
                <td className="r">{typeof f.ledger === 'number' ? won(f.ledger) : f.ledger ?? '—'}</td>
                <td className="r">{f.receipt == null ? <span className="muted">못 읽음</span> : typeof f.receipt === 'number' ? won(f.receipt) : f.receipt}</td>
                <td className="r">{f.diff ? `${f.diff > 0 ? '+' : ''}${won(f.diff)}` : f.ok === null ? '—' : '0'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.recommendations.length > 0 && (
        <div className="mt"><h3>권장 수정</h3>
          <ul className="items">{r.recommendations.map((x) => <li key={x.rowNo + x.column}><b className="num">{x.rowNo}</b> {x.column}: {won(x.from)} → <b>{won(x.to)}</b> <span className="muted">({x.note})</span></li>)}</ul>
        </div>
      )}
      {r.txn && (
        <div className="mt review-box">
          <h3>재무팀 검증</h3>
          {rv ? <p className="small">완료 · {rv.reviewer} · {kst(rv.reviewedAt)}{rv.memo ? ` · ${rv.memo}` : ''}</p>
            : stale ? <p className="notice warning">검증한 뒤 전표 값이나 판정이 바뀌었습니다. 다시 확인해 주세요.</p>
            : <p className="muted small">아직 확인하지 않았습니다</p>}
          {reading && !rv && <p className="muted small">이 전표의 영수증을 아직 읽는 중이라 검증 완료를 누를 수 없습니다.</p>}
          <input className="input" placeholder="메모 (작성자에게 보입니다)" value={memo} maxLength={500} onChange={(e) => setMemo(e.target.value)} />
          <div className="row gap mt">
            {rv ? <button className="btn btn-secondary" onClick={() => onReview('pending', '')}>검증 취소</button>
              : <button className="btn btn-primary" disabled={reading} onClick={() => onReview('confirmed', memo)}>검증 완료</button>}
          </div>
        </div>
      )}
      {r.receipt && <p className="muted small mt">영수증 위치: {r.receipt.fileName} · {r.receipt.location}</p>}
      {unit && <img className="side-img audit-img" src={imageUrl(unit.image)} alt={`${unit.label} 영수증`} />}
      {r.candidates.length > 0 && <p className="muted small">후보: {r.candidates.map((c) => `${c.location} ${c.merchant ?? ''} ${c.total != null ? won(c.total) : ''}`).join(' / ')}</p>}
    </section>
  );
}
