진행하기전에 작업을 진행해야 할 과정같은걸 리스트업해줘.
Read 3_Spring_Backend.md (149 lines)

Spring Boot 백엔드 작업 순서

0단계: 시작 전에 정할 것 (다른 파트와 맞추기)

다른 파트에 의존하는 값이 많아서, 코딩 전에 먼저 확인해야 합니다.

- [x] Supabase 파트에서 받을 것: users, analyses 테이블 DDL(컬럼명·타입·제약). ddl-auto=validate라서 엔티티가 한 글자라도 다르면 서버가 뜨지 않습니다.
- [x] Supabase 파트에서 받을 것: Session pooler JDBC URL, DB 계정, SUPABASE_URL, SERVICE_ROLE_KEY, 그리고 photos 버킷이 만들어졌는지(비공개 버킷인지). → ✅ .env 작성 완료 (새 프로젝트, ap-northeast-1)
- [x] FastAPI 파트와 맞출 것:
- /ai/coordi의 multipart 필드명(이미지 파트 이름이 body_image인지 bodyImage인지)
- 응답 JSON 형태
- INTERNAL_API_KEY 값
- [x] 허용 값 목록 확정: occasion, gender, style_prefs에 들어갈 수 있는 값이 이 문서에 없습니다. 이게 있어야 BE-04 검증을 만들 수 있습니다.

1단계: 프로젝트 뼈대

1. Spring Initializr로 프로젝트 생성: Java 17, Boot 3.x, Gradle, 문서에 적힌 의존성 7개.
2. 패키지 6개(config, user, analysis, storage, ai, common)를 만듭니다.
3. application.yml을 작성하고, 환경 변수는 .env나 IDE Run Configuration으로 넣습니다. .gitignore에 .env를 추가해서 비밀값이 커밋되지 않게 합니다.
4. 이 단계는 서버가 뜨고 DB 연결이 되는지만 확인하면 끝입니다.

2단계: 공통 오류 처리 (BE-07)

먼저 만들어 두면 이후 모든 단계에서 그대로 씁니다.

- [x] ErrorCode enum: 문서의 7개 코드, HTTP 상태, 화면 문구
- [x] ApiException
- [x] GlobalExceptionHandler가 처리할 예외
- ApiException
- MethodArgumentNotValidException, MissingServletRequestPartException, MissingRequestHeaderException → BAD_REQUEST
- MaxUploadSizeExceededException → BAD_REQUEST (따로 잡지 않으면 2MB 초과가 500으로 나갑니다)
- X-User-Id가 UUID 형식이 아닐 때 → BAD_REQUEST
- 그 외 Exception → INTERNAL_ERROR

3단계: 사용자 (BE-01, BE-02)

- [x] User 엔티티와 UserRepository를 만들고, 서버를 띄워 validate가 통과하는지 확인합니다. → ✅ validate 통과
- [x] POST /api/users: deviceId 기준으로 upsert하고 userId를 반환합니다.
- [x] 다른 서비스에서 재사용할 getUserOrThrow(userId) 메서드 → 없으면 USER_NOT_FOUND
- [x] Swagger(BE-10)도 이때 붙이면 바로 테스트할 수 있습니다. 의존성만 추가하면 거의 끝납니다.

4단계: 외부 클라이언트 (외부 연동만 따로 검증)

FastAPI 클라이언트 AiClient
- [x] WebClient Bean: 응답 타임아웃 30초, 버퍼 5MB
- [x] multipart 요청에 이미지와 gender, height_cm, occasion, style_prefs를 담고, 헤더에 X-Internal-Key를 붙입니다.
- [x] 결과별 오류 코드 매핑
- FastAPI 502 → AI_PARSE_FAILED
- FastAPI 504 또는 30초 초과 → AI_TIMEOUT
- 연결 실패(FastAPI가 꺼져 있음) → 문서에 코드가 없습니다. 정해야 합니다. AI_TIMEOUT을 재사용하거나 AI_UNAVAILABLE(503)을 새로 만들 수 있습니다.
- [x] AiResponse DTO: valid, reason, 그리고 JsonNode 타입의 analysis, outfits

