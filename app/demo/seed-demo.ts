// 공개 시연 서버에 가상 전표·영수증을 올린다 (make-demo.ts 결과물 사용, 실데이터 없음)
// 사용(서버에서): node --env-file=.env demo/seed-demo.ts   — 비밀번호는 .env 의 APP_PASSWORD 를 읽음
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { groupLedger, readLedgerRows } from '../src/lib/ledger.ts';

const X = createRequire(import.meta.url)('xlsx');
const here = fileURLToPath(new URL('.', import.meta.url));
const B = `http://127.0.0.1:${process.env.PORT ?? 8787}`;
const LEDGER = '전표_시연.xlsx', PDF = '[20261218-0001] 영수증.pdf';

const ledger = groupLedger(readLedgerRows(X.read(readFileSync(here + LEDGER))));
const txns = ledger.flatMap((v) => v.txns);

const login = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'E1001', password: process.env.APP_PASSWORD }) });
if (!login.ok) throw new Error('로그인 실패 ' + login.status);
const cookie = login.headers.get('set-cookie')!.split(';')[0];
const call = async (method: string, path: string, body: unknown) => {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(`${path} ${r.status} ${j.error}`); return j;
};

await call('PUT', '/api/erp-vouchers', txns.map((t) => ({
  voucherNo: t.id, transactionDate: t.date ?? '', approvalNumber: '', businessNumber: t.bizNo, merchantName: t.merchant,
  totalAmount: t.total, taxableSupplyAmount: t.supply, exemptAmount: t.vat ? Math.max(0, t.total - t.supply - t.vat) : 0, vatAmount: t.vat, expenseAmount: t.expense, employeeId: t.writerId,
})));
const { units } = await call('POST', '/api/audit/files', { name: PDF, data: `data:application/pdf;base64,${readFileSync(here + PDF).toString('base64')}` });
for (const u of units) await call('POST', '/api/audit/scan', { unitId: u.id }); // 판독 결과는 서버 캐시에 남아 화면이 바로 뜬다
await call('PUT', '/api/audit/session', { ledgerName: LEDGER, ledger, files: [{ name: PDF, voucherNo: '20261218-0001', units }] });
console.log('완료: 거래', txns.length, '건 · 영수증', units.length, '장');
