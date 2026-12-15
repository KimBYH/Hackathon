# FastAPI (AI 서버) 기획서 · 요구사항 정의서

FastAPI 파트는 사진과 사용자 정보를 받아 Gemini 3.8 Flash를 한 번 호출하고, 검증된 JSON(사진 유효성 + 체형 분석 + 코디 3세트)을 돌려주는 AI 전용 서버다. DB와 Storage에는 접근하지 않으며, Spring만 이 서버를 호출한다.

## 1. 기획

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | 전신·얼굴 사진을 Gemini 3.8 Flash로 분석해 코디 3세트를 추천하는 모바일 앱 (1인, 1박 2일) |
| 이 파트의 역할 | 프롬프트 조립 → Gemini 호출 → 응답 JSON 검증 → Spring에 반환 |
| 호출하는 쪽 | Spring Boot (내부 호출 전용, 앱이 직접 호출하지 않음) |
| 기술 | Python 3.11+, FastAPI, uvicorn, google-genai, pydantic v2, python-multipart, python-dotenv |
| 포트 | 8000 |
| 범위 밖 | DB 저장, 사진 보관, 사용자 관리, 이미지 생성 |

### 폴더 구조

```text
ai-server/
├─ main.py              # FastAPI 앱, 라우터
├─ gemini_client.py     # Gemini 호출, 재시도
├─ schemas.py           # Pydantic 응답 스키마
├─ prompts/
│  └─ coordi_v1.txt     # 시스템 프롬프트
├─ samples/             # 테스트용 사진 5장 (깃에 올리지 않음)
├─ requirements.txt
└─ .env.example
```

## 2. 요구사항 정의

| ID | 요구사항 | 상세 | 우선순위 |
| --- | --- | --- | --- |
| AI-01 | 코디 추천 API | `POST /ai/coordi`로 사진과 정보를 받아 결과 JSON 반환 | P0 |
| AI-02 | 사진 유효성 판정 | 전신(머리~발)이 안 보이거나 사람이 없으면 `valid=false`와 이유 반환 | P0 |
| AI-03 | 체형·얼굴형 분석 | 체형 타입, 어깨·허리·다리 비율, 얼굴형, 피부 톤 밝기와 웜/쿨 | P0 |
| AI-04 | 코디 3세트 | 첫 세트는 요청한 occasion, 나머지 2세트는 다른 상황. 세트당 아이템 3~5개 | P0 |
| AI-05 | 구조화 출력 | Gemini structured output(JSON 스키마 지정) 사용 | P0 |
| AI-06 | 응답 검증·재시도 | Pydantic 검증 실패 시 1회 재시도, 다시 실패하면 `AI_PARSE_FAILED` | P0 |
| AI-07 | 타임아웃 | Gemini 호출 25초 초과 시 `AI_TIMEOUT` | P0 |
| AI-08 | 내부 인증 | 헤더 `X-Internal-Key`가 환경 변수와 다르면 401 | P0 |
| AI-09 | 헬스 체크 | `GET /health` → `{ "status": "ok" }` | P1 |
| AI-10 | 얼굴 사진 반영 | `face_image`가 오면 두 번째 이미지로 함께 전달, 없으면 전신 사진만 사용 | P1 |
| AI-11 | 분석 금지 항목 | 인종, 나이, 건강 상태, 체중 수치, 외모 평가는 출력하지 않음(프롬프트로 금지) | P0 |
| AI-12 | 로깅 | 요청 ID, 소요 시간, 성공/실패 코드만 기록. 사진 바이트와 응답 원문은 기록하지 않음 | P1 |

## 3. API 계약

### POST /ai/coordi

요청: `multipart/form-data`, 헤더 `X-Internal-Key: <INTERNAL_API_KEY>`

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| body_image | file (jpeg/png, 2MB 이하) | 예 | 전신 사진 |
| face_image | file (jpeg/png, 2MB 이하) | 아니요 | 얼굴 정면 사진 |
| gender | string | 예 | `male` / `female` / `unspecified` |
| height_cm | int | 아니요 | 100~250 |
| occasion | string | 예 | `work` / `date` / `weekend` / `daily` |
| style_prefs | string | 아니요 | 쉼표 구분, `minimal,casual,street,classic,sporty` 중 0~3개 |

응답 코드

| 상태 | 본문 | 의미 |
| --- | --- | --- |
| 200 | 아래 응답 JSON (`valid: true`) | 분석 성공 |
| 200 | `{ "valid": false, "reason": "전신이 보이지 않아요", "analysis": null, "outfits": null }` | 사진 부적합 → Spring이 `INVALID_PHOTO`로 변환 |
| 401 | `{ "error_code": "UNAUTHORIZED" }` | 내부 키 불일치 |
| 422 | FastAPI 기본 검증 오류 | 필드 누락·형식 오류 |
| 502 | `{ "error_code": "AI_PARSE_FAILED" }` | 재시도 후에도 JSON 검증 실패 |
| 504 | `{ "error_code": "AI_TIMEOUT" }` | Gemini 응답 25초 초과 |

### 응답 JSON (200, valid=true)

