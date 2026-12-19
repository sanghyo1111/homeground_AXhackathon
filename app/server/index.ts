// 영수증 API 서버: 저장(JSON 파일), Claude 추출, ERP 목업, 로그인(APP_PASSWORD 설정 시)
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { join, dirname, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractReceipt } from './claude.ts';
import { login, logout, sessionOf, setDirectory } from './auth.ts';
import { scanImage, SCAN_VERSION, LOCAL } from './scan.ts';
import { vatGap } from '../src/lib/money.ts';
import { erpEnabled, orgPeople, cachedOrg, keepOrgFresh, searchProjects, expenseAccounts, vehicles } from './erp.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR || join(ROOT, 'data'); // 시연 녹화용으로 따로 둘 수 있게
const UPLOADS = join(DATA, 'uploads');
mkdirSync(UPLOADS, { recursive: true });
const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY = 15 * 1024 * 1024;

const seed = (name: string) => JSON.parse(readFileSync(join(ROOT, 'seed', name), 'utf8'));
const store = (name: string, fallback: unknown) => {
  const file = join(DATA, name);
  return {
    read: () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : structuredClone(fallback)),
    // 임시 파일에 쓴 뒤 교체: 쓰다가 죽어도 기존 파일이 깨지지 않는다
    write: (v: unknown) => { writeFileSync(`${file}.tmp`, JSON.stringify(v, null, 2)); renameSync(`${file}.tmp`, file); },
  };
};
const receipts = store('receipts.json', []);
const vouchers = store('erp-vouchers.json', seed('erp-vouchers.json'));
const accounts = store('accounts.json', seed('accounts.json'));
// 사원 명부: server/data/employees.json(로컬 전용, 커밋 안 함)이 있으면 그것을, 없으면 가상 명부를 쓴다
const employees = store('employees.json', seed('employees.json'));
// 사원 명부 = 앱 계정(employees.json) + 주최측 ERP 조직도. 같은 이름이면 앱 계정 우선
setDirectory(() => { const own = employees.read(); return [...own, ...cachedOrg().filter((o) => !own.some((e: any) => e.name === o.name))]; });
keepOrgFresh();
const projects = store('projects.json', seed('projects.json'));
// 주최측 ERP 계정과목을 기준정보로: 데이터 폴더에 accounts.json 이 아직 없을 때만(재무팀 수정본을 덮지 않는다)
if (erpEnabled() && !existsSync(join(DATA, 'accounts.json'))) expenseAccounts().then((a) => accounts.write(a)).catch((e) => console.error('ERP 계정과목 동기화 실패', e.message));
/** ERP 프로젝트 번호면 기준정보에 넣어 둔다(목록·표시용 이름). 이미 있거나 ERP에 없으면 그대로 */
async function ensureProject(code: unknown) {
  if (typeof code !== 'string' || !code || !erpEnabled() || projects.read().some((p: any) => p.code === code)) return;
  const hit = (await searchProjects(code).catch(() => [])).find((p) => p.code === code);
  if (hit) projects.write([...projects.read(), { code: hit.code, name: hit.name }]);
}
const auditFiles = store('audit-files.json', {});   // 파일 해시 → 이미지 단위 목록
const auditScans = store('audit-scans.json', {});   // 모델+이미지 해시 → 판독 결과
const auditSession = store('audit-session.json', null); // 전표 검증 화면에 올린 전표·영수증 파일
const owners = store('upload-owners.json', {});
// 같은 파일을 여러 사원이 올릴 수 있으므로 이미지마다 올린 사람 목록을 둔다(예전 기록은 문자열 하나)
const ownersOf = (file: string): string[] => [(owners.read() as any)[file] ?? []].flat();
const ownsImage = (file: string, id: string) => ownersOf(file).includes(id);
const addOwner = (files: string[], id: string) => owners.write({ ...owners.read(), ...Object.fromEntries(files.map((f) => [f, [...new Set([...ownersOf(f), id])]])) });
const auditReviews = store('audit-reviews.json', {}); // 전표 거래 id → 재무팀 검증 결과
const closedMonths = store('closed-months.json', []); // 마감한 달(YYYY-MM): 사원 등록·수정·삭제 막음
const closingDone = store('closing-done.json', {}); // 재무팀이 예외·증빙 미연결 전표를 바로 검증 완료로 넘긴 것 {전표번호: {by, at, memo}}
const editLog = store('edit-log.json', []); // 재무팀 수정 기록(추가만, 고치거나 지우는 API 없음)
const monthClosed = (d: unknown) => typeof d === 'string' && (closedMonths.read() as string[]).includes(d.slice(0, 7));
const CLOSED_MSG = (d: string) => `${d.slice(0, 7).replace('-', '년 ')}월은 마감되어 등록·수정·삭제할 수 없습니다. 재무팀에 문의해 주세요`;
/** 재무팀 수정 기록: 누가·언제·무엇을, 바뀐 칸의 원래 값과 새 값 */
function logEdit(me: { id: string; name: string }, target: string, action: string, before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
  if (!keys.length) return;
  const pick = (o: Record<string, unknown>) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
  editLog.write([...(editLog.read() as unknown[]), { at: new Date().toISOString(), by: me.name, byId: me.id, target, action, before: pick(before), after: pick(after) }]);
}
const MAX_FILE = 60 * 1024 * 1024;
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const run = promisify(execFile);
let localQueue: Promise<unknown> = Promise.resolve(); // 사내 LLM 은 한 번에 1건만
const FIELD_OF: Record<string, string> = { merchant: 'merchantName', bizNo: 'businessNumber', date: 'transactionDate', time: 'transactionTime', approvalNo: 'approvalNumber', total: 'totalAmount', taxableSupply: 'taxableSupplyAmount', vat: 'vatAmount', exempt: 'exemptAmount' };
async function localExtract(base64: string) {
  const job = () => scanImage(base64, '');
  const { receipts: [r] } = await (localQueue = localQueue.catch(() => {}).then(job)) as { receipts: any[] };
  if (!r) throw Object.assign(new Error('영수증을 찾지 못했습니다. 다시 찍어 주세요'), { status: 422 });
  return toFields(r);
}
/** 원본 판독 결과 한 장 → 등록 화면 입력값 형식 */
function toFields(r: any) {
  return {
    isOverseas: false, currency: 'KRW', receiptType: '신용카드매출전표', merchantName: r.merchant, merchantNameKo: null, businessNumber: r.bizNo,
    transactionDate: r.date, transactionTime: r.time, approvalNumber: r.approvalNo, totalAmount: r.total, taxableSupplyAmount: r.taxableSupply,
    exemptAmount: r.exempt ?? 0, vatAmount: r.vat, foreignTax: null, address: null, items: [],
    suggestedAccountCode: null, suggestedSubCode: null, uncertainFields: (r.unreadable ?? []).map((k: string) => FIELD_OF[k] ?? k),
  };
}
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

