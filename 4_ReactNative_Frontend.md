# React Native (프론트) 기획서 · 요구사항 정의서

React Native 파트는 화면 6개로 사진 촬영부터 코디 결과·기록 조회까지를 만든다. 서버는 Spring(`/api/...`)만 호출하고, Supabase·FastAPI·Gemini에는 직접 접근하지 않으며 앱에는 어떤 API 키도 넣지 않는다.

## 1. 기획

| 항목           | 내용                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| 프로젝트       | 전신·얼굴 사진을 Gemini 3.8 Flash로 분석해 코디 3세트를 추천하는 모바일 앱 (1인, 1박 2일)                             |
| 이 파트의 역할 | 촬영·이미지 리사이즈, 정보 입력, 분석 요청, 결과·기록 화면                                                            |
| 기술           | Expo(최신 SDK), TypeScript, React Navigation(native-stack + bottom-tabs)                                              |
| 라이브러리     | expo-camera, expo-image-picker, expo-image-manipulator, expo-crypto, @react-native-async-storage/async-storage, axios |
| 실행           | Expo Go 앱으로 실기기 테스트                                                                                          |
| 범위 밖        | 로그인, 푸시 알림, 코디 이미지 생성, 앱스토어 배포                                                                    |

### 폴더 구조

```text
app/
├─ App.tsx
├─ src/
│  ├─ api/          # client.ts(axios), users.ts, analyses.ts
│  ├─ screens/      # Welcome, Profile, Capture, Analyzing, Result, History
│  ├─ components/   # BodyTypeCard, ColorChips, OutfitTabs, ItemRow, ErrorView
│  ├─ hooks/        # useUserId.ts
│  ├─ types/        # api.ts (아래 6장 타입)
│  └─ utils/        # resizeImage.ts, labels.ts(코드→한글)
└─ .env            # EXPO_PUBLIC_API_URL
```

## 2. 화면 요구사항

| 화면          | 구성                                                                                            | 동작                                                                          | 우선순위       |
| ------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------- |
| S1. Welcome   | 서비스 소개 한 줄, 사진 이용 동의 체크박스, 시작 버튼                                           | 동의해야 버튼 활성화. 동의 여부는 AsyncStorage에 저장해 다음부터 건너뜀       | P1             |
| S2. Profile   | 성별 3개 버튼, 키 입력(선택), 선호 스타일 칩(최대 3개), 상황 4개 중 1개                         | 다음 버튼 → `POST /api/users` 후 S3                                           | P0             |
| S3. Capture   | 카메라 미리보기 + 전신 실루엣 가이드, 촬영·갤러리 버튼, 미리보기, 얼굴 사진 추가(선택)          | 선택 즉시 긴 변 1024px·JPEG 0.8로 리사이즈. 분석하기 → S4                     | P0 (얼굴은 P1) |
| S4. Analyzing | 단계 문구가 3초마다 바뀜(사진 올리는 중 → 체형 분석 중 → 코디 고르는 중), 취소 버튼             | `POST /api/analyses` 호출. 성공 → S5(뒤로가기 시 S4 건너뜀), 실패 → 오류 화면 | P0             |
| S5. Result    | 체형 요약 카드(체형 타입, 설명, 얼굴형, 톤), 추천 핏·컬러 칩, 코디 3세트 탭(아이템 목록 + 이유) | 아이템을 누르면 쇼핑 검색 링크 열기(P1). 다시 분석 버튼 → S3                  | P0             |
| S6. History   | 썸네일 + 체형 + 상황 + 날짜 목록, 당겨서 새로고침                                               | 항목 터치 → 상세 조회 후 S5 재사용. 길게 눌러 삭제(P1)                        | P0             |

하단 탭은 2개: **코디 추천**(S2 → S3 → S4 → S5)와 **내 기록**(S6).

## 3. 기능 요구사항

| ID    | 요구사항        | 상세                                                                                | 우선순위 |
| ----- | --------------- | ----------------------------------------------------------------------------------- | -------- |
| FE-01 | 기기 사용자 ID  | 첫 실행 시 `Crypto.randomUUID()`로 만들고 AsyncStorage `userId`에 저장              | P0       |
| FE-02 | 공통 헤더       | axios 인터셉터로 모든 요청에 `X-User-Id` 추가                                       | P0       |
| FE-03 | 권한            | 카메라·사진 권한을 거부하면 설정으로 안내하는 문구와 갤러리 대안 표시               | P0       |
| FE-04 | 이미지 리사이즈 | `manipulateAsync`로 긴 변 1024px, JPEG compress 0.8 (결과 500KB 내외)               | P0       |
| FE-05 | 업로드          | FormData에 `{ uri, name: 'body.jpg', type: 'image/jpeg' }` 형식으로 추가            | P0       |
| FE-06 | 타임아웃        | 분석 요청 40초, 그 외 10초                                                          | P0       |
| FE-07 | 오류 처리       | `errorCode`별 화면 처리(아래 표), 네트워크 오류는 "서버에 연결할 수 없어요"         | P0       |
| FE-08 | 코드 한글화     | occasion·category 코드를 한글 라벨로 표시(`work` → 출근)                            | P0       |
| FE-09 | 검색 링크       | `https://search.shopping.naver.com/search/all?query=` + 색상 + 아이템명(URL 인코딩) | P1       |
| FE-10 | 빈 상태         | 기록이 없으면 "아직 분석 기록이 없어요" + 추천 받기 버튼                            | P1       |

