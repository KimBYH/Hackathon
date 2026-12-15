# Supabase (DB) 기획서 · 요구사항 정의서

Supabase 파트는 테이블 2개(`users`, `analyses`)와 비공개 Storage 버킷 1개(`photos`)를 만들고, Spring 파트에 연결 정보 5개를 넘기면 끝난다. 앱과 FastAPI는 Supabase에 직접 접근하지 않는다.

## 1. 기획

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | 전신·얼굴 사진을 Gemini 3.8 Flash로 분석해 코디 3세트를 추천하는 모바일 앱 (1인, 1박 2일) |
| 이 파트의 역할 | 사용자·분석 기록 저장소와 사진 저장소 제공 |
| 접근 주체 | Spring Boot만 접근 (DB는 JDBC, 사진은 Storage REST API) |
| 산출물 | `supabase/schema.sql`, `photos` 버킷, 연결 정보 문서(`.env.example`) |
| 범위 밖 | Supabase Auth(로그인), Edge Functions, Realtime, 앱에서의 직접 접근 |

## 2. 요구사항 정의

| ID | 요구사항 | 상세 | 우선순위 |
| --- | --- | --- | --- |
| DB-01 | users 테이블 | 기기 UUID를 PK로 쓰는 익명 사용자 저장 | P0 |
| DB-02 | analyses 테이블 | 분석 1건 = 1행. 분석·추천 결과는 JSONB 2개 컬럼에 저장 | P0 |
| DB-03 | 조회 인덱스 | `(user_id, created_at desc)` 인덱스로 기록 목록 조회 | P0 |
| DB-04 | 사진 버킷 | `photos` 버킷 private, 파일당 2MB 이하, JPEG·PNG만 허용 | P0 |
| DB-05 | 경로 규칙 | `{user_id}/{analysis_id}_body.jpg`, `{user_id}/{analysis_id}_face.jpg` | P0 |
| DB-06 | 외부 접근 차단 | 두 테이블 모두 RLS를 켜고 정책은 만들지 않는다 → anon 키로는 읽기·쓰기 불가 | P0 |
| DB-07 | 연쇄 삭제 | 사용자 삭제 시 analyses도 함께 삭제(`on delete cascade`) | P1 |
| DB-08 | 테스트 데이터 | 개발용 사용자 1명, 분석 1건 시드 | P1 |
| DB-09 | 분석 입력값 기록 | 사용자가 고른 체형 고민(`body_concern`)과 분석 당시 체감 기온(`feels_like_c`)을 함께 저장해 기록 화면에서 다시 보여 준다 | P1 |
| DB-10 | 아바타 분석 | 사진 없이 '가상의 나'로 분석한 기록은 `source='avatar'`, 사진 경로 null, 입력값은 `avatar` JSONB | P1 |
| DB-11 | 생성 이미지 | 코디 이미지·가상 피팅 이미지 경로를 `images` JSONB에 기록. 파일은 같은 `photos` 버킷 `{user_id}/{analysis_id}_outfit{0~2}.jpg`, `_fitting{0~2}.jpg` | P1 |

## 3. 공통 계약 (다른 파트와 반드시 맞출 값)

| 항목 | 허용 값 |
| --- | --- |
| gender | `male`, `female`, `unspecified` |
| occasion | `work`(출근), `date`(데이트), `weekend`(주말 나들이), `daily`(데일리), `wedding`(하객룩) |
| style_prefs | `minimal`(미니멀), `casual`(캐주얼), `street`(스트리트), `hiphop`(힙합), `amekaji`(아메카지), `preppy`(너드·프레피), `classic`(클래식), `dandy`(댄디), `sporty`(스포티), `gorpcore`(고프코어), `feminine`(페미닌), `vintage`(빈티지) 중 0~3개. 비우면 AI 추천 모드 |
| body_concern | `legs`(하체·골반), `shoulder`(좁은 어깨), `belly`(복부·허리), `skinny`(마른 체형), `height`(키·비율) 또는 null(고민 없음). 앱의 `none`은 Spring이 null로 바꾼다 |
| feels_like_c | 정수 -30~45(°C) 또는 null. 앱이 소수로 보내면 Spring이 반올림한다 |
| source | `photo`(전신 사진 분석), `avatar`(사진 없이 '가상의 나') |
| avatar | `{"build": slim\|standard\|athletic\|curve, "skin": pale\|natural\|sand\|bronze}` 또는 null(사진 분석) |
| images | `{"outfit0": 경로, "fitting1": 경로, ...}`. 키는 `outfit`/`fitting` + 코디 번호 0~2. 만든 것만 들어간다 |
| status | `done`, `failed` |
| error_code | `INVALID_PHOTO`, `AI_TIMEOUT`, `AI_PARSE_FAILED` |
| model | `gemini-3.8-flash` |

## 4. 스키마 (supabase/schema.sql)

Supabase 대시보드의 SQL Editor에서 그대로 실행한다.