// 달력에 있는 날짜·시각인지까지 본다 (2026-02-31, 25:70 거절)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const isTime = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v);
const etag = (v: unknown) => `"${sha(Buffer.from(JSON.stringify(v))).slice(0, 16)}"`;
// 전표 거래의 검증 대상 값. 전표를 다시 올려 값이 바뀌면 기존 검증 완료는 무효
const txnSig = (t: any) => [t.date, t.total, t.supply, t.vat, t.bizNo].join('|');
/** 전표·영수증 수정값 검사: 결제일·거래처·사업자번호·결제금액·과세 공급가액·부가세 */
function txnFix(raw: any): string | { date?: string; merchant?: string; bizNo?: string; approval?: string; total?: number; supply?: number; vat?: number; exempt?: number } {
  if (!raw || typeof raw !== 'object') return '수정 내용이 없습니다';
  const out: any = {};
  if (raw.date !== undefined) { if (!isDate(raw.date)) return '결제일이 올바르지 않습니다'; out.date = raw.date; }
  if (raw.merchant !== undefined) { if (typeof raw.merchant !== 'string' || !raw.merchant.trim() || raw.merchant.length > 100) return '거래처가 올바르지 않습니다'; out.merchant = raw.merchant.trim(); }
  if (raw.bizNo !== undefined) { if (typeof raw.bizNo !== 'string' || !/^\d{10}$/.test(raw.bizNo)) return '사업자번호는 숫자 10자리입니다'; out.bizNo = raw.bizNo; }
  // 전표에 비어 있던 칸(승인번호 등)도 재무팀이 채운다
  if (raw.approval !== undefined) { if (typeof raw.approval !== 'string' || !/^[0-9A-Za-z-]{1,20}$/.test(raw.approval)) return '승인번호는 숫자·영문 20자 이내입니다'; out.approval = raw.approval; }
  for (const k of ['total', 'supply', 'vat', 'exempt']) if (raw[k] !== undefined) { if (!Number.isInteger(raw[k]) || raw[k] < 0) return '금액은 0 이상의 원 단위 정수여야 합니다'; out[k] = raw[k]; }
  if (!Object.keys(out).length) return '수정 내용이 없습니다';
  return out;
}
const findTxn = (id: string) => (auditSession.read()?.ledger ?? []).flatMap((v: any) => v.txns).find((t: any) => t.id === id);
/** 등록·수정 공통 검증: 날짜, 금액 합계, 기준정보 존재, 본인 동반. 통과하면 null */
const EDITABLE_KEYS = Object.fromEntries(['transactionDate', 'merchantName', 'totalAmount', 'vatAmount', 'accountCode', 'subCode', 'projectCode', 'businessNumber', 'approvalNumber', 'transactionTime', 'taxableSupplyAmount', 'exemptAmount', 'address', 'region', 'vehicle', 'attendees'].map((k) => [k, true]));
function receiptProblem(m: any, meId: string): string | null {
  if (m.transactionDate != null && !isDate(m.transactionDate)) return '결제일자가 올바르지 않습니다';
  if (m.transactionTime != null && !isTime(m.transactionTime)) return '결제시각이 올바르지 않습니다';
  if (m.isOverseas) return '해외 영수증은 등록 대상이 아닙니다';
  const nums = [m.totalAmount, m.taxableSupplyAmount, m.exemptAmount, m.vatAmount];
  if (nums.some((x) => x != null && !(Number.isInteger(x) && x >= 0))) return '금액은 0 이상의 원 단위 정수여야 합니다';
  if ([m.totalAmount, m.taxableSupplyAmount, m.vatAmount].every((x) => x != null) && m.totalAmount !== m.taxableSupplyAmount + (m.exemptAmount ?? 0) + m.vatAmount)
    return '결제금액이 공급가액·면세·부가세의 합과 맞지 않습니다';
  const acc = accounts.read().find((a: any) => a.code === m.accountCode);
  if (m.accountCode && !acc?.subs.some((s: any) => s.code === m.subCode)) return '사용목적이 기준정보에 없습니다. 다시 선택해 주세요';
  if (m.projectCode && !projects.read().some((p: any) => p.code === m.projectCode)) return '프로젝트가 기준정보에 없습니다. 다시 선택해 주세요';
  if (!Array.isArray(m.attendees) || !m.attendees.some((a: any) => a?.type === 'employee' && a.id === meId)) return '동반인원에 본인이 있어야 합니다';
  // 오차 0원(재무팀 확인): 국내 영수증은 금액 4칸이 다 있고, 부가세가 표준 계산법 중 하나와 정확히 같아야 한다
  if (m.totalAmount == null || m.taxableSupplyAmount == null || m.vatAmount == null) return '결제금액·과세 공급가액·부가세를 모두 입력해 주세요 (없으면 0)';
  if (vatGap(m) !== 0) return '부가세가 과세 공급가액과 맞지 않습니다. 영수증 원본을 확인해 주세요';
  return null;
}
const expenseOf = (m: any) => (m.totalAmount == null ? null : m.totalAmount - (m.vatAmount ?? 0));
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

async function readJson(req: IncomingMessage, limit = MAX_BODY): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('파일이 너무 큽니다'), { status: 413 });
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('잘못된 요청 형식입니다'), { status: 400 }); }
}