Storage 클라이언트 SupabaseStorageClient
- [x] 업로드, signed URL, 삭제 3개 메서드를 만듭니다.
- [x] 공식 문서에서 응답 형식(signedURL 키, 경로 붙이는 방식)을 확인합니다. → ✅ 실제 Supabase로 확인 (signedURL, 일괄 서명의 error/path/signedURL)
- [x] 단독 테스트로 실제 사진을 올리고 URL을 브라우저에서 열어 봅니다. → ✅ 업로드 → signed URL로 인증 없이 조회 → 삭제 확인

5단계: 분석 요청 (BE-03, BE-04, 핵심 기능)

- [x] Analysis 엔티티를 만듭니다. jsonb 컬럼은 JsonNode, text[]는 String[]로 매핑하고 validate 통과를 확인합니다. → ✅ validate 통과
- [x] 입력 검증: 2MB 이하, JPEG/PNG만, occasion·stylePrefs 허용 값 검사
- [x] POST /api/analyses를 문서 4장 순서(1~7)대로 구현합니다.
- valid=false면 업로드하지 않고 422를 반환합니다.
- 업로드 후 DB 저장이 실패하면 올린 사진을 지우는 보상 처리를 할지 정합니다. 안 하면 Storage에 고아 파일이 남습니다.
- [x] 응답의 analysis와 outfits가 snake_case 그대로 나가는지 확인합니다.

6단계: 조회 (BE-05, BE-06)

- [x] GET /api/analyses: 내 기록을 최신순 20개(findTop20ByUserIdOrderByCreatedAtDesc)로 가져오고, 썸네일 signed URL을 붙입니다.
- 건마다 호출하면 요청이 20번 나갑니다. Storage의 여러 경로 일괄 서명 API를 쓰면 한 번에 끝납니다.
- [x] GET /api/analyses/{id}: findByIdAndUserId로 조회하고, 없으면 NOT_FOUND를 반환합니다. 다른 사용자의 기록이어도 같은 404입니다.

7단계: P1 작업 (시간 남으면)

- [x] DELETE /api/analyses/{id}: DB 행과 Storage 사진(body와 face)을 함께 삭제합니다.
- [x] Swagger 설명 정리: 인증 입력, multipart 파일 업로드 UI → 9단계에서 X-User-Id 대신 Authorize(Bearer 토큰) 버튼으로 바뀜

8단계: 완료 기준 점검

문서 7장 체크리스트 7개를 순서대로 직접 확인합니다. 특히 아래 3개가 잘 빠집니다.
- 풍경 사진 → 422가 나오고 DB 행이 생기지 않는다
- 다른 사용자의 토큰으로 상세 조회 → 404 (9단계 이후 기준)
- FastAPI를 끈 상태 → 정해진 오류 JSON (0단계·4단계에서 정한 코드)

- [x] 서버 기동, ddl-auto=validate 통과 (실제 Supabase, ap-northeast-1)
- [x] 실제 DB·Storage로 사용자 등록, 목록·상세, 401/404, Storage 업로드·서명·삭제 확인
- [x] FastAPI를 끈 상태 → 503 AI_UNAVAILABLE (실제 서버로 확인)
- [x] 422 INVALID_PHOTO, 2MB 초과 400, DB 저장 실패 시 사진 삭제 → 통합 테스트(가짜 FastAPI·Storage)로 확인
- [x] 실제 FastAPI 연동: 샘플 사진으로 201과 코디 3세트, Table Editor에 행·Storage에 사진 생성 확인 → ✅ 2026-12-15 연동 테스트 (`ai-server/check_integration.py`, 19개 통과)
- [x] 실제 FastAPI 연동: 풍경 사진 → 422, DB 행 없음 (다리가 잘린 사진으로 확인)

기획서와 맞지 않는 부분 (작업 전에 결정 필요)

1. PNG 처리: PNG도 허용하는데 저장 경로는 _body.jpg, Content-Type은 image/jpeg로 고정돼 있습니다. 확장자와 Content-Type을 실제 파일에 맞출지, 아니면 그대로 둘지 정해야 합니다.
   → ✅ 결정: 파일 시그니처로 형식을 판별하고 확장자·Content-Type을 실제 형식에 맞춤(_body.png)
