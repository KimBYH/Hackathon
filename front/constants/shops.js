// 쇼핑몰 검색 링크 (기획서 5_Shopping_Links.md 4장). 주소 형식은 여기 한 곳에서만 관리한다.
// 2026-12-15 확인: 4곳 모두 검색 결과 페이지 응답(200). 29CM는 새 주소(www.29cm.co.kr/store/search)를 쓴다.
const enc = encodeURIComponent;

export const SHOPS = [
  { name: '무신사', url: (q) => `https://www.musinsa.com/search/goods?keyword=${enc(q)}` },
  { name: '29CM', url: (q) => `https://www.29cm.co.kr/store/search?keyword=${enc(q)}` },
  { name: 'W컨셉', url: (q) => `https://display.wconcept.co.kr/search?keyword=${enc(q)}` },
  { name: '지그재그', url: (q) => `https://zigzag.kr/search?keyword=${enc(q)}` },
];

/** 검색어: 성별 접두어 + 아이템 이름 (예: "남성 블랙 와이드 슬랙스"). '#'과 앞뒤 공백 제거 */
export function shopQuery(text, gender) {
  const name = String(text || '').replace(/#/g, '').replace(/\s+/g, ' ').trim();
  // 이미 성별이 들어간 검색어(mock 캡슐 아이템 등)는 그대로 둔다
  if (/^(남성|여성|남자|여자)\s/.test(name)) return name;
  const prefix = gender === 'MALE' ? '남성 ' : gender === 'FEMALE' ? '여성 ' : '';
  return prefix + name;
}
