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

## 3. 공통 계약 (다른 파트와 반드시 맞출 값)

| 항목 | 허용 값 |
| --- | --- |
| gender | `male`, `female`, `unspecified` |
| occasion | `work`(출근), `date`(데이트), `weekend`(주말 나들이), `daily`(데일리) |
| style_prefs | `minimal`, `casual`, `street`, `classic`, `sporty` 중 0~3개 |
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
  body_image_path  text not null,
  face_image_path  text,
  occasion         text not null
                   check (occasion in ('work','date','weekend','daily')),
  style_prefs      text[] not null default '{}',
  analysis         jsonb,
  outfits          jsonb,
  model            text not null default 'gemini-3.8-flash',
  status           text not null default 'done'
                   check (status in ('done','failed')),
  error_code       text,
  created_at       timestamptz not null default now()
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
