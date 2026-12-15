// Spring 백엔드(/api/...) 호출 모듈. 앱은 Spring만 호출한다(FastAPI·Supabase·Gemini 직접 호출 없음).
import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const DEVICE_KEY = 'fitai.deviceId';
const TOKEN_KEY = 'fitai.token';

// Spring은 FastAPI를 최대 30초 기다리고, 사진 업로드·저장에 몇 초가 더 걸린다.
const ANALYSIS_TIMEOUT_MS = 45000;
const DEFAULT_TIMEOUT_MS = 10000;
// 서버 제한은 2MB. 긴 변 1280px JPEG로 줄이면 보통 200~500KB다.
const MAX_IMAGE_SIDE = 1280;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * 서버 주소.
 * 1) front/.env 의 EXPO_PUBLIC_API_URL (예: http://192.168.0.10:8080)
 * 2) 웹 배포 빌드(docker web, nginx): 지금 연 주소 그대로. nginx가 /api를 Spring으로 넘긴다.
 *    (http://localhost:8082, http://192.168.0.10:8082, https://xxx.ngrok-free.app 모두 다시 빌드할 필요 없음)
 *    웹 개발 서버(npx expo start --web)는 프록시가 없어 연 주소의 호스트 + :8080
 * 3) 휴대폰(Expo Go): Expo 개발 서버를 띄운 PC의 IP + :8080 (같은 와이파이여야 함)
 */
export function getApiBaseUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    if (!__DEV__ && typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
    const host = typeof window !== 'undefined' ? window.location?.hostname : '';
    return `http://${host || 'localhost'}:8080`;
  }
  const host = devServerHost();
  return host ? `http://${host}:8080` : 'http://localhost:8080';
}

/**
 * Expo 개발 서버(Metro)를 띄운 PC의 주소. 예: "192.168.0.15:8081" → "192.168.0.15"
 * 새 아키텍처에서는 NativeModules.SourceCode가 비어 있어 expo-constants를 먼저 본다.
 */
function devServerHost() {
  const candidates = [
    Constants.expoConfig?.hostUri,
    Constants.expoGoConfig?.debuggerHost,
    Constants.linkingUri,
    NativeModules?.SourceCode?.scriptURL,
  ];
  for (const value of candidates) {
    if (!value) continue;
    const host = String(value).replace(/^[a-z]+:\/\//i, '').split(/[:/?]/)[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') return host;
  }
  return null;
}

// ---------- 저장소: 휴대폰은 SecureStore, 웹은 localStorage ----------
const storage = {
  async get(key) {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key);
  },
  async set(key, value) {
    if (Platform.OS === 'web') return globalThis.localStorage?.setItem(key, value);
    return SecureStore.setItemAsync(key, value);
  },
  async remove(key) {
    if (Platform.OS === 'web') return globalThis.localStorage?.removeItem(key);
    return SecureStore.deleteItemAsync(key);
  },
};

// deviceId는 비밀값이 아니다(인증은 token으로 한다). 형식만 UUID v4면 된다.
function newDeviceId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ---------- 공통 요청 ----------
async function request(path, { method = 'GET', headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // 연결 문제를 바로 진단할 수 있게 실패 안내에 접속하려던 서버 주소를 함께 보여 준다
  const baseUrl = getApiBaseUrl();
  let res;
  try {
    // ngrok 무료 주소는 경고 HTML을 돌려줄 수 있다 → 이 헤더로 건너뛴다.
    // ngrok 주소일 때만 붙인다(다른 주소에 붙이면 웹 개발 서버의 CORS 사전 확인에 걸린다).
    const tunnelHeader = /ngrok/i.test(baseUrl) ? { 'ngrok-skip-browser-warning': '1' } : {};
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...tunnelHeader, ...headers },
      body,
      signal: controller.signal,
    });
  } catch (err) {
    // 개발 중 원인 확인용: 원래 오류(예: "Network request failed")를 Expo 터미널에 남긴다
    if (__DEV__) console.warn('[요청 실패]', method, path, err?.name, err?.message);
    if (err?.name === 'AbortError') {
      throw new ApiError(0, 'CLIENT_TIMEOUT', `응답이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요.\n(서버: ${baseUrl})`);
    }
    throw new ApiError(
      0,
      'NETWORK',
      `서버에 연결할 수 없어요. 서버가 켜져 있는지, 같은 와이파이인지 확인해 주세요.\n(서버: ${baseUrl})`
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.errorCode || `HTTP_${res.status}`, data?.message || '잠시 후 다시 시도해 주세요.');
  }
  return data;
}

