# 영수증 관리 AI 솔루션 자료조사 보고서

**조사 기준일 2026년 12월 19일 | 사내 AX 해커톤 세션 1**

## 1. 요약

- 국내 경비관리 시장은 카드사 데이터 자동 수집, 모바일 지출결의, ERP 연동을 중심으로 발전했으며, 해외 서비스는 AI 기반 증빙 검수와 이상 거래 탐지를 적극적으로 제공한다.
- 한국 영수증에 특화된 사업자등록번호 검증, 과세·면세 혼합 계산, ERP 전표 항목별 대사를 구현하면 높은 실무적합성 점수를 기대할 수 있다.
- 하루짜리 개발에서는 멀티모달 LLM의 구조화 추출과 JavaScript 기반 검증 로직을 결합하는 방식이 효율적이다.
- 사원 화면은 촬영 후 자동 입력된 정보를 한 화면에서 확인하고 제출하도록 구성하고, 관리자 화면은 불일치 항목과 차액을 즉시 표시한다.
- 발표에서는 정상 영수증, 과세·면세 혼합 영수증, ERP 금액 불일치 영수증을 순차적으로 처리하며 필수 기능 충족률과 처리 시간, 클릭 수를 보여주는 전략을 권장한다.

---

## 2. 국내 서비스 조사

### 2.1 주요 경쟁 서비스 비교

