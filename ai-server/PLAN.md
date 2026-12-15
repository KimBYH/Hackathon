# FastAPI (AI 서버) 작업 현황

기준 문서: `../2_FastAPI_AI.md`. 백엔드 연동 기준은 `../coordi`(Spring)에 실제 구현된 코드다.
상태: ⬜ 시작 전 · 🔄 진행 중 · ✅ 완료 · ⛔ 막힘

---

## A. FastAPI 작업 체크리스트

### 0단계: 시작 전 확인

- [x] Python 3.11+ 설치 확인 (`python --version`)
- [x] Google AI Studio에서 `GEMINI_API_KEY` 발급
- [x] `INTERNAL_API_KEY`를 Spring과 같은 값으로 설정 → ✅ coordi/.env도 비어 있어서 48자 랜덤 키를 만들어 두 `.env`에 같은 값으로 넣음
- [ ] 테스트 사진 준비: 전신 5장 + 풍경 1장 + 상반신 1장 → `samples/` (깃 제외)
- [x] 설치한 `google-genai` 버전에서 `response_schema`, `thinking_level` 인자 이름 확인 → ✅ google-genai 3.9.0에 둘 다 있음 (모델명은 3단계 첫 호출 때 확인)

### 1단계: 프로젝트 뼈대

- [x] 폴더 구조 생성: `main.py`, `gemini_client.py`, `schemas.py`, `prompts/coordi_v1.txt`, `samples/`
- [x] `requirements.txt`: fastapi, uvicorn, google-genai, pydantic v2, python-multipart, python-dotenv
- [x] 가상환경 생성, 패키지 설치
- [x] `.env.example` (GEMINI_API_KEY, INTERNAL_API_KEY, GEMINI_TIMEOUT_SEC=25) 작성, `.env`·`samples/`·`.venv/`를 `.gitignore`에 추가
- [x] `GET /health` → `{ "status": "ok" }` (AI-09) → ✅ 실제 호출 확인
- [x] `uvicorn main:app --reload --port 8000` 후 `/docs` 열림 확인 → ✅ 200

### 2단계: 스키마와 프롬프트

- [x] `schemas.py`: 기획서 4장 Pydantic 모델 그대로 (AI-03, AI-04)
- [x] `valid=true`면 `analysis`·`outfits`가 반드시 있고, `outfits`는 정확히 3개인지 검사하는 검증 추가 (Spring은 이 경우를 AI_PARSE_FAILED로 처리함)
- [x] 첫 세트의 `occasion`이 요청한 값인지, 나머지 2세트는 다른 값인지 검사 (AI-04, `check_against_request`)
- [x] `prompts/coordi_v1.txt` 작성, 금지 항목(인종·나이·건강·체중·외모 평가) 포함 (AI-11)
- [x] 프롬프트 변수 채우기: 키 없음 → "미입력", 선호 스타일 없음 → "없음"

### 3단계: Gemini 호출 (gemini_client.py)

- [x] `Part.from_bytes`로 inline 전달, 순서는 [전신, (얼굴), 프롬프트] (AI-10)
- [x] mime_type은 업로드 파일의 실제 형식 사용 (`image/jpeg` 고정 금지, Spring이 PNG도 보냄)
- [x] structured output: `response_mime_type="application/json"`, `response_schema` (AI-05)
- [x] thinking level `low`, temperature 0.7
- [x] 검증 실패 시 1회 재시도, 또 실패하면 502 `AI_PARSE_FAILED` (AI-06) → ✅ 가짜 클라이언트로 확인. Gemini 429·503 오류도 1회 재시도
- [x] 타임아웃: 재시도 포함 전체 25초 넘으면 504 `AI_TIMEOUT` (AI-07) → ✅ 비동기 SDK(`client.aio`) + `asyncio.wait_for`, 남은 시간 6초 미만이면 재시도 생략. 가짜 클라이언트로 확인
- [x] 실제 Gemini 호출로 모델명 `gemini-3.8-flash`와 응답 형식 확인 → ✅ 모델은 존재하나 2026-12-15 오후 내내 503(과부하)
- [x] 대체 모델: 기본 모델이 503·무응답이면 재시도를 `GEMINI_FALLBACK_MODEL`(gemini-3.5-flash)로 → ✅ 실제로 동작 확인
  - SDK 자체 재시도 끔 (켜 두면 503을 혼자 재시도하느라 25초를 다 씀)
  - 대체 모델이 있으면 1차 시도는 최대 15초, 남은 시간은 대체 모델에
  - 끄려면 `.env`의 `GEMINI_FALLBACK_MODEL`을 비운다