// ---------- 사용자 ----------
/**
 * 사용자 등록 또는 프로필(성별·키) 갱신. 분석은 서버에 저장된 성별·키를 쓰므로 분석 전에 매번 호출한다.
 * 토큰이 맞지 않으면(401) 새 deviceId로 다시 등록한다.
 */
export async function syncUser({ gender, heightCm }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let deviceId = await storage.get(DEVICE_KEY);
    if (!deviceId) {
      deviceId = newDeviceId();
      await storage.set(DEVICE_KEY, deviceId);
    }
    const token = await storage.get(TOKEN_KEY);
    try {
      const data = await request('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ deviceId, gender, ...(heightCm ? { heightCm } : {}) }),
      });
      if (data?.token) await storage.set(TOKEN_KEY, data.token);
      const saved = data?.token || token;
      if (!saved) throw new ApiError(0, 'NO_TOKEN', '사용자 등록에 실패했어요. 앱을 다시 실행해 주세요.');
      return saved;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && attempt === 0) {
        await storage.remove(DEVICE_KEY);
        await storage.remove(TOKEN_KEY);
        continue;
      }
      throw err;
    }
  }
  throw new ApiError(401, 'UNAUTHORIZED', '처음부터 다시 시작해 주세요.');
}

// ---------- 분석 ----------
async function prepareImage(uri) {
  const ref = await ImageManipulator.manipulate(uri, { maxWidth: MAX_IMAGE_SIDE, maxHeight: MAX_IMAGE_SIDE }).renderAsync();
  return ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
}

async function appendImage(form, field, uri) {
  const image = await prepareImage(uri);
  if (Platform.OS === 'web') {
    const blob = await (await fetch(image.uri)).blob();
    form.append(field, blob, `${field}.jpg`);
  } else {
    // Expo SDK 58의 fetch는 RN 방식 {uri, name, type} 첨부를 지원하지 않는다
    // ("Unsupported FormDataPart implementation"). expo-file-system의 File(Blob 호환)로 첨부한다.
    const fileUri = /^[a-z]+:\/\//i.test(image.uri) ? image.uri : `file://${image.uri}`;
    const file = new File(fileUri);
    if (__DEV__) console.warn('[사진 준비]', field, `${image.width}x${image.height}`, `${file.size} bytes`, file.type);
    form.append(field, file);
  }
}

/**
 * POST /api/analyses
 * @returns {Promise<{analysisId, createdAt, bodyImageUrl, occasion, analysis, outfits}>}
 * 실패 시 ApiError: INVALID_PHOTO(422, message가 사용자용 문구), AI_TIMEOUT, AI_PARSE_FAILED, AI_UNAVAILABLE, NETWORK …
 */
export async function requestAnalysis({
  imageUri,
  faceImageUri,
  gender,
  heightCm,
  occasion,
  stylePrefs = [],
  bodyConcern,
  feelsLikeC,
  weightKg,
}) {
  const token = await syncUser({ gender, heightCm });
  const form = new FormData();
  await appendImage(form, 'bodyImage', imageUri);
  if (faceImageUri) await appendImage(form, 'faceImage', faceImageUri);
  form.append('occasion', occasion);
  if (stylePrefs.length) form.append('stylePrefs', stylePrefs.join(','));
  if (bodyConcern && bodyConcern !== 'none') form.append('bodyConcern', bodyConcern);
  if (typeof feelsLikeC === 'number' && Number.isFinite(feelsLikeC)) form.append('feelsLikeC', String(feelsLikeC));
  if (Number.isInteger(weightKg)) form.append('weightKg', String(weightKg));

  return request('/api/analyses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }, // Content-Type은 FormData가 boundary와 함께 자동 설정
    body: form,
    timeoutMs: ANALYSIS_TIMEOUT_MS,
  });
}

