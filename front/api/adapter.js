// 앱 화면 값 ↔ 서버 계약 값 변환.
// 결과 화면은 mockData의 체형 객체(typeName, metrics, doTips, outfits …) 모양을 그대로 쓰므로,
// 서버 응답을 그 모양으로 바꿔 넘긴다. 서버가 주지 않는 값은 null/빈 배열로 두고 화면에서 숨긴다.

export const GENDER_TO_API = { FEMALE: 'female', MALE: 'male' };

const OCCASION_LABELS = { work: '출근', date: '데이트', weekend: '주말 나들이', daily: '데일리', wedding: '하객' };
export const occasionLabel = (code) => OCCASION_LABELS[code] || code;
const ROLE_LABELS = { keep: '지금 스타일', extend: '조금 변화', try: '새 시도' };
const CATEGORY_LABELS = { top: '상의', bottom: '하의', outer: '아우터', shoes: '신발', accessory: '액세서리' };
export const STYLE_LABELS = {
  minimal: '미니멀', casual: '캐주얼', street: '스트리트', hiphop: '힙합', amekaji: '아메카지',
  preppy: '너드·프레피', classic: '클래식', dandy: '댄디', sporty: '스포티', gorpcore: '고프코어',
  feminine: '페미닌', vintage: '빈티지',
};

// ---------- 업로드 화면 선택지 (서버 계약 기준) ----------
// 상황: 하나만 고른다. code가 null인 항목은 서버 미지원 → 서버를 호출하지 않고 mock 결과 (docs/연동_불가_목록.md)
export const OCCASION_OPTIONS = [
  { label: '데일리', code: 'daily' },
  { label: '출근/면접', code: 'work' },
  { label: '데이트', code: 'date' },
  { label: '주말 나들이', code: 'weekend' },
  { label: '하객룩', code: 'wedding' },
];
export const DEFAULT_OCCASION = '데일리';

// 스타일: 0~3개. 아무것도 안 고르면 AI 추천 모드(지금 스타일 유지 / 조금 변화 / 새 시도)
export const STYLE_OPTIONS = Object.entries(STYLE_LABELS).map(([code, label]) => ({ code, label }));
export const MAX_STYLES = 3;

/** 업로드 화면 선택값 → 서버 요청값. 서버가 지원하지 않는 상황이면 null */
export function buildAnalysisRequest(occasionLabel, styleCodes) {
  const occasion = OCCASION_OPTIONS.find((o) => o.label === occasionLabel)?.code;
  if (!occasion) return null;
  return { occasion, stylePrefs: styleCodes.slice(0, MAX_STYLES) };
}

/** '가상의 나' 선택값(mockData AVATAR_CONFIG id) → 서버 값. BUILDS: SLIM… → slim…, SKIN_TONES는 id가 같다 */
const AVATAR_BUILDS = ['slim', 'standard', 'athletic', 'curve'];
const AVATAR_SKINS = ['pale', 'natural', 'sand', 'bronze'];
export function buildAvatarInput(buildId, skinId) {
  const build = String(buildId || '').toLowerCase();
  const skin = String(skinId || '').toLowerCase();
  if (!AVATAR_BUILDS.includes(build) || !AVATAR_SKINS.includes(skin)) return null;
  return { build, skin };
}

// mock '부족한 캡슐 아이템'은 예전 TPO 이름으로 키가 잡혀 있다 (스타일 우선, 없으면 상황)
const CAPSULE_KEY_BY_STYLE = { casual: '캐주얼', street: '스트릿', hiphop: '힙합', minimal: '미니멀' };
export function capsuleKey(occasionLabel, styleCodes) {
  const byStyle = styleCodes.map((c) => CAPSULE_KEY_BY_STYLE[c]).find(Boolean);
  return byStyle || occasionLabel;
}

export function styleSummary(styleCodes) {
  return styleCodes.length ? styleCodes.map((c) => STYLE_LABELS[c] || c).join(', ') : 'AI 맞춤 추천';
}

// 29000~59000 → "예상 2.9~5.9만 원"
function priceRange(min, max) {
  if (min == null || max == null) return '';
  const man = (v) => Math.round(v / 1000) / 10;
  return `예상 ${man(min)}~${man(max)}만 원`;
}

function outfitTotal(items) {
  const min = items.reduce((s, i) => s + (i.price_min || 0), 0);
  const max = items.reduce((s, i) => s + (i.price_max || 0), 0);
  return min && max ? `이 코디 약 ${Math.round(min / 10000)}~${Math.round(max / 10000)}만 원` : '';
}

// AI 종합 판정 문구: AI 설명이 '어깨 라인이…', '허리선에…'처럼 부위 이름으로 시작하면 이름을 다시 붙이지 않는다
// ("어깨 어깨 라인이" 방지, 예전 기록 포함). 값이 없으면 null.
function withPart(part, text) {
  if (!text) return null;
  return text.trim().startsWith(part) ? text.trim() : `${part} ${text.trim()}`;
}

