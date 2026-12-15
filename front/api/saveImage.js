// AI가 만든 코디 이미지·가상 피팅 이미지를 기기에 저장한다.
// 휴대폰: 캐시에 내려받은 뒤 사진첩에 저장(쓰기 권한만 요청). 웹: 파일로 내려받기.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';

export class SaveImageError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'denied' | 'failed'
  }
}

/**
 * @param {string} url 이미지 주소(Supabase 서명 URL, 2분 만료라 저장 직전에 새로 받은 것)
 * @param {string} fileName 예: 전체코_코디_1.jpg
 */
export async function saveImageToDevice(url, fileName) {
  if (Platform.OS === 'web') return downloadOnWeb(url, fileName);

  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) {
    throw new SaveImageError('denied', '설정에서 사진 저장 권한을 허용해 주세요.');
  }
  let file;
  try {
    file = await File.downloadFileAsync(url, new File(Paths.cache, fileName), { idempotent: true });
    await MediaLibrary.Asset.create(file.uri);
  } catch (err) {
    if (__DEV__) console.warn('[이미지 저장 실패]', err?.message);
    throw new SaveImageError('failed', '잠시 후 다시 시도해 주세요.');
  } finally {
    try {
      file?.delete();
    } catch {
      // 캐시 파일이라 지우지 못해도 괜찮다
    }
  }
}

async function downloadOnWeb(url, fileName) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch (err) {
    if (__DEV__) console.warn('[이미지 내려받기 실패]', err?.message);
    throw new SaveImageError('failed', '잠시 후 다시 시도해 주세요.');
  }
}