| 서비스 | 핵심 기능 | 사용자 UX 흐름 | 검증 방식 및 차별점 | 출처 |
|---|---|---|---|---|
| SAP Concur | ExpenseIt, 경비 신고, 지능형 감사 | 촬영 → OCR → 경비 자동 생성 → 사용자 수정 → 제출 | 거래일, 금액, 거래처, 비용 유형, 세금 검증. AI와 전문 감사인 결합 | [ExpenseIt](https://learning.sap.com/courses/getting-started-with-expense-using-the-concur-mobile-app/using-expenseit-to-convert-receipts-into-expenses_ddf67267-6758-4f4a-b03d-471c75592ffa), [Intelligent Audit](https://www.sap.com/korea/products/spend-management/concur-expense-intelligent-audit.html) |
| 비즈플레이 BizPlay | 법인카드 자동 수집, 모바일 지출결의, ERP 연동 | 카드 내역 선택 → 영수증 작성 → 용도 입력 → 결재 | 카드사 EDI 데이터 활용, 지출 규정 관리, 감사보고서 14종 제공 | [비즈플레이 공식](https://www.bizplay.co.kr/bizpr_0002_01.act) |
| 웹케시 AI경리나라 | 카드·현금영수증·세금계산서 자동 수집 | 증빙 수집 → 경비 분류 → 지급·회계 관리 | 금융기관·국세청 데이터 연계, 비즈플레이 작성 경비 전표 수신 | [AI경리나라](https://www.serp.co.kr/home/home_1100.html), [ERP 연동 가이드](https://bizplay.gitbook.io/manual/erp/serp) |
| 자비스 Jobis | 영수증 모바일 등록, 경비 증빙 관리 | 영수증 촬영 → 앱 업로드 → 홈페이지 확인 | 공식 고객센터에서 전문 타이피스트를 통한 입력 및 반려 처리를 안내. 최대 24시간 소요 가능 | [자비스 고객센터](https://help.jobisbiz.co/hc/ko/articles/115002615393) |
| flex 비용관리 | 법인카드·세금계산서·현금영수증 통합 관리 | 자동 수집 → 담당자 자동 배정 → 용도 입력 → 제출 | 기업별 비용 정책 설정, 인사정보 기반 담당자 연결 | [flex 비용관리 소개](https://flex.team/blog/2024/12/03/flex-updatenote-2024-12-03) |
| 시프티 Shiftee | 근태·인사·전자결재·비용처리 요청 | 기업별 경비 요청 양식 작성 → 증빙 첨부 → 승인 | 사용자 지정 결재 양식과 승인 규칙. 영수증 특화 OCR은 공개 문서에서 확인되지 않음 | [시프티 전자결재](https://shiftee.io/ko/workflow) |
| 더존 Amaranth 10 | ERP, 그룹웨어, 경비청구, 지출결의 | 경비 신청 → 결재 → 회계 처리 | ERP와 인사·회계 업무가 하나의 시스템으로 연결됨 | [Amaranth 10](https://www.douzone.com/product/amaranth10.jsp) |
| 더존 WEHAGO | 경비청구, 법인카드 관리, Smart A 10 | 카드 사용 내역 확인 → 경비청구 → 회계 업무 연계 | 회계·세무 프로세스와의 통합 | [더존 비즈니스 플랫폼](https://www.douzone.com/product/bportal.jsp) |
| 삼성SDS Brity Automation | IDP, AI 에이전트, RPA 기반 재무 업무 자동화 | 영수증 수집 → 내용 추출 → 규칙 검사 → 후속 업무 자동화 | 화이트리스트·블랙리스트 기반 품목 검사 및 예외 처리 | [재무 경비 자동화 구현 사례](https://www.samsungsds.com/kr/insights/ai-driven-business-automation.html) |
| 쿠콘 Coocon | 카드·금융·사업자정보 데이터 API | API로 승인·매입·입금 데이터 조회 | 승인번호, 거래일자, 승인금액 등 독립적인 실제 거래 데이터 확보 | [카드 가맹점 매출 API](https://www.coocon.net/products/api/450) |
| 네이버 CLOVA OCR | 한국 영수증 특화 OCR | 이미지 전송 → 구조화 데이터 반환 | 매장, 결제 내역, 과세금액, 부가세, 신용카드 결제금액 등 추출. 신뢰도 활용 가능 | [특화 모델](https://guide.ncloud-docs.com/docs/clovaocr-document), [OCR API 변경 이력](https://api.ncloud-docs.com/docs/ai-application-service-ocr-releasenote) |
| 업스테이지 Document AI | 문서 파싱, 분류, 정보 추출 | 이미지·PDF → 사용자 지정 스키마 → 데이터 반환 | 문서 유형별 추가 학습 없이 원하는 항목 추출. 영수증 검수 자동화 사례 보유 | [Universal IE API](https://console.upstage.ai/ko/docs/capabilities/extract/universal-extraction), [영수증 승인 분류 사례](https://www.upstage.ai/ko/use-cases/receipt-expense-approval) |

※ 스마트경비라는 명칭은 여러 서비스에서 사용되며, 특정 경비정산 제품의 공식 자료를 확정하기 어려워 웹케시 경리나라를 중심으로 조사했다.

### 2.2 특히 참고할 국내 사례

**삼성SDS Brity Automation**

삼성SDS는 2025년 공개한 재무 경비 처리 자동화 사례에서 매월 약 1,450건의 영수증 검토 작업에 평균 24시간 이상이 들어가는 업무를 소개했다. IDP 기반 품목 분류와 예외 처리를 적용한 사례로, 이번 해커톤 상황과 직접적으로 유사하다.

출처 [삼성SDS 재무 경비 E2E 자동화 사례](https://www.samsungsds.com/kr/insights/ai-driven-business-automation.html)

**비즈플레이**

카드사에서 제공받은 데이터를 ERP와 연계하고, 관리자가 회사 전체의 경비 사용 현황을 확인할 수 있게 한다. 국내 기업에서 사용하는 계정과목, 용도 코드, 지출결의 방식의 참고 사례로 적합하다.

출처 [비즈플레이 경비지출관리](https://expense.bizplay.co.kr/bizpr_exp_fn.act)

**업스테이지**

영수증에서 매장·구매일·금액을 추출하고, 일정 기준 금액을 초과하면 관리자 승인 대상으로 분류하는 에이전트 사례를 직접 공개했다.

출처 [영수증 경비 추출 및 승인 분류 에이전트](https://www.upstage.ai/ko/use-cases/receipt-expense-approval)

---

## 3. 해외 서비스 조사

### 3.1 경비관리 SaaS

| 서비스 | 추출 및 자동 입력 | 검수 UX | 중복·위반 탐지 및 거래 매칭 | 출처 |
|---|---|---|---|---|
| Expensify SmartScan | 거래처, 날짜, 금액, 통화 | 촬영 후 경비 자동 생성, 수정·제출 | 금액·날짜·통화 기반 카드 거래 자동 병합, 중복 경비 확인 | [Expensify 중복 경비](https://help.expensify.com/articles/new-expensify/reports-and-expenses/Why-Expenses-Duplicate) |
| Ramp | 영수증 정보, 메모, 회계 관련 필드 자동 입력 | 모바일·이메일·Slack에서 영수증 제출 | 카드 거래 자동 매칭. 유사 거래, 날짜 차이, 복수 결제 시 수동 첨부 지원 | [Ramp 영수증 제출](https://support.ramp.com/submitting-receipts-memos-and-accounting-for-your-ramp-transactions/) |
| Brex | 영수증 및 카드 거래 정보 | 자동 검증, 매칭되지 않은 영수증 별도 확인 | 카드 거래에 영수증 자동 연결, 수동 매칭 및 복수 거래 연결 | [Brex Receipts](https://www.brex.com/support/receipts-for-expenses) |
| Navan | 거래 정보, 경비 유형 | 카드 결제 후 자동 기록, 관리자 예외 검토 | 기업 정책 자동 적용, 정책 위반 즉시 표시, 승인 이력 보관 | [Navan Expense](https://navan.com/product/expense-management) |
| Emburse | 영수증 내용, 경비 분류 | OCR 추출 후 수정·검수 | 카드 거래 비교, 정책 검사, 중복 증빙 후보 식별 | [Emburse OCR](https://help.chromeriver.com/hc/en-us/articles/18340580459789-Understanding-Expense-OCR), [증빙 관리](https://www.emburse.com/resources/receipt-management-process) |
| Dext | 거래처, 날짜, 금액, 문서 유형 | 증빙 수집 후 회계 데이터 확인 | 동일 거래처·금액·날짜·소유자 기반 중복 확인. 양쪽에 시간이 있으면 10분 미만 차이 조건도 적용 | [Dext 중복 탐지 규칙](https://help.dext.com/en/articles/841387-how-does-dext-decide-two-cost-items-are-duplicates) |
| Zoho Expense | 거래처, 일자, 금액 등 다국어 영수증 정보 | AutoScan으로 경비 자동 생성 | 카드 거래와 영수증 자동 매칭, 직원·조직 단위 중복 탐지 | [Zoho Expense FAQ](https://www.zoho.com/us/expense/expense-faqs/), [기능 업데이트](https://www.zoho.com/us/expense/whats-new.html) |
| Rydoo | 영수증 기반 경비 데이터 | 자동 매칭 후 성공 시 초록색 카드 아이콘 표시 | 법인카드 데이터와 자동 매칭, 실패 시 매칭 후보 직접 선택 | [Rydoo 매칭 가이드](https://help.rydoo.com/hc/en-be/articles/8176452748956-Manually-match-transactions) |

경비관리 SaaS의 경우 개별 필드 신뢰도 점수나 내부 매칭 알고리즘 전체를 공개하지 않는 경우가 많다.

### 3.2 영수증 전문 OCR 및 문서 AI API

| 서비스 | 주요 추출 필드 | 신뢰도·검수 기능 | 중복·매칭 기능 | 출처 |
|---|---|---|---|---|
| Veryfi | 거래처, 날짜, 세금, 팁, 카드 정보, 품목, 총액 | 추출 결과 JSON 제공 | 파일 동일성 검사 및 추출 필드 기반 중복 탐지 | [Receipt OCR](https://www.veryfi.com/receipt-ocr-api/), [Duplicate Detection](https://faq.veryfi.com/en/articles/11955205-duplicate-detection-and-similarity-check) |
| Mindee | 거래처, 날짜, 총액, 세금, 팁, 품목 | 필드별 신뢰도와 이미지 위치, 저신뢰 필드 검토 대기열 | ERP 대사는 별도 구현 필요 | [Mindee Receipt OCR](https://www.mindee.com/product/receipt-ocr-api) |
| Google Document AI Expense Parser | 거래처, 영수증 날짜, 총액, 세금, 순액, 통화, 품목 | Entity 신뢰도, 정규화된 값, 문서 위치 | ERP 대사 및 사내 정책 검사는 별도 구현 | [Processor List](https://docs.cloud.google.com/document-ai/docs/processors-list), [Normalization](https://docs.cloud.google.com/document-ai/docs/normalization) |
| Azure Document Intelligence | 거래처명, 주소, 전화번호, 결제일, 시간, 총액, 세금, 품목 | 필드별 신뢰도와 위치 정보 | ERP 대사 별도 구현 | [필드 명세](https://learn.microsoft.com/en-us/connectors/formrecognizer), [한국어 지원 범위](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/language-support/prebuilt) |
| AWS Textract AnalyzeExpense | 거래처, 총액, 세금, 날짜, 품목 | 신뢰도 점수 및 Geometry 좌표 제공 | 대사와 중복 검증 별도 구현. 공식 언어 지원표상 AnalyzeExpense는 영어 지원 범주 | [AnalyzeExpense API](https://docs.aws.amazon.com/textract/latest/APIReference/API_AnalyzeExpense.html), [언어 지원](https://docs.aws.amazon.com/textract/latest/dg/supported-languages.html) |

### 3.3 경쟁 서비스에서 도출되는 구현 방향

| 시장에서 검증된 UX | 이번 해커톤 적용 |
|---|---|
| Expensify의 영수증 자동 생성 | 촬영과 동시에 필수 입력값 자동 채우기 |
| Mindee의 필드별 검수 | 불확실한 필드 강조 및 원본 위치 표시 |
| Ramp의 카드 거래 자동 연결 | 승인번호 기반 ERP 전표 매칭 |
| Dext의 중복 탐지 | 사업자번호·승인번호·결제일 조합 검사 |
| Navan의 정책 위반 검사 | 사내 식대 한도와 증빙 규정 검사 |
| Rydoo의 매칭 결과 표시 | 관리자 화면 정상·주의·불일치 색상 표시 |

---

## 4. 한국 영수증 도메인 규칙

### 4.1 사업자등록번호 체크섬

사업자등록번호는 총 10자리이며 일반적인 표시 형식은 `000-00-00000`이다.

앞 9자리의 가중치는 다음과 같다.

```text
[1, 3, 7, 1, 3, 7, 1, 3, 5]
```

검증 방법은 다음과 같다.

1. 하이픈과 공백을 제거한다.
2. 숫자 10자리인지 검사한다.
3. 앞 9자리와 가중치를 각각 곱해 합산한다.
4. 9번째 숫자에 5를 곱한 결과의 십의 자릿수를 추가한다.
5. 합계로 검증 숫자를 계산해 마지막 숫자와 비교한다.

```typescript
function isValidBusinessNumber(input: string): boolean {
  const value = input.replace(/[-\s]/g, "");

  if (!/^\d{10}$/.test(value)) {
    return false;
  }

  const digits = value.split("").map(Number);
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];

  const sum =
    weights.reduce(
      (acc, weight, index) => acc + weight * digits[index],
      0
    ) + Math.floor((digits[8] * 5) / 10);

  const checksum = (10 - (sum % 10)) % 10;

  return checksum === digits[9];
}
```

| 테스트 입력 | 예상 결과 |
|---|---|
| `220-81-62517` | 통과 |
| `220-81-62518` | 실패 |
| `123456789` | 실패 |
| `ABC-12-34567` | 실패 |

체크섬 통과는 번호의 수학적 유효성을 의미한다. 실제 등록 및 영업 여부는 국세청 API로 확인한다.

출처 [사업자등록번호 검증 알고리즘](https://www.takahall.com/blog/dev/business-number-validation), [가중치 구현 사례](https://gitlab.aigov.go.kr/chrisryugj/kordoc/-/blob/v4.18.6/src/redact-rules.ts?ref_type=tags)

---

### 4.2 국세청 사업자등록정보 상태조회 API

| 항목 | 내용 |
|---|---|
| API명 | 국세청 사업자등록정보 진위확인 및 상태조회 서비스 |
| 제공기관 | 국세청 |
| 이용료 | 무료 |
| 데이터 형식 | JSON, XML |
| 최대 요청 | 한 번에 사업자등록번호 100개 |
| 일일 허용량 | 공식 안내 기준 100만 건 |
| 갱신 주기 | 30분 |
| 신규 사업자 반영 | 1~2일 소요 가능 |
| 인증 방식 | 공공데이터포털 서비스 키 |

출처 [공공데이터포털 공식 API](https://www.data.go.kr/data/15081808/openapi.do)

**상태조회 요청 예시**

```http
POST https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=YOUR_KEY
Content-Type: application/json
```

```json
{
  "b_no": ["2208162517"]
}
```

**주요 응답 필드**

| 필드 | 의미 |
|---|---|
| `b_no` | 사업자등록번호 |
| `b_stt` | 계속사업자·휴업자·폐업자 등 사업 상태 |
| `b_stt_cd` | 사업 상태 코드 |
| `tax_type` | 과세 유형 설명 |
| `tax_type_cd` | 과세 유형 코드 |
| `end_dt` | 폐업일 |
| `utcc_yn` | 단위과세 전환 폐업 여부 |
| `tax_type_change_dt` | 과세 유형 전환일 |
| `invoice_apply_dt` | 세금계산서 적용일 |
| `rbf_tax_type` | 직전 과세 유형 |
| `rbf_tax_type_cd` | 직전 과세 유형 코드 |

| 사업 상태 | UI 처리 제안 |
|---|---|
| `01` 계속사업자 | 초록색 |
| `02` 휴업자 | 주황색, 거래일 확인 |
| `03` 폐업자 | 폐업일과 거래일 비교 |
| 조회 결과 없음 | 빨간색 또는 검토 필요 |
| API 오류·타임아웃 | 회색, 조회 실패 및 재검증 표시 |

폐업자라도 영수증 결제 당시에는 정상 영업 중이었을 수 있으므로 거래일과 폐업일을 비교한다.

`/validate` 엔드포인트는 개업일자, 대표자명 등 추가 정보를 사용해 진위를 확인하는 기능이다. 일반 영수증에서는 `/status` 사용이 현실적이다.

출처 [국세청 API 명세](https://www.data.go.kr/data/15081808/openapi.do?recommendDataYn=Y)

---

### 4.3 카드 승인번호

카드 승인번호는 카드 결제 시 거래 승인을 식별하기 위해 부여되는 번호다. 국내 전화승인 사례에서는 8자리 숫자가 사용된다.

```typescript
const usualApprovalNumber = /^\d{8}$/;
```

다만 카드사·VAN·해외 거래에 따라 형식이 달라질 수 있으므로 8자리 규칙은 경고 기준으로 사용한다.

**구현 규칙**

- 숫자형으로 변환하지 않고 문자열로 저장
- 앞자리가 `0`인 경우 보존
- 영수증에 표시된 `승인번호`, `승인 No.`, `Approval No.`, `AUTH CODE` 등 인식
- 승인번호 단독 중복 판단 금지
- 카드번호 끝 4자리, 결제일, 사업자번호와 함께 비교
- 취소승인과 원승인 구분

출처 [가람포스텍 카드단말기 FAQ](https://www.garampos.co.kr/myboard/st_faq), [쿠콘 카드 승인 데이터](https://www.coocon.net/products/api/450)

---

### 4.4 부가세 및 공급가액 계산

국내 일반과세 거래의 부가가치세 표준세율은 10%다.

이번 과제에서는 다음 금액을 각각 저장해야 한다.

| 변수 | 의미 |
|---|---|
| `totalAmount` | 총 결제금액 |
| `taxableSupplyAmount` | 부가세를 제외한 과세 공급가액 |
| `exemptAmount` | 면세 금액 |
| `vatAmount` | 부가세 |
| `expenseAmount` | 과제에서 정의한 비용처리 금액 |

**기본 검증식**

```text
총 결제금액 = 과세 공급가액 + 면세 금액 + 부가세

비용처리 금액 = 총 결제금액 - 부가세

예상 부가세 ≈ 과세 공급가액 × 10%
```

**전액 과세 거래**

```text
총 결제금액    55,000원
과세 공급가액  50,000원
면세 금액           0원
부가세          5,000원
비용처리 금액  50,000원
```

**과세·면세 혼합 거래**

```text
총 결제금액    65,000원
과세 공급가액  50,000원
면세 금액      10,000원
부가세          5,000원
비용처리 금액  60,000원
```

이 혼합 거래를 데모에 사용하면 필수 요구사항인 공급가액과 비용처리 금액의 독립 관리를 명확하게 보여줄 수 있다.

#### 계산 및 반올림

면세금액이 알려진 경우 다음과 같이 예상 부가세를 계산할 수 있다.

```typescript
const taxableGross = totalAmount - exemptAmount;

const estimatedVat = Math.round(taxableGross / 11);

const estimatedSupply = taxableGross - estimatedVat;
```

영수증에 인쇄된 금액을 원본 값으로 보존하고, 계산된 금액은 검증용으로 사용한다. 단말기 또는 품목별 계산에서 원 단위 차이가 발생할 수 있다.

**제안하는 검증 등급**

| 검사 | 차이 없음 | 1원 차이 | 2원 이상 |
|---|---|---|---|
| 전체 금액 합계 | 정상 | 주의 | 불일치 |
| 예상 부가세 | 정상 | 반올림 가능성 | 불일치 검토 |
| ERP 총 결제금액 | 정상 | 불일치 | 불일치 |

위 허용오차는 해커톤 구현을 위한 제안이며 법정 허용오차를 의미하지 않는다.

출처 [부가가치세법](https://www.law.go.kr/법령/부가가치세법), [부가가치세법 제29조](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1016834909)

---

### 4.5 면세품목

대표적으로 부가가치세법상 면세가 적용될 수 있는 재화·용역은 다음과 같다.

- 일정 요건에 해당하는 미가공 식료품
- 일부 의료보건 용역
- 일정 요건의 교육 용역
- 도서 등 법령에서 정한 재화

마트 영수증에는 과세상품과 면세상품이 함께 포함될 수 있다.

**인식 키워드**

```text
면세
면세물품
면세금액
면세합계
TAX FREE
EXEMPT
```

업종명만으로 면세 여부를 확정하기 어려운 경우가 있으므로 영수증의 세금 구분값을 우선 사용한다. 세금 구분이 확인되지 않는 경우 사용자 확인 대상으로 처리한다.

출처 [부가가치세법 제26조](https://www.law.go.kr/법령/부가가치세법/제26조)

---

### 4.6 간이과세자 영수증

간이과세 여부와 면세 여부는 서로 다른 개념이다.

부가가치세법 제36조는 직전 연도 공급대가가 4,800만원 미만인 간이과세자 및 일정 신규 간이과세자 등에 대해 영수증 발급 규정을 두고 있다.

| 상황 | 구현 로직 |
|---|---|
| 일반과세자 | 부가세 10% 검증 |
| 면세사업자 | 부가세 0원 여부 검증 |
| 간이과세자, 세액 명시 | 표시된 세액 보존 후 검토 |
| 간이과세자, 세액 미표시 | 미확인 상태로 저장 후 검토 |
| 과세 유형 조회 실패 | 세무 검증 대기 |

간이과세자에게 일률적으로 부가세 0원을 적용하면 오류가 발생할 수 있다.

출처 [부가가치세법 제36조](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1033244261)

---

### 4.7 적격증빙 종류

| 증빙 | 주요 정보 | 특징 |
|---|---|---|
| 신용카드매출전표 | 승인번호, 사업자번호, 결제일, 결제액 | 카드사 실제 거래 내역과 비교 가능 |
| 현금영수증 | 승인번호, 사업자정보, 공급대가 | 지출증빙용 발행 여부 확인 필요 |
| 세금계산서 | 공급자·공급받는 자 사업자번호, 공급가액, 세액 | 거래별 공급가액과 부가세 명시 |
| 계산서 | 거래처, 공급가액 | 면세 거래 증빙 등에 사용 |
| 간이영수증 | 상호, 일자, 금액 등 | 적격증빙 요건 충족 여부 별도 검토 |

**회계상 중요 사항**

이번 과제의 비용처리 금액은 요구사항에 따라 `총액 - 부가세`로 계산해야 한다. 실제 회계 처리에서는 기업업무추진비 등 매입세액 불공제 거래의 부가세가 비용으로 포함될 수 있다.

향후 확장 시 다음 필드를 추가하면 이러한 차이를 처리할 수 있다.

```typescript
vatDeductible: boolean | null
actualAccountingExpense: number | null
```

출처 [법인세법 제116조](https://www.law.go.kr/법령/법인세법/제116조), [부가가치세법 제39조](https://www.law.go.kr/법령/부가가치세법/제39조)

---

### 4.8 기업업무추진비(접대비) 검증

법인세법 제25조 및 시행령 제41조에 따라 일반적인 기업업무추진비는 한 차례 지출한 금액이 3만원을 초과하는 경우 법에서 요구하는 증빙을 구비해야 한다. 경조금은 별도의 20만원 기준이 적용되며 법령상 예외가 존재한다.

```typescript
const requiresQualifiedEvidence =
  expenseType === "ENTERTAINMENT" &&
  totalAmount > 30000;
```

| 기업업무추진비 지출 | 증빙 요건 검증 |
|---|---|
| 30,000원 | 3만원 초과 규정 미해당 |
| 30,001원 | 적격증빙 필요 여부 확인 |
| 110,000원 + 카드매출전표 | 증빙 유형 검사 통과 |
| 110,000원 + 간이영수증 | 경고, 관리자 검토 |

한 차례의 지출을 여러 건으로 분할하는 경우를 고려해 동일 거래처·일자·참석자 기준으로 합산 검토 기능을 추가할 수 있다.

출처 [법인세법 제25조](https://www.law.go.kr/법령/법인세법/제25조), [법인세법 시행령 제41조](https://www.law.go.kr/LSW/lsSideInfoP.do?docCls=jo&joBrNo=00&joNo=0041&lsiSeq=283635&urlMode=lsScJoRltInfoR)

---

### 4.9 1인당 식대 한도

일반 민간기업 전체에 공통으로 적용되는 법정 1인당 식대 한도는 없다. 기업별 경비 규정에 따라 설정하는 것이 적절하다.

다음은 시연용 정책 예시다.

| 비용 유형 | 1인당 한도 예시 |
|---|---:|
| 일반 식대 | 15,000원 |
| 야근 식대 | 15,000원 |
| 회의비 | 25,000원 |
| 거래처 식사 | 50,000원 |

**위 금액은 추정에 기반한 데모용 정책이다.**

```typescript
const totalAttendees =
  1 + internalAttendees.length + externalAttendees.length;

const costPerPerson = totalAmount / totalAttendees;

const exceedsLimit = costPerPerson > mealLimit;
```

등록자 본인 포함 여부를 명시하고 직원과 외부인 중복 입력을 방지한다.

```text
등록자 김대리
동반 사원 2명
외부 참석자 1명

총인원 4명
총 결제금액 120,000원
1인당 금액 30,000원
```

기업업무추진비의 증빙 기준과 인당 식대 정책을 독립된 규칙으로 관리한다.

참고 사례 [Navan 기업별 지출 정책](https://navan.com/product/expense-management), [flex 비용 정책 관리](https://flex.team/blog/2024/12/03/flex-updatenote-2024-12-03)

---

### 4.10 주소 기반 시 단위 지역 추출

| 원본 주소 | 추출 결과 |
|---|---|
| 서울특별시 강남구 테헤란로 123 | 서울특별시 |
| 서울 강남구 역삼동 | 서울특별시 |
| 경기도 수원시 영통구 | 수원시 |
| 성남시 분당구 판교역로 | 성남시 |
| 부산광역시 해운대구 | 부산광역시 |
| 제주특별자치도 서귀포시 | 서귀포시 |

추출 순서는 다음과 같다.

1. 특별시·광역시·특별자치시 확인
2. 도 단위 주소에서는 하위 시·군 확인
3. 서울, 부산 등 축약 표현 정규화
4. 행정구역 목록과 비교
5. 주소가 불완전하면 검토 필요 표시

원본 주소와 정규화된 지역명을 모두 저장한다.

출처 [SGIS 행정구역·주소 API](https://sgis.mods.go.kr/developer/html/openApi/api/data.html)

---

### 4.11 해외 영수증

이번 과제의 해외 영수증 처리 방식에 맞춘 설계다.

```typescript
if (isOverseas) {
  vatAmount = 0;
  expenseAmount = totalAmount;
}
```

추가 권장 필드

- 원본 거래처명
- 번역된 거래처명
- 현지 결제금액
- 통화 코드
- 현지 세금 또는 서비스 요금
- ERP 원화 결제금액
- 해외 거래 여부

현지 VAT나 GST가 포함되어 있더라도 한국 부가세 필드는 0원으로 두고, 현지 세금은 별도 보존한다. 통화가 다른 경우 결제 원금과 ERP 원화 승인금액의 직접 비교를 피해야 한다.

참고 사례 [Zoho Expense 다국어·다통화 경비관리](https://www.zoho.com/us/expense/expense-faqs/)

---

## 5. ERP 전표와 영수증 대사 로직

### 5.1 핵심 원칙

**전표 매칭 단계와 금액 검증 단계를 독립적으로 구현한다.**

영수증 금액이 55,000원이고 ERP 금액이 58,000원인 경우, 승인번호와 결제일이 일치하면 해당 전표를 찾아 금액 불일치를 표시할 수 있어야 한다.

처음부터 금액 일치 여부를 필수 매칭 조건으로 설정하면 심사에서 확인할 불일치 거래가 미매칭으로 분류될 수 있다.

### 5.2 권장 매칭 우선순위

| 우선순위 | 조건 | 결과 |
|---:|---|---|
| 1 | 승인번호 + 결제일 + 사업자번호 | 높은 신뢰도의 매칭 |
| 2 | 승인번호 + 결제일 + 카드 끝 4자리 | 높은 신뢰도의 매칭 |
| 3 | 승인번호 + 결제일 | 후보 매칭 |
| 4 | 사업자번호 + 결제일 + 총액 | 후보 매칭 |
| 5 | 거래처명 + 날짜 + 유사 금액 | 수동 확인 필요 |

동일 조건의 ERP 전표가 여러 개 존재하면 관리자에게 선택 후보를 표시한다.

실제 비교 대상은 ERP의 전표 작성일보다 카드 결제일 또는 거래일을 우선 사용한다.

참고 사례 [Expensify 자동 병합](https://help.expensify.com/articles/new-expensify/reports-and-expenses/Why-Expenses-Duplicate), [Ramp 매칭 예외](https://support.ramp.com/submitting-receipts-memos-and-accounting-for-your-ramp-transactions/), [Rydoo 수동 매칭](https://help.rydoo.com/hc/en-be/articles/8176452748956-Manually-match-transactions)

### 5.3 매칭 의사코드

```typescript
function findErpCandidates(
  receipt: Receipt,
  vouchers: ErpVoucher[]
) {
  const approvalCandidates = vouchers.filter(
    (voucher) =>
      voucher.approvalNumber === receipt.approvalNumber &&
      voucher.transactionDate === receipt.transactionDate
  );

  if (approvalCandidates.length > 0) {
    return approvalCandidates;
  }

  return vouchers.filter(
    (voucher) =>
      voucher.businessNumber === receipt.businessNumber &&
      voucher.transactionDate === receipt.transactionDate &&
      voucher.totalAmount === receipt.totalAmount
  );
}
```

후보 검색 결과에 사업자번호와 카드정보 비교 결과를 추가하여 자동 연결 여부를 판단한다.

### 5.4 허용오차 설정

| 필드 | 기준 제안 |
|---|---|
| 사업자등록번호 | 하이픈 제거 후 완전 일치 |
| 승인번호 | 문자열 완전 일치 |
| 결제일자 | 당일 일치, ±1일은 후보 검색에만 사용 |
| 총 결제금액 | 0원 차이 |
| 과세 공급가액 | 완전 일치, 1원 차이도 화면 표시 |
| 부가세 | 완전 일치, 1원 차이 별도 분류 |
| 거래처명 | 정규화 후 비교 |
| 면세금액 | 완전 일치 |
| 프로젝트 | ERP 프로젝트 ID 일치 |
| 계정과목 | ERP 계정 코드 일치 |

허용오차는 사내 업무 정책에 맞춰 설정한다.

### 5.5 불일치 유형 분류

| 코드 | 의미 | UI |
|---|---|---|
| `MATCHED` | 모든 대상 필드 일치 | 초록색 |
| `AMOUNT_MISMATCH` | 총 결제금액 불일치 | 빨간색 |
| `VAT_MISMATCH` | 부가세 불일치 | 빨간색 |
| `SUPPLY_MISMATCH` | 과세 공급가액 불일치 | 빨간색 |
| `EXEMPT_MISMATCH` | 면세금액 불일치 | 빨간색 |
| `EXPENSE_MISMATCH` | 비용처리 금액 불일치 | 빨간색 |
| `BUSINESS_NO_MISMATCH` | 사업자번호 불일치 | 빨간색 |
| `DATE_MISMATCH` | 결제일 불일치 | 주황색 |
| `ACCOUNT_MISMATCH` | 계정과목 불일치 | 주황색 |
| `DUPLICATE_RECEIPT` | 동일 영수증 중복 등록 의심 | 주황색 |
| `AMBIGUOUS_MATCH` | ERP 전표 후보 복수 | 주황색 |
| `ERP_NOT_FOUND` | 대응하는 전표 없음 | 회색 |
| `VERIFICATION_PENDING` | 외부 API 검증 대기 | 회색 |

### 5.6 관리자 화면 예시

| 검증 항목 | 영수증 | ERP 전표 | 차이 | 상태 |
|---|---:|---:|---:|---|
| 총 결제금액 | 55,000 | 58,000 | +3,000 | 🔴 불일치 |
| 과세 공급가액 | 50,000 | 50,000 | 0 | 🟢 일치 |
| 면세금액 | 0 | 0 | 0 | 🟢 일치 |
| 부가세 | 5,000 | 8,000 | +3,000 | 🔴 불일치 |
| 비용처리 금액 | 50,000 | 50,000 | 0 | 🟢 일치 |
| 승인번호 | 01234567 | 01234567 | — | 🟢 일치 |

관리자에게 보여줄 자동 분석 문구 예시

> 승인번호와 결제일이 일치하는 ERP 전표를 찾았습니다. ERP 총 결제금액이 영수증보다 3,000원 높으며, ERP 부가세 금액에서도 동일한 차이가 발견되었습니다.

이 문장은 프로그램에서 계산된 차이를 기반으로 템플릿을 통해 생성할 수 있다.

### 5.7 중복 영수증 탐지

다음 검사를 순서대로 수행한다.

1. 파일 SHA-256 해시 동일 여부
2. 사업자번호 + 승인번호 + 결제일 + 결제금액 동일 여부
3. 거래처 + 결제일 + 결제금액 + 등록자 동일 여부
4. 선택적으로 이미지 유사도 검사

중복 가능성이 높더라도 합법적인 분할 결제나 별도 거래일 수 있으므로 관리자 확인 기능을 제공한다.

참고 사례 [Veryfi Duplicate Detection](https://faq.veryfi.com/en/articles/11955205-duplicate-detection-and-similarity-check), [Dext 중복 경비 검증](https://help.dext.com/en/articles/841387-how-does-dext-decide-two-cost-items-are-duplicates)

---

## 6. 하루 만에 구현하기 위한 기술 옵션

### 6.1 기술 비교

| 기술 | 한국 영수증 대응 | 구조화 추출 | 장점 | 하루 MVP 적합성 |
|---|---|---|---|---|
| GPT 멀티모달 + Structured Outputs | 가능 | 사용자 정의 JSON 스키마 | 개발량 적음, 번역·계정과목 추천 함께 처리 | ★★★★★ |
| Gemini 멀티모달 | 가능 | 구조화 출력 | 이미지 이해, 다국어 처리 | ★★★★★ |
| Claude Vision | 가능 | 구조화 추출 | 문서 문맥 이해 및 의미 분석 | ★★★★☆ |
| Upstage Universal IE | 한국어 문서 처리에 적합 | 사용자 정의 스키마 | 전문 문서 AI 기반 정보 추출 | ★★★★★ |
| CLOVA Receipt OCR | 한국 영수증 특화 | 사전 정의 필드 | 신뢰도, 국내 영수증 특화 | ★★★★★ |
| Azure Receipt | 한국어 영수증 지원 | 사전 정의 필드 | 신뢰도·이미지 위치 반환 | ★★★★☆ |
| PaddleOCR | 한국어 OCR 모델 활용 가능 | 추가 파싱 필요 | 로컬 실행 가능, 위치 정보 활용 | ★★★☆☆ |
| Donut CORD 모델 | 한국 영수증 별도 평가 필요 | 직접 JSON 생성 | OCR 없이 이미지에서 구조 예측 | ★★☆☆☆ |

별점은 **해커톤 일정과 구현 난이도를 기준으로 한 추정 평가**다.

CLOVA 특화 OCR은 사전 승인 절차가 있으므로 현재 이미 사용할 수 있는 API 키가 있는지에 따라 적합성이 달라진다.

출처 [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Upstage IE](https://console.upstage.ai/ko/docs/capabilities/extract/universal-extraction), [CLOVA 특화 모델 설정](https://guide.ncloud-docs.com/docs/clovaocr-document)

---

### 6.2 멀티모달 LLM 정확도 비교 자료

2026년에 공개된 인쇄 문서 구조화 추출 비교 실험에서는 영수증 유형에 대해 다음과 같은 결과가 보고되었다.

| 모델 | 영수증 구조화 추출 점수 |
|---|---:|
| Claude 4.6 Opus | 99.06% |
| Gemini 3 Flash Preview | 98.87% |
| GPT-5.4 | 98.74% |
| Gemini 3.1 Pro Preview | 98.25% |
| Claude 4.5 Sonnet | 96.01% |

이 자료는 일본어 문서를 포함한 독립적인 비교 실험이다. 서비스별 한국 사업자번호, 승인번호, 공급가액 추출 정확도를 보장하는 수치는 아니다.

출처 [Comparing 5 models on structured extraction from printed business documents](https://nyosegawa.com/en/posts/structured-ocr-evaluation/)

보다 광범위한 학술 벤치마크인 OCRBench v2의 영어 비공개 데이터 Extraction 항목에서는 다음 결과를 보고했다.

| 모델 | Extraction 점수 |
|---|---:|
| Gemini 1.5 Pro | 89.5 |
| GPT-4o | 87.4 |
| Claude 3.5 Sonnet | 86.9 |
| GPT-4o-mini | 85.4 |

해당 점수는 영수증을 포함한 여러 문서의 정보 추출 능력 평가이며, 한국 영수증만의 성능 비교는 아니다.

출처 [OCRBench v2, NeurIPS 2025](https://papers.nips.cc/paper_files/paper/2025/file/8c2e6bb15be1894b8fb4e0f9bcad1739-Paper-Datasets_and_Benchmarks_Track.pdf)

### 6.3 오픈소스 OCR

| 프로젝트 | 특징 | 활용 방법 |
|---|---|---|
| Donut | 별도 OCR 엔진 없이 이미지에서 구조화 데이터 생성 | 사전 학습 영수증 모델 실행 |
| PaddleOCR | 텍스트 인식, 좌표 추출, 문서 구조 분석 | OCR 결과에서 사업자번호·금액 추출 및 bbox 표시 |
| CORD | 영수증 이미지와 의미 구조 라벨을 제공하는 데이터셋 | 구조화 추출 모델 개발 및 테스트 |

CORD는 주로 인도네시아 영수증 기반 데이터셋으로 국내 사업자등록번호와 카드 승인번호 검증 요구사항을 충족하려면 별도 평가 데이터가 필요하다.

출처 [Donut 논문](https://arxiv.org/abs/2111.15664), [CORD GitHub](https://github.com/clovaai/cord), [PaddleOCR KIE](https://www.paddleocr.ai/v2.9/en/ppstructure/model_train/train_kie.html)

---

### 6.4 권장 데이터 모델

거래처, 사업자번호, 날짜, 승인번호, 금액, 주소는 영수증에서 추출하고, 참석자·사용목적·프로젝트는 사용자 입력 및 ERP API로 채운다.

```typescript
interface Receipt {
  id: string;
  employeeId: string;
  imageUrl: string;

  businessNumber: string | null;
  merchantName: string | null;
  transactionDate: string | null;
  approvalNumber: string | null;
  cardLast4: string | null;

  totalAmount: number | null;
  taxableSupplyAmount: number | null;
  exemptAmount: number | null;
  vatAmount: number | null;
  expenseAmount: number | null;

  address: string | null;
  region: string | null;

  internalAttendees: string[];
  externalAttendees: string[];
  totalAttendees: number;

  accountCode: string | null;
  subAccountCode: string | null;
  projectId: string | null;

  currency: string;
  isOverseas: boolean;

  confirmedByUser: boolean;
  confirmedAt: string | null;
}
```

확장 가능한 필드 단위 추출 정보의 구조는 다음과 같다.

```typescript
interface ExtractedField<T> {
  value: T | null;
  rawText: string | null;
  confidence: number | null;

  bbox: [number, number, number, number] | null;

  source:
    | "OCR"
    | "AI"
    | "USER"
    | "ERP"
    | "CALCULATED";
}
```

OCR 모델이 제공하는 신뢰도와 LLM의 자체 판단 점수는 특성이 다르다. LLM만 사용하는 경우에는 필드 미확인, 산술 검증 실패, 원본 근거 부족을 기반으로 검토 필요 상태를 표시하는 것이 적절하다.

### 6.5 LLM 시스템 프롬프트 예시

```text
당신은 기업 회계 영수증 정보 추출 전문가입니다.

영수증 이미지에서 명시적으로 확인할 수 있는
정보를 지정된 JSON Schema에 따라 추출하세요.

1. 사업자등록번호와 승인번호는 문자열로 반환합니다.
2. 금액은 쉼표와 통화 기호를 제거한 숫자로 반환합니다.
3. 확인할 수 없는 정보는 null로 반환합니다.
4. 총 결제금액과 과세 공급가액, 면세금액,
   부가세를 독립적으로 추출합니다.
5. 각 필드의 원본 인쇄 문구를 함께 반환합니다.
6. 사업자번호와 승인번호를 임의로 생성하지 않습니다.
7. 동일한 영수증의 할인 전후 금액을 구분합니다.
8. 해외 영수증인 경우 통화와 현지 세금을 추출합니다.
9. 사용목적은 가능한 계정과목 목록에서 추천합니다.
10. 정보가 불명확하면 사용자 확인 대상으로 표시합니다.
```

부가세 계산, 사업자번호 체크섬, ERP 대사, 정책 판정은 서버에서 결정적으로 처리한다.

### 6.6 권장 시스템 구성

```mermaid
flowchart TD
    A["모바일 영수증 촬영"] --> B["멀티모달 AI 구조화 추출"]
    B --> C["사업자번호 및 금액 검증"]
    C --> D["사용자 확인 화면"]
    E["ERP 사원 검색 API"] --> D
    F["ERP 프로젝트 API"] --> D
    D --> G["확인 및 제출"]
    G --> H["영수증 DB"]
    H --> I["사원 내역 및 엑셀"]
    H --> J["관리자 AI 분석"]
    K["ERP 전표 API"] --> L["전표 매칭"]
    J --> L
    L --> M["필드별 대사 및 차액 표시"]
    M --> N["관리자 검증결과 확인"]
```

| 구성요소 | 기술 제안 |
|---|---|
| 프론트엔드 | Next.js, TypeScript |
| 모바일 지원 | 반응형 웹, 카메라 파일 입력 |
| AI | 사용 가능한 멀티모달 LLM API |
| DB | Supabase 또는 SQLite |
| 이미지 | Supabase Storage 또는 서버 저장소 |
| 외부 연동 | 서버 API Route |
| 엑셀 출력 | SheetJS |
| 검증 엔진 | TypeScript 순수 함수 |
| ERP 연동 | 제공된 API 인터페이스 |

브라우저에서 다음 방식으로 모바일 카메라 촬영 화면을 호출할 수 있다.

```html
<input
  type="file"
  accept="image/*"
  capture="environment"
/>
```

---

## 7. 심사 기준에 맞춘 차별화 아이디어

### 7.1 차별화 아이디어 18개

우선순위는 당일 개발을 위한 제안이다.

| # | 아이디어 | 구현 내용 | 기존 서비스 근거 | 우선순위 |
|---:|---|---|---|---|
| 1 | 촬영 후 원터치 확인 | AI 추출 결과를 한 화면에 채우고 확인 후 제출 | [SAP ExpenseIt](https://learning.sap.com/courses/getting-started-with-expense-using-the-concur-mobile-app/using-expenseit-to-convert-receipts-into-expenses_ddf67267-6758-4f4a-b03d-471c75592ffa) | P0 |
| 2 | 필드별 검토 필요 강조 | 미인식·저신뢰 필드만 노란색 표시 | [Mindee](https://www.mindee.com/product/receipt-ocr-api) | P0 |
| 3 | 영수증 원본과 입력폼 동시 표시 | 모바일에서는 접이식, PC에서는 좌우 배치 | [Mindee](https://www.mindee.com/product/receipt-ocr-api) | P0 |
| 4 | ERP 자동 매칭 | 승인번호로 대응 전표 탐색 | [Expensify](https://help.expensify.com/articles/new-expensify/reports-and-expenses/Why-Expenses-Duplicate) | P0 |
| 5 | 불일치 셀 색상 표시 | 영수증과 ERP 값을 나란히 표시하고 차액 계산 | [Rydoo](https://help.rydoo.com/hc/en-be/articles/8176452748956-Manually-match-transactions) | P0 |
| 6 | 지능형 불일치 설명 | 어떤 필드에서 얼마 차이가 발생했는지 자동 설명 | [SAP Intelligent Audit](https://www.sap.com/korea/products/spend-management/concur-expense-intelligent-audit.html) | P0 |
| 7 | 부가세 산술 검증 | 총액·공급가액·면세·부가세 관계 즉시 확인 | [SAP Intelligent Audit](https://www.sap.com/korea/products/spend-management/concur-expense-intelligent-audit.html) | P0 |
| 8 | 사업자번호 검증 배지 | 체크섬 및 국세청 API 상태를 각각 표시 | [국세청 API](https://www.data.go.kr/data/15081808/openapi.do) | P0 |
| 9 | 자동 계정과목 추천 | 거래처·품목에 따라 식대, 소모품비, 교통비 추천 | [Navan](https://navan.com/product/expense-management) | P1 |
| 10 | 최근 프로젝트 추천 | 직원이 마지막으로 선택한 프로젝트 상단 배치 | [Ramp 회계 필드 자동화](https://support.ramp.com/submitting-receipts-memos-and-accounting-for-your-ramp-transactions/) | P1 |
| 11 | EUX 동반인원 검색 | ERP 사원검색 자동완성, 외부인 추가, 총인원 자동 계산 | [flex 인사정보 연계 비용관리](https://flex.team/blog/2024/12/03/flex-updatenote-2024-12-03) | P0 |
| 12 | 1인당 식대 실시간 검사 | 동반인원 변경 즉시 인당 비용 및 한도 표시 | [Navan 지출 정책](https://navan.com/product/expense-management) | P1 |
| 13 | 중복 영수증 감지 | 파일 해시, 승인번호, 금액 조합 검사 | [Veryfi](https://faq.veryfi.com/en/articles/11955205-duplicate-detection-and-similarity-check) | P1 |
| 14 | 원본 bbox 표시 | 입력 필드 클릭 시 이미지 해당 영역 강조 | [Mindee](https://www.mindee.com/product/receipt-ocr-api) | P1 |
| 15 | 관리자 예외 중심 대시보드 | 정상 내역, 불일치, 미매칭 중 필터 선택 | [Navan](https://navan.com/product/expense-management) | P1 |
| 16 | 원본·수정값 변경 이력 | AI 추출값과 사용자가 확인·수정한 값을 추적 | [Emburse](https://www.emburse.com/resources/receipt-management-process) | P1 |
| 17 | 해외 영수증 번역 | 원문·한글 거래처명·통화·원화 ERP 금액 표시 | [Zoho Expense](https://www.zoho.com/us/expense/expense-faqs/) | P2 |
| 18 | 실제 처리시간 및 클릭 수 계측 | 촬영 시점부터 제출까지 소요시간과 상호작용 수 측정 | [삼성SDS 재무 업무 자동화](https://www.samsungsds.com/kr/insights/ai-driven-business-automation.html) | P1 |

### 7.2 반드시 구현할 기능

실무적합성과 사용성의 배점이 각각 40점이므로 다음 기능을 우선 완성하는 것이 좋다.

| 구분 | 기능 |
|---|---|
| 사원 모바일 | 영수증 촬영·업로드 |
| 사원 모바일 | AI 필수 필드 자동 입력 |
| 사원 모바일 | 사용자 확인 및 수정 |
| 사원 모바일 | ERP 사원검색, 외부인 추가, 인원 계산 |
| 사원 모바일 | 계정과목·세부계정 선택 |
| 사원 모바일 | 프로젝트 API 연결 |
| 사원 웹 | 내 영수증 내역 조회 |
| 사원 웹 | 엑셀 다운로드 |
| 관리자 웹 | 사업자번호 검증 |
| 관리자 웹 | 과세·면세·공급가·부가세 검증 |
| 관리자 웹 | 시 단위 지역 추출 |
| 관리자 웹 | ERP 전표 자동 매칭 |
| 관리자 웹 | 항목별 불일치 색상 및 차액 표시 |
| 관리자 웹 | 검증결과 확인 |

### 7.3 목표 클릭 수

다음은 해커톤용 UX 목표이며 실제 측정값은 아니다.

| 사용자 동작 | 클릭 수 목표 |
|---|---:|
| 촬영 시작 | 1 |
| 촬영 또는 이미지 선택 | 1~2 |
| 동반인원 선택 | 1~3 |
| 사용목적 확인 | 1 |
| 프로젝트 확인 | 1 |
| 최종 확인 및 제출 | 1 |
| 합계 | 약 6~9회 |

최근에 사용한 프로젝트와 계정과목을 초기 추천값으로 표시해 추가 입력을 줄일 수 있다.

모바일에서 별도의 검토 단계로 여러 번 이동할 필요 없이 최종 확인 화면에서 모든 필수 항목을 수정하고 제출하도록 설계한다.

### 7.4 심사용 검증 데이터

| 테스트 | 영수증 조건 | 예상 결과 |
|---|---|---|
| A | 총액 55,000원, 공급가 50,000원, 부가세 5,000원 | 정상 |
| B | 총액 65,000원, 공급가 50,000원, 면세 10,000원, 부가세 5,000원 | 비용처리 60,000원 |
| C | 사업자번호 마지막 숫자 오류 | 체크섬 오류 |
| D | 영수증 55,000원, ERP 58,000원 | 총액 불일치 +3,000원 |
| E | 승인번호 동일, 거래처 불일치 | 거래처 검토 |
| F | 동일 영수증 두 번 등록 | 중복 의심 |
| G | 면세사업자, 부가세 미표시 | 면세 검증 |
| H | 간이과세자 영수증 | 관리자 검토 |
| I | 해외 영수증 100 USD | 해외 거래 분류, 국내 부가세 0 |
| J | ERP 대응 전표 2건 | 전표 선택 화면 |
| K | 사원검색 API 오류 | 검색 실패 및 재시도 표시 |

실제 인식 성능을 평가할 때는 아래 지표를 함께 기록한다.

```text
필드 정확도 = 정확하게 추출한 필드 수 / 평가 대상 필드 수

전건 정확도 = 모든 필수 추출 필드가 정확한 영수증 수
              / 전체 영수증 수

처리 시간 = 최종 제출 완료 시각 - 촬영 시작 시각
```

### 7.5 5분 발표 시나리오

| 시간 | 발표 내용 |
|---|---|
| 0:00~0:25 | 기존 영수증 입력과 ERP 비교 업무의 문제 |
| 0:25~1:30 | 모바일 촬영, AI 자동 추출, 참석자 입력, 최종 확인 |
| 1:30~2:00 | 사원 웹 화면 및 엑셀 다운로드 |
| 2:00~2:45 | 관리자의 사업자번호·세금·지역 자동 분석 |
| 2:45~3:45 | ERP 전표 매칭 및 금액 불일치 빨간색 표시 |
| 3:45~4:25 | 혼합 과세 영수증 또는 중복·정책 위반 탐지 |
| 4:25~5:00 | 실제 처리시간·클릭 수·필수 기능 구현 결과 |

가장 중요한 시연 화면은 **승인번호와 결제일이 일치한 전표의 금액 차이를 즉시 찾아낸 관리자 화면**이다.

---

## 8. 출처 목록

### 국내 제품 및 서비스

1. [SAP Concur Intelligent Audit](https://www.sap.com/korea/products/spend-management/concur-expense-intelligent-audit.html)
2. [SAP ExpenseIt 영수증 처리](https://help.sap.com/docs/concur-expense/concur-expense-standard-edition-administration-guides/receipt-processing)
3. [비즈플레이 공식 소개](https://www.bizplay.co.kr/bizpr_0002_01.act)
4. [비즈플레이 경리나라 연동](https://bizplay.gitbook.io/manual/erp/serp)
5. [웹케시 AI경리나라](https://www.serp.co.kr/home/home_1100.html)
6. [자비스 영수증 처리 고객센터](https://help.jobisbiz.co/hc/ko/articles/115002615393)
7. [flex 비용관리](https://flex.team/blog/2024/12/03/flex-updatenote-2024-12-03)
8. [시프티 전자결재](https://shiftee.io/ko/workflow)
9. [더존 Amaranth 10](https://www.douzone.com/product/amaranth10.jsp)
10. [더존 WEHAGO](https://www.douzone.com/product/bportal.jsp)
11. [삼성SDS 재무 경비 자동화 사례](https://www.samsungsds.com/kr/insights/ai-driven-business-automation.html)
12. [쿠콘 카드 매출내역 API](https://www.coocon.net/products/api/450)
13. [CLOVA OCR 영수증 특화 모델](https://guide.ncloud-docs.com/docs/clovaocr-document)
14. [CLOVA OCR 영수증 API](https://api-fin.ncloud-docs.com/docs/ai-application-service-ocr-ocrdocumentocr-receipt)
15. [Upstage Universal IE](https://console.upstage.ai/ko/docs/capabilities/extract/universal-extraction)
16. [Upstage 영수증 경비 추출 에이전트](https://www.upstage.ai/ko/use-cases/receipt-expense-approval)

### 해외 제품 및 서비스

17. [Expensify 중복 경비 검증](https://help.expensify.com/articles/new-expensify/reports-and-expenses/Why-Expenses-Duplicate)
18. [Ramp 영수증 제출과 매칭](https://support.ramp.com/submitting-receipts-memos-and-accounting-for-your-ramp-transactions/)
19. [Brex 영수증 관리](https://www.brex.com/support/receipts-for-expenses)
20. [Navan Expense Management](https://navan.com/product/expense-management)
21. [Emburse Expense OCR](https://help.chromeriver.com/hc/en-us/articles/18340580459789-Understanding-Expense-OCR)
22. [Emburse Receipt Management Process](https://www.emburse.com/resources/receipt-management-process)
23. [Dext 중복 탐지 규칙](https://help.dext.com/en/articles/841387-how-does-dext-decide-two-cost-items-are-duplicates)
24. [Zoho Expense](https://www.zoho.com/us/expense/expense-faqs/)
25. [Rydoo 수동 거래 매칭](https://help.rydoo.com/hc/en-be/articles/8176452748956-Manually-match-transactions)
26. [Veryfi Receipt OCR](https://www.veryfi.com/receipt-ocr-api/)
27. [Veryfi Duplicate Detection](https://faq.veryfi.com/en/articles/11955205-duplicate-detection-and-similarity-check)
28. [Mindee Receipt OCR](https://www.mindee.com/product/receipt-ocr-api)
29. [Google Document AI Processor List](https://docs.cloud.google.com/document-ai/docs/processors-list)
30. [Azure Document Intelligence](https://learn.microsoft.com/en-us/connectors/formrecognizer)
31. [AWS Textract AnalyzeExpense](https://docs.aws.amazon.com/textract/latest/APIReference/API_AnalyzeExpense.html)

### 국내 법령·공공데이터

32. [국세청 사업자등록정보 진위확인 및 상태조회](https://www.data.go.kr/data/15081808/openapi.do)
33. [사업자등록번호 체크섬 알고리즘](https://www.takahall.com/blog/dev/business-number-validation)
34. [부가가치세법](https://www.law.go.kr/법령/부가가치세법)
35. [법인세법](https://www.law.go.kr/법령/법인세법)
36. [법인세법 시행령 제41조](https://www.law.go.kr/법령/법인세법시행령/제41조)
37. [SGIS 주소·행정구역 API](https://sgis.mods.go.kr/developer/html/openApi/api/data.html)

### AI 기술 및 벤치마크

38. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
39. [OCRBench v2 연구 논문](https://papers.nips.cc/paper_files/paper/2025/file/8c2e6bb15be1894b8fb4e0f9bcad1739-Paper-Datasets_and_Benchmarks_Track.pdf)
40. [2026년 멀티모달 모델 문서 구조화 추출 비교](https://nyosegawa.com/en/posts/structured-ocr-evaluation/)
41. [Donut 연구 논문](https://arxiv.org/abs/2111.15664)
42. [CORD 영수증 데이터셋](https://github.com/clovaai/cord)
43. [PaddleOCR Key Information Extraction](https://www.paddleocr.ai/v2.9/en/ppstructure/model_train/train_kie.html)

---

**최종 제안**

이번 해커톤에서는 **한국 영수증에 특화된 AI 자동 입력과 근거 기반 ERP 전표 대사**를 핵심 기능으로 구성하는 것이 좋다.

특히 과세·면세 혼합 거래, 사업자등록번호 검증, 참석자 관리, ERP 금액 불일치 표시를 완성하면 실무적합성과 사용성 양쪽을 실제 화면으로 입증할 수 있다. 해외 영수증 번역과 추가적인 이상 거래 분석은 필수 기능을 완성한 이후 구현할 우선순위다.