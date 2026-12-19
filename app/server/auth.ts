// 공개 주소용 로그인: APP_PASSWORD 가 있을 때만 켜진다 (로컬 개발은 그대로)
import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const PASSWORD = process.env.APP_PASSWORD ?? '';
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex'); // 미설정이면 재시작 때 세션이 풀린다
const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILS = 8;
const LOCK_MS = 10 * 60 * 1000;
const COOKIE = 'sid';

export const authEnabled = PASSWORD.length > 0;

const sign = (v: string) => createHmac('sha256', SECRET).update(v).digest('base64url');
const digest = (s: string) => createHash('sha256').update(s).digest();

function issue(): string {
  const exp = String(Date.now() + TTL_MS);
  return `${exp}.${sign(exp)}`;
}

function valid(token: string | undefined): boolean {
  if (!token) return false;
  const [exp, mac] = token.split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(exp));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got);
}

const cookieOf = (req: IncomingMessage) =>
  Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=').map((v) => { try { return decodeURIComponent(v); } catch { return ''; } })).filter((p) => p.length === 2))[COOKIE];

const secure = (req: IncomingMessage) => req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';

export const isAuthed = (req: IncomingMessage) => !authEnabled || valid(cookieOf(req));

// ponytail: 메모리 기반 IP별 실패 횟수. 서버 여러 대로 늘리면 공용 저장소로 옮길 것
const fails = new Map<string, { n: number; since: number; lockedUntil: number }>();
// Caddy 뒤에서만 x-forwarded-for 를 믿는다 (직접 노출 포트는 방화벽으로 막는다)
const ipOf = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();

/** 비밀번호 확인. 성공하면 쿠키를 심는다. 10분 안에 8번 틀리면 10분 잠금 */
export function login(req: IncomingMessage, res: ServerResponse, password: unknown): { ok: boolean; status: number; error?: string } {
  if (!authEnabled) return { ok: true, status: 200 };
  const ip = ipOf(req);
  const now = Date.now();
  const f = fails.get(ip);
  if (f && f.lockedUntil > now) return { ok: false, status: 429, error: '시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요.' };
  const ok = typeof password === 'string' && timingSafeEqual(digest(password), digest(PASSWORD));
  if (!ok) {
    const fresh = !f || now - f.since > LOCK_MS;
    const n = (fresh ? 0 : f!.n) + 1;
    fails.set(ip, { n, since: fresh ? now : f!.since, lockedUntil: n >= MAX_FAILS ? now + LOCK_MS : 0 });
    return { ok: false, status: 401, error: '비밀번호가 맞지 않습니다' };
  }
  fails.delete(ip);
  res.setHeader('set-cookie', `${COOKIE}=${issue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL_MS / 1000}${secure(req) ? '; Secure' : ''}`);
  return { ok: true, status: 200 };
}

export function logout(res: ServerResponse) {
  res.setHeader('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}
