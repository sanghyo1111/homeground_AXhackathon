import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { formatBizNo } from '../../lib/bizno';
import { dot, kst, signed, won } from '../../lib/money';
import { STATUS_BADGE, STATUS_LABEL, isConfirmed, summarize, voucherSig } from '../../lib/reconcile';
import { loadQueue, useAdminData } from '../../lib/useAdminData';
import { ImageViewer } from '../../components/ImageViewer';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { ReceiptErpEditor } from '../../components/ReceiptErpEditor';
import { EditLog } from '../../components/EditLog';
import { TopNav } from '../../components/TopNav';

const LEVEL_BADGE = { ok: 'badge-success', warn: 'badge-warning', error: 'badge-danger', info: 'badge-neutral' } as const;
const LEVEL_LABEL = { ok: '통과', warn: '확인', error: '오류', info: '정보' } as const;

export default function AdminDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { rows, loading, accounts, projects, replace, reload } = useAdminData();
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [id]); // 다음 영수증으로 넘어가면 수정 모드를 닫는다
  const [memo, setMemo] = useState('');
  const [diffOnly, setDiffOnly] = useState(false);
  const [nts, setNts] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const row = rows.find((x) => x.r.id === id);
  const currentId = useRef(id);
  currentId.current = id;
  const queue = useMemo(() => { const q = loadQueue(); return q.length ? q : rows.map((x) => x.r.id); }, [rows]);
  const idx = queue.indexOf(id ?? '');
  const go = (i: number) => { if (queue[i]) nav(`/admin/${queue[i]}`, { replace: true }); };
  const confirmedId = (q: string) => { const x = rows.find((y) => y.r.id === q); return !!x && isConfirmed(x.r, x.a); };
  const pending = queue.filter((q) => !confirmedId(q));

  useEffect(() => { setMemo(row?.r.review.memo ?? ''); setNts(null); }, [row?.r.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmAndNext = async () => {
    if (!row || saving) return;
    setSaving(true);
    try {
      const next = await api.patchReceipt(row.r.id, { review: { status: 'confirmed', memo, voucherSig: voucherSig(row.a.match.voucher), seenAt: row.r.updatedAt ?? row.r.createdAt } });
      replace(next);
      toast('검증 결과를 저장했습니다');
      const after = queue.slice(idx + 1).find((q) => !confirmedId(q));
      if (after) nav(`/admin/${after}`, { replace: true }); else nav('/admin');
    } catch (e) { toast((e as Error).message, 'danger'); }
    finally { setSaving(false); }
  };

  // 검증 완료를 되돌려 다시 검증 대기로 (사원 수정·재검증이 가능해진다)
  const unconfirm = async () => {
    if (!row || saving) return;
    setSaving(true);
    try {
      replace(await api.patchReceipt(row.r.id, { review: { status: 'pending', memo } }));
      toast('검증을 취소했습니다. 다시 검증 대기 상태입니다');
    } catch (e) { toast((e as Error).message, 'danger'); }
    finally { setSaving(false); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmAndNext(); return; }
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.key === 'j' || e.key === 'J') go(idx + 1);
      if (e.key === 'k' || e.key === 'K') go(idx - 1);
      if (e.key === 'Escape') nav('/admin');
      if (e.key === 'd' || e.key === 'D') setDiffOnly((x) => !x);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loading) return <div className="page"><TopNav role="admin" /><p className="empty">불러오는 중</p></div>;
  if (!row) return <div className="page"><TopNav role="admin" /><p className="empty">영수증을 찾을 수 없습니다.</p></div>;
  const { r, a } = row;
  const v = a.match.voucher;
  const accName = accounts.find((x) => x.code === r.accountCode);
  const tone = a.status === 'mismatch' ? 'danger' : a.status === 'ok' ? 'success' : a.status === 'noErp' ? 'neutral' : 'warning';
  const aiVal = (k: string) => { const x = r.ai?.[k as keyof typeof r.ai]; return x == null ? '—' : typeof x === 'number' ? won(x) : String(x); };

  const checkNts = async () => {
    if (!r.businessNumber) return;
    setNts('조회 중');
    const forId = r.id;
    try {
      const s = await api.biznoStatus(r.businessNumber);
      if (forId !== currentId.current) return;
      setNts(!s.available ? (s.error ?? '국세청 조회 키가 없어 확인하지 않았습니다') : s.b_stt ? `${s.b_stt} · ${s.tax_type ?? ''}${s.end_dt ? ` · 폐업일 ${s.end_dt}` : ''}` : '국세청에 등록되지 않은 번호입니다');
    } catch (e) { if (forId === currentId.current) setNts((e as Error).message); }
  };

  return (
    <div className="page">
      <TopNav role="admin" />
      <main className="content detail">
        <div className="detail-bar">
          <button className="btn btn-secondary" onClick={() => nav('/admin')}><Icon name="back" size={18} />목록</button>
          <div className="grow">
            <h1 className="h-inline">{r.merchantNameKo ?? r.merchantName}</h1>
            <span className="muted"> {dot(r.transactionDate)} · {r.employeeName} · {r.dept} · {r.employeeId}</span>
          </div>
          <span className="muted small num">미확인 {pending.length}건 · {idx + 1} / {queue.length}</span>
          <button className="btn btn-secondary" disabled={idx <= 0} onClick={() => go(idx - 1)}>이전</button>
          <button className="btn btn-secondary" disabled={idx >= queue.length - 1} onClick={() => go(idx + 1)}>다음</button>
          {r.review.status === 'confirmed' && <button className="btn btn-secondary" disabled={saving} onClick={unconfirm}>검증 취소</button>}
          <button className="btn btn-primary" disabled={saving} onClick={confirmAndNext} title="Ctrl+Enter">
            <Icon name="check" size={18} />{pending.filter((p) => p !== r.id).length ? '검증 확인 후 다음' : '검증 확인'}
          </button>
        </div>
        <p className="muted small keys">J/K 이전·다음 · D 차이만 · Ctrl+Enter 검증 확인 · Esc 목록</p>

        <div className="detail-grid">
          <section className="panel">{r.imageFile ? <ImageViewer src={imageUrl(r.imageFile)} /> : <p className="empty">영수증 사진 없이 ERP 양식으로 들어온 건입니다</p>}</section>

          <div className="detail-right">
            <section className={`verdict ${tone}`}>
              <div className="row gap"><span className={`badge ${STATUS_BADGE[a.status]}`}>{STATUS_LABEL[a.status]}</span>
                {a.gap != null && a.gap !== 0 && <strong className="num">ERP − 영수증 {signed(a.gap)}원</strong>}</div>
              <p>{summarize(a)}</p>
              {v && <p className="muted small">ERP 전표 {v.voucherNo} · {a.match.basis}</p>}
            </section>

            <section className="panel">
              <div className="row between">
                <h2>영수증 · ERP 비교</h2>
                <div className="row gap">
                  {!editing && r.review.status !== 'confirmed' && <button className="btn btn-secondary" type="button" onClick={() => setEditing(true)}>영수증·전표 값 수정</button>}
                  <div className="tabs"><button className={!diffOnly ? 'on' : ''} onClick={() => setDiffOnly(false)}>전체</button><button className={diffOnly ? 'on' : ''} onClick={() => setDiffOnly(true)}>차이만</button></div>
                </div>
              </div>
              {editing ? <ReceiptErpEditor key={r.id} r={r} v={v} onSaved={reload} onClose={() => setEditing(false)} /> : <table className="grid compare">
                <thead><tr><th>항목</th><th className="r">영수증</th><th className="r">ERP 전표</th><th className="r">차액</th><th>결과</th></tr></thead>
                <tbody>
                  {a.rows.filter((x) => !diffOnly || !x.ok).map((x) => (
                    <tr key={x.key} className={x.ok ? '' : 'bad'}>
                      <td>{x.label}</td>
                      <td className="r num">
                        {x.key === 'businessNumber' && x.receipt !== '—' ? formatBizNo(x.receipt) : x.receipt}
                        {r.editedFields.includes(x.key) && <div className="manual-note"><span className="badge badge-warning">사원 수동 입력</span> <span className="muted small">AI 인식값 {aiVal(x.key)}</span></div>}
                      </td>
                      <td className="r num">{x.key === 'businessNumber' && x.erp !== '—' ? formatBizNo(x.erp) : x.erp}</td>
                      <td className="r num">{x.diff == null ? '—' : x.diff === 0 ? '0' : signed(x.diff)}</td>
                      <td>{!v ? <span className="muted">—</span> : x.ok ? <span className="muted">일치</span> : <span className="badge badge-danger">불일치</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>}
              {r.editedByAdmin && <p className="muted small">재무팀 수정: {r.editedByAdmin.name} · {r.editedByAdmin.fields.map((k) => a.rows.find((x) => x.key === k)?.label ?? k).join(', ')}</p>}
              {a.match.candidates.length > 1 && <p className="notice warning">{a.match.basis}: {a.match.candidates.map((c) => c.voucherNo).join(', ')}</p>}
            </section>

            <section className="panel">
              <h2>AI 분석</h2>
              <table className="grid checks">
                <tbody>
                  {a.checks.map((c) => <tr key={c.label}><td>{c.label}</td><td>{c.result}</td><td><span className={`badge ${LEVEL_BADGE[c.level]}`}>{LEVEL_LABEL[c.level]}</span></td></tr>)}
                  <tr><td>영수증 주소</td><td colSpan={2}>{r.address ?? '—'}</td></tr>
                  {!r.isOverseas && r.businessNumber && <tr><td>국세청 상태</td><td>{nts ?? <span className="muted">조회하지 않음</span>}</td><td><button className="btn btn-secondary" onClick={checkNts}>조회</button></td></tr>}
                  {r.ai?.uncertainFields.length ? <tr><td>인식 불확실</td><td colSpan={2}>{r.ai.uncertainFields.join(', ')}</td></tr> : null}
                  {a.duplicates.length > 0 && <tr><td>중복 등록</td><td colSpan={2}>{a.duplicates.map((d) => `${d.employeeName} ${dot(d.createdAt)}`).join(', ')}</td></tr>}
                </tbody>
              </table>
              {r.isOverseas && r.items.length > 0 && (
                <table className="grid mt"><thead><tr><th>구매 품목</th><th>번역</th><th className="r">금액({r.currency})</th></tr></thead>
                  <tbody>{r.items.map((i, n) => <tr key={n}><td>{i.name}</td><td>{i.nameKo ?? '—'}</td><td className="r">{won(i.amount)}</td></tr>)}</tbody></table>
              )}
            </section>

            <section className="panel">
              <h2>제출 정보</h2>
              <dl className="kv">
                <dt>사용목적</dt><dd>{accName ? `${accName.name} / ${accName.subs.find((s) => s.code === r.subCode)?.name ?? ''}` : r.accountCode}</dd>
                <dt>프로젝트</dt><dd>{r.projectCode} {projects.find((p) => p.code === r.projectCode)?.name}</dd>
                <dt>동반인원</dt><dd>총 {r.attendees.length}명 · {r.attendees.map((x) => (x.type === 'external' ? `${x.name}(${x.org})` : x.name)).join(', ')}</dd>
                <dt>1인당 금액</dt><dd className="num">{r.totalAmount != null ? won(Math.round(r.totalAmount / Math.max(1, r.attendees.length)), !r.isOverseas) : '—'}{r.isOverseas ? ` ${r.currency}` : ''}</dd>
                <dt>제출</dt><dd className="num">{r.createdAt.slice(0, 16).replace('T', ' ').replaceAll('-', '.')}</dd>
                {isConfirmed(r, a) && <><dt>검증</dt><dd>{r.review.reviewer} · {kst(r.review.reviewedAt)}</dd></>}
              </dl>
              <label htmlFor="memo" className="mt">검토 메모</label>
              <input id="memo" className="input" value={memo} onChange={(e) => setMemo(e.target.value)} />
            </section>
            <EditLog targets={[`receipt:${r.id}`, ...(v ? [`voucher:${v.voucherNo}`] : [])]} version={`${r.updatedAt}-${editing}`} />
          </div>
        </div>

      </main>
    </div>
  );
}
