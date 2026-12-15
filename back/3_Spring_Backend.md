# Spring Boot (백엔드) 기획서 · 요구사항 정의서

Spring Boot 파트는 앱이 호출하는 유일한 서버다. 사용자와 분석 기록을 Supabase에 저장하고, 사진을 Storage에 올리며, AI 분석은 FastAPI에 맡긴다. API는 5개(삭제 1개는 P1)다.

## 1. 기획

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | 전신·얼굴 사진을 Gemini 3.8 Flash로 분석해 코디 3세트를 추천하는 모바일 앱 (1인, 1박 2일) |
| 이 파트의 역할 | REST API 제공, 사용자·기록 관리, 사진 저장, FastAPI 호출, 오류 코드 통일 |
| 기술 | Java 17, Spring Boot 3.x, Gradle |
| 의존성 | Spring Web, Spring Data JPA, PostgreSQL Driver, Spring WebFlux(WebClient용), Validation, Lombok, springdoc-openapi-starter-webmvc-ui |
| 포트 | 8080 |
| 범위 밖 | 로그인·JWT, AI 프롬프트 로직(FastAPI 담당), 화면 |

### 패키지 구조

```text
com.example.coordi
├─ config/       # WebClient, Swagger, 멀티파트 설정
├─ user/         # UserController, UserService, User(엔티티), UserRepository
├─ analysis/     # AnalysisController, AnalysisService, Analysis, AnalysisRepository, DTO
├─ storage/      # SupabaseStorageClient (업로드, signed URL, 삭제)
├─ ai/           # AiClient (FastAPI 호출), AiResponse DTO
└─ common/       # ErrorCode, ApiException, GlobalExceptionHandler
```

## 2. 요구사항 정의

| ID | 요구사항 | 상세 | 우선순위 |
| --- | --- | --- | --- |
| BE-01 | 사용자 등록 | 기기 UUID가 처음이면 생성하고 접근 토큰을 한 번만 발급. 이미 있으면 그 토큰이 있어야 성별·키 갱신 | P0 |
| BE-02 | 사용자 인증 | 모든 `/api/analyses` 요청은 헤더 `Authorization: Bearer <token>` 필수, 없거나 틀리면 401. DB에는 토큰의 SHA-256만 저장 | P0 |
| BE-03 | 분석 요청 | 사진과 정보를 받아 FastAPI 호출 → 성공 시 Storage 업로드와 DB 저장 → 결과 반환 | P0 |
| BE-04 | 입력 검증 | 이미지 2MB 이하·JPEG/PNG, occasion·gender·style_prefs 허용 값 검사 | P0 |
| BE-05 | 기록 목록 | 내 분석을 최신순 20개, 썸네일은 2분짜리 signed URL | P0 |
| BE-06 | 기록 상세 | 분석 1건의 전체 결과. 다른 사용자의 기록이면 404 | P0 |
| BE-07 | 오류 형식 통일 | 모든 오류는 `{ errorCode, message }`로 반환 | P0 |
| BE-08 | 타임아웃 | FastAPI 호출 30초 | P0 |
| BE-09 | 비밀값 관리 | Supabase 키, DB 비밀번호, 내부 키는 환경 변수로만 주입 | P0 |
| BE-10 | Swagger | `/swagger-ui.html`에서 모든 API 테스트 가능 | P1 |
| BE-11 | 기록 삭제 | DB 행과 Storage 사진을 함께 삭제 | P1 |
| BE-12 | 사진 메타데이터 제거 | FastAPI 호출·업로드 전에 EXIF(GPS 등)·XMP·IPTC·PNG 텍스트 청크 제거. 회전 값만 남긴다 | P0 |

## 3. API 명세

공통: 응답은 JSON(camelCase). 단, `analysis`와 `outfits` 안의 키는 FastAPI가 만든 그대로(snake_case) 변환 없이 전달한다.

