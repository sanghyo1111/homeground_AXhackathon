// 영수증 API 서버: 저장(JSON 파일), Gemini 추출, ERP 목업
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractReceipt } from './claude.ts';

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
    write: (v: unknown) => writeFileSync(file, JSON.stringify(v, null, 2)),
  };
};
const receipts = store('receipts.json', []);
const vouchers = store('erp-vouchers.json', seed('erp-vouchers.json'));
const accounts = store('accounts.json', seed('accounts.json'));
const employees = seed('employees.json');
const projects = seed('projects.json');

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('파일이 너무 큽니다'), { status: 413 });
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
    const rec = { ...body, id: `R${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`, createdAt: new Date().toISOString(), review: { status: 'pending' } };
    receipts.write([rec, ...all]);
    send(res, 201, rec);
  }],
  ['PATCH', /^\/api\/receipts\/([\w-]+)$/, async (req, res, _u, [id]) => {
    const raw = await readJson(req);
    const body = Object.fromEntries(Object.entries(raw).filter(([k]) => ['review', 'elapsedMs', 'tapCount'].includes(k)));
    const all = receipts.read();
    const idx = all.findIndex((r: any) => r.id === id);
    if (idx < 0) return send(res, 404, { error: '영수증을 찾을 수 없습니다' });
    const next = { ...all[idx], ...body, updatedAt: new Date().toISOString() };
    receipts.write(all.map((r: any, i: number) => (i === idx ? next : r)));
    send(res, 200, next);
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
  ['GET', /^\/uploads\/([\w.]+)$/, (_q, res, _u, [file]) => {
    const p = join(UPLOADS, file);
    if (!existsSync(p)) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'cache-control': 'max-age=86400' });
    res.end(readFileSync(p));
  }],
];

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local');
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
  send(res, 404, { error: 'not found' });
}).listen(PORT, () => console.log(`api on :${PORT}`));