### 4단계: 엔드포인트 (main.py)

- [x] `POST /ai/coordi` multipart 필드: `body_image`, `face_image`(선택), `gender`, `height_cm`(선택), `occasion`, `style_prefs`(선택) (AI-01)
- [x] 입력 검증: gender·occasion 허용 값, height 100~250, style_prefs 0~3개 허용 값, 파일 jpeg/png 2MB 이하 → 위반 시 422 (이미지 형식은 파일 시그니처로 판별)
- [x] `X-Internal-Key` 불일치·누락 → 401 `{ "error_code": "UNAUTHORIZED" }` (AI-08). `secrets.compare_digest` 사용, 입력 검증(422)보다 먼저 검사
- [x] 사진 부적합 → 200 `{ valid: false, reason, analysis: null, outfits: null }` (AI-02). reason은 앱에 그대로 보이므로 짧은 한국어 문장
- [x] 로깅: 요청 ID, 소요 시간, 결과 코드만. 사진 바이트·응답 원문은 남기지 않음 (AI-12)
- [x] 테스트: `tests/` 36개 통과 (가짜 Gemini, `.venv/Scripts/python -m pytest -q`)
- [x] GEMINI_API_KEY가 없으면 502가 아니라 500 + 오류 로그 (설정 문제로 드러나게)

### 5단계: 완료 기준 점검 (기획서 8장)

남은 항목은 `check_samples.py`로 한 번에 확인한다 (GEMINI_API_KEY와 `samples/` 사진 필요). 파일 이름이 `body*`이면 valid=true, `invalid*`이면 valid=false를 기대한다.


- [x] `/docs` Swagger 열림 (Authorize 버튼으로 `X-Internal-Key` 입력)
- [ ] 샘플 전신 5장 → 모두 200 + 스키마에 맞는 JSON (현재 1장 통과, 4장 더 필요)
- [x] 풍경 / 상반신 사진 → `valid=false` → ✅ 얼굴·발이 잘린 사진 2장 모두 valid=false, 이유 문구 자연스러움 ("머리부터 발끝까지 전신이 보이지 않아요.")
- [x] `X-Internal-Key` 없이 호출 → 401 (실제 서버로 확인)
- [ ] 평균 응답 시간 15초 이내 (5회 측정해서 기록)
- [ ] 응답에 인종·나이·체중 수치 같은 금지 항목 없음

---

## B. 백엔드(Spring) 연동 체크리스트

`coordi`의 `AiClient`, `WebClientConfig`, `application.yml`, `AllowedValues`, `ErrorCode`를 읽고 정리했다.
Spring 쪽은 연동 코드가 완성돼 있고, 실제 FastAPI 연동 테스트 2개만 남아 있다(`coordi/PLAN.md` 8단계).

### Spring이 이미 만들어 둔 것 (FastAPI가 맞춰야 할 계약)

| 항목 | Spring 구현 | FastAPI에서 할 일 |
| --- | --- | --- |
| 호출 주소 | `POST {AI_SERVER_URL}/ai/coordi`, 기본 `http://localhost:8000` | 포트 8000, 경로 `/ai/coordi` |
| 인증 헤더 | 모든 요청에 `X-Internal-Key` 자동 첨부 | 같은 키로 비교 |
| 이미지 필드 | `body_image`, `face_image` (snake_case), 파일명 `body_image.jpg` / `.png` | 같은 필드명으로 받기 |
| 이미지 형식 | 실제 형식에 맞는 Content-Type (`image/jpeg` 또는 `image/png`), EXIF 등 메타데이터는 이미 제거됨 | 업로드 Content-Type을 Gemini mime_type으로 사용 |
| 선택 필드 | `face_image`, `height_cm`, `style_prefs`는 값이 없으면 **필드 자체를 안 보냄** | 모두 `Optional`, 기본값 None |
| style_prefs | 쉼표로 이은 문자열 (`minimal,casual`) | `split(",")` 후 검증 |
| 허용 값 | gender `male/female/unspecified`, occasion `work/date/weekend/daily`, style 5종 중 0~3개 | 같은 목록 사용 |
| 응답 읽기 | `valid`, `reason`, `analysis`, `outfits`만 읽음. `analysis`·`outfits`는 snake_case 그대로 DB 저장·앱 전달 | 키 이름 기획서대로 snake_case 유지 |
| 타임아웃 | Spring은 30초에서 끊음 | FastAPI는 25초 안에 504를 돌려줘야 Spring이 정확한 코드를 받음 |
| 응답 크기 | 버퍼 5MB | 문제 없음 |