2. FastAPI 연결 실패 시 오류 코드가 정의돼 있지 않습니다 (위 4단계).
   → ✅ 결정: AI_UNAVAILABLE(503) 추가, 기획서 오류 코드 표에 반영
3. 허용 값 목록(occasion, gender, style_prefs)이 문서에 없습니다.
   → ✅ 1_Supabase_DB.md "공통 계약" 값 사용
4. DB 연결 주소: Supabase pooler 주소가 5432(Session)인지 확인합니다. 6543(Transaction)이면 JDBC URL에 prepareThreshold=0이 필요합니다.
   → ✅ Session pooler 5432 사용

9단계: 보안 강화 (사진 보호)

- [x] signed URL 유효시간 10분 → 2분 (application.yml signed-url-expires-sec: 120, 기획서 반영)
- [x] 사진 메타데이터 제거 (BE-12): FastAPI 호출·업로드 전에 EXIF(GPS 등)·XMP·IPTC·주석·제조사 데이터·보조 이미지, PNG 텍스트 청크 제거. 회전 값만 최소 EXIF로 남김, 재압축 없음
- [x] 토큰 인증: X-User-Id 대신 Authorization: Bearer <token>
- 처음 등록할 때만 token 발급, DB에는 SHA-256 해시만 저장
- 이미 등록된 기기는 토큰이 있어야 프로필 갱신 (deviceId 탈취 방지)
- 인증 실패는 401 UNAUTHORIZED (USER_NOT_FOUND 대체)
- [x] DB 변경: users.token_hash 컬럼과 고유 인덱스 추가 (실제 Supabase에 적용)
- [x] 실제 서버로 확인: 토큰 발급·인증, 토큰 없는 재등록 401, 해시만 저장
- [ ] 실제 휴대폰 사진으로 확인: Storage에 올라간 사진이 바로 서 있고 위치정보가 없는지
- [ ] 1_Supabase_DB.md schema.sql에 token_hash text unique 추가 (작업 폴더 밖이라 직접 수정 필요)
- [ ] 앱 파트 전달: token을 SecureStore에 저장, 모든 요청에 Bearer 헤더, 401이면 새 deviceId로 재등록, 썸네일 URL은 2분 만료
- [ ] (나중에) 사용자 삭제 기능을 만들 때 Storage의 {userId}/ 폴더도 함께 삭제
- [ ] (배포 시) HTTPS 적용, Gemini API 약관(무료 등급 데이터 사용) 확인


10단계: 스타일 확장 · 상품 검색 (FastAPI 변경에 따른 추가 작업)

- [x] AllowedValues.STYLE_PREFS를 12종으로 변경 → ✅ Swagger 설명·검증 테스트 포함, 전체 테스트 통과 (minimal, casual, street, hiphop, amekaji, preppy, classic, dandy, sporty, gorpcore, feminine, vintage). 최대 3개는 그대로
- [x] AI 응답에 analysis.current_style, outfits[].style, outfits[].role이 추가됨 → JsonNode 그대로 저장·전달되는지 연동 때 확인 (코드 변경 없을 것으로 예상)
- [x] ~~상품 검색 API GET /api/products~~ → 취소 (네이버 쇼핑 검색 API 2026-07-31 종료). 앱이 쇼핑몰 검색 링크를 조립하므로 Spring 작업 없음 → ../5_Shopping_Links.md
- [x] 연동 때 확인: outfits[].items[]에 price_min, price_max가 그대로 저장·전달되는지 → ✅ 코드 변경 없이 통과

11단계: 프론트(front/) 연동

- [x] CORS: Expo 웹 개발용으로 localhost·127.0.0.1만 허용 (WebMvcConfig). 휴대폰 앱은 CORS 불필요. 배포 시 실제 웹 주소로 바꾸거나 제거
- [x] 프론트 연동 범위·연동 불가 목록 → ../front/docs/연동_불가_목록.md
