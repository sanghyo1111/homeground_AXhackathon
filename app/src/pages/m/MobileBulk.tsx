import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, imageUrl } from '../../lib/api';
import { mergePayments, registeredAs, type BulkCandidate, type BulkItem } from '../../lib/bulk';
import { getUser } from '../../lib/session';
import { startPrefilled } from '../../lib/flow';
import { won } from '../../lib/money';
import type { Receipt } from '../../lib/types';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/Toast';

export const BULK_KEY = 'bulk-items:'; // + 사번. 등록하러 갔다 돌아와도 목록이 남게(사람마다 따로, 로그아웃하면 지움)
const CONCURRENCY = 3;

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `요청 실패 (${r.status})`);
  return j as T;
}
const toBase64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
const dot = (d: string | null) => (d ?? '날짜 미확인').replaceAll('-', '.');

/** 월말에 영수증을 한꺼번에: 사진·PDF·PPTX 여러 파일 → 낱장 분리 → 판독 → 한 건씩 확인해 제출 */
export function MobileBulk() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const KEY = BULK_KEY + getUser().id;
  // 원본 후보를 그대로 두고 화면에 보일 때마다 다시 합산한다(다시 올려도 두 번 더하지 않게)
  const [raw, setRaw] = useState<BulkCandidate[]>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); } catch { return []; } });
  const items = useMemo(() => mergePayments(raw), [raw]);
  const [mine, setMine] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => { api.receipts().then(setMine).catch(() => toast('내 영수증 목록을 불러오지 못했습니다', 'danger')); }, []);
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(raw)); }, [KEY, raw]);

  async function load(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    const errs: string[] = [];
    const units: { id: string; source: string }[] = [];
    try {
      for (const [i, f] of list.entries()) {
        setBusy(`파일 나누는 중 ${i + 1}/${list.length}`);
        try {
          const r = await post<{ units: { id: string }[] }>('/api/bulk/files', { name: f.name, data: await toBase64(f) });
          units.push(...r.units.map((u) => ({ id: u.id, source: f.name })));
        } catch (e) { errs.push(`${f.name}: ${(e as Error).message}`); }
      }
      const found: BulkCandidate[] = [];
      let done = 0;
      const queue = [...units];
      await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        for (let u = queue.shift(); u; u = queue.shift()) {
          try {
            const r = await post<{ receipts: Omit<BulkCandidate, 'id' | 'source'>[] }>('/api/bulk/scan', { unitId: u.id });
            r.receipts.forEach((x, n) => found.push({ ...x, id: `${u!.id}#${n}`, source: u!.source }));
          } catch (e) { errs.push(`${u.source}: ${(e as Error).message}`); }
          setBusy(`영수증 읽는 중 ${++done}/${units.length}`);
        }
      }));
      // 파일 순서대로, 이미 목록에 있던 것과 합쳐 같은 결제를 정리
      const order = new Map(units.map((u, i) => [u.id, i]));
      found.sort((a, b) => (order.get(a.id.split('#')[0])! - order.get(b.id.split('#')[0])!) || a.id.localeCompare(b.id));
      const next = [...raw, ...found.filter((x) => !raw.some((y) => y.id === x.id))];
      setRaw(next);
      toast(`영수증 ${mergePayments(next).length - items.length}건을 새로 찾았습니다`);
    } finally {
      setFailed(errs);
      setBusy('');
    }
  }

  const open = (it: BulkItem) => { startPrefilled({ imageFile: it.imageFile, imageHash: it.imageHash, fields: it.fields, bulkId: it.id }); nav('/m/register'); };
  const regOf = (it: BulkItem) => registeredAs(it.fields, mine);
  const left = items.filter((it) => !regOf(it)).length;

  return (
    <div className="m">
      <header className="m-top">
        <button className="icon-btn" onClick={() => nav('/m')} aria-label="뒤로"><Icon name="back" /></button>
        <h1 className="m-title">여러 장 한번에 올리기</h1>
        {items.length ? <button className="link" onClick={() => { setRaw([]); setFailed([]); }}>목록 비우기</button> : <span />}
      </header>

      <section className="panel">
        <p className="muted small">사진·PDF·PPT 파일을 여러 개 고르면 영수증을 한 장씩 나눠 읽습니다. 한 번 결제(같은 승인번호)인데 영수증이 여러 장이면 거래처가 같으면 합쳐서 한 건, 다르면 따로 나눕니다.</p>
        <button className="btn btn-primary full mt" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={18} />{busy || '파일 고르기'}
        </button>
        <input ref={fileRef} type="file" accept="image/*,.pdf,.pptx" multiple hidden onChange={(e) => { load(e.target.files); e.target.value = ''; }} />
        {failed.length > 0 && <div className="notice warning mt">{failed.map((x) => <div key={x}>{x}</div>)}</div>}
      </section>

      {items.length > 0 && (
        <section className="panel">
          <div className="row between"><h2>찾은 영수증</h2><span className="muted small">{items.length}건 · 남은 등록 {left}건</span></div>
          <ul className="m-list">
            {items.map((it) => {
              const reg = regOf(it);
              return (
                <li key={it.id} className="tap" role="button" tabIndex={0} onClick={() => (reg ? nav(`/m/receipts/${reg.id}`) : open(it))} onKeyDown={(e) => e.key === 'Enter' && (reg ? nav(`/m/receipts/${reg.id}`) : open(it))}>
                  <img className="thumb" src={imageUrl(it.imageFile)} alt="" width={48} height={48} loading="lazy" />
                  <div className="grow">
                    <div className="strong">{it.fields.merchantName ?? '거래처 미확인'}</div>
                    <div className="muted small">{dot(it.fields.transactionDate)} · {it.source}{it.position && it.position !== '전체' ? ` · ${it.position}` : ''}</div>
                    <div className="row gap wrap">
                      {it.merged > 1 && <span className="badge badge-info">같은 결제 {it.merged}장 합산</span>}
                      {it.copies > 0 && <span className="badge badge-neutral">사본 {it.copies}장 제외</span>}
                      {it.fields.uncertainFields.length > 0 && <span className="badge badge-warning">흐린 칸 있음</span>}
                    </div>
                  </div>
                  <div className="r">
                    <div className="num strong">{it.fields.totalAmount != null ? `${won(it.fields.totalAmount)}원` : '금액 미확인'}</div>
                    <span className={`badge ${reg ? 'badge-success' : 'badge-warning'}`}>{reg ? '등록됨' : '확인 필요'}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