```json
{
  "valid": true,
  "reason": null,
  "analysis": {
    "body_type": "역삼각형",
    "body_type_desc": "어깨가 넓고 하체가 슬림한 편",
    "proportions": { "shoulder": "넓음", "waist": "보통", "leg": "긴 편" },
    "face_shape": "계란형",
    "skin_tone": { "brightness": "밝음", "undertone": "쿨" },
    "recommended_fits": ["세미 와이드 하의", "정핏 상의"],
    "recommended_colors": ["네이비", "차콜", "아이스 블루"],
    "strengths": ["긴 다리 라인을 살리는 하이웨이스트"]
  },
  "outfits": [
    {
      "title": "깔끔한 출근룩",
      "occasion": "work",
      "items": [
        { "category": "top", "name": "화이트 옥스포드 셔츠", "color": "화이트" },
        { "category": "bottom", "name": "세미 와이드 슬랙스", "color": "차콜" },
        { "category": "shoes", "name": "더비 슈즈", "color": "블랙" }
      ],
      "reason": "넓은 어깨는 정핏 셔츠로 정돈하고, 와이드 슬랙스로 상하체 균형을 맞춘다."
    }
  ]
}
```

값은 형식 설명용 예시이며, `outfits`는 항상 3개다.

## 4. Pydantic 스키마 (schemas.py)

```python
from typing import Literal, Optional
from pydantic import BaseModel, Field

class Proportions(BaseModel):
    shoulder: str
    waist: str
    leg: str

class SkinTone(BaseModel):
    brightness: str
    undertone: Literal["웜", "쿨", "뉴트럴"]

class Analysis(BaseModel):
    body_type: str
    body_type_desc: str
    proportions: Proportions
    face_shape: Optional[str] = None
    skin_tone: SkinTone
    recommended_fits: list[str] = Field(min_length=1, max_length=5)
    recommended_colors: list[str] = Field(min_length=1, max_length=6)
    strengths: list[str] = Field(max_length=3)

class Item(BaseModel):
    category: Literal["top", "bottom", "outer", "shoes", "accessory"]
    name: str
    color: str

class Outfit(BaseModel):
    title: str
    occasion: Literal["work", "date", "weekend", "daily"]
    items: list[Item] = Field(min_length=3, max_length=5)
    reason: str

class CoordiResponse(BaseModel):
    valid: bool
    reason: Optional[str] = None
    analysis: Optional[Analysis] = None
    outfits: Optional[list[Outfit]] = Field(default=None, min_length=3, max_length=3)
```

## 5. Gemini 호출 설정

| 항목 | 값 |
| --- | --- |
| 모델 | `gemini-3.8-flash` |
| thinking level | `low` (품질이 부족할 때만 `medium`) |
| 응답 형식 | `response_mime_type="application/json"`, `response_schema=CoordiResponse` |
| 이미지 전달 | inline 바이트(`Part.from_bytes`), Files API 사용 안 함 |
| temperature | 0.7 |
| 호출 순서 | [전신 이미지, (얼굴 이미지), 프롬프트 텍스트] |

```python
from google import genai
from google.genai import types

client = genai.Client()  # GEMINI_API_KEY 환경 변수 사용

def call_gemini(body: bytes, face: bytes | None, prompt: str) -> CoordiResponse:
    parts = [types.Part.from_bytes(data=body, mime_type="image/jpeg")]
    if face:
        parts.append(types.Part.from_bytes(data=face, mime_type="image/jpeg"))
    parts.append(prompt)
    res = client.models.generate_content(
        model="gemini-3.8-flash",
        contents=parts,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=CoordiResponse,
            thinking_config=types.ThinkingConfig(thinking_level="low"),
            temperature=0.7,
        ),
    )
    return CoordiResponse.model_validate_json(res.text)
```

SDK의 정확한 인자 이름은 설치한 `google-genai` 버전의 공식 문서로 한 번 확인한다.

## 6. 시스템 프롬프트 (prompts/coordi_v1.txt)

```text
너는 퍼스널 스타일리스트다. 사용자의 전신 사진(그리고 있다면 얼굴 사진)을 보고
체형과 얼굴형에 어울리는 코디를 추천한다.

[규칙]
1. 사진에 사람의 전신(머리~발)이 보이지 않으면 valid=false, reason에 이유를 쓰고
   analysis와 outfits는 null로 둔다.
2. 분석 대상은 체형, 신체 비율, 얼굴형, 피부 톤의 밝기와 웜/쿨 경향뿐이다.
3. 인종, 나이, 건강 상태, 체중 수치를 추정하지 않는다. 외모를 평가하거나 단점으로
   표현하지 않는다. "보완" 대신 "강조하면 좋은 점"으로 쓴다.
4. 코디는 정확히 3세트. 첫 세트는 occasion에 맞추고, 나머지 2세트는 다른 occasion.
5. 아이템은 한국 쇼핑몰에서 검색 가능한 일반 명사로 쓴다(브랜드명 금지).
6. 모든 텍스트는 한국어, 각 reason은 2문장 이내.
7. 반드시 지정된 JSON 스키마로만 답한다.

[사용자 정보]
성별: {gender} / 키: {height_cm} / 선호 스타일: {style_prefs} / 상황: {occasion}
```

## 7. 환경 변수 (.env.example)

| 키 | 설명 |
| --- | --- |
| `GEMINI_API_KEY` | Google AI Studio에서 발급 |
| `INTERNAL_API_KEY` | Spring과 공유하는 임의 문자열(32자 이상) |
| `GEMINI_TIMEOUT_SEC` | 기본 25 |

## 8. 완료 기준

- [ ] `uvicorn main:app --reload --port 8000` 실행 후 `http://localhost:8000/docs`(Swagger)가 열린다
- [ ] Swagger에서 샘플 전신 사진 5장으로 호출해 모두 200 + 스키마에 맞는 JSON을 받는다
- [ ] 풍경 사진이나 상반신 사진을 넣으면 `valid=false`가 나온다
- [ ] `X-Internal-Key` 없이 호출하면 401이 나온다
- [ ] 평균 응답 시간이 15초 이내다
- [ ] 응답에 인종·나이·체중 수치 같은 금지 항목이 없다