/** 서버 응답(AnalysisResponse) → 결과 화면용 체형 객체 */
export function toBodyType(res) {
  const a = res.analysis || {};
  const p = a.proportions || {};
  const tone = a.skin_tone;
  const currentStyle = a.current_style ? STYLE_LABELS[a.current_style] || a.current_style : null;

  return {
    id: 'API',
    fromApi: true,
    analysisId: res.analysisId,
    // photo: 사진 분석(가상 피팅 가능) / avatar: '가상의 나' 분석(사진 없음)
    source: res.source || 'photo',
    skinTone: a.skin_tone || null, // { brightness, undertone: 웜|쿨|뉴트럴 } 또는 null
    // 체형 고민·체감 기온을 보냈을 때만 채워진다
    concernAdvice: a.concern_advice || null,
    weatherTip: a.weather_tip || null,
    sizeAdvice: a.size_advice || null,
    weightKg: res.weightKg ?? null,
    // 결과 화면 '캡슐 아이템' 카드 (mock MISSING_CAPSULE_ITEMS와 같은 모양)
    capsule: a.capsule_item
      ? {
          itemTitle: a.capsule_item.name,
          category: CATEGORY_LABELS[a.capsule_item.category] || a.capsule_item.category,
          whyNeed: a.capsule_item.reason,
          expandCount: null,
          price: priceRange(a.capsule_item.price_min, a.capsule_item.price_max),
          searchQuery: a.capsule_item.name,
        }
      : null,
    typeName: a.body_type || '분석 결과',
    englishName: currentStyle ? `지금 스타일 · ${currentStyle}` : 'AI ANALYSIS',
    badgeTag: `#${(a.body_type || '체형').replace(/\s+/g, '_')}`,
    summary: a.body_type_desc || '',
    // 서버는 수치 점수를 주지 않는다(문장형 비율만). 수치 막대는 화면에서 숨기고 아래 문장을 보여 준다.
    metrics: {
      upperLowerRatio: null,
      upperPercent: null,
      lowerPercent: null,
      shoulderScore: null,
      hipScore: null,
      balanceComment: [withPart('어깨', p.shoulder), withPart('허리', p.waist), withPart('다리', p.leg)]
        .filter(Boolean)
        .join(' · '),
    },
    proportionRows: [
      ['어깨', p.shoulder],
      ['허리', p.waist],
      ['다리', p.leg],
      // 아바타 분석은 얼굴을 보지 않으므로 얼굴형 줄을 뺀다
      ['얼굴형', res.source === 'avatar' ? null : a.face_shape || '얼굴 사진 없음'],
      ['피부 톤', tone ? `${tone.brightness} · ${tone.undertone}` : '판단할 만큼 보이지 않음'],
    ].filter(([, v]) => v),
    doTips: [
      ...(a.strengths || []),
      ...(a.recommended_fits?.length ? [`추천 핏: ${a.recommended_fits.join(', ')}`] : []),
      ...(a.recommended_colors?.length ? [`추천 컬러: ${a.recommended_colors.join(', ')}`] : []),
    ],
    // 서버는 단점·주의점을 만들지 않는다(외모를 단점으로 표현하지 않는 원칙). 화면에서 DON'T 카드를 숨긴다.
    dontTips: [],
    outfits: (res.outfits || []).map((o, idx) => {
      const occ = OCCASION_LABELS[o.occasion] || o.occasion;
      const style = STYLE_LABELS[o.style] || o.style;
      const role = o.role ? ROLE_LABELS[o.role] : null;
      // kind: 선호 스타일을 골랐을 때만 온다. style=고른 스타일 코디, occasion=남은 칸의 상황 코디(AI 맞춤 추천)
      // 없으면(AI 추천 모드·예전 기록) 지금처럼 상황을 큰 태그로 보여 준다
      let tag = `#${occ}룩`;
      let subTag = [style, role].filter(Boolean).join(' · ');
      if (o.kind === 'style') {
        tag = `#${style}`;
        subTag = `선호 스타일 · ${occ}`;
      } else if (o.kind === 'occasion') {
        subTag = `AI 맞춤 추천 · ${style}`;
      }
      return {
        id: `${res.analysisId}-${idx}`,
        tag,
        subTag,
        title: o.title,
        // 4·5단계: 이미 만든 코디 이미지·가상 피팅 이미지 (2분 만료 URL). 없으면 화면에서 '만들기' 버튼
        imageUrl: res.outfitImageUrls?.[idx] || null,
        fittingImageUrl: res.fittingImageUrls?.[idx] || null,
        reason: o.reason,
        // 6단계: AI 추천 브랜드 (참고용, 특정 상품이 아님). 예전 기록에는 없다
        brands: Array.isArray(o.brands) ? o.brands : [],
        total: outfitTotal(o.items || []),
        items: (o.items || []).map((i) => ({
          category: CATEGORY_LABELS[i.category] || i.category,
          name: i.name,
          brand: '',
          price: priceRange(i.price_min, i.price_max),
        })),
      };
    }),
  };
}

/**
 * 서버 피부 톤 → 앱 퍼스널 컬러 4계절 id (AI 추정).
 * 웜/쿨은 undertone, 봄·여름(밝음)과 가을·겨울(그 외)은 brightness 문장에 '밝'이 있는지로 나눈다.
 * 뉴트럴이거나 피부 톤이 없으면 null (판단 어려움).
 */
export function personalColorIdFromSkinTone(skinTone) {
  if (!skinTone) return null;
  const bright = /밝/.test(skinTone.brightness || '');
  if (skinTone.undertone === '웜') return bright ? 'spring_warm' : 'autumn_warm';
  if (skinTone.undertone === '쿨') return bright ? 'summer_cool' : 'winter_cool';
  return null;
}