| 메서드 | 경로 | 요청 | 성공 응답 |
| --- | --- | --- | --- |
| POST | /api/users | JSON `{ "deviceId": "uuid", "gender": "male", "heightCm": 175 }` (갱신 시 헤더 `Authorization: Bearer <token>`) | 200 `{ "userId": "uuid", "token": "..." }` (token은 처음 등록할 때만) |
| POST | /api/analyses | multipart: `bodyImage`(필수), `faceImage`, `occasion`(필수), `stylePrefs`(쉼표 구분) + 헤더 `Authorization: Bearer <token>` | 201 `{ "analysisId", "createdAt", "bodyImageUrl", "analysis": {…}, "outfits": […] }` |
| GET | /api/analyses | 헤더 `Authorization: Bearer <token>` | 200 `[ { "analysisId", "thumbnailUrl", "bodyType", "occasion", "createdAt" } ]` |
| GET | /api/analyses/{id} | 헤더 `Authorization: Bearer <token>` | 200 `{ "analysisId", "createdAt", "bodyImageUrl", "occasion", "analysis": {…}, "outfits": […] }` |
| DELETE | /api/analyses/{id} | 헤더 `Authorization: Bearer <token>` | 204 (P1) |

오류 코드

| errorCode | HTTP | 발생 조건 | 앱에 보여줄 문구(message) |
| --- | --- | --- | --- |
| BAD_REQUEST | 400 | 필수값 누락, 허용되지 않은 값, 2MB 초과 | 입력값을 확인해 주세요 |
| UNAUTHORIZED | 401 | 토큰이 없거나 틀림, 또는 이미 등록된 기기를 토큰 없이 갱신 | 처음부터 다시 시작해 주세요 |
| NOT_FOUND | 404 | 분석이 없거나 내 것이 아님 | 기록을 찾을 수 없어요 |
| INVALID_PHOTO | 422 | FastAPI가 `valid=false` 반환 | FastAPI의 `reason` 그대로 |
| AI_PARSE_FAILED | 502 | FastAPI 502 | 분석에 실패했어요. 다시 시도해 주세요 |
| AI_UNAVAILABLE | 503 | FastAPI에 연결할 수 없음(서버 꺼짐, 주소 오류) | 분석 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요 |
| AI_TIMEOUT | 504 | FastAPI 504 또는 30초 초과 | 분석이 오래 걸리고 있어요. 다시 시도해 주세요 |
| INTERNAL_ERROR | 500 | 그 외 모든 예외 | 잠시 후 다시 시도해 주세요 |

### 토큰 처리 (앱)

- 처음 실행: 기기 UUID를 만들어 `POST /api/users` → 응답의 `token`을 SecureStore 같은 안전한 저장소에 보관한다. token은 다시 받을 수 없다.
- 이후 모든 `/api/analyses` 요청과 프로필 수정(`POST /api/users`)에 `Authorization: Bearer <token>`을 붙인다.
- 401 `UNAUTHORIZED`를 받으면 저장된 deviceId·token을 지우고 새 deviceId로 다시 등록한다(이전 기록은 볼 수 없다).
- DB 변경: `users`에 `token_hash text` 컬럼과 고유 인덱스 추가 (`alter table public.users add column token_hash text; create unique index users_token_hash_key on public.users (token_hash);`)

## 4. POST /api/analyses 처리 순서

1. `Authorization` 토큰으로 사용자 확인 (없거나 틀리면 `UNAUTHORIZED`)
2. 입력 검증 (`BAD_REQUEST`)
3. FastAPI `POST /ai/coordi` 호출: 이미지 바이트 + `gender`, `height_cm`, `occasion`, `style_prefs`, 헤더 `X-Internal-Key`
4. `valid=false`면 저장 없이 `INVALID_PHOTO` 반환 (사진을 올리지 않는다)
5. `analysisId`(UUID) 생성 → Storage에 `{userId}/{analysisId}_body.jpg`(얼굴 사진이 있으면 `_face.jpg`도) 업로드
6. `analyses`에 저장 (`status='done'`, `model='gemini-3.8-flash'`)
7. signed URL을 붙여 201 반환

