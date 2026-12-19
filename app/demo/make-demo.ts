// 공개 시연용 가상 자료 만들기: 합성 영수증 4장(test-receipts) → 전표 엑셀 + 영수증 PDF
// 실제 직원·거래 정보 없음. 일부러 틀린 값을 넣어 일치/불일치/확인 필요/누락이 모두 나오게 한다
// 사용: node demo/make-demo.ts  → demo/[20261218-0001] 영수증.pdf, demo/전표_시연.xlsx
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const X = createRequire(import.meta.url)('xlsx');
const here = fileURLToPath(new URL('.', import.meta.url));
const V = '20261218-0001';
const W = { 기표자: '정하늘', 기표자사번: 'E1005', 기표부서: '사업개발팀' };
const W2 = { 기표자: '강도윤', 기표자사번: 'E1006', 기표부서: '기술연구소' };

let n = 0;
const row = (o: Record<string, unknown>, who = W) => ({ 전표번호: V, 전표행번호: `${V}-${String(++n).padStart(3, '0')}`, 계정과목: '', 관리항목값2: '', 차변금액: 0, 대변금액: 0, 적요: '', 거래처: '', 거래처사업자번호: '', 관리항목값3: '', ...who, ...o });
const pair = (date: string, merchant: string, biz: string, account: string, sub: string, expense: number, vat: number, supply: number, who = W) => [
  row({ 계정과목: account, 관리항목값2: sub, 차변금액: expense, 적요: `${date} ${merchant} 법인카드`, 거래처: merchant, 거래처사업자번호: biz }, who),
  ...(vat ? [row({ 계정과목: '부가세대급금', 관리항목값2: supply, 차변금액: vat, 적요: `${date} ${merchant} 부가세`, 거래처: merchant, 거래처사업자번호: biz, 관리항목값3: date }, who)] : []),
];

const rows = [
  // 1) 일치: 과세+면세 혼합 (65,000 = 공급 50,000 + 면세 10,000 + 부가세 5,000)
  ...pair('2026-12-17', '이마트', '220-81-62517', '(판)복리후생비', '간식비', 60000, 5000, 50000),
  // 2) 불일치: 부가세를 11,000으로 잘못 기표 (영수증 12,000)
  ...pair('2026-12-15', '한우마을', '220-81-62517', '(판)기업업무추진비', '거래처 식대', 121000, 11000, 110000),
  // 3) 일치: 사무용품
  ...pair('2026-12-16', '오피스디포', '124-81-00998', '(판)소모품비', '사무용품', 52727, 5273, 52727, W2),
  // 4) 흐린 카드전표: 판독 결과에 따라 일치 또는 확인 필요
  ...pair('2026-12-18', '김밥천국', '211-12-34560', '(판)복리후생비', '야근식대', 18182, 1818, 18182),
  // 5) 영수증 누락: 첨부 파일에 없는 택시비
  ...pair('2026-12-18', '카카오T', '', '(판)여비교통비', '택시비', 15400, 0, 0, W2),
];
const total = rows.reduce((s, r) => s + (r.차변금액 as number), 0);
rows.push(row({ 계정과목: '미지급금(법인카드)', 대변금액: total, 적요: '12월 법인카드 사용분' }));

const wb = X.utils.book_new();
X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows), '전표');
X.writeFile(wb, `${here}전표_시연.xlsx`);

// 합성 영수증 4장을 한 PDF로 (원본 파일 = 전표번호 하나에 사진 여러 장인 실제 첨부 형태)
const imgs = ['emart', 'hanwoo', 'officedepot', 'blurcard'].map((k) => `${here}../test-receipts/${k}.jpg`);
execFileSync(process.env.PYTHON || 'python', ['-c',
  'import sys;from PIL import Image;ims=[Image.open(p).convert("RGB") for p in sys.argv[2:]];ims[0].save(sys.argv[1],save_all=True,append_images=ims[1:])',
  `${here}[${V}] 영수증.pdf`, ...imgs]);
console.log('전표', rows.length, '행 · 영수증 PDF 4쪽');
