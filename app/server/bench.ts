// 모델별 영수증 인식 정확도·속도 비교: CLAUDE_MODEL=... node --env-file=.env server/bench.ts
import { readFileSync } from 'node:fs';
import { extractReceipt } from './claude.ts';

const dir = process.env.DIR ?? 'test-receipts';
const truth = JSON.parse(readFileSync(`${dir}/truth.json`, 'utf8'));
const accounts = JSON.parse(readFileSync('server/seed/accounts.json', 'utf8'));
let ok = 0, total = 0, ms = 0;
const miss: string[] = [];
for (const [name, want] of Object.entries<any>(truth)) {
  const b64 = readFileSync(`${dir}/${name}.jpg`).toString('base64');
  const t = performance.now();
  const got: any = await extractReceipt(b64, 'image/jpeg', accounts).catch((e) => ({ error: e.message }));
  ms += performance.now() - t;
  for (const [k, v] of Object.entries(want)) {
    total++;
    const g = k === 'exemptAmount' ? (got[k] ?? 0) : got[k];
    const same = typeof v === 'number' ? Math.abs((g ?? NaN) - v) < 0.005 : String(g ?? null) === String(v ?? null);
    if (same) ok++; else miss.push(`${name}.${k}: ${JSON.stringify(g)} ≠ ${JSON.stringify(v)}`);
  }
}
console.log(JSON.stringify({ model: process.env.CLAUDE_MODEL, accuracy: `${ok}/${total}`, avgSec: +(ms / Object.keys(truth).length / 1000).toFixed(1), miss }));