## 4. 호출하는 API (Spring)

Base URL은 `.env`의 `EXPO_PUBLIC_API_URL`(예: `http://192.168.0.10:8080` 또는 ngrok 주소). 실기기에서는 `localhost`가 동작하지 않는다.

| 화면    | 메서드·경로               | 보내는 값                                                               | 받는 값                |
| ------- | ------------------------- | ----------------------------------------------------------------------- | ---------------------- |
| S2      | POST /api/users           | `{ deviceId, gender, heightCm }`                                        | `{ userId }`           |
| S4      | POST /api/analyses        | multipart `bodyImage`, `faceImage`, `occasion`, `stylePrefs`(쉼표 구분) | `AnalysisDetail` (201) |
| S6      | GET /api/analyses         | —                                                                       | `AnalysisSummary[]`    |
| S6 → S5 | GET /api/analyses/{id}    | —                                                                       | `AnalysisDetail`       |
| S6      | DELETE /api/analyses/{id} | —                                                                       | 204 (P1)               |

오류 응답은 항상 `{ errorCode, message }`다.

| errorCode                              | 앱 동작                                              |
| -------------------------------------- | ---------------------------------------------------- |
| INVALID_PHOTO                          | `message`를 보여주고 "다시 찍기" 버튼 → S3           |
| AI_TIMEOUT, AI_PARSE_FAILED            | "다시 시도" 버튼 → 같은 사진으로 재요청              |
| USER_NOT_FOUND                         | 저장된 `userId`로 `POST /api/users` 재호출 후 재시도 |
| BAD_REQUEST, NOT_FOUND, INTERNAL_ERROR | `message` 표시 + 확인 버튼                           |

## 5. 코드 → 화면 표시 값

| 구분        | 코드                                         | 표시                                       |
| ----------- | -------------------------------------------- | ------------------------------------------ |
| gender      | male / female / unspecified                  | 남성 / 여성 / 선택 안 함                   |
| occasion    | work / date / weekend / daily                | 출근 / 데이트 / 주말 나들이 / 데일리       |
| style_prefs | minimal / casual / street / classic / sporty | 미니멀 / 캐주얼 / 스트릿 / 클래식 / 스포티 |
| category    | top / bottom / outer / shoes / accessory     | 상의 / 하의 / 아우터 / 신발 / 액세서리     |

## 6. 타입 정의 (src/types/api.ts)

```typescript
export type Occasion = "work" | "date" | "weekend" | "daily";
export type Category = "top" | "bottom" | "outer" | "shoes" | "accessory";

export interface Analysis {
  body_type: string;
  body_type_desc: string;
  proportions: { shoulder: string; waist: string; leg: string };
  face_shape: string | null;
  skin_tone: { brightness: string; undertone: "웜" | "쿨" | "뉴트럴" };
  recommended_fits: string[];
  recommended_colors: string[];
  strengths: string[];
}

export interface Item {
  category: Category;
  name: string;
  color: string;
}

export interface Outfit {
  title: string;
  occasion: Occasion;
  items: Item[];
  reason: string;
}

export interface AnalysisDetail {
  analysisId: string;
  createdAt: string;
  bodyImageUrl: string;
  occasion: Occasion;
  analysis: Analysis; // 내부 키는 snake_case 그대로
  outfits: Outfit[]; // 항상 3개
}

export interface AnalysisSummary {
  analysisId: string;
  thumbnailUrl: string;
  bodyType: string;
  occasion: Occasion;
  createdAt: string;
}

export interface ApiError {
  errorCode: string;
  message: string;
}
```

## 7. 개발 순서

1. Expo 프로젝트 생성, 네비게이션과 빈 화면 6개 연결
2. 서버 없이 만들 수 있도록 `mocks/analysis.json`(6장 타입에 맞는 가짜 응답)으로 S5 먼저 구현
3. S2 → S3(촬영·리사이즈) → S4 흐름
4. Spring이 준비되면 mock을 실제 API로 교체, 오류 처리 연결
5. S6 기록 화면, 그 다음 P1 기능

## 8. 완료 기준

- [ ] Expo Go로 실기기에서 앱이 실행된다
- [ ] 촬영한 사진이 1024px 이하로 줄어 업로드된다
- [ ] S2 → S5까지 한 번에 이어져 코디 3세트가 탭으로 보인다
- [ ] 풍경 사진을 올리면 재촬영 안내가 나온다
- [ ] 앱을 재시작해도 같은 `userId`로 내 기록이 보인다
- [ ] 서버를 끄면 앱이 멈추지 않고 연결 오류 문구가 나온다
