# 영수증 관리 AI (AX 해커톤 세션1)

모바일에서 영수증을 찍으면 Claude가 항목을 읽어 채우고, 사용자가 확인해 제출합니다. 관리자는 웹에서 ERP 전표와 대사하고 검증을 확인합니다.

## 실행

```bash
cp .env.example .env   # ANTHROPIC_API_KEY, (선택) NTS_SERVICE_KEY 입력
npm install
npm run dev:all        # API :8787 + 웹 :5173 (휴대폰은 같은 Wi-Fi에서 http://<PC IP>:5173/m)
```

## 화면

| 경로 | 화면 |
|---|---|
| `/` | 역할 선택 (사원 / 관리자) |
| `/m` → `/m/register` | 모바일 촬영·확인·제출 |
| `/me` | 사원 사용내역, 엑셀 다운로드 |
| `/admin` | 대사 결과 목록 (불일치·확인 필요·중복·전표 없음·정상), 검증결과 엑셀 |
| `/admin/:id` | 원본·ERP 항목 비교, AI 분석, 국세청 조회, 검증 확인 후 다음 (J/K, D, Ctrl+Enter) |
| `/admin/erp` | ERP 전표 엑셀 불러오기 |

## 검증

```bash
npm test                                              # 사업자번호·대사 로직
DIR=test-receipts/web node --env-file=.env server/bench.ts   # 실제 영수증 사진 인식 정확도·속도
```

## 데이터

- 기준정보(사원, 프로젝트, 계정과목, ERP 전표 예시): `server/seed/*.json`
- 등록 데이터: `server/data/` (git 제외)
- 테스트 영수증 출처: `test-receipts/web/SOURCES.md`
