// 시연 서버의 전표 검증 결과를 화면과 같은 방식으로 계산해 판정만 출력 (서버에서 실행)
import { auditVoucher } from '../src/lib/audit.ts';
const B = `http://127.0.0.1:${process.env.PORT ?? 8787}`;
const login = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'E1001', password: process.env.APP_PASSWORD }) });
const cookie = login.headers.get('set-cookie')!.split(';')[0];
const { session, scans } = await (await fetch(B + '/api/audit/session', { headers: { cookie } })).json();
const receipts = session.files.flatMap((f: any) => f.units.flatMap((u: any) => (scans[u.id]?.receipts ?? []).map((r: any, i: number) => ({
  id: `${u.id}#${i}`, voucherNo: f.voucherNo, fileName: f.name, unitId: u.id, location: u.label, merchant: r.merchant, bizNo: r.bizNo, date: r.date, time: r.time,
  approvalNo: r.approvalNo, total: r.total, supply: r.taxableSupply, vat: r.vat, exempt: r.exempt, other: r.other, unreadable: r.unreadable, canceled: r.canceled }))));
for (const v of session.ledger) for (const r of auditVoucher(v, receipts.filter((x: any) => x.voucherNo === v.voucherNo)))
  console.log(r.txn?.merchant ?? r.receipt?.merchant, r.verdict, r.reasons.join(','));
