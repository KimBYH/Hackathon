import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Alert,
  Linking,
  Share,
  Animated,
  Dimensions,
  Platform,
  TextInput,
  Modal,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useFonts, NanumMyeongjo_800ExtraBold } from '@expo-google-fonts/nanum-myeongjo';
import {
  BODY_TYPES_BY_GENDER,
  SAMPLE_MODELS_BY_GENDER,
  PERSONAL_COLOR_OPTIONS,
  BODY_COVER_OPTIONS,
  COLD_HEAT_SENSITIVITY,
  MISSING_CAPSULE_ITEMS,
  AVATAR_CONFIG,
} from './constants/mockData';
import { SHOPS, shopQuery } from './constants/shops';
import {
  requestAnalysis,
  requestAvatarAnalysis,
  generateOutfitImage,
  generateFitting,
  listAnalyses,
  getAnalysis,
  deleteAnalysis,
} from './api/client';
import { saveImageToDevice } from './api/saveImage';
import {
  toBodyType,
  buildAnalysisRequest,
  buildAvatarInput,
  capsuleKey,
  styleSummary,
  occasionLabel,
  personalColorIdFromSkinTone,
  GENDER_TO_API,
  OCCASION_OPTIONS,
  DEFAULT_OCCASION,
  STYLE_OPTIONS,
  MAX_STYLES,
} from './api/adapter';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// WMO 기상 코드 해석
// 알림: 휴대폰은 Alert, 웹은 window.alert (react-native-web의 Alert는 표시되지 않음)
const notify = (title, message) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
};

// 퍼스널 컬러 'AI 자동 판단' 선택지 (mockData PERSONAL_COLOR_OPTIONS와 같은 필드)
const AUTO_PERSONAL_COLOR = {
  id: 'auto',
  name: 'AI 자동 판단',
  badge: '📷 사진으로 판단',
  desc: '사진 속 피부 톤(웜/쿨·밝기)을 보고 자동으로 골라요.',
  swatches: [],
  bestColors: [],
  avoidColor: '',
};

