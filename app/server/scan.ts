// 원본 파일 이미지 한 장 → 영수증 여러 장. 카드번호·카드 소유자는 스키마에 없다(읽지도 저장하지도 않음)
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

// LLM_PROVIDER=local → 사내 LLM(Anthropic 형식 주소, 사내 Wi-Fi 전용, 한 번에 1건). 기본은 Claude
export const LOCAL = process.env.LLM_PROVIDER === 'local';
const MODEL = LOCAL ? (process.env.LOCAL_LLM_MODEL || 'qwen3.5:27b') : (process.env.CLAUDE_MODEL || 'claude-opus-5-5');
const client = LOCAL
  ? new Anthropic({ baseURL: process.env.LOCAL_LLM_BASE_URL, apiKey: process.env.LOCAL_LLM_KEY, timeout: 120_000, maxRetries: 2 })
  : new Anthropic();
export const SCAN_CONCURRENCY = LOCAL ? 1 : 6;
const num = z.number().nullable();
const str = z.string().nullable();

const ScanSchema = z.object({
  receipts: z.array(z.object({
    position: z.string(),
    merchant: str,
    bizNo: str,
    date: str,
    time: str,
    approvalNo: str,
    total: num,
    taxableSupply: num,
    vat: num,
    exempt: num,
    other: num,
    bagAmount: num,
    exemptItemsAmount: num,
    canceled: z.boolean(),
    unreadable: z.array(z.string()),
  })),
});
export type ScanResult = z.infer<typeof ScanSchema>;
export const SCAN_VERSION = `scan-v3:${MODEL}`;

const SYSTEM = `법인카드 사용 증빙 이미지에서 영수증(카드매출전표)을 모두 찾아, 인쇄된 값만 읽어 JSON으로 반환한다.
- 한 이미지에 영수증이 여러 장이면 모두 receipts 배열에 넣는다. 영수증이 없으면(메모, 표지, 사진 등) 빈 배열.
- position: 이미지 안 위치를 사람이 찾을 수 있게 짧게 ("왼쪽 위", "가운데", "오른쪽 아래 두 번째" 등). 영수증이 한 장이면 "전체".
- 읽을 수 없거나 인쇄되지 않은 값은 null. 추측하거나 계산해서 채우지 않는다. 0으로 채우지 않는다.
- merchant: 가맹점(상호)명 원문. 결제대행사(PG: KG이니시스, NHN KCP, 나이스페이, 토스페이먼츠, KSNET, 다날, 카카오페이, 네이버페이, 페이코 등)는 거래처가 아니다. 카드전표에 결제대행사와 하위 가맹점·판매자가 함께 있으면 실제 판매처(하위 가맹점·판매자·상점명)를 쓴다. bizNo: 그 거래처의 사업자등록번호 숫자 10자리(있을 때).
- date: YYYY-MM-DD (승인일/거래일). time: HH:mm. approvalNo: 승인번호 원문.
- total: 최종 결제(승인)금액.
- taxableSupply: 과세물품가액·과세 공급가액(부가세 제외). '공급가액'만 있으면 그 값.
- vat: 부가세. 면세 영수증처럼 부가세가 0으로 인쇄돼 있으면 0.
- exempt: 면세물품가액(인쇄된 경우).
- other: 봉투값·보증금처럼 과세·면세 어디에도 포함되지 않은 금액이 따로 찍혀 있으면 그 합.
- bagAmount: 품목 줄에 계산대에서 따로 청구한 종이봉투·비닐봉투·쇼핑백 값이 있으면 그 금액 합(따로 표시가 없어도 품목에서 찾는다. 상품 봉투 묶음·종량제봉투는 제외). 없으면 0, 품목 줄이 없으면 null.
- exemptItemsAmount: 품목 줄 중 영수증 범례상 면세 표시가 붙었거나 면세가 명백한 품목(가공하지 않은 식료품(쌀·잡곡, 생채소, 생과일, 생고기, 생선·조개, 계란 등 농·축·수산물), 수돗물, 연탄·무연탄, 여성용 생리처리 위생용품, 도서·신문·잡지) 금액 합. 조리·가공식품은 제외. 영수증 전체가 면세 용역(의료(병원·약국 조제)·교육(학원 등)·대중교통(버스·지하철)·주택임대 용역)이면 결제금액 전체. 애매하면 넣지 않는다. 없으면 0, 품목 줄이 없으면 null.
- canceled: 승인취소·반품 영수증이면 true.
- unreadable: 흐리거나 잘려서 확실히 읽지 못한 항목 이름(merchant,date,total,taxableSupply,vat 등).
- 카드번호, 카드 소유자 이름은 절대 출력하지 않는다.`;

const JSON_RULE = `\n\n반드시 다음 형태의 JSON만 출력한다(설명·코드블록 없이): {"receipts":[{"position":"","merchant":null,"bizNo":null,"date":null,"time":null,"approvalNo":null,"total":null,"taxableSupply":null,"vat":null,"exempt":null,"other":null,"bagAmount":null,"exemptItemsAmount":null,"canceled":false,"unreadable":[]}]}`;

async function scanLocal(base64: string): Promise<ScanResult> {
  const res = await client.messages.create({
    model: MODEL, max_tokens: 4000, thinking: { type: 'disabled' },
    system: SYSTEM + JSON_RULE,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
      { type: 'text', text: '영수증을 모두 읽어 JSON으로 주세요.' },
    ] }],
  } as never);
  const text = (res as Anthropic.Message).content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const parsed = ScanSchema.safeParse(JSON.parse(json || '{}'));
  if (!parsed.success) throw Object.assign(new Error('사내 LLM 응답 형식이 맞지 않습니다'), { status: 502 });
  return parsed.data;
}

export async function scanImage(base64: string, hint: string): Promise<ScanResult> {
  if (LOCAL) return scanLocal(base64);
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: 'low', format: zodOutputFormat(ScanSchema) },
    system: SYSTEM,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
      { type: 'text', text: hint ? `같은 슬라이드의 메모(참고만): ${hint.slice(0, 500)}` : '영수증을 모두 읽어 주세요.' },
    ] }],
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) throw Object.assign(new Error('이미지를 읽지 못했습니다'), { status: 502 });
  return res.parsed_output;
}