/** 파일(PDF·PPTX·XLSX·이미지) → 영수증 낱장 이미지 목록. 같은 파일은 다시 나누지 않는다 */
async function splitFile(name: unknown, data: unknown) {
  const ext = String(name ?? '').toLowerCase().match(/\.(pdf|pptx|xlsx|xlsm|jpe?g|png|webp)$/)?.[1];
  if (!ext || typeof data !== 'string') throw Object.assign(new Error('PDF·PPTX·XLSX·이미지 파일만 올릴 수 있습니다'), { status: 400 });
  const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length > MAX_FILE) throw Object.assign(new Error('파일이 너무 큽니다 (60MB 이하)'), { status: 413 });
  const hash = sha(buf).slice(0, 16);
  const cache = auditFiles.read();
  if (!cache[hash]) {
    const src = join(DATA, `src-${hash}.${ext}`);
    writeFileSync(src, buf);
    const { stdout } = await run(PYTHON, [join(ROOT, 'units.py'), src, UPLOADS, hash], { maxBuffer: 20 * 1024 * 1024, timeout: 300_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    cache[hash] = JSON.parse(stdout).map((u: any) => ({ id: u.id, label: u.label, caption: u.caption, image: `${u.id}.jpg` }));
    auditFiles.write({ ...auditFiles.read(), [hash]: cache[hash] });
  }
  return { hash, units: cache[hash] };
}
/** 낱장 이미지 판독(같은 이미지는 캐시) */
async function scanUnit(unitId: string) {
  if (!/^[\w-]+$/.test(unitId)) throw Object.assign(new Error('잘못된 이미지 번호입니다'), { status: 400 });
  const file = join(UPLOADS, `${unitId}.jpg`);
  if (!existsSync(file)) throw Object.assign(new Error('이미지를 찾을 수 없습니다'), { status: 404 });
  const buf = readFileSync(file);
  const key = `${SCAN_VERSION}:${sha(buf)}`;
  const hit = auditScans.read()[key];
  if (hit) return { ...hit, cached: true };
  const job = () => scanImage(buf.toString('base64'), '');
  const result = await (LOCAL ? (localQueue = localQueue.catch(() => {}).then(job)) : job()) as object;
  auditScans.write({ ...auditScans.read(), [key]: result });
  return result;
}

function saveImage(dataUrl: string) {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(dataUrl ?? '');
  if (!m) throw Object.assign(new Error('이미지 형식이 올바르지 않습니다'), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  const hash = createHash('sha256').update(buf).digest('hex');
  const file = `${hash.slice(0, 24)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  writeFileSync(join(UPLOADS, file), buf);
  return { file, hash, mime: `image/${m[1]}`, base64: m[2] };
}

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL, params: string[]) => Promise<void> | void;
const routes: [string, RegExp, Handler][] = [
  ['POST', /^\/api\/login$/, async (req, res) => {
    const { id, password } = await readJson(req);
    const r = login(req, res, id, password);
    send(res, r.status, r.user ? { user: r.user } : { error: r.error });
  }],
  ['POST', /^\/api\/logout$/, (req, res) => { logout(req, res); send(res, 200, { ok: true }); }],
  ['GET', /^\/api\/me$/, (req, res) => send(res, 200, { user: sessionOf(req), llm: LOCAL ? 'local' : 'claude' })],
  ['POST', /^\/api\/audit\/files$/, async (req, res) => {
    const { name, data } = await readJson(req, MAX_FILE * 1.4);
    send(res, 200, await splitFile(name, data));
  }],
  ['POST', /^\/api\/audit\/scan$/, async (req, res) => {
    const { unitId } = await readJson(req);
    send(res, 200, await scanUnit(String(unitId)));
  }],
  // 사원 일괄 업로드: 사진·PDF·PPTX 여러 파일 → 낱장 분리. 나눈 이미지는 올린 사원 것으로 기록
  ['POST', /^\/api\/bulk\/files$/, async (req, res) => {
    const { name, data } = await readJson(req, MAX_FILE * 1.4);
    const out = await splitFile(name, data);
    const me = sessionOf(req)!;
    addOwner(out.units.map((u: any) => u.image), me.id); // 이 파일을 직접 올렸으므로 이 사원도 볼 수 있다
    send(res, 200, { units: out.units });
  }],
  // 나눈 이미지 한 장 판독 → 영수증 여러 장(등록 화면 형식). 본인이 올린 이미지만
  ['POST', /^\/api\/bulk\/scan$/, async (req, res) => {
    const { unitId } = await readJson(req);
    const me = sessionOf(req)!;
    if (me.role !== 'admin' && !ownsImage(`${unitId}.jpg`, me.id)) return send(res, 403, { error: '본인이 올린 파일만 읽을 수 있습니다' });
    const scan = await scanUnit(String(unitId)) as { receipts: any[] };
    const hash = sha(readFileSync(join(UPLOADS, `${unitId}.jpg`)));
    send(res, 200, { receipts: scan.receipts.filter((r) => !r.canceled).map((r, i) => ({ position: r.position, imageFile: `${unitId}.jpg`, imageHash: `${hash}#${i}`, fields: toFields(r) })) });
  }],
  // 저장된 전표 검증 자료 + 이미 읽은 판독 결과(캐시)를 한 번에 돌려준다
  ['GET', /^\/api\/audit\/session$/, (_q, res) => {
    const session = auditSession.read();
    const cache = auditScans.read();
    const scans: Record<string, unknown> = {};
    for (const f of session?.files ?? []) for (const u of f.units) {
      const file = join(UPLOADS, `${u.id}.jpg`);
      const hit = existsSync(file) && /^[\w-]+$/.test(u.id) ? cache[`${SCAN_VERSION}:${sha(readFileSync(file))}`] : null;
      if (hit) scans[u.id] = hit;
    }
    send(res, 200, { session, reviews: auditReviews.read(), scans });
  }],
  ['PUT', /^\/api\/audit\/session$/, async (req, res) => {
    const body = await readJson(req);
    if (!body || !Array.isArray(body.ledger) || !Array.isArray(body.files)) return send(res, 400, { error: '전표 검증 자료 형식이 아닙니다' });
    // 관리자가 고친 판독값(receiptFixes)은 화면이 보내지 않으므로 그대로 둔다
    // 다른 관리자·탭에서 먼저 고친 전표 값은 화면이 가진 옛 값으로 덮지 않는다
    const prev = auditSession.read() ?? {};
    const edited = new Map((prev.ledger ?? []).flatMap((v: any) => v.txns).filter((t: any) => t.editedAt).map((t: any) => [t.id, t]));
    const ledger = body.ledger.map((v: any) => ({ ...v, txns: (v.txns ?? []).map((t: any) => { const e: any = edited.get(t.id); return e && (t.editedAt ?? '') < e.editedAt ? e : t; }) }));
    auditSession.write({ ...prev, ledgerName: String(body.ledgerName ?? ''), ledger, files: body.files });
    send(res, 200, { ok: true });
  }],
  // 재무팀이 전표 거래를 고친다: 전표 검증 자료와 ERP 전표 목록에 함께 반영
  ['PATCH', /^\/api\/audit\/txns\/([\w-]+)$/, async (req, res, _u, [id]) => {
    const me = sessionOf(req)!;
    const fix = txnFix(await readJson(req));
    if (typeof fix === 'string') return send(res, 400, { error: fix });
    // 금액을 고치면 저장 전에 합계부터 맞춰 본다 (공급가액+면세+부가세 = 결제금액)
    const cur = vouchers.read().find((v: any) => v.voucherNo === id);
    if (cur && ['total', 'supply', 'vat', 'exempt'].some((k) => k in fix)) {
      const total = fix.total ?? cur.totalAmount, vat = fix.vat ?? cur.vatAmount, supply = fix.supply ?? cur.taxableSupplyAmount;
      const sum = supply + (fix.exempt ?? cur.exemptAmount ?? 0) + vat;
      if (sum !== total) return send(res, 400, { error: `전표 금액이 맞지 않습니다: 공급가액+면세+부가세 ${sum.toLocaleString()} ≠ 결제금액 ${total.toLocaleString()}` });
    }
    const s = auditSession.read();
    const findTxnBefore = (s?.ledger ?? []).flatMap((v: any) => v.txns).find((t: any) => t.id === id);
    if (!cur && findTxnBefore && ['total', 'supply', 'vat'].some((k) => k in fix)) { // ERP 목록에 없는 업로드 전표도 금액은 맞아야 한다
      const total = fix.total ?? findTxnBefore.total, supply = fix.supply ?? findTxnBefore.supply, vat = fix.vat ?? findTxnBefore.vat;
      if (supply + vat > total) return send(res, 400, { error: `전표 금액이 맞지 않습니다: 공급가액+부가세 ${(supply + vat).toLocaleString()} > 결제금액 ${total.toLocaleString()}` });
    }
    let txn: any = null;
    if (s?.ledger) {
      const ledger = s.ledger.map((v: any) => ({ ...v, txns: v.txns.map((t: any) => {
        if (t.id !== id) return t;
        const n = { ...t, ...fix, editedBy: me.name, editedAt: new Date().toISOString() };
        n.expense = n.vatRow ? n.total - n.vat : n.total; // 비용 = 결제금액 − 부가세(공제 거래)
        txn = n;
        return n;
      }) }));
      if (txn) auditSession.write({ ...s, ledger });
    }
    const list = vouchers.read();
    const vi = list.findIndex((v: any) => v.voucherNo === id);
    if (vi >= 0) {
      const v = list[vi];
      const total = fix.total ?? v.totalAmount, vat = fix.vat ?? v.vatAmount, supply = fix.supply ?? v.taxableSupplyAmount;
      const exempt = fix.exempt ?? v.exemptAmount ?? Math.max(0, total - supply - vat);
      const next = { ...v, transactionDate: fix.date ?? v.transactionDate, merchantName: fix.merchant ?? v.merchantName, businessNumber: fix.bizNo ?? v.businessNumber,
        approvalNumber: fix.approval ?? v.approvalNumber,
        totalAmount: total, vatAmount: vat, taxableSupplyAmount: supply, exemptAmount: exempt, expenseAmount: txn ? txn.expense : total - vat,
        editedBy: me.name, editedAt: new Date().toISOString() };
      vouchers.write(list.map((x: any, i: number) => (i === vi ? next : x)));
    }
    if (!txn && vi < 0) return send(res, 404, { error: '전표에서 거래를 찾을 수 없습니다' });
    if (cur) logEdit(me, `voucher:${id}`, '전표 수정', { date: cur.transactionDate, merchant: cur.merchantName, bizNo: cur.businessNumber, approval: cur.approvalNumber, total: cur.totalAmount, supply: cur.taxableSupplyAmount, vat: cur.vatAmount, exempt: cur.exemptAmount },
      { date: fix.date ?? cur.transactionDate, merchant: fix.merchant ?? cur.merchantName, bizNo: fix.bizNo ?? cur.businessNumber, approval: fix.approval ?? cur.approvalNumber, total: fix.total ?? cur.totalAmount, supply: fix.supply ?? cur.taxableSupplyAmount, vat: fix.vat ?? cur.vatAmount, exempt: fix.exempt ?? cur.exemptAmount });
    else if (txn) logEdit(me, `voucher:${id}`, '전표 수정', Object.fromEntries(Object.keys(fix).map((k) => [k, findTxnBefore?.[k] ?? null])), fix);
    send(res, 200, { ok: true, txn });
  }],
  // 재무팀이 원본 영수증 판독값을 고친다 (AI가 잘못 읽은 경우). 판독 캐시는 두고 고친 값만 따로 저장
  ['PATCH', /^\/api\/audit\/receipts\/([\w-]+)\/(\d+)$/, async (req, res, _u, [unitId, n]) => {
    const me = sessionOf(req)!;
    const fix = txnFix(await readJson(req));
    if (typeof fix === 'string') return send(res, 400, { error: fix });
    const s = auditSession.read();
    if (!s?.files?.some((f: any) => f.units.some((u: any) => u.id === unitId))) return send(res, 404, { error: '영수증 원본을 찾을 수 없습니다' });
    const key = `${unitId}#${n}`;
    const img = join(UPLOADS, `${unitId}.jpg`);
    const ai = existsSync(img) ? (auditScans.read() as any)[`${SCAN_VERSION}:${sha(readFileSync(img))}`]?.receipts?.[+n] : null;
    const was = { date: ai?.date, merchant: ai?.merchant, bizNo: ai?.bizNo, total: ai?.total, supply: ai?.taxableSupply, vat: ai?.vat, ...(s.receiptFixes?.[key] ?? {}) };
    logEdit(me, `scan:${key}`, '원본 판독값 수정', was, { ...was, ...fix });
    const receiptFixes = { ...(s.receiptFixes ?? {}), [key]: { ...(s.receiptFixes?.[key] ?? {}), ...fix, editedBy: me.name, editedAt: new Date().toISOString() } };
    auditSession.write({ ...s, receiptFixes });
    send(res, 200, { ok: true, fix: receiptFixes[key] });
  }],
  ['PUT', /^\/api\/audit\/reviews\/([\w-]+)$/, async (req, res, _u, [id]) => {
    const me = sessionOf(req)!;
    const { status, verdict, memo } = await readJson(req);
    const all = auditReviews.read();
    if (status === 'pending') { if (all[id]) logEdit(me, `voucher:${id}`, '전표 검증 취소', { review: 'confirmed' }, { review: 'pending' }); delete all[id]; auditReviews.write(all); return send(res, 200, { ok: true }); }
    if (status !== 'confirmed' || !['match', 'mismatch', 'review'].includes(verdict)) return send(res, 400, { error: '검증 결과 형식이 아닙니다' });
    const t = findTxn(id);
    if (!t) return send(res, 404, { error: '전표에서 거래를 찾을 수 없습니다' });
    all[id] = { status, verdict, sig: txnSig(t), memo: String(memo ?? '').slice(0, 500), reviewer: me.name, reviewerId: me.id, reviewedAt: new Date().toISOString() };
    auditReviews.write(all);
    logEdit(me, `voucher:${id}`, '전표 검증 완료', { review: 'pending' }, { review: 'confirmed', verdict });
    send(res, 200, all[id]);
  }],
  // 내 법인카드 사용내역(ERP 전표 중 내가 작성한 거래)과 재무팀 검증 상태
  ['GET', /^\/api\/my-ledger$/, (req, res) => {
    const me = sessionOf(req)!;
    const s = auditSession.read();
    const reviews = auditReviews.read();
    const txns = (s?.ledger ?? []).flatMap((v: any) => v.txns.filter((t: any) => t.writerId === me.id)
      .map((t: any) => ({ id: t.id, voucherNo: t.voucherNo, date: t.date, merchant: t.merchant, account: t.account, subAccount: t.subAccount, memo: t.memo, total: t.total, vat: t.vat,
        // 일치·불일치 판정과 메모는 재무팀만 본다. 사원에게는 검증 완료 여부만
        review: reviews[t.id]?.sig === txnSig(t) ? { reviewer: reviews[t.id].reviewer, reviewedAt: reviews[t.id].reviewedAt } : null })));
    send(res, 200, txns);
  }],
  ['GET', /^\/api\/employees$/, async (_q, res, url) => {
    const q = (url.searchParams.get('q') ?? '').trim();
    // 앱 계정 + ERP 조직도(이름·부서). 조직도에 같은 이름·부서가 있으면 앱 계정을 우선
    const own = employees.read();
    const org = await orgPeople().catch(() => cachedOrg());
    const all = [...own, ...org.filter((o) => !own.some((e: any) => e.name === o.name))];
    const hits = q ? all.filter((e: any) => e.name.includes(q) || e.dept.includes(q) || e.id.includes(q)) : all;
    send(res, 200, hits.slice(0, 200));
  }],
  ['GET', /^\/api\/erp\/projects$/, async (_q, res, url) => {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length < 2 || q.length > 50) return send(res, 400, { error: '검색어는 2~50자로 입력해 주세요' });
    try { send(res, 200, await searchProjects(q)); } catch { send(res, 502, { error: 'ERP 프로젝트 검색에 실패했습니다. 잠시 후 다시 시도해 주세요' }); }
  }],
  ['GET', /^\/api\/erp\/vehicles$/, async (_q, res) => {
    try { send(res, 200, await vehicles()); } catch { send(res, 502, { error: 'ERP 차량 목록을 불러오지 못했습니다' }); }
  }],
  ['POST', /^\/api\/accounts\/sync-erp$/, async (_q, res) => {
    try { const a = await expenseAccounts(); accounts.write(a); res.setHeader('etag', etag(a)); send(res, 200, a); } catch { send(res, 502, { error: 'ERP 계정과목을 불러오지 못했습니다' }); }
  }],
  ['GET', /^\/api\/projects$/, (_q, res) => { const v = projects.read(); res.setHeader('etag', etag(v)); send(res, 200, v); }],
  // 프로젝트 목록 관리(재무팀): 코드는 영문·숫자·하이픈, 이름 1~60자, 코드 중복 금지
  ['PUT', /^\/api\/projects$/, async (req, res) => {
    const body = await readJson(req);
    const ok = Array.isArray(body) && body.length <= 500 && body.every((p: any) => /^[\w-]{1,30}$/.test(p?.code) && typeof p?.name === 'string' && p.name.trim().length > 0 && p.name.length <= 60);
    if (!ok || new Set(body.map((p: any) => p.code)).size !== body.length) return send(res, 400, { error: '프로젝트 코드·이름을 확인해 주세요 (코드 중복 불가)' });
    if (req.headers['if-match'] !== etag(projects.read())) return send(res, 409, { error: '다른 사람이 먼저 목록을 바꿨습니다. 새로고침 후 다시 저장해 주세요' });
    const clean = body.map((p: any) => ({ code: p.code, name: p.name.trim(), ...(typeof p.done === 'boolean' ? { done: p.done } : {}) }));
    projects.write(clean); res.setHeader('etag', etag(clean)); send(res, 200, clean);
  }],
  ['GET', /^\/api\/accounts$/, (_q, res) => { const v = accounts.read(); res.setHeader('etag', etag(v)); send(res, 200, v); }],
  ['PUT', /^\/api\/accounts$/, async (req, res) => {
    const body = await readJson(req);
    const ok = Array.isArray(body) && body.length <= 200 && body.every((a: any) => /^\w{1,20}$/.test(a?.code) && typeof a?.name === 'string' && a.name.trim() && a.name.length <= 40
      && Array.isArray(a.subs) && a.subs.every((s: any) => /^\w{1,24}$/.test(s?.code) && typeof s?.name === 'string' && s.name.trim() && s.name.length <= 40));
    const codes = ok ? body.flatMap((a: any) => [a.code, ...a.subs.map((s: any) => s.code)]) : [];
    if (!ok || new Set(codes).size !== codes.length) return send(res, 400, { error: '계정코드·이름·세부계정을 확인해 주세요 (코드 중복 불가)' });
    if (req.headers['if-match'] !== etag(accounts.read())) return send(res, 409, { error: '다른 사람이 먼저 목록을 바꿨습니다. 새로고침 후 다시 저장해 주세요' });
    accounts.write(body); res.setHeader('etag', etag(body)); send(res, 200, body);
  }],
  ['GET', /^\/api\/erp-vouchers$/, (_q, res) => send(res, 200, vouchers.read())],
  ['PUT', /^\/api\/erp-vouchers$/, async (req, res) => {
    const body = await readJson(req);
    const okV = Array.isArray(body) && body.length <= 20000 && body.every((v: any) => typeof v?.voucherNo === 'string' && v.voucherNo
      && (v.transactionDate === '' || isDate(v.transactionDate)) && ['totalAmount', 'taxableSupplyAmount', 'exemptAmount', 'vatAmount'].every((k) => Number.isFinite(v[k])));
    if (!okV) return send(res, 400, { error: '전표 목록 형식이 아닙니다 (전표번호·날짜·금액 확인)' });
    vouchers.write(body); send(res, 200, { count: body.length });
  }],
  ['POST', /^\/api\/extract$/, async (req, res) => {
    const { image } = await readJson(req);
    const img = saveImage(image);
    addOwner([img.file], sessionOf(req)!.id); // 올린 사람만(과 재무팀) 이 사진을 볼 수 있다
    const duplicateOf = receipts.read().find((r: any) => r.imageHash === img.hash)?.id ?? null;
    // 사내 LLM 모드면 모바일 사진도 외부로 보내지 않고 사내 LLM(원본 검증과 같은 판독기)으로 읽는다
    const fields = LOCAL ? await localExtract(img.base64) : await extractReceipt(img.base64, img.mime as any, accounts.read());
    send(res, 200, { imageFile: img.file, imageHash: img.hash, duplicateOf, fields });
  }],
  ['GET', /^\/api\/closed-months$/, (_q, res) => send(res, 200, closedMonths.read())],
  ['PUT', /^\/api\/closed-months\/(\d{4}-\d{2})$/, async (req, res, _u, [ym]) => {
    const { closed } = await readJson(req);
    const was = (closedMonths.read() as string[]).includes(ym);
    const now = (closedMonths.read() as string[]).filter((m) => m !== ym);
    const next = closed ? [...now, ym].sort() : now;
    closedMonths.write(next);
    logEdit(sessionOf(req)!, `month:${ym}`, closed ? '월 마감' : '마감 해제', { closed: was }, { closed: !!closed });
    send(res, 200, next);
  }],
  ['GET', /^\/api\/closing-done$/, (_q, res) => send(res, 200, closingDone.read())],
  ['PUT', /^\/api\/closing-done\/([\w-]{1,40})$/, async (req, res, _u, [no]) => {
    const me = sessionOf(req)!;
    const { done, memo } = await readJson(req);
    const all = { ...closingDone.read() };
    const was = !!all[no];
    if (done) all[no] = { by: me.name, at: new Date().toISOString(), memo: String(memo ?? '').slice(0, 200) };
    else delete all[no];
    closingDone.write(all);
    if (was !== !!done) logEdit(me, `voucher:${no}`, done ? '결산 검증 완료(예외 승인)' : '결산 검증 완료 취소', { done: was }, { done: !!done, ...(done && memo ? { memo: String(memo).slice(0, 200) } : {}) });
    send(res, 200, all);
  }],
  // 재무팀 수정 기록. target=receipt:ID, voucher:전표번호, scan:이미지#순번 (여러 개는 쉼표)
  ['GET', /^\/api\/edit-log$/, (_q, res, url) => {
    const want = new Set((url.searchParams.get('target') ?? '').split(',').filter(Boolean));
    send(res, 200, (editLog.read() as any[]).filter((e) => !want.size || want.has(e.target)).slice(-200).reverse());
  }],
  ['GET', /^\/api\/receipts$/, (req, res, url) => {
    const me = sessionOf(req)!;
    // 사원은 본인 것만. 관리자는 전체(사번 지정 시 그 사람 것)
    const emp = me.role === 'admin' ? url.searchParams.get('employeeId') : me.id;
    const all = receipts.read();
    send(res, 200, emp ? all.filter((r: any) => r.employeeId === emp) : all);
  }],
  ['POST', /^\/api\/receipts$/, async (req, res) => {
    const body = await readJson(req);
    const me = sessionOf(req)!;
    if (!body.imageFile) return send(res, 400, { error: '영수증 사진이 필요합니다' });
    if (!ownsImage(String(body.imageFile), me.id)) return send(res, 403, { error: '본인이 올린 영수증 사진만 등록할 수 있습니다' });
    Object.assign(body, { employeeId: me.id, employeeName: me.name, dept: me.dept }); // 등록자는 로그인한 본인
    await ensureProject(body.projectCode); // 외부 호출은 목록을 읽기 전에(그사이 다른 저장을 덮지 않게)
    const all = receipts.read();
    // 카드번호·소유자 계열 필드는 저장하지 않는다 (주최측 지침)
    const clean = Object.fromEntries(Object.entries(body).filter(([k]) => !/card|owner|holder/i.test(k)));
    const problem = receiptProblem(clean, me.id);
    if (problem) return send(res, 400, { error: problem });
    if (me.role !== 'admin' && monthClosed(clean.transactionDate)) return send(res, 409, { error: CLOSED_MSG(clean.transactionDate as string) });
    const rec = { ...clean, expenseAmount: expenseOf(clean), id: `R${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`, createdAt: new Date().toISOString(), review: { status: 'pending' } };
    receipts.write([rec, ...all]);
    send(res, 201, rec);
  }],
  ['PATCH', /^\/api\/receipts\/([\w-]+)$/, async (req, res, _u, [id]) => {
    const me = sessionOf(req)!;
    const raw = await readJson(req);
    const pre = receipts.read().find((r: any) => r.id === id);
    if (!pre || (me.role !== 'admin' && pre.employeeId !== me.id)) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    await ensureProject(raw.projectCode); // 외부 호출은 소유권 확인 뒤, 최종 목록을 읽기 전에
    const all = receipts.read();
    const idx = all.findIndex((r: any) => r.id === id);
    // 사원은 본인 영수증만: 남의 것은 있는지도 알려 주지 않는다
    if (idx < 0 || (me.role !== 'admin' && all[idx].employeeId !== me.id)) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(raw).filter(([k]) => ['elapsedMs', 'tapCount'].includes(k) && Number.isInteger(raw[k]) && raw[k] >= 0));
    if (raw.review === undefined && !Object.keys(raw).some((k) => k in EDITABLE_KEYS) && !Object.keys(body).length) return send(res, 400, { error: '바꿀 내용이 없습니다' });
    if (me.role !== 'admin' && monthClosed(all[idx].transactionDate)) return send(res, 409, { error: CLOSED_MSG(all[idx].transactionDate) });
    if (raw.review !== undefined) { // 검증 처리는 재무팀만, 검증자는 서버가 기록
      if (me.role !== 'admin') return send(res, 403, { error: '검증은 재무팀만 할 수 있습니다' });
      const st = raw.review?.status;
      if (st !== 'confirmed' && st !== 'pending') return send(res, 400, { error: '검증 상태가 올바르지 않습니다' });
      // 관리자가 보던 내용과 지금 내용이 다르면(그사이 사원이 수정) 다시 보고 검증하게 한다
      if (st === 'confirmed' && raw.review.seenAt !== (all[idx].updatedAt ?? all[idx].createdAt)) return send(res, 409, { error: '그사이 영수증이 수정되었습니다. 새로 불러온 내용을 확인하고 다시 검증해 주세요' });
      body.review = st === 'confirmed'
        ? { status: st, reviewer: me.name, reviewerId: me.id, reviewedAt: new Date().toISOString(), memo: String(raw.review.memo ?? '').slice(0, 500), voucherSig: raw.review.voucherSig }
        : { status: st, memo: String(raw.review.memo ?? '').slice(0, 500) };
    }
    // 사원 수정: 검증 완료 전, 본인 영수증만, 핵심 필드만
    const EDITABLE: Record<string, (v: unknown) => boolean> = {
      transactionDate: isDate,
      merchantName: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 100,
      totalAmount: (v) => Number.isInteger(v) && (v as number) >= 0,
      vatAmount: (v) => Number.isInteger(v) && (v as number) >= 0,
      accountCode: (v) => typeof v === 'string' && v.length <= 30,
      subCode: (v) => typeof v === 'string' && v.length <= 30,
      projectCode: (v) => typeof v === 'string' && v.length <= 30,
      businessNumber: (v) => v === null || (typeof v === 'string' && /^\d{10}$/.test(v)),
      approvalNumber: (v) => v === null || (typeof v === 'string' && v.length <= 30),
      transactionTime: (v) => v === null || isTime(v),
      taxableSupplyAmount: (v) => v === null || (Number.isInteger(v) && (v as number) >= 0),
      exemptAmount: (v) => v === null || (Number.isInteger(v) && (v as number) >= 0),
      address: (v) => v === null || (typeof v === 'string' && v.length <= 200),
      region: (v) => v === null || (typeof v === 'string' && v.length <= 30),
      vehicle: (v) => v === null || (typeof v === 'string' && v.length <= 20),
      attendees: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 50 && v.every((a: any) =>
        (a?.type === 'employee' && typeof a.id === 'string' && typeof a.name === 'string') || (a?.type === 'external' && typeof a.name === 'string' && a.name.length <= 40 && typeof a.org === 'string' && a.org.length <= 60)),
    };
    const edits = Object.entries(raw).filter(([k]) => k in EDITABLE);
    if (edits.length) {
      const closed = [all[idx].transactionDate, raw.transactionDate].find(monthClosed); // 날짜를 바꿔 마감을 피하지 못하게 둘 다 본다
      if (me.role !== 'admin' && closed) return send(res, 409, { error: CLOSED_MSG(closed) });
      if (all[idx].review?.status === 'confirmed') return send(res, 409, { error: '검증이 끝난 영수증은 수정할 수 없습니다' });
      if (me.role !== 'admin' && me.id !== all[idx].employeeId) return send(res, 403, { error: '본인 영수증만 수정할 수 있습니다' });
      const bad = edits.find(([k, v]) => !EDITABLE[k](v));
      if (bad) return send(res, 400, { error: `${bad[0]} 값이 올바르지 않습니다` });
      Object.assign(body, Object.fromEntries(edits));
      const total = (body.totalAmount ?? all[idx].totalAmount) as number | null;
      const vat = (body.vatAmount ?? all[idx].vatAmount) as number | null;
      if (total != null && vat != null && vat > total) return send(res, 400, { error: '부가세가 결제금액보다 클 수 없습니다' });
      // 재무팀이 금액·거래처만 고칠 때는 사원이 고른 사용목적·프로젝트(기준정보가 바뀌었을 수 있음)는 다시 따지지 않는다
      const keep = me.id !== all[idx].employeeId ? { accountCode: 'accountCode' in body ? body.accountCode : null, projectCode: 'projectCode' in body ? body.projectCode : null } : {};
      const problem = receiptProblem({ ...all[idx], ...body, ...keep }, all[idx].employeeId);
      if (problem) return send(res, 400, { error: problem });
      body.expenseAmount = expenseOf({ ...all[idx], ...body });
      if (me.id === all[idx].employeeId) {
        body.editedByEmployeeAt = new Date().toISOString();
        // 제출 뒤 사원이 고친 칸도 AI 인식값과 다르면 '수동 입력'으로 남긴다(재무팀이 볼 수 있게)
        const ai = all[idx].ai ?? {};
        // 이번에 고친 칸은 다시 판정(AI 값으로 되돌렸으면 표시를 지운다)
        const touched = new Set(edits.map(([k]) => k));
        const manual = edits.filter(([k, v]) => k in ai && JSON.stringify(ai[k] ?? null) !== JSON.stringify(v ?? null)).map(([k]) => k);
        body.editedFields = [...new Set([...(all[idx].editedFields ?? []).filter((k: string) => !touched.has(k)), ...manual])];
      }
      else body.editedByAdmin = { name: me.name, at: new Date().toISOString(), fields: edits.map(([k]) => k) };
    }
    const next = { ...all[idx], ...body, updatedAt: new Date().toISOString() };
    receipts.write(all.map((r: any, i: number) => (i === idx ? next : r)));
    if (me.role === 'admin') {
      const keys = [...edits.map(([k]) => k), ...(body.review ? ['review'] : [])];
      const view = (o: any) => Object.fromEntries(keys.map((k) => [k, k === 'review' ? o.review?.status ?? null : o[k]]));
      logEdit(me, `receipt:${id}`, body.review ? (body.review as any).status === 'pending' && all[idx].review?.status === 'confirmed' ? '검증 취소' : '검증 처리' : '영수증 수정', view(all[idx]), view(next));
    }
    send(res, 200, next);
  }],
  ['DELETE', /^\/api\/receipts\/([\w-]+)$/, (req, res, _u, [id]) => {
    const all = receipts.read();
    const r = all.find((x: any) => x.id === id);
    if (!r) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    if (r.employeeId !== sessionOf(req)!.id) return send(res, 403, { error: '본인 영수증만 삭제할 수 있습니다' });
    if (r.review?.status === 'confirmed') return send(res, 409, { error: '검증이 끝난 영수증은 삭제할 수 없습니다' });
    if (monthClosed(r.transactionDate)) return send(res, 409, { error: CLOSED_MSG(r.transactionDate) });
    receipts.write(all.filter((x: any) => x.id !== id));
    send(res, 200, { ok: true });
  }],
  ['POST', /^\/api\/bizno-status$/, async (req, res) => {
    const { bNo } = await readJson(req);
    const key = process.env.NTS_SERVICE_KEY;
    if (!key) return send(res, 200, { available: false });
    const r = await fetch(`https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${encodeURIComponent(key)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ b_no: [String(bNo).replace(/\D/g, '')] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return send(res, 200, { available: false, error: `국세청 조회 실패 (${r.status})` });
    const j: any = await r.json();
    send(res, 200, { available: true, ...j.data?.[0] });
  }],
  ['GET', /^\/uploads\/([\w-]+\.(?:jpg|png|webp))$/, (req, res, _u, [file]) => {
    const me = sessionOf(req)!;
    const mine = me.role === 'admin' || ownsImage(file, me.id) || receipts.read().some((r: any) => r.imageFile === file && r.employeeId === me.id);
    if (!mine) return send(res, 404, { error: 'not found' }); // 남의 영수증 사진은 존재 여부도 알리지 않는다
    const p = join(UPLOADS, file);
    if (!existsSync(p)) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'cache-control': 'private, no-store' });
    res.end(readFileSync(p));
  }],
];

// 배포 시 빌드된 화면(dist)도 이 서버가 함께 내보낸다 → 포트 하나만 열면 된다
const DIST = join(ROOT, '..', 'dist');
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(res: ServerResponse, pathname: string) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  let p = join(DIST, safe);
  if (!p.startsWith(DIST) || !existsSync(p) || !statSync(p).isFile()) p = join(DIST, 'index.html'); // SPA 라우팅
  if (!existsSync(p)) return send(res, 404, { error: 'not found' });
  const immutable = p.includes(`${sep}assets${sep}`);
  res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', 'cache-control': immutable ? 'max-age=31536000, immutable' : 'no-cache' });
  res.end(readFileSync(p));
}
const PUBLIC_API = new Set(['/api/login', '/api/logout', '/api/me']);
// 재무팀 전용: 전표 검증, ERP 전표·계정과목 변경
const isAdminOnly = (method: string, path: string) =>
  path.startsWith('/api/audit/') || path === '/api/edit-log' || path.startsWith('/api/closing-done') || (method !== 'GET' && path.startsWith('/api/closed-months')) || path === '/api/erp-vouchers' || path === '/api/accounts/sync-erp' || (method !== 'GET' && (path === '/api/accounts' || path === '/api/projects'));

createServer(async (req, res) => {
  try { await handle(req, res); }
  catch (e) { console.error('[request]', e); if (!res.headersSent) send(res, 400, { error: '잘못된 요청입니다' }); }
}).listen(PORT, process.env.HOST || undefined, () => console.log(`api on ${process.env.HOST ?? '*'}:${PORT}`));

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://local');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  const guarded = (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) && !PUBLIC_API.has(url.pathname);
  const me = sessionOf(req);
  if (guarded && !me) return send(res, 401, { error: '로그인이 필요합니다' });
  if (guarded && me!.role !== 'admin' && isAdminOnly(req.method ?? '', url.pathname)) return send(res, 403, { error: '재무팀 권한이 필요합니다' });
  for (const [method, re, handler] of routes) {
    const m = req.method === method && re.exec(url.pathname);
    if (!m) continue;
    try { await handler(req, res, url, m.slice(1)); }
    catch (e: any) {
      console.error(`[${req.method} ${url.pathname}]`, e);
      send(res, e.status ?? 500, { error: e.status ? e.message : '서버 처리 중 문제가 생겼습니다. 다시 시도해 주세요.' });
    }
    return;
  }
  if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
  send(res, 404, { error: 'not found' });
}