```sql
create table public.users (
  id          uuid primary key,
  gender      text not null default 'unspecified'
              check (gender in ('male','female','unspecified')),
  height_cm   int check (height_cm between 100 and 250),
  created_at  timestamptz not null default now()
);

create table public.analyses (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  source           text not null default 'photo'
                   check (source in ('photo','avatar')),
  body_image_path  text,             -- 아바타 분석이면 null
  face_image_path  text,
  avatar           jsonb,            -- 아바타 입력 {build, skin}. 사진 분석이면 null
  occasion         text not null
                   check (occasion in ('work','date','weekend','daily','wedding')),
  style_prefs      text[] not null default '{}',
  body_concern     text
                   check (body_concern is null
                          or body_concern in ('legs','shoulder','belly','skinny','height')),
  feels_like_c     integer
                   check (feels_like_c is null or feels_like_c between -30 and 45),
  analysis         jsonb,
  outfits          jsonb,
  images           jsonb not null default '{}'::jsonb,  -- 생성 이미지 경로
  model            text not null default 'gemini-3.8-flash',
  status           text not null default 'done'
                   check (status in ('done','failed')),
  error_code       text,
  created_at       timestamptz not null default now(),
  -- 사진 분석은 전신 사진이 있고, 아바타 분석은 사진이 없고 아바타 입력이 있다
  constraint analyses_source_image_check check (
    (source = 'photo' and body_image_path is not null and avatar is null)
    or (source = 'avatar' and body_image_path is null and face_image_path is null and avatar is not null))
);

create index analyses_user_created_idx
  on public.analyses (user_id, created_at desc);

alter table public.users    enable row level security;
alter table public.analyses enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg','image/png']);
```

- `analysis`, `outfits`의 JSON 구조는 FastAPI 탭의 응답 스키마를 그대로 따른다. DB는 내용을 검사하지 않는다.
- `status = 'failed'`인 행은 `analysis`, `outfits`가 null이고 `error_code`가 채워진다. 단, MVP에서는 Spring이 실패한 분석을 저장하지 않으므로 이 두 컬럼은 확장용이다.
- Spring은 테이블 소유자인 `postgres` 계정으로 접속하므로 RLS 정책이 없어도 읽고 쓸 수 있다.
- `style_prefs`는 DB에서 값을 검사하지 않는다. 허용 값 12종은 Spring(`AllowedValues`)과 FastAPI(`schemas.py`)가 검사한다.
- `analysis` JSON에는 `concern_advice`(체형 고민 반영 설명), `weather_tip`(기온별 레이어링 요령), `capsule_item`(추천 캡슐 아이템)이 함께 들어간다. JSON 안이므로 컬럼 추가는 필요 없다.

### 4-1. 이미 만든 DB에 적용할 변경 (2026-12-15)

위 스키마로 처음 만드는 경우에는 실행하지 않는다. 이전 스키마로 만든 DB에만 SQL Editor에서 한 번 실행한다.

```sql
-- 하객룩 occasion 추가
alter table public.analyses
  drop constraint analyses_occasion_check,
  add constraint analyses_occasion_check
    check (occasion in ('work','date','weekend','daily','wedding'));

-- 체형 고민 · 체감 기온 저장 (기존 행은 null)
alter table public.analyses
  add column if not exists body_concern text,
  add column if not exists feels_like_c integer,
  add constraint analyses_body_concern_check
    check (body_concern is null or body_concern in ('legs','shoulder','belly','skinny','height')),
  add constraint analyses_feels_like_c_check
    check (feels_like_c is null or feels_like_c between -30 and 45);

-- 아바타 분석(사진 없음) · 생성 이미지 경로 (기존 행은 source='photo', images='{}')
alter table public.analyses
  add column if not exists source text not null default 'photo',
  add column if not exists avatar jsonb,
  add column if not exists images jsonb not null default '{}'::jsonb,
  alter column body_image_path drop not null,
  add constraint analyses_source_check check (source in ('photo','avatar')),
  add constraint analyses_source_image_check check (
    (source = 'photo' and body_image_path is not null and avatar is null)
    or (source = 'avatar' and body_image_path is null and face_image_path is null and avatar is not null));
```

- 생성 이미지(코디·가상 피팅)는 `photos` 버킷에 JPEG로 저장된다. 분석을 지우면 Spring이 사진과 생성 이미지를 함께 지운다.
- Session pooler는 프로젝트당 연결 15개까지다. Spring은 연결을 5개만 쓰도록(`spring.datasource.hikari.maximum-pool-size: 5`) 설정해 서버 2개를 함께 켤 수 있게 했다.

Spring은 `ddl-auto: validate`로 켜지므로, 새 컬럼이 없는 DB에 새 Spring 코드를 올리면 시작에 실패한다. **DB 변경을 먼저 적용한 뒤** Spring을 배포한다.

## 5. Spring 파트에 넘길 연결 정보

| 환경 변수 | 어디서 찾나 | 예시 형식 |
| --- | --- | --- |
| `DB_URL` | Project Settings → Database → Connection string → **Session pooler** | `jdbc:postgresql://aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require` |
| `DB_USERNAME` | 같은 화면 | `postgres.<project-ref>` |
| `DB_PASSWORD` | 프로젝트 생성 시 정한 비밀번호 | — |
| `SUPABASE_URL` | Project Settings → API | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API Keys → service_role | Spring 서버에만 저장, 앱·깃에 절대 넣지 않음 |

Direct connection은 IPv6 전용이라 IPv4 네트워크에서 연결이 안 될 수 있으므로 반드시 Session pooler 주소를 쓴다. 프로젝트 리전은 서울(`ap-northeast-2`)을 고른다.

## 6. 완료 기준

- [ ] `schema.sql` 실행 후 Table Editor에 `users`, `analyses`가 보인다
- [ ] `photos` 버킷이 Private으로 표시된다
- [ ] anon 키로 `analyses`를 select하면 빈 결과 또는 거부된다
- [ ] Session pooler 주소로 DBeaver(또는 psql) 접속에 성공한다
- [ ] 연결 정보 5개를 `.env.example`에 키 이름만 적어 Spring 파트에 전달했다