const parseWeatherCode = (code) => {
  if (code === 0) return { desc: '쾌청하고 맑음', icon: '☀️' };
  if (code === 1 || code === 2) return { desc: '약간 흐림 / 구름 조금', icon: '⛅' };
  if (code === 3) return { desc: '흐림', icon: '☁️' };
  if (code === 45 || code === 48) return { desc: '안개 낌', icon: '🌫️' };
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return { desc: '비 내림 / 우산 필요', icon: '🌧️' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { desc: '눈 내림 / 미끄럼 주의', icon: '❄️' };
  if ([95, 96, 99].includes(code)) return { desc: '천둥 번개 주의', icon: '⛈️' };
  return { desc: '맑음', icon: '☀️' };
};

// 기온별 맞춤 레이어링 공식
const getRealtimeLayeringGuide = (temp) => {
  if (temp <= 4) {
    return {
      category: '한파 주의보 (4°C 이하)',
      tip: '체감온도가 영하권에 가깝습니다. 목과 손목을 감싸 보온성과 실루엣을 모두 챙기세요.',
      formula: '히트텍 이너 + 헤비 니트 + 롱패딩/헤비 울 코트 + 기모 슬랙스/데님',
    };
  } else if (temp <= 9) {
    return {
      category: '쌀쌀한 초겨울 기온 (5~9°C)',
      tip: '찬바람이 불기 쉬운 날씨입니다. 울 자켓이나 코트에 니트 조끼를 레이어드하기 가장 좋습니다.',
      formula: '롱슬리브 + 포근한 라운드넥 니트 + 울 핸드메이드 코트/바시티 자켓',
    };
  } else if (temp <= 16) {
    return {
      category: '선선한 간절기 기온 (10~16°C)',
      tip: '아침저녁 일교차가 큽니다. 가디건이나 자켓을 걸쳐 기온 변화에 유연하게 대처하세요.',
      formula: '기본 티셔츠 + 오버핏 셔츠 + 가죽 자켓/트렌치코트 + 와이드 팬츠',
    };
  } else if (temp <= 22) {
    return {
      category: '포근하고 쾌적한 날씨 (17~22°C)',
      tip: '야외 활동하기 가장 완벽한 온도입니다. 단품 셔츠나 맨투맨으로 가볍고 깔끔하게 연출하세요.',
      formula: '오버핏 셔츠/맨투맨 + 스트레이트 치노/데님 + 가벼운 스니커즈',
    };
  } else {
    return {
      category: '무더운 여름 날씨 (23°C 이상)',
      tip: '습도와 땀 배출을 고려하여 린넨이나 쿨맥스 등 통기성 좋은 원단을 선택하세요.',
      formula: '린넨 오픈카라 반팔 셔츠 + 통기성 와이드 슬랙스/버뮤다 팬츠',
    };
  }
};

// 체형 지표(문장형)를 한 줄에 보여 줄 최대 글자 수. 넘으면 이름 아래 줄에 들여써서 보여 준다.
const PROPORTION_INLINE_MAX = 12;
// 앱 이름 (app.json의 name과 같게)
const BRAND_NAME = '전체코';
// 위치를 이 시간 안에 못 찾으면 서울 기준 날씨를 먼저 보여 주고, 계속 찾다가 찾으면 바꾼다(권한 창 포함).
const LOCATION_TIMEOUT_MS = 8000;
// 이때까지도 못 찾으면 포기한다 (권한 창을 그냥 두거나 GPS가 끝나지 않는 경우)
const LOCATION_GIVE_UP_MS = 45000;
// 실시간 날씨를 받아오지 못했을 때 레이어링 안내에 쓰는 예시 기온 (AI에는 보내지 않는다)
const FALLBACK_TEMP = 7;
// 내 위치를 쓰지 못해 서울 기준일 때 이유별 안내 (getUserLocation의 reason)
const LOCATION_NOTES = {
  denied: '위치 권한이 꺼져 있어 서울 기준이에요. 위치를 허용한 뒤 새로고침을 눌러 주세요.',
  off: '휴대폰 위치 서비스(GPS)가 꺼져 있어 서울 기준이에요. 켠 뒤 새로고침을 눌러 주세요.',
  unavailable: '현재 위치를 찾지 못해 서울 기준이에요. 실내라면 창가에서 새로고침을, PC라면 Windows 위치 서비스를 켜 주세요.',
  locating: '내 위치를 찾는 중이라 우선 서울 기준이에요. 찾으면 자동으로 바뀌어요. (위치 허용 창이 떠 있다면 허용해 주세요)',
  insecure: 'https가 아닌 주소라 브라우저가 위치를 막았어요. 서울 기준이에요. 휴대폰은 Expo Go로 열어 주세요.',
  error: '위치를 확인하지 못해 서울 기준이에요. 새로고침을 눌러 다시 시도해 주세요.',
};

export default function App() {
  // 로고 폰트(나눔명조 ExtraBold, OFL). 불러오기 전이나 실패하면 기본 굵은 글씨로 보인다(앱 시작을 막지 않음).
  const [brandFontLoaded] = useFonts({ NanumMyeongjo_800ExtraBold });
  // 화면 단계: 'gender' | 'upload' | 'analyzing' | 'result'
  const [step, setStep] = useState('gender');

  // 성별 선택 ('FEMALE' | 'MALE')
  const [selectedGender, setSelectedGender] = useState('FEMALE');

  // 분석 모드: 'photo' (실제 사진) | 'avatar' (가상의 나 아바타)
  const [inputMode, setInputMode] = useState('photo');

  // 사용자 선택 이미지 및 체형 ID
  const [selectedImage, setSelectedImage] = useState(null);
  // 쇼핑몰 선택 시트: { title, query } 또는 null
  const [shopSheet, setShopSheet] = useState(null);
  // 사진 모드 추가 정보(선택): 키(cm, 문자열 입력값)와 얼굴 정면 사진
  const [photoHeight, setPhotoHeight] = useState('');
  // 몸무게(kg, 선택). 사진·가상의 나 둘 다 쓴다. 비우면 보내지 않는다.
  const [weightInput, setWeightInput] = useState('');
  const [faceImage, setFaceImage] = useState(null);
  const [bodyTypeId, setBodyTypeId] = useState('STRAIGHT');

  // 결과 룩북 TOP 3 중 선택된 인덱스 (0, 1, 2)
  const [selectedLookIndex, setSelectedLookIndex] = useState(0);

  // ==========================================
  // [신규 기능] 가상의 나 (Virtual Avatar) 설정 상태
  // ==========================================
  const [avatarHeight, setAvatarHeight] = useState(165);
  const [avatarBuildId, setAvatarBuildId] = useState('STANDARD');
  const [avatarSkinId, setAvatarSkinId] = useState('natural');
  const [avatarHairId, setAvatarHairId] = useState('f_bob');
  const [avatarHairColor, setAvatarHairColor] = useState('#1C1917');

  // 가상 피팅룸 착용 아이템 인덱스
  const [fittedTopIndex, setFittedTopIndex] = useState(0);
  const [fittedBottomIndex, setFittedBottomIndex] = useState(0);
  const [fittedShoesIndex, setFittedShoesIndex] = useState(0);

  // 스타일 설정 상태
  // 상황(하나)과 선호 스타일(0~3개, 서버 코드값). 스타일이 비어 있으면 AI 추천
  const [selectedOccasion, setSelectedOccasion] = useState(DEFAULT_OCCASION);
  const [selectedStyles, setSelectedStyles] = useState([]);
  // 'auto'면 서버 분석의 피부 톤(웜/쿨·밝기)으로 정한다
  const [personalColorId, setPersonalColorId] = useState('auto');
  const [bodyCoverId, setBodyCoverId] = useState('none');
  const [thermalSensitivityId, setThermalSensitivityId] = useState('normal');

  // 실시간 날씨 상태
  // 처음에는 실제 값이 아니다(isLive=false). 화면은 '불러오는 중'으로 보이고, temp는 받아오지 못했을 때의 예시 기온이다.
  const [weatherData, setWeatherData] = useState({
    temp: FALLBACK_TEMP,
    apparentTemp: FALLBACK_TEMP,
    weatherDesc: '',
    icon: '🌡️',
    city: '',
    isGps: false,
    locationReason: null,
    isLoading: true, // 첫 화면에서 바로 조회한다
    isLive: false,
  });

  // 3초 분석 인터랙션 상태
  const [scanSeconds, setScanSeconds] = useState(0);
  // 서버 분석 결과(있으면 mock 대신 사용)와 서버 응답 대기 여부
  const [apiBodyType, setApiBodyType] = useState(null);
  const apiPendingRef = useRef(false);
  // 초기화할 때마다 1씩 늘린다. 초기화 전에 보낸 분석 요청의 결과가 늦게 와도 화면을 바꾸지 않게 비교한다.
  const runIdRef = useRef(0);
  // 코디 이미지·가상 피팅 생성 중인 항목 ('outfit-0', 'fitting-2' …) 또는 null. 한 번에 하나만 만든다(장당 10~20초, 비용 발생)
  const [imageBusy, setImageBusy] = useState(null);
  // 갤러리 저장 중인 이미지: 'outfit-0' | 'fitting-2' | null
  const [imageSaving, setImageSaving] = useState(null);
  // 분석 기록 (서버 GET /api/analyses). resultSource: 결과 화면을 분석 직후에 연 것인지 기록에서 연 것인지
  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [resultSource, setResultSource] = useState('analysis');
  const prevStepRef = useRef('gender');
  const scanLineAnim = useRef(new Animated.Value(0)).current;

  // 현재 날짜 문자열
  const todayDateStr = (() => {
    const now = new Date();
    const month = now.getMonth() + 1;
    const date = now.getDate();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const day = days[now.getDay()];
    return `${month}월 ${date}일 (${day})`;
  })();

  // 현재 위치(GPS). 결과: { coords: { lat, lon, name } | null, reason }
  // coords가 null이면 서울 기준으로 조회하고, reason으로 이유를 안내한다 (LOCATION_NOTES).
  // 좌표는 소수 둘째 자리(약 1km)로 줄여 날씨 조회에만 쓰고, 서버에 보내거나 저장하지 않는다.
  // 권한 창에 답하지 않거나 GPS가 끝나지 않을 수 있어 최대 LOCATION_GIVE_UP_MS까지만 기다린다.
  const getUserLocation = () => {
    // 웹은 https(또는 localhost)에서만 위치를 쓸 수 있다. 휴대폰 브라우저로 http://PC IP:8081에 들어오면 여기서 끝난다.
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.isSecureContext === false) {
      return Promise.resolve({ coords: null, reason: 'insecure' });
    }
    const giveUp = new Promise((resolve) =>
      setTimeout(() => resolve({ coords: null, reason: 'unavailable' }), LOCATION_GIVE_UP_MS)
    );
    return Promise.race([locateOnce(), giveUp]).then((result) => {
      if (__DEV__ && result.reason) console.warn('[위치 확인 실패]', result.reason);
      return result;
    });
  };

  const locateOnce = async () => {
    try {
      if (Platform.OS !== 'web' && !(await Location.hasServicesEnabledAsync())) {
        return { coords: null, reason: 'off' };
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return { coords: null, reason: 'denied' };
      let pos = await Location.getLastKnownPositionAsync({ maxAge: 60 * 60 * 1000 });
      // 날씨는 약 1km 단위면 충분해서 빨리 잡히는 낮은 정확도(기지국·와이파이 위치)로 찾는다
      if (!pos) pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      if (!pos) return { coords: null, reason: 'unavailable' };
      const lat = Math.round(pos.coords.latitude * 100) / 100;
      const lon = Math.round(pos.coords.longitude * 100) / 100;
      // 지역 이름은 휴대폰 OS가 알려 준다 (웹은 지원하지 않아 '내 위치'). 늦으면 이름 없이 진행한다.
      let name = '내 위치';
      if (Platform.OS !== 'web') {
        try {
          const [addr] = await Promise.race([
            Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            new Promise((resolve) => setTimeout(() => resolve([]), 3000)),
          ]);
          if (addr) {
            const parts = [addr.region, addr.city || addr.subregion || addr.district].filter(Boolean);
            const joined = [...new Set(parts)].join(' ');
            if (joined) name = joined;
          }
        } catch {
          // 이름을 못 얻어도 기온은 현재 위치 기준으로 보여 준다
        }
      }
      return { coords: { lat, lon, name }, reason: null };
    } catch (err) {
      // 웹 GeolocationPositionError: 1 거부, 2 위치를 찾지 못함(Windows 위치 서비스 꺼짐 등), 3 시간 초과
      if (err?.code === 1) return { coords: null, reason: 'denied' };
      if (err?.code === 2 || err?.code === 3) return { coords: null, reason: 'unavailable' };
      if (__DEV__) console.warn('[위치 확인 오류]', err?.message);
      return { coords: null, reason: 'error' };
    }
  };

  // 실시간 Open-Meteo 날씨 조회: 현재 위치 기준, 위치를 모르면 서울 기준
  // 위치가 LOCATION_TIMEOUT_MS 안에 오지 않으면 서울 기준을 먼저 보여 주고, 위치를 찾으면 자동으로 바꾼다.
  const weatherRunRef = useRef(0);

  const showWeatherFor = async (here, reason, runId) => {
    const lat = here ? here.lat : 37.5665;
    const lon = here ? here.lon : 126.978;
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`
    );
    const data = await res.json();
    if (runId !== weatherRunRef.current) return; // 그사이 새로고침을 다시 눌렀다
    if (data && data.current) {
      const cur = data.current;
      const parsed = parseWeatherCode(cur.weather_code);
      setWeatherData({
        temp: Math.round(cur.temperature_2m * 10) / 10,
        apparentTemp: Math.round(cur.apparent_temperature * 10) / 10,
        weatherDesc: parsed.desc,
        icon: parsed.icon,
        city: here ? here.name : '서울특별시',
        isGps: !!here,
        locationReason: reason, // isGps가 false일 때 서울 기준인 이유 ('locating'이면 아직 찾는 중)
        isLoading: false,
        isLive: true, // 실제로 받아온 기온일 때만 AI에 보낸다
      });
    } else {
      setWeatherData((prev) => ({ ...prev, isLoading: false }));
    }
  };

  const fetchRealtimeWeather = async () => {
    const runId = ++weatherRunRef.current;
    setWeatherData((prev) => ({ ...prev, isLoading: true }));
    try {
      const locating = getUserLocation();
      const first = await Promise.race([
        locating,
        new Promise((resolve) => setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS)),
      ]);
      if (first) {
        await showWeatherFor(first.coords, first.reason, runId);
        return;
      }
      // 위치가 늦다: 서울 기준을 먼저 보여 주고 계속 찾는다
      await showWeatherFor(null, 'locating', runId);
      const late = await locating;
      if (runId !== weatherRunRef.current) return;
      if (late.coords) {
        await showWeatherFor(late.coords, null, runId);
      } else {
        setWeatherData((prev) => ({ ...prev, locationReason: late.reason }));
      }
    } catch (err) {
      console.log('실시간 날씨 불러오기 오류:', err);
      if (runId === weatherRunRef.current) setWeatherData((prev) => ({ ...prev, isLoading: false }));
    }
  };

  useEffect(() => {
    fetchRealtimeWeather();
  }, []);

  // 성별 변경 시 기본 아바타 키와 헤어스타일 동기화
  useEffect(() => {
    if (selectedGender === 'FEMALE') {
      setAvatarHeight(165);
      setAvatarHairId('f_bob');
    } else {
      setAvatarHeight(178);
      setAvatarHairId('m_dandy');
    }
    setFittedTopIndex(0);
    setFittedBottomIndex(0);
    setFittedShoesIndex(0);
  }, [selectedGender]);

  // 체질 민감도 오프셋 반영한 체감 기온
  const selectedThermal =
    COLD_HEAT_SENSITIVITY.find((t) => t.id === thermalSensitivityId) || COLD_HEAT_SENSITIVITY[1];
  const effectiveTemp = Math.round((weatherData.temp + selectedThermal.level) * 10) / 10;
  // 날씨 배너 제목: 받아온 값이면 '📍 내 위치 실시간 날씨', 아니면 상태 문구
  const weatherTitle = weatherData.isLive
    ? `${weatherData.isGps ? '📍 ' : ''}${weatherData.city} 실시간 날씨`
    : weatherData.isLoading
      ? '내 위치 확인 중...'
      : '실시간 날씨 연결 안 됨';
  const layeringGuide = getRealtimeLayeringGuide(effectiveTemp);

  // 선택된 퍼스널 컬러 및 체형 커버 객체
  // 퍼스널 컬러: 직접 고른 값, 또는 'AI 자동'이면 서버 피부 톤으로 정한 값
  const autoPersonalColorId = personalColorIdFromSkinTone(apiBodyType?.skinTone);
  const selectedPersonalColor = (() => {
    if (personalColorId !== 'auto') {
      return PERSONAL_COLOR_OPTIONS.find((c) => c.id === personalColorId) || PERSONAL_COLOR_OPTIONS[0];
    }
    const tone = apiBodyType?.skinTone;
    const resolved = PERSONAL_COLOR_OPTIONS.find((c) => c.id === autoPersonalColorId);
    if (resolved) {
      return {
        ...resolved,
        name: `${resolved.name} (AI 추정)`,
        avoidColor: `사진 속 피부 톤: ${tone.brightness} · ${tone.undertone}. ${resolved.avoidColor}`,
      };
    }
    return {
      ...AUTO_PERSONAL_COLOR,
      name: apiBodyType ? 'AI 판단 어려움' : AUTO_PERSONAL_COLOR.name,
      avoidColor: apiBodyType
        ? '피부가 충분히 보이지 않았어요. 얼굴 사진을 더하거나 직접 골라 주세요.'
        : '내 사진으로 분석할 때만 자동으로 정해져요.',
    };
  })();
  const selectedBodyCover =
    BODY_COVER_OPTIONS.find((b) => b.id === bodyCoverId) || BODY_COVER_OPTIONS[0];

  // 부족한 캡슐 아이템 제휴 쇼핑 추천
  // 캡슐 아이템: 실제 분석 결과면 AI가 고른 아이템, 예시(mock) 결과면 기존 예시. 실제 결과인데 없으면 카드를 숨긴다.
  const missingCapsuleItem = apiBodyType
    ? apiBodyType.capsule
      ? { ...apiBodyType.capsule, fromApi: true }
      : null
    : MISSING_CAPSULE_ITEMS[capsuleKey(selectedOccasion, selectedStyles)] ||
      MISSING_CAPSULE_ITEMS['선호 스타일 없음'] ||
      MISSING_CAPSULE_ITEMS['캐주얼'];

  // 현재 성별 데이터 추출
  const genderBodyTypes = BODY_TYPES_BY_GENDER[selectedGender] || BODY_TYPES_BY_GENDER.FEMALE;
  const currentBodyType = apiBodyType || genderBodyTypes[bodyTypeId] || Object.values(genderBodyTypes)[0];
  const currentSampleModels = SAMPLE_MODELS_BY_GENDER[selectedGender] || SAMPLE_MODELS_BY_GENDER.FEMALE;

  // 아바타 셋팅 객체
  const currentSkin = AVATAR_CONFIG.SKIN_TONES.find((s) => s.id === avatarSkinId) || AVATAR_CONFIG.SKIN_TONES[1];
  const currentBuild = AVATAR_CONFIG.BUILDS.find((b) => b.id === avatarBuildId) || AVATAR_CONFIG.BUILDS[1];
  const currentHairList = AVATAR_CONFIG.HAIRSTYLES[selectedGender] || AVATAR_CONFIG.HAIRSTYLES.FEMALE;
  const currentHair = currentHairList.find((h) => h.id === avatarHairId) || currentHairList[0];

  const genderFittingItems = AVATAR_CONFIG.FITTING_ITEMS[selectedGender] || AVATAR_CONFIG.FITTING_ITEMS.FEMALE;
  const currentFittedTop = genderFittingItems.TOPS[fittedTopIndex] || genderFittingItems.TOPS[0];
  const currentFittedBottom = genderFittingItems.BOTTOMS[fittedBottomIndex] || genderFittingItems.BOTTOMS[0];
  const currentFittedShoes = genderFittingItems.SHOES[fittedShoesIndex] || genderFittingItems.SHOES[0];

  // Step 2 (Analyzing) 3초 타이머 및 레이저 스캔 애니메이션
  useEffect(() => {
    if (step !== 'analyzing') return;

    setScanSeconds(0);
    scanLineAnim.setValue(0);
    const scanAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1200,
          useNativeDriver: true,
        }),
      ])
    );
    scanAnimation.start();

    const t1 = setTimeout(() => setScanSeconds(1), 1000);
    const t2 = setTimeout(() => setScanSeconds(2), 2000);
    const t3 = setTimeout(() => {
      setScanSeconds(3);
      // 서버 분석 중이면 애니메이션을 계속하고, 결과 화면 이동은 startAnalysis가 한다.
      if (apiPendingRef.current) return;
      scanAnimation.stop();
      setSelectedLookIndex(0);
      setStep('result');
    }, 3000);

    return () => {
      scanAnimation.stop();
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [step]);

  // ==========================================
  // [보완] 전신 촬영 및 사진 선택 (강제 정사각형 크롭 제거!)
  // ==========================================
  // 1. 앨범에서 사진 선택 (세로 전신 비율 원본 유지)
  const pickImageFromGallery = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permissionResult.granted === false) {
      Alert.alert('권한 필요', '전신 사진 선택을 위해 앨범 접근 권한을 허용해주세요.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false, // 강제 정사각형 크롭 방지 -> 머리부터 발끝까지 온전히 가져옴
      quality: 0.9,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setSelectedImage(result.assets[0].uri);
      const keys = Object.keys(genderBodyTypes);
      const randomKey = keys[Math.floor(Math.random() * keys.length)];
      setBodyTypeId(randomKey);
      setInputMode('photo');
    }
  };

  // 2. 카메라로 즉석 전신 촬영 (자유 비율 / 다리까지 전신 100% 보존)
  const takePhotoWithCamera = async () => {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    if (permissionResult.granted === false) {
      Alert.alert('권한 필요', '전신 사진 촬영을 위해 카메라 접근 권한을 허용해주세요.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false, // 강제 크롭을 끄고 카메라 센서의 세로 9:16/3:4 전신 샷 보존!
      quality: 0.9,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setSelectedImage(result.assets[0].uri);
      const keys = Object.keys(genderBodyTypes);
      const randomKey = keys[Math.floor(Math.random() * keys.length)];
      setBodyTypeId(randomKey);
      setInputMode('photo');
    }
  };

  // 얼굴 정면 사진(선택): 얼굴형·피부 톤 분석 정확도를 높인다
  const pickFaceImage = async (fromCamera) => {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.granted === false) {
      notify('권한 필요', fromCamera ? '카메라 접근 권한을 허용해주세요.' : '앨범 접근 권한을 허용해주세요.');
      return;
    }
    const options = { mediaTypes: ['images'], allowsEditing: false, quality: 0.9 };
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front })
      : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setFaceImage(result.assets[0].uri);
    }
  };

  // 시연용 샘플 모델 선택
  const selectSampleModel = (sample) => {
    setSelectedImage(sample.uri);
    setBodyTypeId(sample.targetBodyType);
    setInputMode('photo');
  };

  // 가상의 나(아바타) 기반 분석 시작
  // 몸무게 입력 확인. 비었으면 undefined, 범위(30~200kg) 밖이면 null(알림 후 중단)
  const readWeight = () => {
    const raw = weightInput.trim();
    if (!raw) return undefined;
    const kg = Number(raw);
    if (!Number.isInteger(kg) || kg < 30 || kg > 200) {
      notify('몸무게를 확인해 주세요', '몸무게는 30~200kg 사이 숫자로 입력해 주세요. 원하지 않으면 비워 두어도 돼요.');
      return null;
    }
    return kg;
  };

  const startAvatarAnalysis = async () => {
    // 아바타 체형 빌드에 따라 체형 ID 자동 매핑
    if (avatarBuildId === 'SLIM') {
      setBodyTypeId('WAVE');
    } else if (avatarBuildId === 'STANDARD') {
      setBodyTypeId('STRAIGHT');
    } else if (avatarBuildId === 'ATHLETIC') {
      setBodyTypeId(selectedGender === 'FEMALE' ? 'INVERTED_TRIANGLE' : 'NATURAL');
    } else {
      setBodyTypeId(selectedGender === 'FEMALE' ? 'WAVE' : 'STRAIGHT');
    }
    setInputMode('avatar');
    setResultSource('analysis');

    // 3단계: 서버가 지원하는 상황이면 사진 없이 '가상의 나'로 실제 분석한다. 아니면 기존 예시(mock) 결과.
    const apiRequest = buildAnalysisRequest(selectedOccasion, selectedStyles);
    const avatarInput = buildAvatarInput(avatarBuildId, avatarSkinId);
    const weightKg = readWeight();
    if (weightKg === null) return;
    if (!apiRequest || !avatarInput) {
      setApiBodyType(null);
      setStep('analyzing');
      return;
    }

    apiPendingRef.current = true;
    setApiBodyType(null);
    setStep('analyzing');
    const startedAt = Date.now();
    const runId = runIdRef.current;
    try {
      const res = await requestAvatarAnalysis({
        gender: GENDER_TO_API[selectedGender] || 'unspecified',
        heightCm: avatarHeight,
        ...avatarInput,
        occasion: apiRequest.occasion,
        stylePrefs: apiRequest.stylePrefs,
        bodyConcern: bodyCoverId,
        feelsLikeC: weatherData.isLive ? effectiveTemp : undefined,
        weightKg,
      });
      await new Promise((r) => setTimeout(r, Math.max(0, 3000 - (Date.now() - startedAt))));
      if (runId !== runIdRef.current) return; // 기다리는 동안 초기화됨
      setApiBodyType(toBodyType(res));
      setSelectedLookIndex(0);
      setStep('result');
    } catch (err) {
      if (runId !== runIdRef.current) return;
      if (__DEV__) console.warn('[아바타 분석 실패]', err?.status, err?.code, err?.message);
      notify('분석에 실패했어요', err?.message || '잠시 후 다시 시도해 주세요.');
      setStep('upload');
    } finally {
      if (runId === runIdRef.current) apiPendingRef.current = false;
    }
  };

  // ==========================================
  // 4·5단계: 코디 이미지 · 가상 피팅 (실제 분석 결과에서만)
  // ==========================================
  const makeImage = async (kind, index, regenerate = false) => {
    const analysisId = apiBodyType?.analysisId;
    if (!analysisId || imageBusy) return;
    setImageBusy(`${kind}-${index}`);
    try {
      const res =
        kind === 'fitting'
          ? await generateFitting(analysisId, index, { regenerate })
          : await generateOutfitImage(analysisId, index, { regenerate });
      const field = kind === 'fitting' ? 'fittingImageUrl' : 'imageUrl';
      // 기다리는 동안 다른 기록으로 바뀌었으면 반영하지 않는다
      setApiBodyType((prev) =>
        prev && prev.analysisId === analysisId
          ? { ...prev, outfits: prev.outfits.map((o, i) => (i === index ? { ...o, [field]: res.imageUrl } : o)) }
          : prev
      );
    } catch (err) {
      if (__DEV__) console.warn('[이미지 생성 실패]', kind, err?.status, err?.code, err?.message);
      notify(kind === 'fitting' ? '입혀 보지 못했어요' : '코디 이미지를 만들지 못했어요', err?.message);
    } finally {
      setImageBusy(null);
    }
  };

  // 만든 이미지를 사진첩(웹은 파일)에 저장. 주소가 2분 뒤 만료되므로 저장 직전에 새 주소를 받는다.
  // regenerate=false라 이미 만든 이미지를 다시 만들지 않는다(AI 비용 없음).
  const saveImage = async (kind, index) => {
    const analysisId = apiBodyType?.analysisId;
    if (!analysisId || imageSaving) return;
    setImageSaving(`${kind}-${index}`);
    try {
      const res =
        kind === 'fitting' ? await generateFitting(analysisId, index) : await generateOutfitImage(analysisId, index);
      const label = kind === 'fitting' ? '입혀보기' : '코디';
      await saveImageToDevice(res.imageUrl, `${BRAND_NAME}_${label}_${index + 1}_${Date.now()}.jpg`);
      notify(Platform.OS === 'web' ? '이미지를 내려받았어요' : '사진첩에 저장했어요');
    } catch (err) {
      notify('이미지를 저장하지 못했어요', err?.message);
    } finally {
      setImageSaving(null);
    }
  };

  // AI 분석 시작 (사진 모드)
  const startAnalysis = async () => {
    if (inputMode === 'photo' && !selectedImage) {
      Alert.alert('알림', '먼저 전신 사진을 업로드하거나 [가상의 나(아바타)] 모드를 선택해주세요.');
      return;
    }

    // 서버 연동 대상: 내가 고른(찍은) 사진 + 서버가 지원하는 상황. 그 외(시연 샘플, 하객룩 등)는 기존 mock.
    const isSamplePhoto = currentSampleModels.some((s) => s.uri === selectedImage);
    const apiRequest = buildAnalysisRequest(selectedOccasion, selectedStyles);
    setResultSource('analysis');
    if (inputMode !== 'photo' || isSamplePhoto || !apiRequest) {
      setApiBodyType(null);
      setStep('analyzing');
      return;
    }

    let heightCm;
    if (photoHeight.trim()) {
      heightCm = Number(photoHeight.trim());
      if (!Number.isInteger(heightCm) || heightCm < 100 || heightCm > 250) {
        notify('키를 확인해 주세요', '키는 100~250cm 사이 숫자로 입력해 주세요. 모르면 비워 두어도 돼요.');
        return;
      }
    }
    const weightKg = readWeight();
    if (weightKg === null) return;

    apiPendingRef.current = true;
    setApiBodyType(null);
    setStep('analyzing');
    const startedAt = Date.now();
    const runId = runIdRef.current;
    try {
      const res = await requestAnalysis({
        imageUri: selectedImage,
        faceImageUri: faceImage,
        heightCm,
        weightKg,
        bodyConcern: bodyCoverId,
        feelsLikeC: weatherData.isLive ? effectiveTemp : undefined,
        gender: GENDER_TO_API[selectedGender] || 'unspecified',
        occasion: apiRequest.occasion,
        stylePrefs: apiRequest.stylePrefs,
      });
      // 스캔 연출(3초)은 다 보여 준다
      await new Promise((r) => setTimeout(r, Math.max(0, 3000 - (Date.now() - startedAt))));
      if (runId !== runIdRef.current) return; // 기다리는 동안 초기화됨
      setApiBodyType(toBodyType(res));
      setSelectedLookIndex(0);
      setResultSource('analysis');
      setStep('result');
    } catch (err) {
      if (runId !== runIdRef.current) return;
      // 개발 중 원인 확인용: Expo 터미널에 상태 코드·오류 코드·문구가 찍힌다 (사진·토큰은 남기지 않음)
      if (__DEV__) console.warn('[분석 실패]', err?.status, err?.code, err?.message);
      const title = err?.code === 'INVALID_PHOTO' ? '사진을 다시 확인해 주세요' : '분석에 실패했어요';
      const message = err?.message || '잠시 후 다시 시도해 주세요.';
      notify(title, message);
      setStep('upload');
    } finally {
      if (runId === runIdRef.current) apiPendingRef.current = false;
    }
  };

  // ==========================================
  // 분석 기록 (목록 · 상세 · 삭제)
  // ==========================================
  // 썸네일 URL이 2분 뒤 만료되므로 화면에 들어올 때마다 새로 받는다.
  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      setHistoryItems(await listAnalyses());
    } catch (err) {
      notify('기록을 불러오지 못했어요', err?.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHistory = () => {
    if (step !== 'history') prevStepRef.current = step;
    setStep('history');
    loadHistory();
  };

  const closeHistory = () => {
    const back = prevStepRef.current;
    setStep(back === 'analyzing' || back === 'history' ? 'upload' : back);
  };

  const openHistoryDetail = async (analysisId) => {
    try {
      const res = await getAnalysis(analysisId);
      setApiBodyType(toBodyType(res));
      // 그 분석 때 고른 체형 고민을 결과 카드에 그대로 보여 준다 (옛 기록은 null → 고민 없음)
      setBodyCoverId(res.bodyConcern || 'none');
      setSelectedImage(res.bodyImageUrl);
      if (res.source === 'avatar') {
        // 그때 고른 '가상의 나'를 되살린다 (서버 값 slim → 앱 id SLIM, 피부 톤 id는 같다)
        if (res.avatar?.build) setAvatarBuildId(res.avatar.build.toUpperCase());
        if (res.avatar?.skin) setAvatarSkinId(res.avatar.skin);
        setInputMode('avatar');
      } else {
        setInputMode('photo');
      }
      setSelectedLookIndex(0);
      setResultSource('history');
      setStep('result');
    } catch (err) {
      notify('기록을 열지 못했어요', err?.message);
      loadHistory();
    }
  };

  const removeHistory = (analysisId) => {
    const doDelete = async () => {
      try {
        await deleteAnalysis(analysisId);
        setHistoryItems((items) => items.filter((i) => i.analysisId !== analysisId));
      } catch (err) {
        notify('삭제하지 못했어요', err?.message);
        loadHistory();
      }
    };
    const title = '이 기록을 삭제할까요?';
    const message = '분석 결과와 업로드한 사진이 함께 삭제되고 되돌릴 수 없어요.';
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`${title}\n${message}`)) doDelete();
    } else {
      Alert.alert(title, message, [
        { text: '취소', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: doDelete },
      ]);
    }
  };

  const formatDate = (iso) => {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // 전체 초기화 및 처음으로 ("다시 분석", "성별 변경"이 같이 쓴다)
  // 사용자가 고르는 값은 모두 여기서 처음 값(위 useState 초기값)으로 되돌린다. 선택 항목을 추가하면 여기에도 넣는다.
  // 저장소(SecureStore·localStorage)에는 기기 ID와 토큰만 있어서 지울 필요가 없다.
  const resetAll = () => {
    runIdRef.current += 1; // 진행 중이던 분석 결과는 버린다
    apiPendingRef.current = false;
    // 결과·분석
    setApiBodyType(null);
    setResultSource('analysis');
    setSelectedLookIndex(0);
    setScanSeconds(0);
    setImageBusy(null);
    setShopSheet(null);
    setBodyTypeId('STRAIGHT');
    // 사진 모드 입력
    setInputMode('photo');
    setSelectedImage(null);
    setFaceImage(null);
    setPhotoHeight('');
    setWeightInput('');
    // 가상의 나 (키·헤어는 성별 기본값, 성별이 바뀌면 아래 useEffect가 다시 맞춘다)
    setAvatarHeight(selectedGender === 'MALE' ? 178 : 165);
    setAvatarHairId(selectedGender === 'MALE' ? 'm_dandy' : 'f_bob');
    setAvatarBuildId('STANDARD');
    setAvatarSkinId('natural');
    setAvatarHairColor('#1C1917');
    setFittedTopIndex(0);
    setFittedBottomIndex(0);
    setFittedShoesIndex(0);
    // 스타일 설정
    setSelectedOccasion(DEFAULT_OCCASION);
    setSelectedStyles([]);
    setPersonalColorId('auto');
    setBodyCoverId('none');
    setThermalSensitivityId('normal');
    setStep('gender');
  };

  // URL 안전 열기
  const openUrlSafely = async (url) => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      await Linking.openURL(url);
    } catch (err) {
      console.log('링크 열기 실패:', err);
      notify('알림', '쇼핑 브라우저를 열지 못했습니다.');
    }
  };

  // 쇼핑몰 선택 시트 열기 (기본 Alert는 안드로이드 버튼 3개 제한·웹 미표시라 Modal 사용)
  const openShoppingLink = (itemName, customTitle = null) => {
    const query = shopQuery(itemName, selectedGender);
    setShopSheet({ title: customTitle || `🛍️ '${query}' 쇼핑 검색`, query });
  };

  const renderShopSheet = () => (
    <Modal
      visible={!!shopSheet}
      transparent
      animationType="slide"
      onRequestClose={() => setShopSheet(null)}
    >
      <TouchableOpacity style={styles.shopSheetBackdrop} activeOpacity={1} onPress={() => setShopSheet(null)}>
        <TouchableOpacity style={styles.shopSheet} activeOpacity={1}>
          <Text style={styles.shopSheetTitle}>{shopSheet?.title}</Text>
          <Text style={styles.shopSheetSub}>검색어: {shopSheet?.query} · 쇼핑몰 검색 결과가 열려요</Text>
          {SHOPS.map((shop) => (
            <TouchableOpacity
              key={shop.name}
              style={styles.shopSheetBtn}
              onPress={() => {
                const url = shop.url(shopSheet.query);
                setShopSheet(null);
                openUrlSafely(url);
              }}
            >
              <Text style={styles.shopSheetBtnText}>{shop.name}에서 보기 ›</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.shopSheetCancel} onPress={() => setShopSheet(null)}>
            <Text style={styles.shopSheetCancelText}>취소</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );

  // 분석 결과 공유
  const shareReport = async () => {
    try {
      const modeText = inputMode === 'avatar' ? `[가상의 나 ${avatarHeight}cm · ${currentBuild.label}]` : '[실물 사진 분석]';
      const shareMessage = `[${BRAND_NAME} 체형 리포트 & 가상 피팅 룩북]\n\n👤 분석 대상: ${modeText}\n🎯 진단 결과: ${currentBodyType.typeName}\n📐 상하체 비율: ${currentBodyType.metrics.upperLowerRatio || currentBodyType.metrics.balanceComment}\n🎨 퍼스널 컬러: ${selectedPersonalColor.name}\n✨ 보완 체형: ${selectedBodyCover.label}\n🌡️ ${weatherData.isLive ? `${weatherData.city} 실시간 기온` : '예시 기온'}: ${weatherData.temp}°C (체질 보정 ${effectiveTemp}°C)\n👔 추천 코디: ${currentBodyType.outfits[selectedLookIndex]?.title}\n\n💡 레이어링 공식: ${layeringGuide.formula}\n🛍️ 부족한 캡슐 아이템: ${missingCapsuleItem?.itemTitle || '-'}`;
      await Share.share({
        message: shareMessage,
      });
    } catch (error) {
      console.log('공유 실패:', error);
    }
  };

  // 코디 이미지·가상 피팅 아래의 저장 버튼
  const renderSaveButton = (kind, index) => {
    const saving = imageSaving === `${kind}-${index}`;
    return (
      <TouchableOpacity
        style={[styles.saveImageBtn, (imageSaving || imageBusy) && styles.genBtnDisabled]}
        disabled={!!imageSaving || !!imageBusy}
        activeOpacity={0.85}
        onPress={() => saveImage(kind, index)}
      >
        {saving ? (
          <ActivityIndicator size="small" color="#14213D" />
        ) : (
          <Text style={styles.saveImageBtnText}>
            {Platform.OS === 'web' ? '⬇️ 이미지 내려받기' : '💾 갤러리에 저장'}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

  // 공통 상단 네비게이션 헤더
  const renderCommonHeader = () => (
    <View style={styles.commonHeader}>
      <View style={styles.brandRow}>
        <Text style={[styles.brandText, brandFontLoaded && styles.brandFont]}>{BRAND_NAME}</Text>
        <View style={styles.headerActions}>
          {step !== 'analyzing' && step !== 'history' && (
            <TouchableOpacity style={styles.genderSwitchBtn} onPress={openHistory}>
              <Text style={styles.genderSwitchText}>🗂 기록</Text>
            </TouchableOpacity>
          )}
          {step !== 'gender' && step !== 'history' && (
            <TouchableOpacity
              style={styles.genderSwitchBtn}
              onPress={resetAll}
            >
              <Text style={styles.genderSwitchText}>
                {selectedGender === 'FEMALE' ? '여성 컬렉션 ♀' : '남성 컬렉션 ♂'} · 변경
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      <View style={styles.stepIndicatorRow}>
        <Text style={[styles.stepDot, step === 'gender' && styles.stepDotActive]}>0. 성별</Text>
        <Text style={styles.stepArrow}>›</Text>
        <Text style={[styles.stepDot, step === 'upload' && styles.stepDotActive]}>1. 사진/아바타</Text>
        <Text style={styles.stepArrow}>›</Text>
        <Text style={[styles.stepDot, step === 'analyzing' && styles.stepDotActive]}>2. AI 스캔</Text>
        <Text style={styles.stepArrow}>›</Text>
        <Text style={[styles.stepDot, step === 'result' && styles.stepDotActive]}>3. 맞춤 피팅</Text>
      </View>
    </View>
  );

  // ==========================================
  // [핵심 컴포넌트] 가상의 나 실시간 아바타 렌더러 (Virtual Mannequin)
  // ==========================================
  const renderVirtualAvatarMannequin = (isFittingRoom = false) => {
    const shoulderWidth = 84 * currentBuild.shoulderMultiplier;
    const waistWidth = 56 * currentBuild.waistMultiplier;
    const hipWidth = 76 * currentBuild.hipMultiplier;

    return (
      <View style={styles.avatarPodiumWrapper}>
        {/* 등신대 눈금자 가이드라인 */}
        <View style={styles.rulerContainer}>
          <Text style={styles.rulerMarkTop}>{avatarHeight}cm</Text>
          <View style={styles.rulerLine} />
          <Text style={styles.rulerMarkMid}>허리선</Text>
          <View style={styles.rulerLine} />
          <Text style={styles.rulerMarkBottom}>0cm</Text>
        </View>

        {/* 아바타 본체 */}
        <View style={styles.avatarBodyContainer}>
          {/* 1. 헤어 & 머리 */}
          <View style={styles.avatarHeadWrapper}>
            {/* 가상 헤어스타일 */}
            <View
              style={[
                styles.avatarHairStyle,
                {
                  backgroundColor: avatarHairColor,
                  width: currentHair.length === 'long' ? 44 : 38,
                  height: currentHair.length === 'long' ? 48 : 34,
                  borderRadius: currentHair.length === 'short' ? 18 : 12,
                },
              ]}
            />
            {/* 얼굴/피부 */}
            <View
              style={[
                styles.avatarFace,
                { backgroundColor: currentSkin.color, borderColor: currentSkin.border },
              ]}
            >
              <View style={styles.avatarFaceGlow} />
            </View>
          </View>

          {/* 2. 목 */}
          <View style={[styles.avatarNeck, { backgroundColor: currentSkin.color }]} />

          {/* 3. 어깨 & 상의 */}
          <View
            style={[
              styles.avatarTorso,
              {
                width: shoulderWidth,
                backgroundColor: isFittingRoom ? currentFittedTop.color : '#1E3A8A',
              },
            ]}
          >
            {/* 넥라인 디테일 */}
            <View
              style={[
                styles.avatarNeckline,
                {
                  borderBottomColor: currentSkin.color,
                },
              ]}
            />
            {/* 소매 양팔 */}
            <View style={[styles.avatarArmLeft, { backgroundColor: currentSkin.color }]} />
            <View style={[styles.avatarArmRight, { backgroundColor: currentSkin.color }]} />
          </View>

          {/* 4. 허리 벨트라인 */}
          <View
            style={[
              styles.avatarWaist,
              {
                width: waistWidth,
                backgroundColor: isFittingRoom ? currentFittedBottom.color : '#334155',
              },
            ]}
          >
            <View style={styles.avatarBelt} />
          </View>

          {/* 5. 골반 & 하의 (슬랙스 / 스커트 / 데님) */}
          <View
            style={[
              styles.avatarPelvis,
              {
                width: hipWidth,
                backgroundColor: isFittingRoom ? currentFittedBottom.color : '#334155',
              },
            ]}
          >
            {/* 다리 분할선 */}
            <View style={styles.avatarLegsRow}>
              <View
                style={[
                  styles.avatarLeg,
                  { backgroundColor: isFittingRoom ? currentFittedBottom.color : '#334155' },
                ]}
              />
              <View style={styles.avatarLegGap} />
              <View
                style={[
                  styles.avatarLeg,
                  { backgroundColor: isFittingRoom ? currentFittedBottom.color : '#334155' },
                ]}
              />
            </View>
          </View>

          {/* 6. 신발 */}
          <View style={styles.avatarShoesRow}>
            <View
              style={[
                styles.avatarShoe,
                { backgroundColor: isFittingRoom ? currentFittedShoes.color : '#0F172A' },
              ]}
            />
            <View style={{ width: 10 }} />
            <View
              style={[
                styles.avatarShoe,
                { backgroundColor: isFittingRoom ? currentFittedShoes.color : '#0F172A' },
              ]}
            />
          </View>

          {/* 런웨이 바닥 원형 그림자 */}
          <View style={styles.avatarStageShadow} />
        </View>

        {/* 아바타 상태 정보 태그 */}
        <View style={styles.avatarMetaPill}>
          <Text style={styles.avatarMetaText}>
            가상의 나: {selectedGender === 'FEMALE' ? '여성' : '남성'} · {avatarHeight}cm · {currentBuild.label}
          </Text>
        </View>
      </View>
    );
  };

  // ==========================================
  // 0. 성별 선택 화면 (Step 0: Gender Selection)
  // ==========================================
  const renderGender = () => (
    <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
      {renderCommonHeader()}

      <View style={styles.genderHero}>
        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText}>AI BODYSOUND & VIRTUAL FITTING STUDIO</Text>
        </View>
        <Text style={styles.heroTitle}>성별에 맞춘 독자적 체형 진단</Text>
        <Text style={styles.heroSubtitle}>
          실제 전신 사진 촬영은 물론, 사진 없이도{'\n'}'가상의 나(아바타)'를 만들어 3D 가상 피팅을 체험할 수 있습니다.
        </Text>
      </View>

      {/* 성별 선택 카드 2종 (여성 / 남성) */}
      <View style={styles.genderCardsContainer}>
        {/* 여성 카드 */}
        <TouchableOpacity
          style={[styles.genderCard, selectedGender === 'FEMALE' && styles.genderCardSelected]}
          activeOpacity={0.88}
          onPress={() => {
            setSelectedGender('FEMALE');
            setSelectedImage(null);
            setBodyTypeId('STRAIGHT');
            setStep('upload');
          }}
        >
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&q=80',
            }}
            style={styles.genderCardBg}
            resizeMode="cover"
          />
          <View style={styles.genderCardDarkOverlay} />
          <View style={styles.genderCardContent}>
            <View style={styles.genderCardBadge}>
              <Text style={styles.genderCardBadgeText}>WOMEN'S STYLING</Text>
            </View>
            <Text style={styles.genderCardTitle}>여성 체형 분석 & 가상 피팅</Text>
            <Text style={styles.genderCardHighlight}>
              스트레이트 · 역삼각형 · 웨이브 3대 체형
            </Text>
            <Text style={styles.genderCardDesc}>
              자유로운 전신 촬영과 맞춤 아바타 피팅룸으로 다리가 길어 보이는 최적의 실루엣 제안
            </Text>
            <View style={styles.genderCardBtn}>
              <Text style={styles.genderCardBtnText}>여성 스타일링 시작하기 →</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* 남성 카드 */}
        <TouchableOpacity
          style={[styles.genderCard, selectedGender === 'MALE' && styles.genderCardSelected]}
          activeOpacity={0.88}
          onPress={() => {
            setSelectedGender('MALE');
            setSelectedImage(null);
            setBodyTypeId('STRAIGHT');
            setStep('upload');
          }}
        >
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1617137968427-85924c800a22?auto=format&fit=crop&w=800&q=80',
            }}
            style={styles.genderCardBg}
            resizeMode="cover"
          />
          <View style={styles.genderCardDarkOverlay} />
          <View style={styles.genderCardContent}>
            <View style={styles.genderCardBadge}>
              <Text style={styles.genderCardBadgeText}>MEN'S STYLING</Text>
            </View>
            <Text style={styles.genderCardTitle}>남성 체형 분석 & 가상 피팅</Text>
            <Text style={styles.genderCardHighlight}>
              스트레이트 · 웨이브 · 내추럴 3대 체형
            </Text>
            <Text style={styles.genderCardDesc}>
              어깨 프레임과 비율을 극대화하는 남성 테일러링 & 컨템포러리 아바타 믹스앤매치
            </Text>
            <View style={styles.genderCardBtn}>
              <Text style={styles.genderCardBtnText}>남성 스타일링 시작하기 →</Text>
            </View>
          </View>
        </TouchableOpacity>
      </View>

      {/* 하단 브랜드 신뢰 배너 */}
      <View style={styles.luxuryFeatureRow}>
        <View style={styles.luxuryFeatureItem}>
          <Text style={styles.luxuryFeatureIcon}>👗</Text>
          <Text style={styles.luxuryFeatureTitle}>가상의 나 아바타</Text>
          <Text style={styles.luxuryFeatureSub}>사진 없이 3D 피팅</Text>
        </View>
        <View style={styles.luxuryFeatureDivider} />
        <View style={styles.luxuryFeatureItem}>
          <Text style={styles.luxuryFeatureIcon}>📸</Text>
          <Text style={styles.luxuryFeatureTitle}>세로 전신 보존</Text>
          <Text style={styles.luxuryFeatureSub}>머리부터 발끝까지</Text>
        </View>
        <View style={styles.luxuryFeatureDivider} />
        <View style={styles.luxuryFeatureItem}>
          <Text style={styles.luxuryFeatureIcon}>⛅</Text>
          <Text style={styles.luxuryFeatureTitle}>실시간 기상청</Text>
          <Text style={styles.luxuryFeatureSub}>체질 맞춤 레이어드</Text>
        </View>
      </View>
    </ScrollView>
  );

  // ==========================================
  // 1. 사진 업로드 & 스타일 설정 화면 (Step 1: Upload / Avatar Studio)
  // ==========================================
  const renderUpload = () => (
    <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
      {renderCommonHeader()}

      {/* 실시간 날씨 & 체질 감지 배너 */}
      <View style={styles.weatherBannerCard}>
        <View style={styles.weatherBannerTop}>
          <View style={styles.weatherIconGroup}>
            <Text style={styles.weatherBigIcon}>{weatherData.icon}</Text>
            <View style={styles.weatherTextCol}>
              <View style={styles.liveCityRow}>
                <View style={styles.liveDot} />
                <Text style={styles.weatherCityText}>{weatherTitle}</Text>
                <Text style={styles.weatherDateText}>· {todayDateStr}</Text>
              </View>
              {weatherData.isLive && !weatherData.isGps ? (
                <Text style={styles.weatherLocationNote}>
                  {LOCATION_NOTES[weatherData.locationReason] || LOCATION_NOTES.error}
                </Text>
              ) : null}
              {weatherData.isLive ? (
                <Text style={styles.weatherTempText}>
                  현재 {weatherData.temp}°C
                  <Text style={styles.weatherEffectiveText}> (체질 반영: {effectiveTemp}°C)</Text>
                </Text>
              ) : (
                <Text style={styles.weatherTempText}>
                  {weatherData.isLoading
                    ? '현재 기온 불러오는 중...'
                    : `날씨를 불러오지 못했어요. 예시 기온 ${FALLBACK_TEMP}°C 기준으로 안내해요.`}
                </Text>
              )}
            </View>
          </View>
          <TouchableOpacity
            style={styles.weatherRefreshBtn}
            onPress={fetchRealtimeWeather}
            activeOpacity={0.7}
          >
            <Text style={styles.weatherRefreshText}>
              {weatherData.isLoading ? '동기화 중...' : '새로고침 ↺'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 추위 / 더위 민감도 칩 */}
        <View style={styles.thermalSelectorRow}>
          {COLD_HEAT_SENSITIVITY.map((t) => {
            const isSelected = t.id === thermalSensitivityId;
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.thermalChip, isSelected && styles.thermalChipActive]}
                onPress={() => setThermalSensitivityId(t.id)}
              >
                <Text style={styles.thermalChipIcon}>{t.icon}</Text>
                <Text style={[styles.thermalChipLabel, isSelected && styles.thermalChipLabelActive]}>
                  {t.label}
                </Text>
                <Text style={[styles.thermalChipBadge, isSelected && styles.thermalChipBadgeActive]}>
                  {t.badge}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* [핵심 개선] 모드 선택 세그먼트: 실제 사진 vs 가상의 나(아바타) */}
      <View style={styles.modeToggleContainer}>
        <TouchableOpacity
          style={[styles.modeTabBtn, inputMode === 'photo' && styles.modeTabBtnActive]}
          onPress={() => setInputMode('photo')}
        >
          <Text style={[styles.modeTabText, inputMode === 'photo' && styles.modeTabTextActive]}>
            📸 내 실제 전신 사진 등록
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeTabBtn, inputMode === 'avatar' && styles.modeTabBtnActive]}
          onPress={() => setInputMode('avatar')}
        >
          <Text style={[styles.modeTabText, inputMode === 'avatar' && styles.modeTabTextActive]}>
            ✨ 가상의 나(아바타) 만들기
          </Text>
        </TouchableOpacity>
      </View>

      {/* 1) 실제 사진 모드 */}
      {inputMode === 'photo' && (
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              📸 전신 사진 촬영 & 선택 <Text style={styles.goldAccent}>({selectedGender === 'FEMALE' ? '여성용' : '남성용'})</Text>
            </Text>
            {selectedImage && (
              <TouchableOpacity onPress={() => setSelectedImage(null)}>
                <Text style={styles.clearBtnText}>사진 변경</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* 촬영 안내 팁 (정사각형 잘림 방지 안내) */}
          <View style={styles.cameraTipBox}>
            <Text style={styles.cameraTipTitle}>💡 어깨부터 발목까지 보이면 분석할 수 있어요</Text>
            <Text style={styles.cameraTipDesc}>
              얼굴은 안 나와도 괜찮아요. 몸에 붙는 옷을 입으면 체형을 더 정확하게 볼 수 있어요.{'\n'}
              스마트폰을 배/가슴 높이로 들고 2~3m 떨어져 세로로 촬영하세요.
            </Text>
          </View>

          {selectedImage ? (
            <View style={styles.uploadedPreviewContainer}>
              <Image source={{ uri: selectedImage }} style={styles.uploadedPreviewImage} resizeMode="contain" />
              <View style={styles.uploadedBadge}>
                <Text style={styles.uploadedBadgeText}>✓ 세로 전신 등록 완료</Text>
              </View>
            </View>
          ) : (
            <View style={styles.uploadActionBox}>
              <Text style={styles.uploadGuideTitle}>어깨부터 발목까지 보이는 전신 사진을 선택하세요</Text>
              <Text style={styles.uploadGuideSub}>
                머리와 발끝은 잘려도 괜찮아요. 서 있는 정면 사진일수록 비율을 정확하게 볼 수 있어요.
              </Text>
              <View style={styles.uploadBtnRow}>
                <TouchableOpacity
                  style={styles.uploadBtnCamera}
                  activeOpacity={0.8}
                  onPress={takePhotoWithCamera}
                >
                  <Text style={styles.uploadBtnCameraText}>📷 즉석 세로 전신 촬영</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.uploadBtnGallery}
                  activeOpacity={0.8}
                  onPress={pickImageFromGallery}
                >
                  <Text style={styles.uploadBtnGalleryText}>🖼️ 앨범에서 선택</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* 추가 정보 (선택): 키 · 얼굴 사진 */}
          <View style={styles.extraInfoBox}>
            <Text style={styles.extraInfoTitle}>추가 정보 (선택)</Text>
            <View style={styles.extraInfoRow}>
              <Text style={styles.extraInfoLabel}>키</Text>
              <TextInput
                style={styles.heightInput}
                value={photoHeight}
                onChangeText={(t) => setPhotoHeight(t.replace(/[^0-9]/g, '').slice(0, 3))}
                placeholder="예: 170"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
              />
              <Text style={styles.extraInfoUnit}>cm</Text>
            </View>
            <View style={styles.extraInfoRow}>
              <Text style={styles.extraInfoLabel}>몸무게</Text>
              <TextInput
                style={styles.heightInput}
                value={weightInput}
                onChangeText={(t) => setWeightInput(t.replace(/[^0-9]/g, '').slice(0, 3))}
                placeholder="예: 62"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
              />
              <Text style={styles.extraInfoUnit}>kg</Text>
            </View>
            <Text style={styles.weightNotice}>
              키·몸무게를 넣으면 핏과 사이즈 고르는 법까지 맞춰 드려요. 비워 두어도 돼요.
            </Text>
            <View style={styles.extraInfoRow}>
              <Text style={styles.extraInfoLabel}>얼굴 사진</Text>
              {faceImage ? (
                <>
                  <Image source={{ uri: faceImage }} style={styles.faceThumb} resizeMode="cover" />
                  <TouchableOpacity onPress={() => setFaceImage(null)}>
                    <Text style={styles.clearBtnText}>삭제</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity style={styles.faceBtn} onPress={() => pickFaceImage(true)}>
                    <Text style={styles.faceBtnText}>🤳 셀카</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.faceBtn} onPress={() => pickFaceImage(false)}>
                    <Text style={styles.faceBtnText}>🖼️ 앨범</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
            <Text style={styles.extraInfoHint}>얼굴 정면 사진을 더하면 얼굴형과 피부 톤까지 분석해요.</Text>
          </View>

          {/* 원클릭 시연용 샘플 모델 */}
          <View style={styles.sampleModelSection}>
            <Text style={styles.sampleModelTitle}>
              또는 시연용 {selectedGender === 'FEMALE' ? '여성' : '남성'} 모델 사진으로 1초 체험:
            </Text>
            <View style={styles.sampleCardsRow}>
              {currentSampleModels.map((sample) => {
                const isSelected = selectedImage === sample.uri;
                return (
                  <TouchableOpacity
                    key={sample.id}
                    style={[styles.sampleCard, isSelected && styles.sampleCardSelected]}
                    activeOpacity={0.8}
                    onPress={() => selectSampleModel(sample)}
                  >
                    <Image source={{ uri: sample.uri }} style={styles.sampleImage} resizeMode="cover" />
                    <View style={styles.sampleOverlay}>
                      <Text style={styles.sampleLabel} numberOfLines={1}>
                        {sample.label}
                      </Text>
                      <Text style={styles.sampleSubLabel} numberOfLines={1}>
                        {sample.subLabel}
                      </Text>
                    </View>
                    {isSelected && (
                      <View style={styles.sampleCheckIcon}>
                        <Text style={styles.sampleCheckText}>✓</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      )}

      {/* 2) [신규] 가상의 나(아바타) 모드 */}
      {inputMode === 'avatar' && (
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>✨ 가상의 나 (Virtual Avatar) 커스터마이징</Text>
          <Text style={styles.sectionSub}>
            사진 촬영이 곤란하거나 부담스러울 때, 나의 키와 체형을 그대로 반영한 아바타로 코디를 미리 입혀보세요.
          </Text>

          {/* 아바타 런웨이 프리뷰 */}
          {renderVirtualAvatarMannequin(false)}

          {/* 키 조절 컨트롤러 */}
          <View style={styles.avatarControlRow}>
            <Text style={styles.avatarControlLabel}>키 (신장)</Text>
            <View style={styles.heightAdjustBox}>
              <TouchableOpacity
                style={styles.heightBtn}
                onPress={() => setAvatarHeight((prev) => Math.max(145, prev - 5))}
              >
                <Text style={styles.heightBtnText}>-5cm</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.heightBtn}
                onPress={() => setAvatarHeight((prev) => Math.max(145, prev - 1))}
              >
                <Text style={styles.heightBtnText}>-1</Text>
              </TouchableOpacity>
              <Text style={styles.heightValueText}>{avatarHeight} cm</Text>
              <TouchableOpacity
                style={styles.heightBtn}
                onPress={() => setAvatarHeight((prev) => Math.min(205, prev + 1))}
              >
                <Text style={styles.heightBtnText}>+1</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.heightBtn}
                onPress={() => setAvatarHeight((prev) => Math.min(205, prev + 5))}
              >
                <Text style={styles.heightBtnText}>+5cm</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 몸무게 (선택): 핏·사이즈 추천에만 쓴다 */}
          <View style={styles.avatarControlRow}>
            <Text style={styles.avatarControlLabel}>몸무게 (선택)</Text>
            <View style={styles.weightInputRow}>
              <TextInput
                style={styles.heightInput}
                value={weightInput}
                onChangeText={(t) => setWeightInput(t.replace(/[^0-9]/g, '').slice(0, 3))}
                placeholder="예: 62"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
              />
              <Text style={styles.extraInfoUnit}>kg</Text>
            </View>
          </View>
          <Text style={styles.weightNotice}>
            키·몸무게를 넣으면 핏과 사이즈 고르는 법까지 맞춰 드려요. 비워 두어도 돼요.
          </Text>

          {/* 체형 골격 빌드 선택 */}
          <View style={styles.avatarControlSection}>
            <Text style={styles.avatarControlLabel}>체형 골격 빌드</Text>
            <View style={styles.buildGrid}>
              {AVATAR_CONFIG.BUILDS.map((b) => {
                const isSelected = b.id === avatarBuildId;
                return (
                  <TouchableOpacity
                    key={b.id}
                    style={[styles.buildChip, isSelected && styles.buildChipSelected]}
                    onPress={() => setAvatarBuildId(b.id)}
                  >
                    <Text style={[styles.buildChipLabel, isSelected && styles.buildChipLabelSelected]}>
                      {b.label}
                    </Text>
                    <Text style={styles.buildChipSub}>{b.sub}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 피부 톤 선택 */}
          <View style={styles.avatarControlSection}>
            <Text style={styles.avatarControlLabel}>피부 톤</Text>
            <View style={styles.skinToneRow}>
              {AVATAR_CONFIG.SKIN_TONES.map((s) => {
                const isSelected = s.id === avatarSkinId;
                return (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.skinToneBtn, isSelected && styles.skinToneBtnSelected]}
                    onPress={() => setAvatarSkinId(s.id)}
                  >
                    <View style={[styles.skinCircle, { backgroundColor: s.color }]} />
                    <Text style={[styles.skinToneText, isSelected && styles.skinToneTextSelected]}>
                      {s.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 헤어스타일 & 헤어 컬러 */}
          <View style={styles.avatarControlSection}>
            <Text style={styles.avatarControlLabel}>헤어스타일 & 컬러</Text>
            <View style={styles.hairStyleRow}>
              {currentHairList.map((h) => {
                const isSelected = h.id === avatarHairId;
                return (
                  <TouchableOpacity
                    key={h.id}
                    style={[styles.hairChip, isSelected && styles.hairChipSelected]}
                    onPress={() => setAvatarHairId(h.id)}
                  >
                    <Text style={styles.hairIcon}>{h.icon}</Text>
                    <Text style={[styles.hairName, isSelected && styles.hairNameSelected]}>
                      {h.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {/* 컬러 서클 */}
            <View style={styles.hairColorRow}>
              {AVATAR_CONFIG.HAIR_COLORS.map((hc) => {
                const isSelected = hc.hex === avatarHairColor;
                return (
                  <TouchableOpacity
                    key={hc.id}
                    style={[styles.hairColorBtn, isSelected && styles.hairColorBtnSelected]}
                    onPress={() => setAvatarHairColor(hc.hex)}
                  >
                    <View style={[styles.hairColorCircle, { backgroundColor: hc.hex }]} />
                    <Text style={styles.hairColorLabel}>{hc.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      )}

      {/* 퍼스널 컬러 선택 */}
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>🎨 퍼스널 컬러 톤 매칭</Text>
        <Text style={styles.sectionSub}>피부 톤과 가장 어울리는 컬러 팔레트로 코디 배색을 정렬합니다.</Text>
        <View style={styles.personalColorGrid}>
          {[AUTO_PERSONAL_COLOR, ...PERSONAL_COLOR_OPTIONS].map((c) => {
            const isSelected = c.id === personalColorId;
            return (
              <TouchableOpacity
                key={c.id}
                style={[styles.pcCard, isSelected && styles.pcCardSelected]}
                onPress={() => setPersonalColorId(c.id)}
              >
                <View style={styles.pcHeaderRow}>
                  <Text style={[styles.pcName, isSelected && styles.pcNameActive]}>{c.name}</Text>
                  <Text style={styles.pcSeason}>{c.badge}</Text>
                </View>
                <View style={styles.pcSwatchRow}>
                  {c.swatches.map((colorHex, idx) => (
                    <View key={idx} style={[styles.pcSwatch, { backgroundColor: colorHex }]} />
                  ))}
                </View>
                <Text style={styles.pcDesc} numberOfLines={2}>
                  {c.desc}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 보완하고 싶은 체형 고민 */}
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>📐 보완하고 싶은 체형 고민</Text>
        <Text style={styles.sectionSub}>고민 부위를 시각적으로 교정하는 최적의 핏을 우선 제안합니다.</Text>
        <View style={styles.bodyCoverGrid}>
          {BODY_COVER_OPTIONS.map((b) => {
            const isSelected = b.id === bodyCoverId;
            return (
              <TouchableOpacity
                key={b.id}
                style={[styles.bodyCoverCard, isSelected && styles.bodyCoverCardSelected]}
                onPress={() => setBodyCoverId(b.id)}
              >
                <View style={styles.bodyCoverTop}>
                  <Text style={styles.bodyCoverIcon}>{b.icon}</Text>
                  <Text
                    style={[styles.bodyCoverLabel, isSelected && styles.bodyCoverLabelActive]}
                    numberOfLines={1}
                  >
                    {b.label}
                  </Text>
                </View>
                <Text style={styles.bodyCoverFit} numberOfLines={2}>
                  추천: {b.fitRecommendation}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 상황 (TPO): 하나 선택 */}
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>📅 어떤 상황의 코디가 필요하세요?</Text>
        <Text style={styles.sectionSub}>첫 번째 추천 코디가 이 상황에 맞춰지고, 나머지 2개는 다른 상황으로 제안됩니다.</Text>
        <View style={styles.tpoChipsRow}>
          {OCCASION_OPTIONS.map((o) => {
            const isSelected = o.label === selectedOccasion;
            return (
              <TouchableOpacity
                key={o.label}
                style={[styles.tpoChip, isSelected && styles.tpoChipSelected]}
                onPress={() => setSelectedOccasion(o.label)}
              >
                <Text style={[styles.tpoChipText, isSelected && styles.tpoChipTextSelected]}>
                  {o.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 선호 스타일: 최대 3개, 없으면 AI 추천 */}
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>👔 선호 스타일 (최대 {MAX_STYLES}개)</Text>
        <Text style={styles.sectionSub}>
          잘 모르겠다면 'AI 추천'을 고르세요. 지금 입은 옷을 보고 유지 · 조금 변화 · 새 시도 3가지로 제안합니다.
        </Text>
        <View style={styles.tpoChipsRow}>
          <TouchableOpacity
            style={[styles.tpoChip, selectedStyles.length === 0 && styles.tpoChipSelected]}
            onPress={() => setSelectedStyles([])}
          >
            <Text style={[styles.tpoChipText, selectedStyles.length === 0 && styles.tpoChipTextSelected]}>
              잘 모르겠어요 (AI 추천)
            </Text>
          </TouchableOpacity>
          {STYLE_OPTIONS.map((st) => {
            const isSelected = selectedStyles.includes(st.code);
            return (
              <TouchableOpacity
                key={st.code}
                style={[styles.tpoChip, isSelected && styles.tpoChipSelected]}
                onPress={() => {
                  if (isSelected) {
                    setSelectedStyles(selectedStyles.filter((c) => c !== st.code));
                  } else if (selectedStyles.length >= MAX_STYLES) {
                    notify('알림', `선호 스타일은 최대 ${MAX_STYLES}개까지 고를 수 있어요.`);
                  } else {
                    setSelectedStyles([...selectedStyles, st.code]);
                  }
                }}
              >
                <Text style={[styles.tpoChipText, isSelected && styles.tpoChipTextSelected]}>
                  {st.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 하단 분석 시작 버튼 */}
      {inputMode === 'avatar' ? (
        <TouchableOpacity
          style={styles.startScanButton}
          activeOpacity={0.85}
          onPress={startAvatarAnalysis}
        >
          <Text style={styles.startScanButtonText}>✨ 가상의 나로 AI 맞춤 코디 분석 시작</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={styles.startScanButton}
          activeOpacity={0.85}
          onPress={startAnalysis}
        >
          <Text style={styles.startScanButtonText}>✨ AI 체형 분석 & 맞춤 코디 시작</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );

  // ==========================================
  // 2. 3초 레이저 스캔 화면 (Step 2: Analyzing)
  // ==========================================
  const renderAnalyzing = () => {
    const translateY = scanLineAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 360],
    });

    const getScanStepText = () => {
      // 실제로 하는 일만 적는다 (AI는 사진·입력값을 보고 체형을 판단한 뒤 코디를 고른다)
      if (scanSeconds === 0) {
        return inputMode === 'avatar'
          ? `01. 가상의 나(${avatarHeight}cm · ${currentBuild.label}) 정보를 AI에 보내는 중...`
          : '01. 사진을 AI에 보내는 중...';
      } else if (scanSeconds === 1) {
        return inputMode === 'avatar'
          ? '02. 키·체형·피부 톤으로 체형 특징을 정리하는 중...'
          : '02. 사진에서 체형·비율·피부 톤을 살펴보는 중...';
      } else {
        return '03. 체형과 상황에 맞는 코디 3세트를 고르는 중...';
      }
    };

    return (
      <View style={styles.analyzingContainer}>
        <View style={styles.scanHeader}>
          <Text style={[styles.scanBrandText, brandFontLoaded && styles.brandFont]}>{BRAND_NAME}</Text>
          <Text style={styles.scanTitle}>
            {inputMode === 'avatar' ? '가상의 나 디지털 트윈 스캔' : 'AI 실루엣 & 골격 스캔'}
          </Text>
          <Text style={styles.scanSub}>AI가 체형을 분석하고 코디를 고르고 있어요. 보통 10~20초 걸려요.</Text>
        </View>

        {/* 스캔 프레임 & 레이저 애니메이션 */}
        <View style={styles.scanFrameWrapper}>
          {inputMode === 'photo' && selectedImage ? (
            <Image source={{ uri: selectedImage }} style={styles.scanTargetImage} resizeMode="contain" />
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              {renderVirtualAvatarMannequin(false)}
            </View>
          )}
          <View style={styles.scanGridOverlay} />

          {/* 움직이는 골드 레이저 라인 (진행 중 표시용. 실제 위치를 짚는 점은 그리지 않는다) */}
          <Animated.View style={[styles.laserBeam, { transform: [{ translateY }] }]}>
            <View style={styles.laserGlow} />
          </Animated.View>
        </View>

        {/* 진행 바 & 단계 메시지 */}
        <View style={styles.scanStatusBox}>
          <View style={styles.scanProgressBarBg}>
            <View
              style={[
                styles.scanProgressBarFill,
                // 응답이 올 때까지 100%를 채우지 않는다 (서버 응답은 3초보다 오래 걸린다)
                { width: scanSeconds === 0 ? '30%' : scanSeconds === 1 ? '60%' : '85%' },
              ]}
            />
          </View>
          <Text style={styles.scanStepMessage}>{getScanStepText()}</Text>
          <ActivityIndicator size="small" color="#FCA311" style={{ marginTop: 12 }} />
        </View>
      </View>
    );
  };

  // ==========================================
  // 3. 분석 결과 리포트 & 룩북 & 가상 피팅룸 (Step 3: Result)
  // ==========================================
  const renderResult = () => {
    const curOutfit = currentBodyType.outfits[selectedLookIndex] || currentBodyType.outfits[0];

    return (
      <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
        {renderCommonHeader()}

        {/* 상단 액션 바: 다시 분석하기 */}
        <View style={styles.resultTopBar}>
          <View>
            <Text style={styles.resultHeaderBadge}>
              {selectedGender === 'FEMALE' ? '여성 정밀 체형 리포트' : '남성 정밀 체형 리포트'}
            </Text>
            <Text style={styles.resultHeaderTitle}>
              {inputMode === 'avatar' ? '가상의 나 맞춤 진단서' : 'AI 맞춤 진단서'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            {resultSource === 'history' && (
              <TouchableOpacity style={styles.reanalyzeBtn} onPress={openHistory}>
                <Text style={styles.reanalyzeBtnText}>← 기록</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.reanalyzeBtn} onPress={resetAll}>
              <Text style={styles.reanalyzeBtnText}>다시 분석 ↺</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 1. 사진 프리뷰 카드 (사진 모드 시) 또는 아바타 프리뷰 */}
        {inputMode === 'photo' && selectedImage ? (
          <View style={styles.photoGuideCard}>
            <View style={styles.photoGuideContainer}>
              {/* 사진 위 어깨선·허리선·골반선은 실제 위치가 아니라 고정 높이(28/48/58%)여서 그리지 않는다 */}
              <Image source={{ uri: selectedImage }} style={styles.resultPhoto} resizeMode="contain" />
            </View>
          </View>
        ) : null}

        {/* 2. [신규 핵심] 가상의 나 실시간 피팅룸 (Virtual Try-On Room)
            '가상의 나'로 분석했을 때만 보인다. 내 사진으로 분석하면 룩북의 "내 사진에 입혀 보기"(AI 가상 피팅)를 쓴다. */}
        {inputMode === 'avatar' ? (
        <View style={styles.virtualFittingCard}>
          <View style={styles.fittingHeader}>
            <View style={styles.fittingBadge}>
              <Text style={styles.fittingBadgeText}>3D VIRTUAL TRY-ON STUDIO</Text>
            </View>
            <Text style={styles.fittingTitle}>👗 가상의 나 실시간 피팅룸</Text>
            <Text style={styles.fittingSub}>
              내 체형 아바타({avatarHeight}cm · {currentBuild.label})에 옷을 미리 입혀보며 실루엣과 배색을 점검하세요!
            </Text>
          </View>

          {/* 실시간 착용 아바타 렌더러 */}
          {renderVirtualAvatarMannequin(true)}

          {/* 착용 상태 피드백 */}
          <View style={styles.fittingFeedbackBox}>
            <Text style={styles.fittingFeedbackText}>
              ✨ 착용 조합: <Text style={styles.goldAccent}>[{currentFittedTop.name}]</Text> + <Text style={styles.goldAccent}>[{currentFittedBottom.name}]</Text>
            </Text>
            <Text style={styles.fittingFeedbackSub}>
              💡 하이웨이스트 밸런스로 다리 길이가 5cm 더 길어 보이는 완벽한 상·하체 비율이 연출됩니다.
            </Text>
          </View>

          {/* 상의 갈아입기 탭 */}
          <View style={styles.fittingSection}>
            <Text style={styles.fittingItemTypeLabel}>1. 상의 선택 (Top)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
              {genderFittingItems.TOPS.map((t, idx) => {
                const isSelected = fittedTopIndex === idx;
                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[styles.fittingItemBtn, isSelected && styles.fittingItemBtnActive]}
                    onPress={() => setFittedTopIndex(idx)}
                  >
                    <View style={[styles.fittingColorDot, { backgroundColor: t.color }]} />
                    <Text style={[styles.fittingItemBtnText, isSelected && styles.fittingItemBtnTextActive]}>
                      {t.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 하의 갈아입기 탭 */}
          <View style={styles.fittingSection}>
            <Text style={styles.fittingItemTypeLabel}>2. 하의 선택 (Bottom)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
              {genderFittingItems.BOTTOMS.map((b, idx) => {
                const isSelected = fittedBottomIndex === idx;
                return (
                  <TouchableOpacity
                    key={b.id}
                    style={[styles.fittingItemBtn, isSelected && styles.fittingItemBtnActive]}
                    onPress={() => setFittedBottomIndex(idx)}
                  >
                    <View style={[styles.fittingColorDot, { backgroundColor: b.color }]} />
                    <Text style={[styles.fittingItemBtnText, isSelected && styles.fittingItemBtnTextActive]}>
                      {b.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 신발 선택 탭 */}
          <View style={styles.fittingSection}>
            <Text style={styles.fittingItemTypeLabel}>3. 신발 선택 (Shoes)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
              {genderFittingItems.SHOES.map((s, idx) => {
                const isSelected = fittedShoesIndex === idx;
                return (
                  <TouchableOpacity
                    key={s.id}
                    style={[styles.fittingItemBtn, isSelected && styles.fittingItemBtnActive]}
                    onPress={() => setFittedShoesIndex(idx)}
                  >
                    <View style={[styles.fittingColorDot, { backgroundColor: s.color }]} />
                    <Text style={[styles.fittingItemBtnText, isSelected && styles.fittingItemBtnTextActive]}>
                      {s.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
        ) : null}

        {/* 3. 체형 진단 타이틀 카드 (Navy & Amber Signature) */}
        <View style={styles.bodyTypeDiagnosisCard}>
          <View style={styles.diagnosisTagBadge}>
            <Text style={styles.diagnosisTagText}>{currentBodyType.badgeTag}</Text>
          </View>
          <Text style={styles.diagnosisTitle}>{currentBodyType.typeName}</Text>
          <Text style={styles.diagnosisEnglish}>{currentBodyType.englishName}</Text>
          <Text style={styles.diagnosisSummary}>{currentBodyType.summary}</Text>
        </View>

        {/* 4. 심층 체형 지표 3대 분석 바 (Metrics) */}
        <View style={styles.metricsCard}>
          <Text style={styles.metricsCardTitle}>📊 골격 정밀 지표 분석</Text>

          {currentBodyType.fromApi ? (
            /* 서버 결과: 수치 점수 없이 문장형 비율 */
            /* 짧으면 한 줄(이름 ― 값), 길면 이름 아래 줄에 들여써서 보여 준다 (겹침 방지) */
            currentBodyType.proportionRows.map(([label, value]) =>
              String(value).length <= PROPORTION_INLINE_MAX ? (
                <View key={label} style={styles.metricItem}>
                  <View style={styles.metricLabelRow}>
                    <Text style={styles.proportionLabel}>{label}</Text>
                    <Text style={styles.proportionValueInline}>{value}</Text>
                  </View>
                </View>
              ) : (
                <View key={label} style={styles.metricItem}>
                  <Text style={styles.proportionLabel}>{label}</Text>
                  <Text style={styles.proportionValueBlock}>{value}</Text>
                </View>
              )
            )
          ) : (
          <>
          {/* (1) 상·하체 길이 비율 */}
          <View style={styles.metricItem}>
            <View style={styles.metricLabelRow}>
              <Text style={styles.metricLabel}>상·하체 길이 비율</Text>
              <Text style={styles.metricValueHighlight}>
                {currentBodyType.metrics.upperLowerRatio}
              </Text>
            </View>
            <View style={styles.splitRatioBar}>
              <View
                style={[
                  styles.splitRatioUpper,
                  { width: `${currentBodyType.metrics.upperPercent}%` },
                ]}
              >
                <Text style={styles.splitBarText}>상체 {currentBodyType.metrics.upperPercent}%</Text>
              </View>
              <View
                style={[
                  styles.splitRatioLower,
                  { width: `${currentBodyType.metrics.lowerPercent}%` },
                ]}
              >
                <Text style={styles.splitBarText}>하체 {currentBodyType.metrics.lowerPercent}%</Text>
              </View>
            </View>
          </View>

          {/* (2) 어깨 프레임 지수 */}
          <View style={styles.metricItem}>
            <View style={styles.metricLabelRow}>
              <Text style={styles.metricLabel}>어깨 프레임 지수</Text>
              <Text style={styles.metricValue}>{currentBodyType.metrics.shoulderScore}점 / 100점</Text>
            </View>
            <View style={styles.progressBarBg}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${currentBodyType.metrics.shoulderScore}%` },
                ]}
              />
            </View>
          </View>

          {/* (3) 골반·하체 볼륨 지수 */}
          <View style={styles.metricItem}>
            <View style={styles.metricLabelRow}>
              <Text style={styles.metricLabel}>골반·하체 볼륨 지수</Text>
              <Text style={styles.metricValue}>{currentBodyType.metrics.hipScore}점 / 100점</Text>
            </View>
            <View style={styles.progressBarBg}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${currentBodyType.metrics.hipScore}%`, backgroundColor: '#3B82F6' },
                ]}
              />
            </View>
          </View>

          </>
          )}

          {/* 종합 밸런스 코멘트 */}
          <View style={styles.balanceCommentBox}>
            <Text style={styles.balanceCommentText}>
              💡 AI 종합 판정: {currentBodyType.metrics.balanceComment}
            </Text>
          </View>
        </View>

        {/* 5. DO vs DON'T 체형 교정 스타일링 카드 */}
        <View style={styles.doDontContainer}>
          {/* DO 카드 */}
          <View style={styles.doCard}>
            <View style={styles.doCardHeader}>
              <Text style={styles.doBadge}>DO</Text>
              <Text style={styles.doTitle}>체형 극대화 추천 실루엣</Text>
            </View>
            {currentBodyType.doTips.map((tip, idx) => (
              <View key={idx} style={styles.tipRow}>
                <Text style={styles.doCheckIcon}>✓</Text>
                <Text style={styles.doTipText}>{tip}</Text>
              </View>
            ))}
          </View>

          {/* DON'T 카드 (서버 결과는 단점·주의점을 만들지 않아 비어 있으면 숨김) */}
          {currentBodyType.dontTips.length > 0 && (
          <View style={styles.dontCard}>
            <View style={styles.dontCardHeader}>
              <Text style={styles.dontBadge}>DON'T</Text>
              <Text style={styles.dontTitle}>주의해야 할 실루엣 & 디테일</Text>
            </View>
            {currentBodyType.dontTips.map((tip, idx) => (
              <View key={idx} style={styles.tipRow}>
                <Text style={styles.dontAlertIcon}>✕</Text>
                <Text style={styles.dontTipText}>{tip}</Text>
              </View>
            ))}
          </View>
          )}
        </View>

        {/* 6. 퍼스널 컬러 & 체형 커버 반영 카드 */}
        <View style={styles.personalResultCard}>
          <Text style={styles.personalCardTitle}>🎯 퍼스널 컬러 & 결점 커버 솔루션</Text>
          <View style={styles.personalResultGrid}>
            <View style={styles.personalResultItem}>
              <Text style={styles.personalItemLabel}>퍼스널 컬러</Text>
              <Text style={styles.personalItemValue}>{selectedPersonalColor.name}</Text>
              <View style={styles.personalSwatchRow}>
                {selectedPersonalColor.swatches.map((hex, i) => (
                  <View key={i} style={[styles.pcSwatchSmall, { backgroundColor: hex }]} />
                ))}
              </View>
              <Text style={styles.personalItemSub}>{selectedPersonalColor.avoidColor}</Text>
            </View>

            <View style={styles.personalResultItem}>
              <Text style={styles.personalItemLabel}>보완 체형</Text>
              <Text style={styles.personalItemValue}>
                {selectedBodyCover.icon} {selectedBodyCover.label}
              </Text>
              <Text style={styles.personalItemHighlight}>
                추천 핏: {selectedBodyCover.fitRecommendation}
              </Text>
              <Text style={styles.personalItemSub}>
                {currentBodyType.fromApi && currentBodyType.concernAdvice
                  ? `AI: ${currentBodyType.concernAdvice}`
                  : selectedBodyCover.desc}
              </Text>
            </View>
          </View>
        </View>

        {/* 6-1. 키·몸무게 맞춤 핏 가이드: 몸무게를 넣고 AI가 size_advice를 준 경우에만 */}
        {currentBodyType.fromApi && currentBodyType.sizeAdvice ? (
          <View style={styles.sizeFitCard}>
            <Text style={styles.sizeFitTitle}>📏 키·몸무게 맞춤 핏 가이드</Text>
            {currentBodyType.weightKg != null ? (
              <Text style={styles.sizeFitBadge}>
                몸무게 {currentBodyType.weightKg}kg 반영 · 룩북 3세트의 핏·기장도 이 기준으로 골랐어요
              </Text>
            ) : null}
            <Text style={styles.sizeFitText}>AI: {currentBodyType.sizeAdvice}</Text>
          </View>
        ) : null}

        {/* 7. 실시간 기상청 & 체질 보정 레이어링 카드 */}
        <View style={styles.weatherGuideCard}>
          <View style={styles.weatherGuideTop}>
            <Text style={styles.weatherGuideIcon}>{weatherData.icon}</Text>
            <View style={styles.weatherTextCol}>
              <Text style={styles.weatherGuideCity}>
                {weatherData.isLive
                  ? `${weatherData.isGps ? '📍 ' : ''}${weatherData.city} 실시간 ${weatherData.temp}°C`
                  : `예시 기온 ${weatherData.temp}°C`}
                <Text style={styles.goldAccent}> (체질 보정: {effectiveTemp}°C, {selectedThermal.badge})</Text>
              </Text>
              <Text style={styles.weatherGuideCategory}>{layeringGuide.category}</Text>
            </View>
          </View>
          <View style={styles.formulaBox}>
            <Text style={styles.formulaLabel}>👔 오늘 추천 레이어링 공식:</Text>
            <Text style={styles.formulaText}>{layeringGuide.formula}</Text>
          </View>
          <Text style={styles.weatherGuideTip}>
            💡 {currentBodyType.fromApi && currentBodyType.weatherTip ? `AI: ${currentBodyType.weatherTip}` : layeringGuide.tip}
          </Text>
        </View>

        {/* 8. Curated Lookbook TOP 3 룩북 */}
        <View style={styles.lookbookContainer}>
          <View style={styles.lookbookHeader}>
            <Text style={styles.lookbookBadge}>CURATED LOOKBOOK</Text>
            <Text style={styles.lookbookTitle}>AI 맞춤 추천 TOP 3 룩북</Text>
            <Text style={styles.lookbookSub}>
              체형 보정 효과와 실시간 날씨 기온을 최적화한 컨템포러리 코디네이션
            </Text>
          </View>

          {/* 3대 룩 선택 탭 */}
          <View style={styles.lookTabsRow}>
            {currentBodyType.outfits.map((outfit, idx) => {
              const isSelected = selectedLookIndex === idx;
              return (
                <TouchableOpacity
                  key={outfit.id}
                  style={[styles.lookTab, isSelected && styles.lookTabActive]}
                  onPress={() => setSelectedLookIndex(idx)}
                >
                  <Text style={[styles.lookTabText, isSelected && styles.lookTabTextActive]}>
                    TOP {idx + 1} {outfit.tag}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 선택된 룩 상세 카드 */}
          <View style={styles.outfitDetailCard}>
            {curOutfit.imageUrl ? (
              <Image
                source={{ uri: curOutfit.imageUrl }}
                style={styles.outfitImage}
                resizeMode={currentBodyType.fromApi ? 'contain' : 'cover'}
              />
            ) : null}
            {currentBodyType.fromApi && curOutfit.imageUrl ? renderSaveButton('outfit', selectedLookIndex) : null}
            {curOutfit.fittingImageUrl ? (
              <View>
                <Image source={{ uri: curOutfit.fittingImageUrl }} style={styles.fittingResultImage} resizeMode="contain" />
                <Text style={styles.fittingResultLabel}>👗 내 사진에 입혀 본 모습 (AI 생성 이미지)</Text>
                {currentBodyType.fromApi ? renderSaveButton('fitting', selectedLookIndex) : null}
              </View>
            ) : null}
            {/* 4·5단계: 실제 분석 결과에서만 이미지 생성 버튼을 보여 준다 */}
            {currentBodyType.fromApi ? (
              <View style={styles.genBox}>
                <View style={styles.genBtnRow}>
                  <TouchableOpacity
                    style={[styles.genBtn, imageBusy && styles.genBtnDisabled]}
                    disabled={!!imageBusy}
                    activeOpacity={0.85}
                    onPress={() => makeImage('outfit', selectedLookIndex, !!curOutfit.imageUrl)}
                  >
                    {imageBusy === `outfit-${selectedLookIndex}` ? (
                      <ActivityIndicator size="small" color="#FCA311" />
                    ) : (
                      <Text style={styles.genBtnText}>
                        {curOutfit.imageUrl ? '🔄 코디 이미지 다시' : '🖼 코디 이미지 보기'}
                      </Text>
                    )}
                  </TouchableOpacity>
                  {currentBodyType.source === 'photo' ? (
                    <TouchableOpacity
                      style={[styles.genBtn, styles.genBtnAccent, imageBusy && styles.genBtnDisabled]}
                      disabled={!!imageBusy}
                      activeOpacity={0.85}
                      onPress={() => makeImage('fitting', selectedLookIndex, !!curOutfit.fittingImageUrl)}
                    >
                      {imageBusy === `fitting-${selectedLookIndex}` ? (
                        <ActivityIndicator size="small" color="#14213D" />
                      ) : (
                        <Text style={[styles.genBtnText, styles.genBtnAccentText]}>
                          {curOutfit.fittingImageUrl ? '🔄 다시 입혀 보기' : '👗 내 사진에 입혀 보기'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Text style={styles.genNotice}>
                  {imageBusy
                    ? 'AI가 이미지를 만들고 있어요. 10~20초 정도 걸려요.'
                    : currentBodyType.source === 'photo'
                      ? '입혀 보기는 분석에 쓴 내 전신 사진으로 AI 이미지를 만들어요. 기록을 지우면 함께 지워져요.'
                      : '코디 아이템으로 AI가 만든 참고 이미지예요. 실제 판매 상품 사진이 아니에요.'}
                </Text>
              </View>
            ) : null}
            <View style={styles.outfitContent}>
              <View style={styles.outfitTagRow}>
                <View style={styles.outfitTagBadge}>
                  <Text style={styles.outfitTagBadgeText}>{curOutfit.tag}</Text>
                </View>
                <Text style={styles.outfitTpoNotice}>
                  {resultSource === 'history'
                    ? '저장된 기록'
                    : `${selectedOccasion} · 선호 스타일: ${styleSummary(selectedStyles)}`}
                </Text>
              </View>
              <Text style={styles.outfitTitle}>{curOutfit.title}</Text>
              {curOutfit.subTag || curOutfit.total ? (
                <Text style={styles.outfitTpoNotice}>
                  {[curOutfit.subTag, curOutfit.total].filter(Boolean).join('  |  ')}
                </Text>
              ) : null}
              <Text style={styles.outfitReason}>💡 {curOutfit.reason}</Text>

              {/* 6단계: 추천 브랜드 (AI 참고용) — 누르면 쇼핑몰 검색 */}
              {curOutfit.brands?.length ? (
                <View style={styles.brandBox}>
                  <Text style={styles.brandLabel}>🏷 추천 브랜드 · 참고용</Text>
                  <View style={styles.brandChipRow}>
                    {curOutfit.brands.map((b) => (
                      <TouchableOpacity
                        key={b}
                        style={styles.brandChip}
                        activeOpacity={0.8}
                        onPress={() => openShoppingLink(b, `🏷 '${b}' 쇼핑몰에서 찾아보기`)}
                      >
                        <Text style={styles.brandChipText}>{b} 🔍</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.brandNotice}>
                    AI가 이 코디와 비슷한 스타일로 추천한 브랜드예요. 제휴나 특정 상품 추천이 아니에요.
                  </Text>
                </View>
              ) : null}

              {/* 착용 아이템 카테고리 / 브랜드 / 가격 리스트 */}
              <View style={styles.itemsTable}>
                <Text style={styles.itemsTableTitle}>착용 아이템 상세 정보 (실시간 쇼핑 연동)</Text>
                {curOutfit.items.map((item, i) => (
                  <View key={i} style={styles.itemRow}>
                    <View style={styles.itemCategoryBadge}>
                      <Text style={styles.itemCategoryText}>{item.category}</Text>
                    </View>
                    <View style={styles.itemInfoGroup}>
                      {item.brand ? <Text style={styles.itemBrand}>{item.brand}</Text> : null}
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemPrice}>{item.price}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.itemShopBtn}
                      activeOpacity={0.8}
                      onPress={() =>
                        openShoppingLink(`${item.brand || ''} ${item.name}`.trim(), `🛍️ '${item.name}' 쇼핑`)
                      }
                    >
                      <Text style={styles.itemShopBtnText}>쇼핑 🛍️</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

        {/* 9. 부족한 캡슐 아이템 쇼핑 카드 */}
        {missingCapsuleItem ? (
          <View style={styles.capsuleCard}>
            <View style={styles.capsuleHeader}>
              <View style={styles.capsuleBadge}>
                <Text style={styles.capsuleBadgeText}>CAPSULE CLOSET AI RECOMMENDATION</Text>
              </View>
              <Text style={styles.capsuleTitle}>지금 옷장에 꼭 필요한 캡슐 아이템</Text>
              <Text style={styles.capsuleCategory}>[{missingCapsuleItem.category}]</Text>
            </View>

            <View style={styles.capsuleBody}>
              <Text style={styles.capsuleItemName}>{missingCapsuleItem.itemTitle}</Text>
              <Text style={styles.capsuleWhy}>{missingCapsuleItem.whyNeed}</Text>
              {missingCapsuleItem.expandCount ? (
                <View style={styles.capsuleExpandBox}>
                  <Text style={styles.capsuleExpandText}>
                    ✨ 이 아이템 하나로 <Text style={styles.goldAccent}>{missingCapsuleItem.expandCount}</Text> 확장 가능!
                  </Text>
                </View>
            ) : null}
              <Text style={styles.capsulePrice}>{missingCapsuleItem.price}</Text>

              <TouchableOpacity
                style={styles.capsuleShopBtn}
                activeOpacity={0.85}
                onPress={() =>
                  openShoppingLink(
                    missingCapsuleItem.searchQuery,
                    `🛍️ '${missingCapsuleItem.itemTitle}' 쇼핑 검색`
                  )
                }
              >
                <Text style={styles.capsuleShopBtnText}>
                  {missingCapsuleItem.fromApi ? '쇼핑몰에서 찾아보기 🛒' : '제휴 최저가 확인 및 쇼핑하기 🛒'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* 하단 공유 & 초기화 버튼 */}
        <View style={styles.resultActionsRow}>
          <TouchableOpacity style={styles.shareBtn} activeOpacity={0.8} onPress={shareReport}>
            <Text style={styles.shareBtnText}>📤 리포트 친구에게 공유</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.resetBtn} activeOpacity={0.8} onPress={resetAll}>
            <Text style={styles.resetBtnText}>↺ 다른 스타일로 다시 분석</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  };

  // ==========================================
  // 분석 기록 화면
  // ==========================================
  const renderHistory = () => (
    <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
      {renderCommonHeader()}
      <View style={styles.resultTopBar}>
        <View>
          <Text style={styles.resultHeaderBadge}>MY ANALYSIS HISTORY</Text>
          <Text style={styles.resultHeaderTitle}>내 분석 기록</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.reanalyzeBtn} onPress={loadHistory}>
            <Text style={styles.reanalyzeBtnText}>새로고침 ↺</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.reanalyzeBtn} onPress={closeHistory}>
            <Text style={styles.reanalyzeBtnText}>닫기 ✕</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.sectionContainer}>
        <Text style={styles.sectionSub}>최근 20개까지 보여요. 사진은 보안을 위해 잠시 후 만료되니, 안 보이면 새로고침하세요.</Text>
        {historyLoading ? (
          <Text style={styles.historyEmptyText}>불러오는 중...</Text>
        ) : historyItems.length === 0 ? (
          <Text style={styles.historyEmptyText}>아직 분석 기록이 없어요. 전신 사진으로 첫 분석을 해 보세요.</Text>
        ) : (
          historyItems.map((h) => (
            <View key={h.analysisId} style={styles.historyRow}>
              <TouchableOpacity
                style={styles.historyMain}
                activeOpacity={0.8}
                onPress={() => openHistoryDetail(h.analysisId)}
              >
                {h.thumbnailUrl ? (
                  <Image source={{ uri: h.thumbnailUrl }} style={styles.historyThumb} resizeMode="cover" />
                ) : (
                  <View style={[styles.historyThumb, styles.historyThumbEmpty]}>
                    <Text style={styles.historyThumbEmptyText}>
                      {h.source === 'avatar' ? `가상의${'\n'}나` : `사진${'\n'}만료`}
                    </Text>
                  </View>
                )}
                <View style={styles.historyInfo}>
                  <Text style={styles.historyTitle} numberOfLines={1}>
                    {h.bodyType || '분석 결과'}
                  </Text>
                  <Text style={styles.historyMeta}>
                    #{occasionLabel(h.occasion)}룩 · {formatDate(h.createdAt)}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={styles.historyDeleteBtn} onPress={() => removeHistory(h.analysisId)}>
                <Text style={styles.historyDeleteText}>삭제</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.safeContainer}>
      <StatusBar barStyle="light-content" backgroundColor="#14213D" />
      {step === 'gender' && renderGender()}
      {step === 'upload' && renderUpload()}
      {step === 'analyzing' && renderAnalyzing()}
      {step === 'result' && renderResult()}
      {step === 'history' && renderHistory()}
      {renderShopSheet()}
    </SafeAreaView>
  );
}

// ==========================================
// 스타일 시트 (Signature Navy & Amber System)
// ==========================================
const styles = StyleSheet.create({
  // 쇼핑몰 선택 시트
  shopSheetBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  shopSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 28,
  },
  shopSheetTitle: { fontSize: 16, fontWeight: '800', color: '#14213D' },
  shopSheetSub: { fontSize: 12, color: '#64748B', marginTop: 4, marginBottom: 12 },
  shopSheetBtn: {
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
  },
  shopSheetBtnText: { fontSize: 15, fontWeight: '700', color: '#14213D' },
  shopSheetCancel: { paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  shopSheetCancelText: { fontSize: 14, fontWeight: '700', color: '#64748B' },
  // 사진 모드 추가 정보 (키 · 얼굴 사진)
  extraInfoBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginTop: 14,
  },
  extraInfoTitle: { fontSize: 13, fontWeight: '800', color: '#14213D', marginBottom: 8 },
  extraInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  extraInfoLabel: { width: 64, fontSize: 13, fontWeight: '700', color: '#334155' },
  extraInfoUnit: { fontSize: 13, color: '#334155' },
  extraInfoHint: { fontSize: 11, color: '#64748B' },
  heightInput: {
    width: 80,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  faceThumb: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E2E8F0' },
  faceBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  faceBtnText: { fontSize: 13, fontWeight: '700', color: '#14213D' },
  // 분석 기록 화면
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  historyEmptyText: { fontSize: 14, color: '#64748B', textAlign: 'center', paddingVertical: 32 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    marginTop: 10,
  },
  historyMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  historyThumb: { width: 56, height: 76, borderRadius: 10, backgroundColor: '#E2E8F0' },
  historyThumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  historyThumbEmptyText: { fontSize: 11, color: '#64748B', textAlign: 'center' },
  historyInfo: { flex: 1, marginLeft: 12 },
  historyTitle: { fontSize: 15, fontWeight: '800', color: '#14213D' },
  historyMeta: { fontSize: 12, color: '#64748B', marginTop: 4 },
  historyDeleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    marginLeft: 8,
  },
  historyDeleteText: { fontSize: 13, fontWeight: '700', color: '#DC2626' },
  safeContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  scrollArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingBottom: 60,
  },

  // 1. 공통 헤더
  commonHeader: {
    backgroundColor: '#14213D',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(252, 163, 17, 0.2)',
  },
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  // 로고 '전체코': 짙은 남색(#14213D) 배경 위 주황(#FCA311, 명암비 약 8:1)
  brandText: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FCA311',
    letterSpacing: 2,
  },
  brandFont: {
    fontFamily: 'NanumMyeongjo_800ExtraBold',
    fontWeight: 'normal', // 폰트 자체가 ExtraBold. 굵기를 또 주면 안드로이드에서 기본 폰트로 바뀐다
  },
  genderSwitchBtn: {
    backgroundColor: 'rgba(252, 163, 17, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FCA311',
  },
  genderSwitchText: {
    fontSize: 12,
    color: '#FCA311',
    fontWeight: '700',
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  stepDot: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  stepDotActive: {
    color: '#FCA311',
    fontWeight: '800',
  },
  stepArrow: {
    fontSize: 12,
    color: '#64748B',
  },

  // 2. Step 0 (Gender)
  genderHero: {
    backgroundColor: '#14213D',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 32,
    alignItems: 'center',
  },
  heroBadge: {
    backgroundColor: 'rgba(252, 163, 17, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(252, 163, 17, 0.4)',
  },
  heroBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FCA311',
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 10,
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#E2E8F0',
    textAlign: 'center',
    lineHeight: 20,
  },
  genderCardsContainer: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  genderCard: {
    height: 260,
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 20,
    backgroundColor: '#14213D',
    position: 'relative',
    borderWidth: 2,
    borderColor: 'transparent',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  genderCardSelected: {
    borderColor: '#FCA311',
  },
  genderCardBg: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  genderCardDarkOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 33, 61, 0.72)',
  },
  genderCardContent: {
    flex: 1,
    padding: 22,
    justifyContent: 'flex-end',
  },
  genderCardBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FCA311',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 8,
  },
  genderCardBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#14213D',
    letterSpacing: 0.8,
  },
  genderCardTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  genderCardHighlight: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FCA311',
    marginBottom: 6,
  },
  genderCardDesc: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 17,
    marginBottom: 14,
  },
  genderCardBtn: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  genderCardBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
  },
  luxuryFeatureRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 20,
  },
  luxuryFeatureItem: {
    alignItems: 'center',
    flex: 1,
  },
  luxuryFeatureIcon: {
    fontSize: 22,
    marginBottom: 4,
  },
  luxuryFeatureTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#14213D',
  },
  luxuryFeatureSub: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  luxuryFeatureDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
  },

  // 3. Step 1 (Upload & Preference)
  weatherBannerCard: {
    backgroundColor: '#14213D',
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(252, 163, 17, 0.3)',
  },
  weatherBannerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  weatherIconGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    // 긴 안내 문구가 새로고침 버튼을 밀어내지 않도록 남은 폭만 쓰고 줄바꿈한다
    flex: 1,
    marginRight: 8,
  },
  weatherTextCol: {
    flex: 1,
  },
  weatherBigIcon: {
    fontSize: 28,
    marginRight: 10,
  },
  liveCityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: 2,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  weatherCityText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FCA311',
  },
  weatherDateText: {
    fontSize: 11,
    color: '#94A3B8',
  },
  weatherLocationNote: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
    marginBottom: 2,
  },
  weatherTempText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  weatherEffectiveText: {
    color: '#FCA311',
    fontWeight: '800',
  },
  weatherRefreshBtn: {
    flexShrink: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  weatherRefreshText: {
    fontSize: 11,
    color: '#E2E8F0',
    fontWeight: '600',
  },
  thermalSelectorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  thermalChip: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    marginHorizontal: 3,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  thermalChipActive: {
    backgroundColor: 'rgba(252, 163, 17, 0.2)',
    borderColor: '#FCA311',
  },
  thermalChipIcon: {
    fontSize: 16,
    marginBottom: 2,
  },
  thermalChipLabel: {
    fontSize: 11,
    color: '#CBD5E1',
    fontWeight: '600',
  },
  thermalChipLabelActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  thermalChipBadge: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 2,
  },
  thermalChipBadgeActive: {
    color: '#FCA311',
    fontWeight: '700',
  },

  // 모드 선택 세그먼트 (사진 vs 가상의 나)
  modeToggleContainer: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
  },
  modeTabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  modeTabBtnActive: {
    backgroundColor: '#14213D',
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  modeTabTextActive: {
    color: '#FCA311',
    fontWeight: '900',
  },

  cameraTipBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderLeftWidth: 4,
    borderLeftColor: '#3B82F6',
  },
  cameraTipTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
    marginBottom: 2,
  },
  cameraTipDesc: {
    fontSize: 11,
    color: '#475569',
    lineHeight: 16,
  },

  sectionContainer: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#14213D',
  },
  goldAccent: {
    color: '#FCA311',
  },
  sectionSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
    marginBottom: 14,
  },
  clearBtnText: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: '700',
  },
  uploadActionBox: {
    backgroundColor: '#F8F9FA',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    padding: 20,
    alignItems: 'center',
  },
  uploadGuideTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 4,
    textAlign: 'center',
  },
  uploadGuideSub: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 16,
  },
  uploadBtnRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
  },
  uploadBtnCamera: {
    flex: 1,
    backgroundColor: '#14213D',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginRight: 6,
  },
  uploadBtnCameraText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  uploadBtnGallery: {
    flex: 1,
    backgroundColor: '#FCA311',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginLeft: 6,
  },
  uploadBtnGalleryText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
  },
  uploadedPreviewContainer: {
    height: 480, // 세로 전신 비율을 온전히 표시하기 위한 넉넉한 높이
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  uploadedPreviewImage: {
    width: '100%',
    height: '100%',
  },
  uploadedBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
  },
  uploadedBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  sampleModelSection: {
    marginTop: 18,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 14,
  },
  sampleModelTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 10,
  },
  sampleCardsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sampleCard: {
    flex: 1,
    height: 120,
    borderRadius: 12,
    overflow: 'hidden',
    marginHorizontal: 3,
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  sampleCardSelected: {
    borderColor: '#FCA311',
  },
  sampleImage: {
    width: '100%',
    height: '100%',
  },
  sampleOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(20, 33, 61, 0.85)',
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  sampleLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sampleSubLabel: {
    fontSize: 8,
    color: '#FCA311',
    marginTop: 1,
  },
  sampleCheckIcon: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#FCA311',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleCheckText: {
    fontSize: 11,
    color: '#14213D',
    fontWeight: '900',
  },

  // 가상의 나 커스터마이징 컨트롤러 스타일
  avatarPodiumWrapper: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    position: 'relative',
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  rulerContainer: {
    position: 'absolute',
    left: 14,
    top: 24,
    bottom: 34,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  rulerMarkTop: {
    fontSize: 9,
    color: '#FCA311',
    fontWeight: '800',
  },
  rulerLine: {
    width: 16,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  rulerMarkMid: {
    fontSize: 8,
    color: '#94A3B8',
  },
  rulerMarkBottom: {
    fontSize: 8,
    color: '#64748B',
  },
  avatarBodyContainer: {
    alignItems: 'center',
    width: 160,
  },
  avatarHeadWrapper: {
    alignItems: 'center',
    marginBottom: 2,
    position: 'relative',
  },
  avatarHairStyle: {
    position: 'absolute',
    top: -4,
    zIndex: 2,
  },
  avatarFace: {
    width: 32,
    height: 40,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  avatarFaceGlow: {
    position: 'absolute',
    top: 6,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  avatarNeck: {
    width: 14,
    height: 10,
    borderRadius: 2,
    marginBottom: -2,
  },
  avatarTorso: {
    height: 70,
    borderRadius: 10,
    alignItems: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  avatarNeckline: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  avatarArmLeft: {
    position: 'absolute',
    left: -10,
    top: 6,
    width: 10,
    height: 64,
    borderRadius: 5,
  },
  avatarArmRight: {
    position: 'absolute',
    right: -10,
    top: 6,
    width: 10,
    height: 64,
    borderRadius: 5,
  },
  avatarWaist: {
    height: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
  },
  avatarBelt: {
    width: 14,
    height: 4,
    backgroundColor: '#FCA311',
    borderRadius: 2,
  },
  avatarPelvis: {
    height: 110,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    paddingTop: 4,
  },
  avatarLegsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flex: 1,
  },
  avatarLeg: {
    width: '44%',
    height: '100%',
    borderRadius: 4,
  },
  avatarLegGap: {
    width: 6,
  },
  avatarShoesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 2,
  },
  avatarShoe: {
    width: 24,
    height: 12,
    borderRadius: 4,
    borderBottomWidth: 2,
    borderBottomColor: '#FCA311',
  },
  avatarStageShadow: {
    width: 120,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    marginTop: 6,
  },
  avatarMetaPill: {
    backgroundColor: 'rgba(252, 163, 17, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FCA311',
    marginTop: 12,
  },
  avatarMetaText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA311',
  },
  avatarControlRow: {
    marginTop: 14,
    marginBottom: 10,
  },
  avatarControlLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 8,
  },
  heightAdjustBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  heightBtn: {
    backgroundColor: '#14213D',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  heightBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FCA311',
  },
  heightValueText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#14213D',
  },
  avatarControlSection: {
    marginBottom: 14,
  },
  buildGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  buildChip: {
    width: '48.5%',
    backgroundColor: '#F8F9FA',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  buildChipSelected: {
    borderColor: '#14213D',
    backgroundColor: '#EEF2F6',
  },
  buildChipLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  buildChipLabelSelected: {
    color: '#14213D',
  },
  buildChipSub: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  skinToneRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  skinToneBtn: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    paddingVertical: 8,
    borderRadius: 10,
    marginHorizontal: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  skinToneBtnSelected: {
    borderColor: '#FCA311',
    backgroundColor: '#FFFBEB',
  },
  skinCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  skinToneText: {
    fontSize: 9,
    color: '#475569',
    fontWeight: '700',
  },
  skinToneTextSelected: {
    color: '#B45309',
    fontWeight: '800',
  },
  hairStyleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  hairChip: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
    marginHorizontal: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  hairChipSelected: {
    borderColor: '#14213D',
    backgroundColor: '#EEF2F6',
  },
  hairIcon: {
    fontSize: 16,
    marginBottom: 2,
  },
  hairName: {
    fontSize: 10,
    color: '#475569',
    fontWeight: '700',
  },
  hairNameSelected: {
    color: '#14213D',
    fontWeight: '900',
  },
  hairColorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hairColorBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8F9FA',
    paddingVertical: 7,
    borderRadius: 8,
    marginHorizontal: 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  hairColorBtnSelected: {
    borderColor: '#FCA311',
  },
  hairColorCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 4,
  },
  hairColorLabel: {
    fontSize: 9,
    color: '#475569',
    fontWeight: '600',
  },

  personalColorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  pcCard: {
    width: '48.5%',
    backgroundColor: '#F8F9FA',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  pcCardSelected: {
    borderColor: '#FCA311',
    backgroundColor: '#FFFBEB',
  },
  pcHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  pcName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
  },
  pcNameActive: {
    color: '#B45309',
  },
  pcSeason: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  pcSwatchRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  pcSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 4,
    borderWidth: 0.5,
    borderColor: '#CBD5E1',
  },
  pcDesc: {
    fontSize: 10,
    color: '#64748B',
    lineHeight: 14,
  },
  bodyCoverGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  bodyCoverCard: {
    width: '48.5%',
    backgroundColor: '#F8F9FA',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    minHeight: 88,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bodyCoverCardSelected: {
    borderColor: '#14213D',
    backgroundColor: '#F1F5F9',
  },
  bodyCoverTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  bodyCoverIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  bodyCoverLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#14213D',
    flex: 1,
    flexWrap: 'wrap',
  },
  bodyCoverLabelActive: {
    color: '#0F172A',
  },
  bodyCoverFit: {
    fontSize: 10,
    color: '#475569',
    lineHeight: 14,
    flexWrap: 'wrap',
  },
  tpoChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tpoChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tpoChipSelected: {
    backgroundColor: '#14213D',
    borderColor: '#14213D',
  },
  tpoChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  tpoChipTextSelected: {
    color: '#FCA311',
  },
  startScanButton: {
    backgroundColor: '#14213D',
    marginHorizontal: 20,
    marginTop: 20,
    paddingVertical: 18,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FCA311',
    elevation: 4,
    shadowColor: '#14213D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  startScanButtonText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FCA311',
    letterSpacing: 0.5,
  },

  // 4. Step 2 (Analyzing)
  analyzingContainer: {
    flex: 1,
    backgroundColor: '#14213D',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  scanHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  scanBrandText: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FCA311',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  scanTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FCA311',
    marginBottom: 6,
  },
  scanSub: {
    fontSize: 12,
    color: '#CBD5E1',
    textAlign: 'center',
  },
  scanFrameWrapper: {
    width: 280,
    height: 380,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 2,
    borderColor: '#FCA311',
    backgroundColor: '#0F172A',
  },
  scanTargetImage: {
    width: '100%',
    height: '100%',
    opacity: 0.8,
  },
  scanGridOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 33, 61, 0.35)',
  },
  jointPoint: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  laserBeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 3,
    backgroundColor: '#FCA311',
  },
  laserGlow: {
    height: 24,
    backgroundColor: 'rgba(252, 163, 17, 0.25)',
  },
  scanStatusBox: {
    width: '100%',
    marginTop: 24,
    alignItems: 'center',
  },
  scanProgressBarBg: {
    width: 270,
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 12,
  },
  scanProgressBarFill: {
    height: '100%',
    backgroundColor: '#FCA311',
  },
  scanStepMessage: {
    fontSize: 13,
    color: '#F8F9FA',
    fontWeight: '700',
    textAlign: 'center',
  },

  // 5. Step 3 (Result)
  resultTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 18,
    marginBottom: 12,
  },
  resultHeaderBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA311',
  },
  resultHeaderTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#14213D',
  },
  reanalyzeBtn: {
    backgroundColor: '#14213D',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FCA311',
  },
  reanalyzeBtnText: {
    fontSize: 12,
    color: '#FCA311',
    fontWeight: '700',
  },
  photoGuideCard: {
    marginHorizontal: 20,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    marginBottom: 16,
  },
  photoGuideContainer: {
    height: 480, // 세로 전신 사진을 잘림 없이 보여주는 크기
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  resultPhoto: {
    width: '100%',
    height: '100%',
  },
  guideToggleBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    backgroundColor: 'rgba(20, 33, 61, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#64748B',
    zIndex: 10,
  },
  guideToggleBtnActive: {
    borderColor: '#FCA311',
    backgroundColor: 'rgba(20, 33, 61, 0.95)',
  },
  guideToggleBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA311',
  },
  guideLinesOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  guideLineRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  guideLineDashed: {
    flex: 1,
    height: 1,
    borderWidth: 1,
    borderColor: '#FCA311',
    borderStyle: 'dashed',
  },
  guideLineBadge: {
    backgroundColor: '#FCA311',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 8,
  },
  guideLineBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#14213D',
  },
  guideBottomRatioBadge: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    backgroundColor: 'rgba(20, 33, 61, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCA311',
  },
  guideBottomRatioText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
  },

  // 가상 피팅룸 카드 스타일
  virtualFittingCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#FCA311',
    marginBottom: 16,
    elevation: 3,
  },
  fittingHeader: {
    marginBottom: 12,
  },
  fittingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(252, 163, 17, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 4,
  },
  fittingBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#B45309',
  },
  fittingTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#14213D',
    marginBottom: 4,
  },
  fittingSub: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  fittingFeedbackBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginVertical: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#FCA311',
  },
  fittingFeedbackText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 2,
  },
  fittingFeedbackSub: {
    fontSize: 11,
    color: '#475569',
    lineHeight: 15,
  },
  fittingSection: {
    marginTop: 10,
  },
  fittingItemTypeLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 6,
  },
  horizontalScroll: {
    flexDirection: 'row',
  },
  fittingItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  fittingItemBtnActive: {
    backgroundColor: '#14213D',
    borderColor: '#FCA311',
  },
  fittingColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 6,
    borderWidth: 0.5,
    borderColor: '#CBD5E1',
  },
  fittingItemBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  fittingItemBtnTextActive: {
    color: '#FCA311',
    fontWeight: '900',
  },

  bodyTypeDiagnosisCard: {
    backgroundColor: '#14213D',
    marginHorizontal: 20,
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
    borderColor: 'rgba(252, 163, 17, 0.35)',
    marginBottom: 16,
  },
  diagnosisTagBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(252, 163, 17, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FCA311',
    marginBottom: 8,
  },
  diagnosisTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA311',
  },
  diagnosisTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 3,
  },
  diagnosisEnglish: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 12,
  },
  diagnosisSummary: {
    fontSize: 13,
    color: '#E2E8F0',
    lineHeight: 20,
  },
  metricsCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  metricsCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 16,
  },
  metricItem: {
    marginBottom: 14,
  },
  metricLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
  },
  // 서버 결과의 문장형 비율 (어깨·허리·다리·얼굴형·피부 톤)
  proportionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    flexShrink: 0,
    marginRight: 12,
  },
  proportionValueInline: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
  },
  proportionValueBlock: {
    marginTop: 4,
    paddingLeft: 12,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: '#14213D',
  },
  metricValueHighlight: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FCA311',
  },
  splitRatioBar: {
    flexDirection: 'row',
    height: 24,
    borderRadius: 8,
    overflow: 'hidden',
  },
  splitRatioUpper: {
    backgroundColor: '#14213D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  splitRatioLower: {
    backgroundColor: '#FCA311',
    justifyContent: 'center',
    alignItems: 'center',
  },
  splitBarText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  progressBarBg: {
    height: 10,
    backgroundColor: '#E2E8F0',
    borderRadius: 5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#FCA311',
    borderRadius: 5,
  },
  balanceCommentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  balanceCommentText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  doDontContainer: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  doCard: {
    backgroundColor: '#14213D',
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  doCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  doBadge: {
    backgroundColor: '#10B981',
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 8,
  },
  doTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  dontCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  dontCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  dontBadge: {
    backgroundColor: '#EF4444',
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 8,
  },
  dontTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#991B1B',
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  doCheckIcon: {
    fontSize: 13,
    color: '#10B981',
    fontWeight: '900',
    marginRight: 8,
    marginTop: 1,
  },
  doTipText: {
    flex: 1,
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 18,
  },
  dontAlertIcon: {
    fontSize: 13,
    color: '#EF4444',
    fontWeight: '900',
    marginRight: 8,
    marginTop: 1,
  },
  dontTipText: {
    flex: 1,
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  personalResultCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  personalCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 12,
  },
  personalResultGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  personalResultItem: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    padding: 12,
    borderRadius: 12,
    marginHorizontal: 4,
  },
  personalItemLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 3,
  },
  personalItemValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 4,
  },
  personalSwatchRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  pcSwatchSmall: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 4,
  },
  personalItemHighlight: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
    marginBottom: 4,
  },
  personalItemSub: {
    fontSize: 10,
    color: '#64748B',
    lineHeight: 14,
  },
  weatherGuideCard: {
    backgroundColor: '#14213D',
    marginHorizontal: 20,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(252, 163, 17, 0.3)',
    marginBottom: 16,
  },
  weatherGuideTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  weatherGuideIcon: {
    fontSize: 26,
    marginRight: 10,
  },
  weatherGuideCity: {
    fontSize: 12,
    color: '#CBD5E1',
    fontWeight: '600',
  },
  weatherGuideCategory: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  formulaBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  formulaLabel: {
    fontSize: 11,
    color: '#FCA311',
    fontWeight: '800',
    marginBottom: 3,
  },
  formulaText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 17,
  },
  weatherGuideTip: {
    fontSize: 11,
    color: '#94A3B8',
    lineHeight: 16,
  },
  lookbookContainer: {
    marginHorizontal: 20,
    marginBottom: 16,
  },
  lookbookHeader: {
    marginBottom: 14,
  },
  lookbookBadge: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FCA311',
    letterSpacing: 1,
    marginBottom: 2,
  },
  lookbookTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#14213D',
    marginBottom: 4,
  },
  lookbookSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  lookTabsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  lookTab: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    marginHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  lookTabActive: {
    backgroundColor: '#14213D',
    borderColor: '#14213D',
  },
  lookTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  lookTabTextActive: {
    color: '#FCA311',
    fontWeight: '900',
  },
  outfitDetailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
  },
  outfitImage: {
    width: '100%',
    height: 300,
  },
  outfitContent: {
    padding: 18,
  },
  outfitTagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  outfitTagBadge: {
    backgroundColor: 'rgba(252, 163, 17, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  outfitTagBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  outfitTpoNotice: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  outfitTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#14213D',
    marginBottom: 8,
  },
  outfitReason: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    marginBottom: 16,
  },
  itemsTable: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 14,
  },
  itemsTableTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 10,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  itemCategoryBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    width: 48,
    alignItems: 'center',
    marginRight: 10,
  },
  itemCategoryText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
  },
  itemInfoGroup: {
    flex: 1,
  },
  itemBrand: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  itemName: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
    marginTop: 1,
  },
  itemPrice: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  itemShopBtn: {
    backgroundColor: '#14213D',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 6,
  },
  itemShopBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA311',
  },
  // 6단계: 추천 브랜드
  brandBox: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  brandLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 8,
  },
  brandChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  brandChip: {
    backgroundColor: '#14213D',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  brandChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FCA311',
  },
  brandNotice: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 8,
    lineHeight: 15,
  },
  // 4·5단계: 코디 이미지 · 가상 피팅
  fittingResultImage: {
    width: '100%',
    height: 420,
    backgroundColor: '#F1F5F9',
  },
  fittingResultLabel: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 6,
  },
  genBox: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  genBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  genBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: '#14213D',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  genBtnAccent: {
    backgroundColor: '#FCA311',
  },
  genBtnDisabled: {
    opacity: 0.55,
  },
  genBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FCA311',
  },
  genBtnAccentText: {
    color: '#14213D',
  },
  saveImageBtn: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  saveImageBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#14213D',
  },
  weightNotice: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 4,
    marginBottom: 8,
    lineHeight: 16,
  },
  weightInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sizeFitCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FCA311',
  },
  sizeFitTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#14213D',
    marginBottom: 6,
  },
  sizeFitBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
    backgroundColor: '#FEF3C7',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 8,
  },
  sizeFitText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 20,
  },
  genNotice: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 8,
    lineHeight: 16,
  },
  capsuleCard: {
    backgroundColor: '#14213D',
    marginHorizontal: 20,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#FCA311',
    marginBottom: 20,
  },
  capsuleHeader: {
    marginBottom: 12,
  },
  capsuleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(252, 163, 17, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
  },
  capsuleBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FCA311',
    letterSpacing: 0.5,
  },
  capsuleTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  capsuleCategory: {
    fontSize: 12,
    color: '#FCA311',
    fontWeight: '700',
    marginTop: 2,
  },
  capsuleBody: {
    marginTop: 6,
  },
  capsuleItemName: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  capsuleWhy: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 18,
    marginBottom: 10,
  },
  capsuleExpandBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  capsuleExpandText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  capsulePrice: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FCA311',
    marginBottom: 14,
  },
  capsuleShopBtn: {
    backgroundColor: '#FCA311',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  capsuleShopBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#14213D',
  },
  resultActionsRow: {
    paddingHorizontal: 20,
    marginBottom: 30,
  },
  shareBtn: {
    backgroundColor: '#14213D',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#FCA311',
  },
  shareBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FCA311',
  },
  resetBtn: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  resetBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#475569',
  },
});