### Spring의 상태 코드 처리

| FastAPI 응답 | Spring 변환 | 앱이 받는 것 |
| --- | --- | --- |
| 200 `valid=true` + analysis·outfits 있음 | Storage 업로드 + DB 저장 | 201 |
| 200 `valid=true`인데 analysis/outfits 비어 있음 | AI_PARSE_FAILED | 502 |
| 200 `valid=false` | INVALID_PHOTO, FastAPI `reason` 그대로 노출 | 422 |
| 502 | AI_PARSE_FAILED | 502 |
| 504 또는 30초 초과 | AI_TIMEOUT | 504 |
| 연결 실패 (FastAPI 꺼짐) | AI_UNAVAILABLE | 503 |
| 401, 422 등 그 외 | INTERNAL_ERROR (서버 설정 문제로 간주) | 500 |

### 주의할 점

- [x] 재시도까지 합쳐 25초를 넘기면 안 된다. 1회차 20초 + 재시도 20초처럼 두면 Spring이 30초에서 먼저 끊고, FastAPI는 아무도 안 받을 Gemini 호출을 계속하게 된다 → **재시도 포함 전체 25초 예산**으로 구현 (남은 시간이 부족하면 재시도하지 않고 504)
- [x] FastAPI가 401·422를 내면 앱에는 500으로 보인다 → 연동 전에 키 값과 필드명을 반드시 일치시킬 것
- [x] `valid=false`의 `reason`은 사용자에게 그대로 보이는 문구다 (예: "전신이 보이지 않아요")
- [x] 기획서는 `image/jpeg` 고정 예시지만 Spring은 PNG를 PNG로 보낸다 → 예시 코드 그대로 쓰지 말 것

### 연동 테스트 (FastAPI 완성 후, Spring과 함께)

- [x] FastAPI(8000)와 Spring(8080) 동시 기동 → ✅ 2026-12-15 연동 테스트 (`ai-server/check_integration.py`, 19개 통과)
- [x] Spring Swagger에서 샘플 사진으로 `POST /api/analyses` → 201, 코디 3세트, Supabase 행·Storage 사진 생성 (`coordi/PLAN.md` 8단계 남은 항목 1)
- [x] 풍경 사진 → 422 INVALID_PHOTO, DB 행 없음 (`coordi/PLAN.md` 8단계 남은 항목 2)
- [x] PNG 사진 → 정상 분석 (Storage에도 PNG 그대로)
- [ ] 얼굴 사진 포함 / 미포함 둘 다 정상 (미포함만 확인, 얼굴 사진 샘플 없음)
- [x] 키·선호 스타일 없이 요청 → 정상 (선택 필드 생략 처리 확인)
- [x] 스타일 지정(amekaji,dandy) → 3세트 모두 고른 스타일 안, role null
- [x] 새 필드(current_style, style, role, price_min/max) Spring 저장·조회까지 그대로 전달
- [ ] FastAPI 끈 상태 → 503 AI_UNAVAILABLE (Spring 단독 확인 완료)
- [x] 연동 통과 후 `coordi/PLAN.md`의 남은 체크 2개 갱신

### 백엔드 파트에 전달하거나 같이 정할 것

- [ ] 기획서의 Gemini 예시 코드가 `image/jpeg`로 고정돼 있음 → 문서 수정 여부
- [ ] 공통 계약의 `error_code` 목록(`1_Supabase_DB.md`)에 Spring이 추가한 `AI_UNAVAILABLE`이 없음 → 문서 반영 여부

---

## C. 스타일 확장 (기획서에서 달라진 점)

### FastAPI: 완료

- [x] 선호 스타일 5종 → 12종: `minimal`(미니멀), `casual`(캐주얼), `street`(스트리트), `hiphop`(힙합), `amekaji`(아메카지), `preppy`(너드·프레피), `classic`(클래식), `dandy`(댄디), `sporty`(스포티), `gorpcore`(고프코어), `feminine`(페미닌), `vintage`(빈티지)
- [x] 응답 필드 추가 (모두 위 12종 코드 사용)
  - `analysis.current_style`: 사진 속 옷의 스타일, 판단 어려우면 null
  - `outfits[].style`: 세트의 스타일
  - `outfits[].role`: AI 추천 모드에서만 `keep`(지금 스타일 유지) / `extend`(조금 변화) / `try`(새 시도), 선택 모드면 null
