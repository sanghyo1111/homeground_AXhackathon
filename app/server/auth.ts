// 로그인: 사번 + 비밀번호. 세션 쿠키에 사번을 서명해 넣고, 서버가 세션으로 본인·권한을 판단한다
import { createHmac, randomBytes, timingSafeEqual, scryptSync } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface User { id: string; name: string; dept: string; position: string; role: 'admin' | 'employee' }

// ponytail: 시연용으로 모든 계정의 초기 비밀번호를 APP_PASSWORD 하나로 둔다. 실제 도입 시 사내 SSO·개인 비밀번호로 교체
const PASSWORD = process.env.APP_PASSWORD ?? '';
// 재무팀(관리자)은 별도 비밀번호: 사원 공용 비밀번호로 관리자 계정에 들어가지 못하게
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex'); // 미설정이면 재시작 때 세션이 풀린다
const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILS = 8;
const LOCK_MS = 10 * 60 * 1000;
const COOKIE = 'sid';
const ADMIN_DEPTS = new Set(['재무팀', '재무회계팀']); // 재무회계팀: 주최측 ERP 조직도의 부서명

if (!PASSWORD) console.warn('[auth] APP_PASSWORD 가 없어 아무도 로그인할 수 없습니다');

let directory: () => Omit<User, 'role'>[] = () => [];
export const setDirectory = (get: () => Omit<User, 'role'>[]) => { directory = get; };
const userOf = (id: string): User | null => {
  const e = directory().find((x) => x.id === id);
  return e ? { ...e, role: ADMIN_DEPTS.has(e.dept) ? 'admin' : 'employee' } : null;
};

const sign = (v: string) => createHmac('sha256', SECRET).update(v).digest('base64url');
const hash = (s: string) => scryptSync(s, 'enscape-receipt', 32);

// 세션에 로그인 당시 역할도 서명: 그 뒤 재무팀으로 바뀌어도 관리자 비밀번호로 다시 로그인해야 관리자가 된다
function issue(id: string, role: string): string {
  const body = `${id}.${role}.${Date.now() + TTL_MS}`;
  return `${body}.${sign(body)}`;
}

function verify(token: string | undefined): string | null {
  const parts = token?.split('.') ?? [];
  if (parts.length !== 4) return null;
  const [id, role, exp, mac] = parts;
  if (Number(exp) < Date.now()) return null;
  const want = Buffer.from(sign(`${id}.${role}.${exp}`));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got) ? `${id}.${role}` : null;
}

const cookieOf = (req: IncomingMessage) =>
  Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=').map((v) => { try { return decodeURIComponent(v); } catch { return ''; } })).filter((p) => p.length === 2))[COOKIE];

const secure = (req: IncomingMessage) => req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';
const cookie = (req: IncomingMessage, value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`;

/** 로그인한 사용자. 없으면 null */
export function sessionOf(req: IncomingMessage): User | null {
  const v = verify(cookieOf(req));
  if (!v) return null;
  const [id, role] = v.split('.');
  const u = userOf(id);
  return u && u.role === role ? u : null;
}

// ponytail: 메모리 기반 IP별 실패 횟수. 서버 여러 대로 늘리면 공용 저장소로 옮길 것
const fails = new Map<string, { n: number; since: number; lockedUntil: number }>();
const ipOf = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();

/** 사번·비밀번호 확인. 성공하면 쿠키를 심는다. 10분 안에 8번 틀리면 10분 잠금 */
export function login(req: IncomingMessage, res: ServerResponse, id: unknown, password: unknown): { status: number; user?: User; error?: string } {
  const ip = ipOf(req);
  const now = Date.now();
  const f = fails.get(ip);
  if (f && f.lockedUntil > now) return { status: 429, error: '시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요.' };
  // 사번 또는 이름(ERP 조직도에는 사번이 없어 이름으로 로그인. 조직도 이름은 중복 없음)
  const key = typeof id === 'string' ? id.trim() : '';
  const byName = key ? directory().filter((x) => x.name === key) : [];
  const user = key ? userOf(key.toUpperCase()) ?? (byName.length === 1 ? userOf(byName[0].id) : null) : null;
  // 관리자 비밀번호가 없거나 공용 비밀번호와 같으면 관리자 로그인 자체를 막는다
  if (user?.role === 'admin' && (!ADMIN_PASSWORD || ADMIN_PASSWORD === PASSWORD)) return { status: 503, error: '재무팀 로그인 설정이 되어 있지 않습니다. 관리자에게 문의해 주세요' };
  const want = user?.role === 'admin' ? ADMIN_PASSWORD : PASSWORD;
  const pwOk = !!want && typeof password === 'string' && timingSafeEqual(hash(password), hash(want));
  if (!user || !pwOk) {
    const fresh = !f || now - f.since > LOCK_MS;
    const n = (fresh ? 0 : f!.n) + 1;
    fails.set(ip, { n, since: fresh ? now : f!.since, lockedUntil: n >= MAX_FAILS ? now + LOCK_MS : 0 });
    return { status: 401, error: '이름(사번) 또는 비밀번호가 맞지 않습니다' };
  }
  fails.delete(ip);
  res.setHeader('set-cookie', cookie(req, issue(user.id, user.role), TTL_MS / 1000));
  return { status: 200, user };
}

export function logout(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('set-cookie', cookie(req, '', 0));
}
