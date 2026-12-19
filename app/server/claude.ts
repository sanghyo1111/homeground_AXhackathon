// Claude 비전으로 영수증 필드 구조화 추출. 키는 서버에서만 사용한다(ANTHROPIC_API_KEY).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

// LLM_PROVIDER=local → 사내 LLM(qwen, Anthropic 형식 주소, 사내 Wi-Fi 전용). 기본은 Claude
const LOCAL = process.env.LLM_PROVIDER === 'local';
const MODEL = LOCAL ? (process.env.LOCAL_LLM_MODEL || 'qwen3.5:27b') : (process.env.CLAUDE_MODEL || 'claude-opus-5-5');
const client = LOCAL
  ? new Anthropic({ baseURL: process.env.LOCAL_LLM_BASE_URL, apiKey: process.env.LOCAL_LLM_KEY, timeout: 120_000, maxRetries: 1 })
  : new Anthropic();

const num = z.number().nullable();
const str = z.string().nullable();
const ReceiptSchema = z.object({
  isOverseas: z.boolean(),
  currency: z.string(),
  receiptType: z.enum(['신용카드매출전표', '현금영수증', '세금계산서', '간이영수증', '해외영수증', '기타']),
  merchantName: str,
  merchantNameKo: str,
  businessNumber: str,
  transactionDate: str,
  transactionTime: str,
  approvalNumber: str,
  totalAmount: num,
  taxableSupplyAmount: num,
  exemptAmount: num,
  vatAmount: num,
  foreignTax: num,
  address: str,
  items: z.array(z.object({ name: z.string(), nameKo: str, amount: num, kind: z.enum(['taxable', 'exempt', 'bag', 'unknown']) })),
  suggestedAccountCode: str,
  suggestedSubCode: str,
  uncertainFields: z.array(z.string()),
});
export type ExtractedReceipt = z.infer<typeof ReceiptSchema>;

const SYSTEM = `영수증 이미지에서 인쇄된 값만 읽어 지정된 JSON으로 반환한다.
- 읽을 수 없거나 영수증에 없는 값은 null. 추측해서 채우지 않는다. 사업자번호·승인번호는 절대 지어내지 않는다.
- merchantName: 실제 판매처. 결제대행사(PG: KG이니시스, NHN KCP, 나이스페이, 토스페이먼츠, KSNET, 다날, 카카오페이, 네이버페이, 페이코 등)는 거래처가 아니다. 카드전표에 결제대행사와 하위 가맹점·판매자가 함께 있으면 실제 판매처 이름을 쓴다.
- businessNumber: 판매자(가맹점) 사업자등록번호 숫자 10자리, 하이픈 없이.
- transactionDate: YYYY-MM-DD. transactionTime: HH:mm.
- approvalNumber: 승인번호 원문 그대로(앞자리 0 유지).
- 영수증 전체가 면세 용역(의료(병원·약국 조제)·교육(학원 등)·대중교통(버스·지하철)·주택임대 용역)이면 exemptAmount=totalAmount, taxableSupplyAmount=0, vatAmount=0.
- 금액은 숫자만. totalAmount=최종 결제금액. taxableSupplyAmount=과세물품 공급가액(부가세 제외). exemptAmount=면세물품가액(없다고 명시되면 0). vatAmount=부가세.
- 공급가액/부가세가 영수증에 따로 인쇄되지 않았으면 null로 둔다(계산하지 않는다).
- 국내 영수증만 등록 대상이다. 해외 영수증이면 isOverseas=true 로 표시만 하고(앱이 등록을 막는다), 나머지 규칙: isOverseas=true, currency=통화코드(USD 등), 금액은 현지 통화 그대로, 현지 세금은 foreignTax, vatAmount=null, merchantNameKo와 items[].nameKo에 자연스러운 한국어 번역.
- 국내 영수증: currency=KRW, merchantNameKo=null, items[].nameKo=null.
- address: 가맹점 주소 원문.
- items[].kind: 품목마다 과세/면세/봉투를 분류한다(영수증에 따로 표시되지 않아도).
  · bag: 계산대에서 따로 청구한 종이봉투·비닐봉투·쇼핑백 값. 상품으로 파는 봉투 묶음·종량제봉투는 bag이 아니라 taxable.
  · exempt: 영수증 범례상 면세 표시가 붙은 품목(범례 없이 별표 의미를 단정하지 않는다). 표시가 없어도 면세 대상이 명백한 것: 가공하지 않은 식료품(쌀·잡곡, 생채소, 생과일, 생고기, 생선·조개, 계란 등 농·축·수산물), 수돗물, 연탄·무연탄, 여성용 생리처리 위생용품, 도서·신문·잡지. 조리식품·양념육·가공식품은 면세가 아니다. 면세 품목은 과세 합계·부가세 계산에 넣지 않는다(재무팀: 이걸 합산해서 생기는 불일치가 가장 많다).
  · taxable: 그 외 일반 상품·음식·음료·서비스.
  · unknown: 품목명이 잘리거나 애매해 판단할 수 없을 때. 추측하지 말고 unknown.
  · 품목 줄이 없는 영수증(카드전표만 있는 경우)은 items를 빈 배열로 둔다.
- suggestedAccountCode/suggestedSubCode: 사용자 메시지의 계정과목 목록에서 업종·품목에 맞는 코드. 판단이 어려우면 null.
- uncertainFields: 흐리거나 잘렸거나 애매해서 사람이 꼭 확인해야 하는 필드 이름 목록.`;

