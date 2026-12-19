// 로그인한 사용자(서버 세션 기준)와 최근 선택값
import type { Attendee, SessionUser } from './types';

let current: SessionUser | null = null;

const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

/** AuthGate 가 로그인 확인 뒤 채운다. 화면들은 로그인 뒤에만 그려지므로 항상 값이 있다 */
export const getUser = (): SessionUser => current!;
export const setUser = (u: SessionUser | null) => { current = u; };
export const homeOf = (u: SessionUser) =>
  u.role === 'admin' ? '/admin/audit' : window.matchMedia('(pointer: coarse) and (max-width: 820px)').matches ? '/m' : '/me';
export async function signOut() {
  await fetch('/api/logout', { method: 'POST' }).catch(() => {});
  Object.keys(sessionStorage).filter((k) => k.startsWith('bulk-items')).forEach((k) => sessionStorage.removeItem(k)); // 다른 사람이 같은 브라우저로 로그인해도 안 보이게
  window.location.href = '/';
}

export interface Recent { purposes: { accountCode: string; subCode: string }[]; projects: string[]; attendees: Attendee[] }
export const getRecent = (): Recent => read<Recent>('recent', { purposes: [], projects: [], attendees: [] });

const pushUnique = <T,>(list: T[], item: T, key: (x: T) => string, max = 5) =>
  [item, ...list.filter((x) => key(x) !== key(item))].slice(0, max);

export function rememberRecent(p: { accountCode: string; subCode: string }, project: string, attendees: Attendee[]) {
  const r = getRecent();
  const others = attendees.filter((a) => !(a.type === 'employee' && a.self));
  write('recent', {
    purposes: pushUnique(r.purposes, p, (x) => x.subCode, 3),
    projects: pushUnique(r.projects, project, (x) => x, 3),
    attendees: others.reduce((acc, a) => pushUnique(acc, a, (x) => (x.type === 'employee' ? x.id : `x:${x.name}:${x.org}`), 6), r.attendees),
  });
}
