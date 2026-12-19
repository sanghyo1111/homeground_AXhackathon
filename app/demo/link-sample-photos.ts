// 사진 없이 엑셀 양식으로만 들어온 사용내역(sample-*)에, 전표 검증용 원본에서 읽어 둔 같은 영수증 사진을 연결한다
// 같은 영수증 = 결제일·결제금액이 같고 거래처 이름이 겹침. 사용(서버): node demo/link-sample-photos.ts
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATA = fileURLToPath(new URL('../server/data/', import.meta.url));
const read = (f: string) => JSON.parse(readFileSync(DATA + f, 'utf8'));
const receipts: any[] = read('receipts.json');
const files: Record<string, { image: string }[]> = read('audit-files.json');
const scans: Record<string, { receipts?: any[] }> = read('audit-scans.json');

const byHash = new Map<string, any[]>(); // 이미지 해시 → 읽은 영수증 (모델·버전 무관)
for (const [k, v] of Object.entries(scans)) byHash.set(k.slice(k.lastIndexOf(':') + 1), v.receipts ?? []);
const plain = (s: unknown) => String(s ?? '').replace(/\(주\)|주식회사|[\s()]/g, '');
const sameName = (a: unknown, b: unknown) => { const x = plain(a), y = plain(b); return !!x && !!y && (x.includes(y) || y.includes(x) || x.slice(0, 3) === y.slice(0, 3)); };

let linked = 0;
for (const r of receipts.filter((x) => !x.imageFile)) {
  const unit = Object.values(files).flat().find((u) => {
    const p = DATA + 'uploads/' + u.image;
    if (!existsSync(p)) return false;
    const found = byHash.get(createHash('sha256').update(readFileSync(p)).digest('hex')) ?? [];
    return found.some((s) => s.date === r.transactionDate && s.total === r.totalAmount && sameName(s.merchant, r.merchantName));
  });
  if (!unit) { console.log('못 찾음', r.id, r.merchantName, r.transactionDate, r.totalAmount); continue; }
  r.imageFile = unit.image;
  linked += 1;
  console.log('연결', r.id, r.merchantName, '→', unit.image);
}
if (linked) writeFileSync(DATA + 'receipts.json', JSON.stringify(receipts, null, 2));
console.log('완료', linked, '건');
