// 시연용 로그인 대체: 현재 사원과 최근 선택값을 브라우저에 보관
import type { Attendee, Employee } from './types';

export const DEFAULT_USER: Employee = { id: 'E1005', name: '정하늘', dept: '사업개발팀', position: '대리' };
export const ADMIN_NAME = '김민준';

const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

export const getUser = () => read<Employee>('user', DEFAULT_USER);
export const setUser = (e: Employee) => write('user', e);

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
