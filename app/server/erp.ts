import { createHash } from 'node:crypto';

// 주최측 ERP API 프록시. 실명이 들어 있으므로 파일로 저장하지 않고 메모리에만 잠깐 캐시한다(주최측 안내).
const BASE = process.env.ERP_API_BASE ?? '';
const KEY = process.env.ERP_API_KEY ?? '';
const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; v: unknown }>();

export const erpEnabled = () => Boolean(BASE && KEY);

async function get<T>(path: string): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL) return hit.v as T;
  const r = await fetch(BASE + path, { headers: { 'X-API-Key': KEY }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`ERP API ${r.status}`);
  const v = await r.json();
  cache.set(path, { at: Date.now(), v });
  return v as T;
}

interface Dept { DeptName: string; employees: { EmpName: string }[]; children: Dept[] }
export interface OrgPerson { id: string; name: string; dept: string; position: string }
/** ERP 에 사번이 없어 이름으로 고정 id 를 만든다(쿠키에 넣을 수 있게 영문·숫자) */
const idOf = (name: string) => `P${createHash('sha256').update(name).digest('hex').slice(0, 7).toUpperCase()}`;
let lastOrg: OrgPerson[] = []; // 마지막으로 받은 조직도(메모리만). ERP가 잠깐 안 돼도 로그인은 된다
/** 조직도 → 사람 목록 (이름·부서) */
export async function orgPeople(): Promise<OrgPerson[]> {
  const out: OrgPerson[] = [];
  const walk = (d: Dept) => { d.employees.forEach((e) => out.push({ id: idOf(e.EmpName), name: e.EmpName, dept: d.DeptName, position: '' })); d.children.forEach(walk); };
  (await get<Dept[]>('/org-chart')).forEach(walk);
  lastOrg = out;
  return out;
}
export const cachedOrg = () => lastOrg;
/** 기동 시 한 번 받고 10분마다 갱신 */
export function keepOrgFresh() {
  if (!erpEnabled()) return;
  const pull = () => orgPeople().catch((e) => console.error('ERP 조직도 갱신 실패', e.message));
  pull();
  setInterval(pull, TTL).unref();
}

export interface ErpProject { code: string; name: string; done: boolean }
export async function searchProjects(q: string): Promise<ErpProject[]> {
  const r = await get<{ items: { PJTNo: string; PJTName: string; ISComplete: unknown }[] }>(`/projects/search?q=${encodeURIComponent(q)}&limit=10`);
  return r.items.map((p) => ({ code: String(p.PJTNo), name: p.PJTName, done: p.ISComplete === true || p.ISComplete === 1 || p.ISComplete === '1' }));
}

/** 비용 계정·세부항목. 부가세대급금·미지급금은 전표 자동 행이라 사용자가 고를 계정이 아니다 */
export async function expenseAccounts(): Promise<{ code: string; name: string; subs: { code: string; name: string }[] }[]> {
  const r = await get<{ account: string; sub_accounts: string[] }[]>('/expense-categories');
  return r.filter((a) => a.sub_accounts.length > 0).map((a) => ({ code: a.account, name: a.account, subs: a.sub_accounts.map((s) => ({ code: s, name: s })) }));
}

export async function vehicles(): Promise<{ plate: string; model: string; type: string }[]> {
  const r = await get<{ plate_number: string; manufacturer: string; model: string; vehicle_type: string; status: string }[]>('/vehicles');
  return r.map((v) => ({ plate: v.plate_number, model: `${v.manufacturer} ${v.model}`, type: v.vehicle_type }));
}
