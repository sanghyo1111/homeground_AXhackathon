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
/** 조직도 → 사람 목록 (이름·부서). ERP 에 사번이 없어 id 는 부서+이름으로 만든다 */
export async function orgPeople(): Promise<{ id: string; name: string; dept: string }[]> {
  const out: { id: string; name: string; dept: string }[] = [];
  const walk = (d: Dept) => { d.employees.forEach((e) => out.push({ id: `ORG:${d.DeptName}:${e.EmpName}`, name: e.EmpName, dept: d.DeptName })); d.children.forEach(walk); };
  (await get<Dept[]>('/org-chart')).forEach(walk);
  return out;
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