- [x] 선택 모드(선호 스타일 있음): 3세트 모두 고른 스타일 안에서만 → 어기면 재시도
- [x] AI 추천 모드(선호 스타일 없음 = 앱의 "잘 모르겠어요"): role이 keep → extend → try 순서 → 어기면 재시도
- [x] 프롬프트: 오버핏 옷으로 체형이 가려지면 추측하지 않기, 아이템 이름은 "색상 + 핏·소재 + 종류" 검색어 형태
- [x] 아이템별 예상 가격대 `price_min`·`price_max`(원) 추가, 1천~200만 원·min ≤ max 검증 → 어기면 재시도
- [x] 테스트 49개 통과

### 다른 파트에 전달할 것

- [x] **Spring (필수)**: `AllowedValues.STYLE_PREFS`를 12종으로 변경 → ✅ 완료. 안 바꾸면 새 스타일을 고른 요청이 Spring에서 400으로 막힌다
- [x] ~~Spring 상품 검색 API (네이버 쇼핑)~~ → 네이버 쇼핑 검색 API가 2026-07-31 종료되어 취소. 쇼핑몰 검색 링크 + 예상 가격대로 변경 → `../5_Shopping_Links.md`
- [ ] **앱**: 가격대·세트 합계·쇼핑몰 버튼 → `../5_Shopping_Links.md`
- [ ] **앱**: 스타일 선택 12종 + "잘 모르겠어요(AI 추천)" 버튼(아무것도 안 보내면 됨), 결과에 스타일 태그와 role("지금 스타일 / 조금 변화 / 새 시도") 표시, 촬영 화면에 "몸에 붙는 옷을 입으면 더 정확해요" 안내
- [ ] **문서**: `1_Supabase_DB.md` 공통 계약의 style_prefs, `4_ReactNative_Frontend.md` 스타일 표, `2_FastAPI_AI.md` 응답 JSON 예시 갱신
- DB는 변경 없음 (`style_prefs`는 값 제약 없는 `text[]`, analysis·outfits는 jsonb라 새 필드가 그대로 저장됨)

---

## D. 사진 기준 완화 (머리 없어도 분석)

- [x] 기준: 머리~발 → **어깨~발목**. 머리·얼굴과 발은 없어도 된다
- [x] `analysis.skin_tone`을 선택 항목으로 변경 (보이는 피부가 부족하면 null)
- [x] 부적합 기본 문구: "어깨부터 발목까지 보이게 다시 찍어 주세요"
- [x] 테스트 57개 통과, 실제 Gemini 확인: 얼굴 없는 노란 트레이닝 사진 → valid=true + 코디 3세트, 앉아서 다리가 잘린 사진 → valid=false
- [x] **앱**: 촬영 안내에 "얼굴은 안 나와도 괜찮아요, 어깨부터 발목까지 보이게" 추가 (2026-12-15)
- [x] **앱**: `skin_tone`이 null이면 퍼스널 컬러에 "AI 판단 어려움 · 얼굴 사진을 더하거나 직접 골라 주세요" 표시 (2026-12-15)
- [ ] **문서**: `2_FastAPI_AI.md` AI-02(전신 기준)와 스키마의 `skin_tone` 갱신

### 첫 실제 응답에서 본 것 (2026-12-15)

- 형식: 스키마·스타일·role·가격대 모두 정상, 금지어 없음, 가격대 상식적 (셔츠 3.5~6.8만 원 등)
- 응답 시간 약 22초: 기본 모델(3.8)이 503·무응답이라 15초를 기다린 뒤 대체 모델(3.5, 약 7초)로 넘어감
- [x] `keep` 세트의 style이 current_style(sporty)이 아니라 minimal로 나옴 → 프롬프트 보완: keep의 style은 current_style과 같게, 상황에 맞게 다듬기 → ✅ 같은 사진 2회 모두 keep=sporty ("단정한 스포티 오피스룩")
- [x] ~~모델 기록 불일치~~ → 하지 않기로 함 (별도 Gemini API 사용 예정). 참고: Spring `Analysis.MODEL`이 "gemini-3.8-flash"로 고정 저장됨. 대체 모델이 답해도 3.8로 기록된다 → FastAPI가 실제 모델을 응답 헤더(`X-AI-Model`)로 주고 Spring이 저장하도록 변경 검토

### 토큰 사용량 기록 (2026-12-15)