type Mime = 'image/jpeg' | 'image/png' | 'image/webp';

// 사내 LLM은 구조화 출력 기능이 없어 JSON 모양을 글로 지시하고 응답에서 JSON만 떼어 검사한다
const JSON_RULE = `\n\n반드시 다음 키를 모두 가진 JSON 하나만 출력한다(설명·코드블록 없이): {"isOverseas":false,"currency":"KRW","receiptType":"신용카드매출전표","merchantName":null,"merchantNameKo":null,"businessNumber":null,"transactionDate":null,"transactionTime":null,"approvalNumber":null,"totalAmount":null,"taxableSupplyAmount":null,"exemptAmount":null,"vatAmount":null,"foreignTax":null,"address":null,"items":[{"name":"","nameKo":null,"amount":null,"kind":"taxable"}],"suggestedAccountCode":null,"suggestedSubCode":null,"uncertainFields":[]}`;

async function extractLocal(base64: string, mime: Mime, accounts: unknown): Promise<ExtractedReceipt> {
  const res = await client.messages.create({
    model: MODEL, max_tokens: 4000, thinking: { type: 'disabled' },
    system: SYSTEM + JSON_RULE,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: mime, data: base64 } },
      { type: 'text', text: `계정과목 목록: ${JSON.stringify(accounts)}` },
    ] }],
  } as never);
  const text = (res as Anthropic.Message).content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let raw: unknown;
  try { raw = JSON.parse(json || '{}'); } catch { raw = null; }
  const parsed = ReceiptSchema.safeParse(raw);
  if (!parsed.success) throw Object.assign(new Error('사내 LLM이 영수증을 읽지 못했습니다. 다시 촬영하거나 직접 입력해 주세요.'), { status: 502 });
  return parsed.data;
}

export async function extractReceipt(base64: string, mime: Mime, accounts: unknown): Promise<ExtractedReceipt> {
  try {
    if (LOCAL) return await extractLocal(base64, mime, accounts);
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low', format: zodOutputFormat(ReceiptSchema) },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mime, data: base64 } },
          { type: 'text', text: `계정과목 목록: ${JSON.stringify(accounts)}` },
        ],
      }],
    });
    if (res.stop_reason === 'refusal' || !res.parsed_output) {
      throw Object.assign(new Error('영수증을 읽지 못했습니다. 다시 촬영하거나 직접 입력해 주세요.'), { status: 502 });
    }
    return res.parsed_output;
  } catch (e) {
    if ((e as any).status === 502) throw e;
    if (e instanceof Anthropic.AuthenticationError) {
      throw Object.assign(new Error('AI 인식 키가 설정되지 않았습니다. 직접 입력해 주세요.'), { status: 503 });
    }
    if (e instanceof Anthropic.RateLimitError) {
      throw Object.assign(new Error('요청이 몰려 인식이 지연됩니다. 잠시 후 다시 시도해 주세요.'), { status: 429 });
    }
    if (LOCAL && e instanceof Anthropic.APIConnectionError) {
      throw Object.assign(new Error('사내 LLM에 연결하지 못했습니다(사내 Wi-Fi enscape24 필요). 직접 입력해 주세요.'), { status: 503 });
    }
    console.error('extract error', e);
    throw Object.assign(new Error('영수증을 읽지 못했습니다. 다시 촬영하거나 직접 입력해 주세요.'), { status: 502 });
  }
}
