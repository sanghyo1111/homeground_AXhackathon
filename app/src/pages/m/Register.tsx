import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { formatBizNo, isValidBizNo, normalizeBizNo } from '../../lib/bizno';
import { takeFile, takePrefill } from '../../lib/flow';
import { toCompressedDataUrl } from '../../lib/image';
import { deriveTax, expenseOf, splitTax, sumGap, won } from '../../lib/money';
import { extractRegion } from '../../lib/region';
import { getRecent, getUser, rememberRecent } from '../../lib/session';
import type { Account, Attendee, Extracted, Project, ReceiptFields } from '../../lib/types';
import { AmountInput } from '../../components/AmountInput';
import { AttendeeSheet, attendeeKey } from '../../components/AttendeeSheet';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';
import { ProjectPicker } from '../../components/ProjectPicker';

// 일괄 업로드 판독값에 없는 칸의 기본값
const EMPTY_AI = { isOverseas: false, currency: 'KRW', receiptType: '신용카드매출전표', merchantNameKo: null, foreignTax: null, address: null, items: [], suggestedAccountCode: null, suggestedSubCode: null, uncertainFields: [] };
const EMPTY: ReceiptFields = {
  isOverseas: false, currency: 'KRW', receiptType: '신용카드매출전표', merchantName: null, merchantNameKo: null, businessNumber: null,
  transactionDate: null, transactionTime: null, approvalNumber: null, totalAmount: null, taxableSupplyAmount: null,
  exemptAmount: 0, vatAmount: null, foreignTax: null, address: null, items: [],
};
type Key = keyof ReceiptFields;

