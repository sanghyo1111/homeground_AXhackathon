// 영수증 API 서버: 저장(JSON 파일), Claude 추출, ERP 목업, 로그인(APP_PASSWORD 설정 시)
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { join, dirname, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractReceipt } from './claude.ts';
import { authEnabled, isAuthed, login, logout } from './auth.ts';
import { scanImage, SCAN_VERSION, LOCAL } from './scan.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA = join(ROOT, 'data');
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
const employees = seed('employees.json');
const projects = seed('projects.json');
const auditFiles = store('audit-files.json', {});   // 파일 해시 → 이미지 단위 목록
const auditScans = store('audit-scans.json', {});   // 모델+이미지 해시 → 판독 결과
const MAX_FILE = 60 * 1024 * 1024;
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const run = promisify(execFile);
let localQueue: Promise<unknown> = Promise.resolve(); // 사내 LLM 은 한 번에 1건만
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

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
    const { password } = await readJson(req);
    const r = login(req, res, password);
    send(res, r.status, r.ok ? { ok: true } : { error: r.error });
  }],
  ['POST', /^\/api\/logout$/, (_q, res) => { logout(res); send(res, 200, { ok: true }); }],
  ['GET', /^\/api\/me$/, (req, res) => send(res, 200, { authEnabled, authed: isAuthed(req), llm: LOCAL ? 'local' : 'claude' })],
  ['POST', /^\/api\/audit\/files$/, async (req, res) => {
    const { name, data } = await readJson(req, MAX_FILE * 1.4);
    const ext = String(name ?? '').toLowerCase().match(/\.(pdf|pptx|xlsx|xlsm|jpe?g|png|webp)$/)?.[1];
    if (!ext || typeof data !== 'string') return send(res, 400, { error: 'PDF·PPTX·XLSX·이미지 파일만 올릴 수 있습니다' });
    const buf = Buffer.from(data.replace(/^data:[^,]*,/, ''), 'base64');
    if (buf.length > MAX_FILE) return send(res, 413, { error: '파일이 너무 큽니다 (60MB 이하)' });
    const hash = sha(buf).slice(0, 16);
    const cache = auditFiles.read();
    if (!cache[hash]) {
      const src = join(DATA, `src-${hash}.${ext}`);
      writeFileSync(src, buf);
      const { stdout } = await run(PYTHON, [join(ROOT, 'units.py'), src, UPLOADS, hash], { maxBuffer: 20 * 1024 * 1024, timeout: 300_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
      cache[hash] = JSON.parse(stdout).map((u: any) => ({ id: u.id, label: u.label, caption: u.caption, image: `${u.id}.jpg` }));
      auditFiles.write(cache);
    }
    send(res, 200, { hash, units: cache[hash] });
  }],
  ['POST', /^\/api\/audit\/scan$/, async (req, res) => {
    const { unitId } = await readJson(req);
    if (!/^[\w-]+$/.test(String(unitId))) return send(res, 400, { error: '잘못된 이미지 번호입니다' });
    const file = join(UPLOADS, `${unitId}.jpg`);
    if (!existsSync(file)) return send(res, 404, { error: '이미지를 찾을 수 없습니다' });
    const buf = readFileSync(file);
    const key = `${SCAN_VERSION}:${sha(buf)}`;
    const hit = auditScans.read()[key];
    if (hit) return send(res, 200, { ...hit, cached: true });
    const job = () => scanImage(buf.toString('base64'), '');
    const result = await (LOCAL ? (localQueue = localQueue.catch(() => {}).then(job)) : job()) as object;
    auditScans.write({ ...auditScans.read(), [key]: result });
    send(res, 200, result);
  }],
  ['GET', /^\/api\/employees$/, (_q, res, url) => {
    const q = (url.searchParams.get('q') ?? '').trim();
    send(res, 200, q ? employees.filter((e: any) => e.name.includes(q) || e.dept.includes(q) || e.id.includes(q)) : employees);
  }],
  ['GET', /^\/api\/projects$/, (_q, res) => send(res, 200, projects)],
  ['GET', /^\/api\/accounts$/, (_q, res) => send(res, 200, accounts.read())],
  ['PUT', /^\/api\/accounts$/, async (req, res) => {
    const body = await readJson(req);
    if (!Array.isArray(body)) return send(res, 400, { error: '계정과목 목록 형식이 아닙니다' });
    accounts.write(body); send(res, 200, body);
  }],
  ['GET', /^\/api\/erp-vouchers$/, (_q, res) => send(res, 200, vouchers.read())],
  ['PUT', /^\/api\/erp-vouchers$/, async (req, res) => {
    const body = await readJson(req);
    if (!Array.isArray(body)) return send(res, 400, { error: '전표 목록 형식이 아닙니다' });
    vouchers.write(body); send(res, 200, { count: body.length });
  }],
  ['POST', /^\/api\/extract$/, async (req, res) => {
    const { image } = await readJson(req);
    const img = saveImage(image);
    const duplicateOf = receipts.read().find((r: any) => r.imageHash === img.hash)?.id ?? null;
    const fields = await extractReceipt(img.base64, img.mime as any, accounts.read());
    send(res, 200, { imageFile: img.file, imageHash: img.hash, duplicateOf, fields });
  }],
  ['GET', /^\/api\/receipts$/, (_q, res, url) => {
    const emp = url.searchParams.get('employeeId');
    const all = receipts.read();
    send(res, 200, emp ? all.filter((r: any) => r.employeeId === emp) : all);
  }],
  ['POST', /^\/api\/receipts$/, async (req, res) => {
    const body = await readJson(req);
    if (!body.employeeId || !body.imageFile) return send(res, 400, { error: '등록자와 영수증 사진이 필요합니다' });
    const all = receipts.read();
    // 카드번호·소유자 계열 필드는 저장하지 않는다 (주최측 지침)
    const clean = Object.fromEntries(Object.entries(body).filter(([k]) => !/card|owner|holder/i.test(k)));
    const rec = { ...clean, id: `R${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`, createdAt: new Date().toISOString(), review: { status: 'pending' } };
    receipts.write([rec, ...all]);
    send(res, 201, rec);
  }],
  ['PATCH', /^\/api\/receipts\/([\w-]+)$/, async (req, res, _u, [id]) => {
    const raw = await readJson(req);
    const all = receipts.read();
    const idx = all.findIndex((r: any) => r.id === id);
    if (idx < 0) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(raw).filter(([k]) => ['review', 'elapsedMs', 'tapCount'].includes(k)));
    // 사원 수정: 검증 완료 전, 본인 영수증만, 핵심 필드만
    const EDITABLE: Record<string, (v: unknown) => boolean> = {
      transactionDate: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v),
      merchantName: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 100,
      totalAmount: (v) => Number.isInteger(v) && (v as number) >= 0,
      vatAmount: (v) => Number.isInteger(v) && (v as number) >= 0,
      accountCode: (v) => typeof v === 'string' && v.length <= 20,
      subCode: (v) => typeof v === 'string' && v.length <= 20,
    };
    const edits = Object.entries(raw).filter(([k]) => k in EDITABLE);
    if (edits.length) {
      if (all[idx].review?.status === 'confirmed') return send(res, 409, { error: '검증이 끝난 영수증은 수정할 수 없습니다' });
      if (raw.employeeId !== all[idx].employeeId) return send(res, 403, { error: '본인 영수증만 수정할 수 있습니다' });
      const bad = edits.find(([k, v]) => !EDITABLE[k](v));
      if (bad) return send(res, 400, { error: `${bad[0]} 값이 올바르지 않습니다` });
      Object.assign(body, Object.fromEntries(edits));
      const total = (body.totalAmount ?? all[idx].totalAmount) as number | null;
      const vat = (body.vatAmount ?? all[idx].vatAmount) as number | null;
      if (total != null && vat != null && vat > total) return send(res, 400, { error: '부가세가 결제금액보다 클 수 없습니다' });
      body.expenseAmount = total == null ? null : total - (vat ?? 0);
      body.editedByEmployeeAt = new Date().toISOString();
    }
    const next = { ...all[idx], ...body, updatedAt: new Date().toISOString() };
    receipts.write(all.map((r: any, i: number) => (i === idx ? next : r)));
    send(res, 200, next);
  }],
  ['DELETE', /^\/api\/receipts\/([\w-]+)$/, (_q, res, url, [id]) => {
    const all = receipts.read();
    const r = all.find((x: any) => x.id === id);
    if (!r) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    if (r.employeeId !== url.searchParams.get('employeeId')) return send(res, 403, { error: '본인 영수증만 삭제할 수 있습니다' });
    if (r.review?.status === 'confirmed') return send(res, 409, { error: '검증이 끝난 영수증은 삭제할 수 없습니다' });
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
  ['GET', /^\/uploads\/([\w-]+\.(?:jpg|png|webp))$/, (_q, res, _u, [file]) => {
    const p = join(UPLOADS, file);
    if (!existsSync(p)) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'cache-control': 'max-age=86400' });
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

createServer(async (req, res) => {
  try { await handle(req, res); }
  catch (e) { console.error('[request]', e); if (!res.headersSent) send(res, 400, { error: '잘못된 요청입니다' }); }
}).listen(PORT, process.env.HOST || undefined, () => console.log(`api on ${process.env.HOST ?? '*'}:${PORT}`));

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://local');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  const guarded = (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) && !PUBLIC_API.has(url.pathname);
  if (guarded && !isAuthed(req)) return send(res, 401, { error: '로그인이 필요합니다' });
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