MVP에서는 실패한 분석을 DB에 저장하지 않는다. `status`, `error_code` 컬럼은 확장용으로 둔다.

## 5. 외부 연동

### Supabase DB

- Session pooler 주소로 JDBC 연결, `spring.jpa.hibernate.ddl-auto=validate` (테이블은 Supabase 파트가 만든다)
- `analysis`, `outfits`(jsonb)는 `@JdbcTypeCode(SqlTypes.JSON)` + `JsonNode` 타입으로 매핑
- `style_prefs`(text[])는 `@JdbcTypeCode(SqlTypes.ARRAY)` + `String[]`

### Supabase Storage (REST, WebClient)

모든 요청에 헤더 `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`를 붙인다.

| 작업 | 요청 |
| --- | --- |
| 업로드 | `POST {SUPABASE_URL}/storage/v1/object/photos/{path}`, `Content-Type: image/jpeg`, 본문 = 이미지 바이트 |
| signed URL | `POST {SUPABASE_URL}/storage/v1/object/sign/photos/{path}`, 본문 `{ "expiresIn": 120 }` → 응답의 `signedURL`을 `{SUPABASE_URL}/storage/v1` 뒤에 붙여 완성 |
| 삭제 (P1) | `DELETE {SUPABASE_URL}/storage/v1/object/photos`, 본문 `{ "prefixes": ["{path}"] }` |

정확한 응답 형식은 Supabase Storage 공식 문서로 한 번 확인한다.

### FastAPI

- `POST {AI_SERVER_URL}/ai/coordi`, multipart, 헤더 `X-Internal-Key: <INTERNAL_API_KEY>`
- 응답 `{ valid, reason, analysis, outfits }`를 `AiResponse`로 받되, `analysis`·`outfits`는 `JsonNode`로 그대로 보관
- WebClient 응답 타임아웃 30초, 메모리 버퍼 5MB

## 6. 설정 (application.yml)

```yaml
server:
  port: 8080
spring:
  datasource:
    url: ${DB_URL}
    username: ${DB_USERNAME}
    password: ${DB_PASSWORD}
  jpa:
    hibernate:
      ddl-auto: validate
    open-in-view: false
  servlet:
    multipart:
      max-file-size: 2MB
      max-request-size: 5MB
supabase:
  url: ${SUPABASE_URL}
  service-role-key: ${SUPABASE_SERVICE_ROLE_KEY}
  bucket: photos
ai:
  base-url: ${AI_SERVER_URL:http://localhost:8000}
  internal-key: ${INTERNAL_API_KEY}
  timeout-sec: 30
```

| 환경 변수 | 받는 곳 |
| --- | --- |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | Supabase 파트 (Session pooler) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase 파트 |
| `AI_SERVER_URL` | FastAPI 주소 (로컬: `http://localhost:8000`) |
| `INTERNAL_API_KEY` | FastAPI와 같은 값 |

## 7. 완료 기준

- [ ] 서버가 뜨고 `ddl-auto=validate`가 Supabase 테이블과 맞아 오류가 없다
- [ ] Swagger에서 `POST /api/users` → `POST /api/analyses`(샘플 사진) 순서로 호출해 201과 코디 3세트를 받는다
- [ ] Supabase Table Editor에 행이, Storage `photos`에 사진이 생긴다
- [ ] `bodyImageUrl`을 브라우저에서 열면 사진이 보이고, 2분 뒤에는 만료된다
- [ ] 풍경 사진으로 요청하면 422 `INVALID_PHOTO`가 나오고 DB에 행이 생기지 않는다
- [ ] 다른 사용자의 토큰으로 상세 조회하면 404, 토큰 없이 호출하면 401이 나온다
- [ ] FastAPI를 끄고 요청하면 500이 아닌 정해진 오류 JSON이 나온다