export default function Register() {
  const nav = useNavigate();
  const { id: editId } = useParams(); // 있으면 등록한 영수증 수정
  const user = getUser();
  const recent = useMemo(getRecent, []);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<'reading' | 'ready' | 'failed'>('reading');
  const [failMsg, setFailMsg] = useState('');
  const [img, setImg] = useState<{ imageFile: string; imageHash: string; duplicateOf: string | null } | null>(null);
  const [ai, setAi] = useState<Extracted | null>(null);
  const [f, setF] = useState<ReceiptFields>(EMPTY);
  const bulkId = useRef<string | null>(null); // 일괄 업로드에서 왔으면 제출 뒤 그 목록으로 돌아간다
  // AI가 읽은 값(봉투·면세 분리 반영). 화면 칸은 비워 두고 사용자가 원본을 보고 직접 입력한 값과 비교한다
  const [expect, setExpect] = useState<Partial<ReceiptFields>>({});
  const [askDiff, setAskDiff] = useState(false);
  const [printed, setPrinted] = useState<Partial<ReceiptFields>>({}); // 영수증에 찍힌 그대로(봉투·면세 분리 전)
  const [pick, setPick] = useState<{ k: Key; v: unknown } | null>(null); // AI와 다른 후보를 눌렀을 때 확인 팝업
  const [derived, setDerived] = useState<Key[]>([]);
  const [auto, setAuto] = useState<{ keys: Key[]; notes: string[]; warn: string | null }>({ keys: [], notes: [], warn: null });
  const [confirmed, setConfirmed] = useState(false);
  const [attendees, setAttendees] = useState<Attendee[]>([{ type: 'employee', id: user.id, name: user.name, dept: user.dept, self: true }]);
  const [sheet, setSheet] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [purpose, setPurpose] = useState({ accountCode: '', subCode: '' });
  const [project, setProject] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [cars, setCars] = useState<{ plate: string; model: string; type: string }[]>([]);
  const [zoom, setZoom] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.accounts().then(setAccounts).catch(() => toast('계정과목을 불러오지 못했습니다', 'danger'));
    api.projects().then(setProjects).catch(() => toast('프로젝트를 불러오지 못했습니다', 'danger'));
    api.vehicles().then(setCars).catch(() => {}); // 차량 목록은 선택 사항
    if (editId) {
      api.receipts().then((all) => {
        const r = all.find((x) => x.id === editId);
        if (!r) { toast('영수증을 찾을 수 없습니다', 'danger'); nav('/m', { replace: true }); return; }
        if (r.review.status === 'confirmed') { toast('검증이 끝난 영수증은 수정할 수 없습니다', 'danger'); nav(`/m/receipts/${r.id}`, { replace: true }); return; }
        const { isOverseas, currency, receiptType, merchantName, merchantNameKo, businessNumber, transactionDate, transactionTime, approvalNumber, totalAmount, taxableSupplyAmount, exemptAmount, vatAmount, foreignTax, address, items } = r;
        setF({ isOverseas, currency, receiptType, merchantName, merchantNameKo, businessNumber, transactionDate, transactionTime, approvalNumber, totalAmount, taxableSupplyAmount, exemptAmount, vatAmount, foreignTax, address, items });
        setImg({ imageFile: r.imageFile, imageHash: r.imageHash, duplicateOf: null });
        setPreview(r.imageFile ? imageUrl(r.imageFile) : null);
        setAttendees(r.attendees.length ? r.attendees : attendees);
        setPurpose({ accountCode: r.accountCode, subCode: r.subCode });
        setProject(r.projectCode);
        setVehicle(r.vehicle ?? '');
        setPhase('ready');
      }).catch((e) => { setFailMsg((e as Error).message); setPhase('failed'); });
      return;
    }
    const pre = takePrefill();
    const file = pre ? null : takeFile();
    if (!pre && !file) { nav('/m', { replace: true }); return; }
    if (pre) bulkId.current = pre.bulkId;
    (async () => {
      try {
        let res: Awaited<ReturnType<typeof api.extract>>;
        if (pre) { // 일괄 업로드에서 이미 읽은 값
          setPreview(imageUrl(pre.imageFile));
          res = { imageFile: pre.imageFile, imageHash: pre.imageHash, duplicateOf: null, fields: { ...EMPTY_AI, ...pre.fields } as unknown as typeof res.fields };
        } else {
          const dataUrl = await toCompressedDataUrl(file!);
          setPreview(dataUrl);
          res = await api.extract(dataUrl);
        }
        setImg(res);
        setAi(res.fields);
        const base = { ...EMPTY, ...res.fields, exemptAmount: res.fields.exemptAmount ?? (res.fields.isOverseas ? null : 0) };
        // 봉투값·면세 상품 자동 분리 (영수증에 따로 표시가 없어도 품목으로 판단)
        const items = res.fields.items ?? [];
        const sumOf = (k: string) => items.filter((i) => i.kind === k).reduce((s, i) => s + (i.amount ?? 0), 0);
        const itemsTotal = items.length && items.every((i) => i.amount != null) ? items.reduce((s, i) => s + i.amount!, 0) : null;
        const sp = base.isOverseas ? null : splitTax({ total: base.totalAmount, printedVat: base.vatAmount, printedExempt: res.fields.exemptAmount, bag: sumOf('bag'), exemptItems: sumOf('exempt'), itemsTotal, hasUnknown: (sumOf('bag') > 0 || sumOf('exempt') > 0) && items.some((i) => i.kind === 'unknown') });
        let read: ReceiptFields = base;
        if (sp && 'supply' in sp) {
          read = { ...base, taxableSupplyAmount: sp.supply, vatAmount: sp.vat, exemptAmount: sp.exempt + sp.bag };
          setAuto({ keys: [], notes: sp.notes, warn: null });
        } else if (sp) {
          setAuto({ keys: [], notes: [], warn: sp.skipped }); // 자동 분리를 멈췄으면 역산하지 않고 인식값 그대로
        } else {
          const d = deriveTax(base);
          if (d) read = { ...base, ...d };
        }
        setExpect(Object.fromEntries(CHECK.map((k) => [k, read[k]])));
        setPrinted(Object.fromEntries(CHECK.map((k) => [k, base[k]])));
        setF({ ...read, ...Object.fromEntries(CHECK.map((k) => [k, null])) });
        if (res.fields.suggestedAccountCode && res.fields.suggestedSubCode) setPurpose({ accountCode: res.fields.suggestedAccountCode, subCode: res.fields.suggestedSubCode });
        setPhase('ready');
      } catch (e) {
        setFailMsg((e as Error).message);
        setPhase('failed');
      }
    })();
  }, [nav, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends Key>(k: K, v: ReceiptFields[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setDerived((d) => d.filter((x) => x !== k));
    setAuto((a) => ({ ...a, keys: a.keys.filter((x) => x !== k) }));
    setConfirmed(false);
  };

  const gap = f.isOverseas ? 0 : sumGap(f);
  const bizBad = !f.isOverseas && !!f.businessNumber && !isValidBizNo(f.businessNumber);
  const expense = expenseOf(f);
  const unsure = new Set(ai?.uncertainFields ?? []);
  // [막는 조건, 안내, 이동할 칸 id] — 제출을 누르면 첫 번째 막힌 칸으로 이동한다
  const checks: [unknown, string, string][] = [
    [f.isOverseas, '해외 영수증은 등록 대상이 아닙니다', 'f-top'],
    [!img, '영수증 사진 업로드가 끝나지 않았습니다', 'f-top'],
    [!f.merchantName?.trim(), '거래처를 입력해 주세요', 'f-merchantName'],
    [!f.isOverseas && !f.businessNumber, '사업자등록번호를 입력해 주세요', 'f-businessNumber'],
    [bizBad, '사업자등록번호가 올바르지 않습니다. 원본과 대조해 주세요', 'f-businessNumber'],
    [f.receiptType.includes('신용카드') && !f.approvalNumber, '승인번호를 입력해 주세요 (카드전표 하단)', 'f-approvalNumber'],
    [!f.transactionDate, '결제일자를 입력해 주세요', 'f-transactionDate'],
    [f.totalAmount == null, '결제금액을 입력해 주세요', 'f-totalAmount'],
    [!f.isOverseas && f.taxableSupplyAmount == null, '과세 공급가액을 입력해 주세요 (없으면 0)', 'f-taxableSupplyAmount'],
    [!f.isOverseas && f.vatAmount == null, '부가세를 입력해 주세요 (없으면 0)', 'f-vatAmount'],
    [gap != null && gap !== 0, `금액 합계가 ${won(Math.abs(gap ?? 0), true)} 맞지 않습니다`, 'f-taxableSupplyAmount'],
    [!purpose.subCode, '사용목적을 선택해 주세요', 'f-purpose'],
    [!project, '프로젝트를 선택해 주세요', 'f-project'],
    [!confirmed, '영수증 원본과 입력 내용을 확인해 주세요', 'f-confirm'],
  ];
  const blocked = checks.filter(([bad]) => bad);
  const blockers = blocked.map(([, msg]) => msg);
  const goToBlocker = () => {
    const [, msg, id] = blocked[0];
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector<HTMLElement>('input:not([type=hidden]), select')?.focus({ preventScroll: true });
    toast(msg, 'danger');
  };

  // AI 인식과 다른 칸: 사용자가 값을 넣었고, AI도 읽었고, 둘이 다를 때만
  const norm = (k: Key, v: unknown) => (v == null || String(v).trim() === '' ? null
    : k === 'merchantName' ? String(v).replace(/\s/g, '')
    : k === 'businessNumber' ? String(v).replace(/\D/g, '')
    : k === 'approvalNumber' ? String(v).replace(/[\s-]/g, '').toUpperCase() : v);
  // 면세금액은 비워 두면 0으로 계산되므로, 금액을 입력하기 시작했으면 빈칸도 0으로 보고 비교한다
  const userVal = (k: Key) => (k === 'exemptAmount' && f.exemptAmount == null && f.totalAmount != null ? 0 : norm(k, f[k]));
  const differs = (k: Key) => !editId && expect[k] != null && userVal(k) != null && userVal(k) !== norm(k, expect[k]);
  const diffKeys = CHECK.filter(differs);
  const diffMsg = (k: Key) => (differs(k) ? 'AI 인식과 다릅니다. 한번 더 확인해 주세요.' : undefined);

  // 후보 2개: AI 인식값 + 가장 흔한 실수값(분리 전 인쇄값, 전체금액÷11 부가세, 면세 0원, 한 자리 다른 값). 순서는 칸마다 섞는다
  const altOf = (k: Key): unknown => {
    const e = expect[k];
    if (e == null) return null;
    const p = printed[k];
    if (p != null && p !== e) return p;
    if (k === 'vatAmount' && expect.totalAmount != null && Math.round(expect.totalAmount / 11) !== e) return Math.round(expect.totalAmount / 11);
    if (k === 'exemptAmount') return (e as number) > 0 ? 0 : null;
    if (k === 'transactionDate') { const d = new Date(`${e}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
    if (k === 'merchantName') { const w = String(e).trim().split(/\s+/); return w.length > 1 ? w.slice(0, -1).join(' ') : null; }
    const str = String(e);
    const i = str.search(/\d/) + 1; // 두 번째 숫자 자리를 하나 바꾼다
    if (i <= 0 || i >= str.length || !/\d/.test(str[i])) return null;
    const near = str.slice(0, i) + ((Number(str[i]) + 1) % 10) + str.slice(i + 1);
    return typeof e === 'number' ? Number(near) : near;
  };
  const show = (k: Key, v: unknown) => (v == null ? '' : ['taxableSupplyAmount', 'exemptAmount', 'vatAmount', 'totalAmount'].includes(k) ? won(v as number, true) : k === 'businessNumber' ? formatBizNo(String(v)) : String(v));
  const cands = (k: Key) => {
    if (editId || expect[k] == null) return null;
    if (norm(k, f[k]) === norm(k, expect[k])) return null; // 맞는 값을 고르면(또는 입력하면) 후보를 치운다
    const alt = altOf(k);
    const list = [expect[k], ...(alt != null && alt !== expect[k] ? [alt] : [])];
    if (k.length % 2) list.reverse();
    return (
      <div className="chips cands" role="group" aria-label={`${LABEL[k]} 후보`}>
        {list.map((v) => (
          <button key={String(v)} type="button" className={`chip ${norm(k, f[k]) === norm(k, v) ? 'on' : ''}`}
            onClick={() => (v === expect[k] ? set(k, v as never) : setPick({ k, v }))}>{show(k, v)}</button>
        ))}
        <span className="muted small">또는 아래에 직접 입력</span>
      </div>
    );
  };

  const tag = (k: Key) => (auto.keys.includes(k) ? <span className="badge badge-info">자동 보정</span>
    : derived.includes(k) ? <span className="badge badge-neutral">계산값</span>
    : unsure.has(k) ? <span className="badge badge-warning">확인 필요</span> : null);

  const submit = async (checked = false) => {
    if (blocked.length) { goToBlocker(); return; }
    if (!img) return;
    if (diffKeys.length && !checked) { setAskDiff(true); return; }
    setAskDiff(false);
    setSaving(true);
    if (editId) {
      try {
        await api.patchReceipt(editId, {
          merchantName: f.merchantName, transactionDate: f.transactionDate, transactionTime: f.transactionTime, approvalNumber: f.approvalNumber,
          businessNumber: f.businessNumber ? normalizeBizNo(f.businessNumber) : null, totalAmount: f.totalAmount, taxableSupplyAmount: f.taxableSupplyAmount,
          exemptAmount: f.exemptAmount, vatAmount: f.vatAmount, attendees, accountCode: purpose.accountCode, subCode: purpose.subCode, projectCode: project, vehicle: carUse ? vehicle || null : null,
        });
        toast('수정했습니다');
        nav(`/m/receipts/${editId}`, { replace: true });
      } catch (e) { toast((e as Error).message, 'danger'); setSaving(false); }
      return;
    }
    try {
      const edited = diffKeys; // AI 인식과 다르게 입력한(확인 팝업을 거친) 칸
      await api.createReceipt({
        ...f, businessNumber: f.businessNumber ? normalizeBizNo(f.businessNumber) : null,
        employeeId: user.id, employeeName: user.name, dept: user.dept, imageFile: img.imageFile, imageHash: img.imageHash,
        expenseAmount: expense, region: f.isOverseas ? null : extractRegion(f.address), attendees,
        accountCode: purpose.accountCode, subCode: purpose.subCode, projectCode: project, vehicle: carUse ? vehicle || null : null, ai, editedFields: edited, autoFixes: auto.notes,
      });
      try { rememberRecent(purpose, project, attendees); } catch { /* 최근값 저장 실패는 제출과 무관 */ }
      toast('영수증을 제출했습니다');
      nav(bulkId.current ? '/m/bulk' : '/m');
    } catch (e) {
      toast((e as Error).message, 'danger');
      setSaving(false);
    }
  };

  const acc = accounts.find((a) => a.code === purpose.accountCode);
  const selSubName = acc?.subs.find((s) => s.code === purpose.subCode)?.name ?? '';
  const carUse = /유류|주유|주차|통행|차량/.test(selSubName);
  const subName = (code: string, sub: string) => {
    const a = accounts.find((x) => x.code === code);
    return a ? `${a.name} / ${a.subs.find((s) => s.code === sub)?.name ?? ''}` : '';
  };
  const internal = attendees.filter((a) => a.type === 'employee').length;

  return (
    <div className="m with-confirm">
      <header className="m-top" id="f-top">
        <button className="icon-btn" onClick={() => nav(editId ? `/m/receipts/${editId}` : '/m')} aria-label="뒤로"><Icon name="back" /></button>
        <h1 className="m-title">{editId ? '영수증 수정' : '영수증 확인'}</h1>
        {editId ? <span /> : <button className="link" onClick={() => nav(bulkId.current ? '/m/bulk' : '/m')}>{bulkId.current ? '목록으로' : '다시 촬영'}</button>}
      </header>

      <section className="panel">
        <div className="m-head">
          {preview ? <img className="thumb" src={img?.imageFile ? imageUrl(img.imageFile) : preview} alt="영수증 원본" width={120} height={100} onClick={() => setZoom(true)} />
            : <div className="thumb skeleton" style={{ width: 120, height: 100 }} />}
          <div className="grow">
            {phase === 'reading' && <p className="muted">영수증 내용을 읽고 있습니다.</p>}
            {phase === 'failed' && <p className="field-error">{failMsg}</p>}
            {phase !== 'reading' && <>
              <div className="m-merchant">{f.merchantName || '원본을 보고 아래 칸을 입력해 주세요'}</div>
              <div className="metric">{won(f.totalAmount)}<span className="unit">{f.isOverseas ? ` ${f.currency}` : '원'}</span></div>
            </>}
          </div>
        </div>
        {img?.duplicateOf && <p className="notice warning">같은 사진으로 등록된 영수증이 있습니다.</p>}
        {f.isOverseas && <p className="notice warning" role="alert">해외 영수증은 등록 대상이 아닙니다. 국내 영수증만 등록해 주세요.</p>}

        <div className={`form ${phase === 'reading' ? 'loading' : ''}`}>
          <Field id="f-merchantName" label="거래처" tag={tag('merchantName')} error={diffMsg('merchantName')}>
            {cands('merchantName')}
            <input className={`input ${differs('merchantName') ? 'error' : ''}`} placeholder="영수증의 상호를 입력" value={f.merchantName ?? ''} onChange={(e) => set('merchantName', e.target.value || null)} />
          </Field>
          <Field id="f-transactionDate" label="결제일자" tag={tag('transactionDate')} error={diffMsg('transactionDate')}>
            {cands('transactionDate')}
            <input className={`input ${differs('transactionDate') ? 'error' : ''}`} type="date" value={f.transactionDate ?? ''} onChange={(e) => set('transactionDate', e.target.value || null)} />
          </Field>
          {!f.isOverseas && (
            <Field id="f-businessNumber" label="사업자등록번호" tag={tag('businessNumber')} error={bizBad ? '검증번호가 맞지 않습니다. 원본과 대조해 주세요.' : diffMsg('businessNumber')}>
              {cands('businessNumber')}
              <input className={`input num ${bizBad || differs('businessNumber') ? 'error' : ''}`} placeholder="000-00-00000" inputMode="numeric" value={f.businessNumber ? formatBizNo(f.businessNumber) : ''} onChange={(e) => set('businessNumber', normalizeBizNo(e.target.value).slice(0, 10) || null)} />
            </Field>
          )}
          <Field id="f-approvalNumber" label="승인번호" tag={tag('approvalNumber')} error={diffMsg('approvalNumber')}>
            {cands('approvalNumber')}
            <input className={`input num ${differs('approvalNumber') ? 'error' : ''}`} inputMode="numeric" value={f.approvalNumber ?? ''} onChange={(e) => set('approvalNumber', e.target.value.trim() || null)} />
          </Field>
        </div>
      </section>

      <section className="panel">
        <h2>금액</h2>
        {f.isOverseas ? (
          <div className="form">
            <Field label="통화">
              <input className="input" value={f.currency} onChange={(e) => set('currency', e.target.value.toUpperCase().slice(0, 3))} />
            </Field>
            <Field id="f-totalAmount" label="결제금액" tag={tag('totalAmount')}><AmountInput value={f.totalAmount} onChange={(v) => set('totalAmount', v)} decimal /></Field>
            {f.items.some((i) => i.nameKo) && (
              <ul className="items">{f.items.map((i, n) => <li key={n}><span>{i.nameKo ?? i.name}</span><span className="muted small">{i.name}</span><span className="num">{won(i.amount)}</span></li>)}</ul>
            )}
            <div className="expense"><span>비용처리금액</span><strong className="num">{won(expense)} {f.currency}</strong></div>
            <p className="muted small">해외 영수증은 부가세 없이 전액 비용처리합니다.</p>
          </div>
        ) : (
          <div className="form">
            {auto.notes.length > 0 && (
              <div className="notice info" role="status">
                <strong>AI가 봉투값·면세 상품을 찾았습니다. 부가세 계산에서 빼고 입력해 주세요</strong>
                <ul className="tight">{auto.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                <div className="chips">{f.items.filter((i) => i.kind === 'bag' || i.kind === 'exempt').map((i, n) => <span key={n} className="chip on small">{i.kind === 'bag' ? '봉투' : '면세'} · {i.name} {won(i.amount, true)}</span>)}</div>
              </div>
            )}
            {auto.warn && <p className="notice warning">{auto.warn}</p>}
            <Field id="f-taxableSupplyAmount" label="과세 공급가액" tag={tag('taxableSupplyAmount')} error={diffMsg('taxableSupplyAmount')}>{cands('taxableSupplyAmount')}<AmountInput value={f.taxableSupplyAmount} onChange={(v) => set('taxableSupplyAmount', v)} invalid={!!gap || differs('taxableSupplyAmount')} /></Field>
            <Field label={auto.notes.some((n) => n.startsWith('봉투')) ? '면세금액 (봉투값 포함)' : '면세금액'} tag={tag('exemptAmount')} error={diffMsg('exemptAmount')}>{cands('exemptAmount')}<AmountInput value={f.exemptAmount} onChange={(v) => set('exemptAmount', v)} invalid={!!gap || differs('exemptAmount')} /></Field>
            <Field id="f-vatAmount" label="부가세" tag={tag('vatAmount')} error={diffMsg('vatAmount')}>{cands('vatAmount')}<AmountInput value={f.vatAmount} onChange={(v) => set('vatAmount', v)} invalid={!!gap || differs('vatAmount')} /></Field>
            <Field id="f-totalAmount" label="결제금액" tag={tag('totalAmount')} error={diffMsg('totalAmount')}>{cands('totalAmount')}<AmountInput value={f.totalAmount} onChange={(v) => set('totalAmount', v)} invalid={!!gap || differs('totalAmount')} /></Field>
            {!!gap && (
              <p className="field-error" role="alert">
                금액 합계가 {won(Math.abs(gap), true)} 맞지 않습니다. 공급가액·면세·부가세의 합은 {won((f.taxableSupplyAmount ?? 0) + (f.exemptAmount ?? 0) + (f.vatAmount ?? 0), true)}입니다.
              </p>
            )}
            <div className="expense"><span>비용처리금액</span><strong className="num">{won(expense, true)}</strong></div>
            <p className="muted small">결제금액 {won(f.totalAmount, true)} − 부가세 {won(f.vatAmount ?? 0, true)}</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="row between">
          <h2>동반인원</h2>
          <button className="btn btn-secondary" onClick={() => setSheet(true)}><Icon name="plus" size={16} />추가</button>
        </div>
        <p className="strong">총 {attendees.length}명 <span className="muted">사내 {internal}명 · 외부 {attendees.length - internal}명</span></p>
        <div className="chips">
          {attendees.map((a) => (
            <span key={attendeeKey(a)} className="chip on">
              {a.name}{a.type === 'employee' && a.self ? '(본인)' : a.type === 'external' ? `(${a.org})` : ''}
              {!(a.type === 'employee' && a.self) && <button aria-label="빼기" onClick={() => setAttendees((p) => p.filter((x) => attendeeKey(x) !== attendeeKey(a)))}><Icon name="close" size={14} /></button>}
            </span>
          ))}
        </div>
        {recent.attendees.some((r) => !attendees.some((a) => attendeeKey(a) === attendeeKey(r))) && <>
          <p className="muted small">최근 함께한 인원</p>
          <div className="chips">
            {recent.attendees.filter((r) => !attendees.some((a) => attendeeKey(a) === attendeeKey(r))).map((r) => (
              <button key={attendeeKey(r)} className="chip" onClick={() => setAttendees((p) => [...p, r])}><Icon name="plus" size={14} />{r.name}</button>
            ))}
          </div>
        </>}
      </section>

      <section className="panel">
        <h2 id="f-purpose">사용목적</h2>
        {(() => {
          const sug = ai?.suggestedSubCode ? [{ accountCode: ai.suggestedAccountCode!, subCode: ai.suggestedSubCode }] : [];
          const opts = [...sug, ...recent.purposes].filter((p, i, a) => a.findIndex((x) => x.subCode === p.subCode) === i && subName(p.accountCode, p.subCode)).slice(0, 3);
          return opts.length > 0 && (
            <div className="chips">
              {opts.map((p) => <button key={p.subCode} className={`chip ${purpose.subCode === p.subCode ? 'on' : ''}`} onClick={() => setPurpose(p)}>{subName(p.accountCode, p.subCode)}</button>)}
            </div>
          );
        })()}
        <div className="two">
          <select className="input" value={purpose.accountCode} onChange={(e) => setPurpose({ accountCode: e.target.value, subCode: '' })} aria-label="계정과목">
            <option value="">계정과목</option>
            {accounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
          </select>
          <select className="input" value={purpose.subCode} onChange={(e) => setPurpose((p) => ({ ...p, subCode: e.target.value }))} aria-label="세부계정" disabled={!acc}>
            <option value="">세부계정</option>
            {acc?.subs.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </div>

        <h2 className="mt" id="f-project">프로젝트</h2>
        {recent.projects.length > 0 && (
          <div className="chips">
            {recent.projects.map((c) => <button key={c} className={`chip ${project === c ? 'on' : ''}`} onClick={() => setProject(c)}>{projects.find((p) => p.code === c)?.name ?? c}</button>)}
          </div>
        )}
        <ProjectPicker value={project} known={projects} onChange={(p) => { setProject(p.code); setProjects((all) => (all.some((x) => x.code === p.code) ? all : [...all, { code: p.code, name: p.name }])); }} />
        {carUse && (
          <>
            <h2 className="mt">차량</h2>
            <select className="input" value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="차량">
              <option value="">차량 선택 (회사 차량이 아니면 비워 두세요)</option>
              {cars.map((v) => <option key={v.plate} value={v.plate}>{v.plate} · {v.model} ({v.type})</option>)}
            </select>
          </>
        )}
      </section>

      <div className="m-bottom sticky">
        {/* 확인 체크는 제출 버튼 바로 위에: 화면 중간에 있으면 놓쳐서 '수정이 안 된다'고 느낀다 */}
        <label className="confirm" id="f-confirm">
          <input type="checkbox" checked={confirmed} disabled={phase === 'reading'} onChange={(e) => setConfirmed(e.target.checked)} />
          영수증 원본과 입력 내용을 확인했습니다.
        </label>
        {blockers.filter((b) => !b.startsWith('영수증 원본과')).length > 0 && phase !== 'reading' && <p className="muted small center">{blockers.find((b) => !b.startsWith('영수증 원본과'))}</p>}
        <button className="btn btn-primary full" disabled={saving || phase === 'reading'} onClick={() => submit()}>{saving ? '저장하는 중' : editId ? '수정 저장' : '제출하기'}</button>
      </div>

      {pick && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="pick-title">
          <div className="dialog">
            <h2 id="pick-title">다시 한번 확인하세요</h2>
            <p><strong>{LABEL[pick.k]}</strong> {show(pick.k, pick.v)} 은(는) AI가 읽은 값과 다릅니다.</p>
            <p className="muted">영수증 원본을 다시 보고 맞는 값을 골라 주세요.</p>
            <div className="row end">
              <button className="btn btn-secondary" onClick={() => setPick(null)} autoFocus>다시 보기</button>
              <button className="btn btn-primary" onClick={() => { set(pick.k, pick.v as never); setPick(null); }}>이 값이 맞습니다</button>
            </div>
          </div>
        </div>
      )}
      {askDiff && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="diff-title">
          <div className="dialog">
            <h2 id="diff-title">AI 인식과 다른 항목이 있습니다</h2>
            <p><strong>{diffKeys.map((k) => LABEL[k]).join(', ')}</strong> 값이 AI가 읽은 내용과 다릅니다.</p>
            <p className="muted">영수증 원본과 다시 비교해 확인하셨나요?</p>
            <div className="row end">
              <button className="btn btn-secondary" onClick={() => setAskDiff(false)} autoFocus>다시 확인</button>
              <button className="btn btn-primary" onClick={() => submit(true)}>확인했습니다, 제출</button>
            </div>
          </div>
        </div>
      )}
      {sheet && <AttendeeSheet value={attendees} onClose={(next) => { setAttendees(next); setSheet(false); }} />}
      {zoom && preview && (
        <div className="backdrop" onClick={() => setZoom(false)}>
          <img src={img?.imageFile ? imageUrl(img.imageFile) : preview} alt="영수증 원본" className="zoomed" />
        </div>
      )}
    </div>
  );
}

const CHECK: Key[] = ['merchantName', 'transactionDate', 'businessNumber', 'approvalNumber', 'taxableSupplyAmount', 'exemptAmount', 'vatAmount', 'totalAmount'];
const LABEL: Partial<Record<Key, string>> = { merchantName: '거래처', transactionDate: '결제일자', businessNumber: '사업자등록번호', approvalNumber: '승인번호', taxableSupplyAmount: '과세 공급가액', exemptAmount: '면세금액', vatAmount: '부가세', totalAmount: '결제금액' };

function Field({ id, label, tag, error, children }: { id?: string; label: string; tag?: React.ReactNode; error?: string; children: React.ReactNode }) {
  return (
    <div className="field" id={id}>
      <div className="field-label"><span>{label}</span>{tag}</div>
      {children}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
