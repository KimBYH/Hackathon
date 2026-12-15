# Docker Compose · CI/CD 사용법

## 1. 세 서버 한 번에 실행 (Docker Compose)

준비: Docker Desktop 실행, `ai-server/.env`와 `back/.env` 작성 (각 폴더의 `.env.example` 참고)

```bash
docker compose up -d --build   # 빌드 + 실행
docker compose ps              # 상태
docker compose logs -f ai-server   # AI 로그 (토큰 사용량은 "tokens" 줄)
docker compose down            # 종료
```

| 서비스 | 주소 | 비고 |
| --- | --- | --- |
| web (Expo 웹 빌드 + nginx) | http://localhost:8081 | 앱 화면 |
| back (Spring) | http://localhost:8080 | 같은 와이파이의 휴대폰(Expo Go)도 접속 가능 |
| ai-server (FastAPI) | http://localhost:8000/docs | 이 PC에서만 열림 |

- 비밀값은 `.env`에서 실행할 때만 읽는다. 이미지에는 `.env`가 들어가지 않는다.
- back은 컨테이너 안에서 `http://ai-server:8000`으로 FastAPI를 부른다 (`.env`의 `AI_SERVER_URL`을 덮어씀).
- 휴대폰(Expo Go)으로 볼 때는 기존처럼 `front`에서 `npx expo start`를 따로 실행한다. 앱이 PC의 8080(back 컨테이너)을 찾아간다.
- 웹 빌드가 다른 API 주소를 쓰게 하려면: `EXPO_PUBLIC_API_URL=http://<주소>:8080 docker compose up -d --build web`

## 2. CI/CD (GitHub Actions, `.github/workflows/ci-cd.yml`)

| 언제 | 하는 일 |
| --- | --- |
| main에 push, main으로 PR | **CI**: FastAPI 테스트(pytest) · Spring 테스트(gradle) · 앱 웹/안드로이드 번들 빌드 · Docker 이미지 3개 빌드 |
| main에 push하고 CI 전부 통과 | **CD**: 이미지 3개를 GitHub Container Registry에 올림 |

올라가는 이미지 (태그: `latest`, 커밋 SHA)

- `ghcr.io/kimbyh/fitai-ai-server`
- `ghcr.io/kimbyh/fitai-back`
- `ghcr.io/kimbyh/fitai-web`

- CI에는 Gemini·Supabase 키가 필요 없다 (테스트는 가짜 서버 사용). GitHub Secrets 설정 불필요.
- 이미지는 저장소와 같이 비공개. 다른 PC·서버에서 받으려면 `docker login ghcr.io` (GitHub 토큰, `read:packages` 권한) 후 `docker pull`.
- 서버에 자동 배포하는 단계는 없다. 배포할 서버(클라우드 VM 등)가 정해지면 그 서버에서 이미지를 받아 `.env`와 함께 실행하는 단계를 추가한다.
