// Spring 백엔드(/api/...) 호출 모듈. 앱은 Spring만 호출한다(FastAPI·Supabase·Gemini 직접 호출 없음).
import { NativeModules, Platform } from 'react-native';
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
 * 2) 웹: http://localhost:8080
 * 3) 휴대폰(Expo Go): Metro 번들러를 띄운 PC의 IP + :8080 (같은 와이파이여야 함)
 */
export function getApiBaseUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web') return 'http://localhost:8080';
  const scriptURL = NativeModules?.SourceCode?.scriptURL || '';
  const host = scriptURL.split('://')[1]?.split(/[:/]/)[0];
  return host ? `http://${host}:8080` : 'http://localhost:8080';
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
  let res;
  try {
    res = await fetch(`${getApiBaseUrl()}${path}`, { method, headers, body, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(0, 'CLIENT_TIMEOUT', '응답이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요.');
    }
    throw new ApiError(0, 'NETWORK', '서버에 연결할 수 없어요. 서버가 켜져 있는지, 같은 와이파이인지 확인해 주세요.');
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
    form.append(field, { uri: image.uri, name: `${field}.jpg`, type: 'image/jpeg' });
  }
}

/**
 * POST /api/analyses
 * @returns {Promise<{analysisId, createdAt, bodyImageUrl, occasion, analysis, outfits}>}
 * 실패 시 ApiError: INVALID_PHOTO(422, message가 사용자용 문구), AI_TIMEOUT, AI_PARSE_FAILED, AI_UNAVAILABLE, NETWORK …
 */
export async function requestAnalysis({ imageUri, faceImageUri, gender, heightCm, occasion, stylePrefs = [] }) {
  const token = await syncUser({ gender, heightCm });
  const form = new FormData();
  await appendImage(form, 'bodyImage', imageUri);
  if (faceImageUri) await appendImage(form, 'faceImage', faceImageUri);
  form.append('occasion', occasion);
  if (stylePrefs.length) form.append('stylePrefs', stylePrefs.join(','));

  return request('/api/analyses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }, // Content-Type은 FormData가 boundary와 함께 자동 설정
    body: form,
    timeoutMs: ANALYSIS_TIMEOUT_MS,
  });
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