- [x] Gemini 호출마다 INFO 로그 한 줄: `req=… model=… tokens in=3400(text=2300,image=1100) out=1500 think=600 total=5500`
  - in: 입력 전체(프롬프트 + 응답 스키마 + 사진), out: 응답 본문, think: 생각 토큰(출력 요금), total: 합계
  - 숫자만 기록, 사진·응답 내용은 남기지 않음 (AI-12)
  - 응답 검증 **전에** 기록 → 형식 오류로 재시도한 회차도 남음. 시간 초과로 끊긴 회차는 응답이 없어 기록되지 않음
- [x] 테스트 3개 추가 (형식, 값 없음, 실패 회차 기록) → 60개 통과
- [ ] 키 적용 후 실측: 사전 추정치 1회 약 5천~9천 토큰 (입력 3천~4.7천 + 출력·생각 1.3천~3.8천)

### 사진 판정 완화 (2026-12-15, 새 키 · gemini-3.8-flash 단독)

- 문제: 3.8이 노란 트레이닝 사진(가슴 아래~정강이, 어깨 없음)을 3회 모두 부적합 판정. 3.5는 통과 → 3.8이 "어깨부터 발목까지" 규칙을 엄격히 적용
- [x] 프롬프트 규칙 1 변경: 서서 가슴 부근~정강이·발목 부근이 보여 비율을 가늠할 수 있으면 valid. 애매하면 valid로 보고 보이는 범위만 분석. valid=false는 사람 없음 / 여러 명 / 앉음·무릎 위 잘림 / 상반신만·하반신만일 때만
- [x] 규칙 2 추가: 어깨가 안 보이면 어깨 너비를 추측하지 않음
- [x] 실측 3회씩: 노란 트레이닝 3/3 코디 3세트(10.8~14.6초), 카멜 자켓(앉음) 3/3 부적합("서서 … 찍어 주세요")
- [x] 실측 토큰: 정상 분석 약 3,640~3,740 (입력 2,204 = 글자 1,140 + 사진 1,064, 출력 1,430~1,540, 생각 0) / 부적합 약 2,300~2,500

## E. 입력·응답 확장 / 아바타 / 이미지 (2026-12-15)

### 체형 고민 · 체감 기온 · 하객룩 · 캡슐 아이템
- [x] 입력 `body_concern`(legs/shoulder/belly/skinny/height), `feels_like_c`(-30~45), occasion `wedding`
- [x] 응답 `analysis.concern_advice`, `analysis.weather_tip`, `analysis.capsule_item`(필수) + 프롬프트 규칙 12~14
- [x] 보낸 입력에 맞는 필드가 없으면 재시도, 보내지 않았는데 채워 오면 비움 (`check_against_request`)

### 3단계: 아바타 분석 `POST /ai/coordi/avatar` (JSON)
- [x] 입력: gender, height_cm, build(slim/standard/athletic/curve), skin(pale/natural/sand/bronze), occasion, style_prefs[], body_concern, feels_like_c
- [x] 프롬프트: `prompts/coordi_avatar_head.txt`(규칙 1~2 대체) + coordi_v1.txt의 규칙 3부터 그대로
- [x] 이미지 없이 글만 보냄. valid=false가 오면 재시도. face_shape·current_style은 null, skin_tone은 고른 값으로 덮어씀
- [x] 실측: 23.8초 (하객룩 3세트 정상)

### 4·5단계: 이미지 `POST /ai/outfit-image` (JSON), `POST /ai/fitting` (multipart)
- [x] 모델 `GEMINI_IMAGE_MODEL`(기본 gemini-3.1-flash-image), 시간 `GEMINI_IMAGE_TIMEOUT_SEC`(기본 50), 재시도 없음(비용)
- [x] 성공: `image/jpeg` 바이트 (Pillow로 긴 변 1280px·JPEG 다시 저장, 메타데이터 제거, 2MB 이하)
- [x] 실패: 이미지 없음(안전 필터 등)·Gemini 오류 → 502 `IMAGE_FAILED`, 시간 초과 → 504 `AI_TIMEOUT`
- [x] 코디 이미지: 사람·마네킹 없는 플랫레이, 목록 외 아이템·글자·로고 금지, 3:4
- [x] 가상 피팅: 전신 사진 + 코디 → 얼굴·체형·자세·배경 유지하고 옷만 교체, 원본 비율
- [x] 실측: 코디 이미지 8.7초(88KB), 가상 피팅 9.0초(111KB). 이미지 출력 약 1,500토큰 ≈ 장당 0.09달러
- [x] 테스트 24개 추가 → 96개 통과