/**
 * 3단계: POST /api/analyses/avatar — 사진 없이 '가상의 나'(체형·피부 톤)로 분석.
 * 성별·키는 syncUser로 서버 프로필에 먼저 맞춘다(서버는 프로필 값을 쓴다).
 * @param build slim|standard|athletic|curve, skin pale|natural|sand|bronze
 * @returns 사진 분석과 같은 모양 (source='avatar', bodyImageUrl=null)
 */
export async function requestAvatarAnalysis({
  gender,
  heightCm,
  build,
  skin,
  occasion,
  stylePrefs = [],
  bodyConcern,
  feelsLikeC,
  weightKg,
}) {
  const token = await syncUser({ gender, heightCm });
  const body = { build, skin, occasion, stylePrefs };
  if (bodyConcern && bodyConcern !== 'none') body.bodyConcern = bodyConcern;
  if (typeof feelsLikeC === 'number' && Number.isFinite(feelsLikeC)) body.feelsLikeC = feelsLikeC;
  if (Number.isInteger(weightKg)) body.weightKg = weightKg;
  return request('/api/analyses/avatar', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs: ANALYSIS_TIMEOUT_MS,
  });
}

// ---------- 4·5단계: 코디 이미지 · 가상 피팅 ----------
// 이미지 생성은 10~20초 걸린다. 서버 상한(60초)보다 조금 길게 기다린다.
const IMAGE_TIMEOUT_MS = 70_000;

async function generateImage(analysisId, index, kind, regenerate) {
  const headers = await authHeader();
  if (!headers) throw new ApiError(401, 'UNAUTHORIZED', '처음부터 다시 시작해 주세요.');
  const query = regenerate ? '?regenerate=true' : '';
  return request(`/api/analyses/${analysisId}/outfits/${index}/${kind}${query}`, {
    method: 'POST',
    headers,
    timeoutMs: IMAGE_TIMEOUT_MS,
  });
}

/** POST /api/analyses/{id}/outfits/{index}/image → {imageUrl(2분 만료), generated} 옷만 놓은 코디 이미지 */
export function generateOutfitImage(analysisId, index, { regenerate = false } = {}) {
  return generateImage(analysisId, index, 'image', regenerate);
}

/** POST /api/analyses/{id}/outfits/{index}/fitting → {imageUrl(2분 만료), generated} 내 사진에 코디를 입힌 이미지 */
export function generateFitting(analysisId, index, { regenerate = false } = {}) {
  return generateImage(analysisId, index, 'fitting', regenerate);
}

// ---------- 기록 ----------
// 기록 조회는 새로 등록하지 않는다. 토큰이 없으면(아직 분석한 적 없음) 빈 기록이다.
async function authHeader() {
  const token = await storage.get(TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : null;
}

/** GET /api/analyses → [{analysisId, thumbnailUrl(2분 만료), bodyType, occasion, createdAt}] 최신순 20개 */
export async function listAnalyses() {
  const headers = await authHeader();
  if (!headers) return [];
  try {
    return (await request('/api/analyses', { headers })) || [];
  } catch (err) {
    // 서버에서 사용자가 지워졌으면 토큰이 무효 → 다음 분석 때 새로 등록되게 비운다
    if (err instanceof ApiError && err.status === 401) {
      await storage.remove(DEVICE_KEY);
      await storage.remove(TOKEN_KEY);
      return [];
    }
    throw err;
  }
}

/** GET /api/analyses/{id} → 분석 응답과 같은 모양(bodyImageUrl은 2분 만료) */
export async function getAnalysis(analysisId) {
  const headers = await authHeader();
  if (!headers) throw new ApiError(401, 'UNAUTHORIZED', '기록을 찾을 수 없어요.');
  return request(`/api/analyses/${analysisId}`, { headers });
}

/** DELETE /api/analyses/{id} → DB 기록과 사진을 함께 삭제 */
export async function deleteAnalysis(analysisId) {
  const headers = await authHeader();
  if (!headers) throw new ApiError(401, 'UNAUTHORIZED', '기록을 찾을 수 없어요.');
  await request(`/api/analyses/${analysisId}`, { method: 'DELETE', headers });
}
