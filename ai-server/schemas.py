"""Gemini 응답 스키마 (기획서 4장).

CoordiResponse는 Gemini structured output의 response_schema로도 쓰인다.
필드 구조는 기획서를 따르고, 스타일 관련 필드(current_style, style, role)를 추가했다.
스키마로 표현할 수 없는 규칙은 validator와 check_against_request로 검사한다.
"""

from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints, model_validator

Gender = Literal["male", "female", "unspecified"]
Occasion = Literal["work", "date", "weekend", "daily", "wedding"]
# 사용자가 고른 체형 고민(앱 "보완하고 싶은 체형 고민"). 없으면 보내지 않는다.
BodyConcern = Literal["legs", "shoulder", "belly", "skinny", "height"]
# 사용자 선택과 AI 응답이 같은 목록을 쓴다. 한국어 이름은 gemini_client.STYLE_LABELS.
StylePref = Literal[
    "minimal", "casual", "street", "hiphop", "amekaji", "preppy",
    "classic", "dandy", "sporty", "gorpcore", "feminine", "vintage",
]
# 선호 스타일을 고르지 않았을 때(AI 추천) 세트별 역할: 지금 스타일 유지 / 조금 변화 / 새 시도
Role = Literal["keep", "extend", "try"]
AUTO_ROLES: tuple[str, ...] = ("keep", "extend", "try")
# 선호 스타일을 골랐을 때 세트 종류: 고른 스타일 코디 / 남은 칸을 채우는 상황 코디(AI 맞춤 추천)
OutfitKind = Literal["style", "occasion"]
# 상황 코디의 상황은 서버가 이 중에서 겹치지 않게 랜덤으로 고른다 (주말 나들이·데이트·데일리)
EXTRA_OCCASION_POOL: tuple[str, ...] = ("weekend", "date", "daily")
OUTFIT_COUNT = 3

GENDERS: tuple[str, ...] = Gender.__args__
OCCASIONS: tuple[str, ...] = Occasion.__args__
STYLE_PREFS: tuple[str, ...] = StylePref.__args__
BODY_CONCERNS: tuple[str, ...] = BodyConcern.__args__
FEELS_LIKE_RANGE = (-30, 45)
# 사용자가 직접 입력한 몸무게(kg) 허용 범위. AI가 추정하지는 않는다.
WEIGHT_RANGE = (30, 200)
MAX_STYLE_PREFS = 3

DEFAULT_INVALID_REASON = "어깨부터 발목까지 보이게 다시 찍어 주세요"


class Proportions(BaseModel):
    shoulder: str
    waist: str
    leg: str


class SkinTone(BaseModel):
    brightness: str
    undertone: Literal["웜", "쿨", "뉴트럴"]


class Analysis(BaseModel):
    body_type: str
    body_type_desc: str
    proportions: Proportions
    face_shape: Optional[str] = None
    # 얼굴 없이 찍을 수 있으므로, 판단할 만큼 피부가 보이지 않으면 null.
    skin_tone: Optional[SkinTone] = None
    # 사진 속 옷의 스타일. 판단하기 어려우면 null.
    current_style: Optional[StylePref] = None
    recommended_fits: list[str] = Field(min_length=1, max_length=5)
    recommended_colors: list[str] = Field(min_length=1, max_length=6)
    strengths: list[str] = Field(max_length=3)
    # 체형 고민을 골랐을 때 코디에 어떻게 반영했는지. 고민이 없으면 null.
    concern_advice: Optional[str] = None
    # 체감 기온을 보냈을 때 그 기온에 맞는 레이어링 요령. 기온이 없으면 null.
    weather_tip: Optional[str] = None
    # 사용자가 몸무게를 입력했을 때 키·몸무게를 핏·사이즈 선택에 어떻게 반영했는지. 없으면 null.
    size_advice: Optional[str] = None
    # 옷장에 하나 더하면 코디 폭이 넓어지는 아이템 (앱 "캡슐 아이템")
    capsule_item: Optional["CapsuleItem"] = None


# 예상 가격대(원). 특정 상품 가격이 아니라 국내 온라인 쇼핑몰의 일반적인 시세 범위다.
MAX_ITEM_PRICE = 2_000_000


class Item(BaseModel):
    category: Literal["top", "bottom", "outer", "shoes", "accessory"]
    name: str
    color: str
    price_min: int = Field(ge=1000, le=MAX_ITEM_PRICE)
    price_max: int = Field(ge=1000, le=MAX_ITEM_PRICE)

    @model_validator(mode="after")
    def _check_price(self) -> "Item":
        if self.price_min > self.price_max:
            raise ValueError("price_min이 price_max보다 크다")
        return self


class CapsuleItem(Item):
    reason: str


Analysis.model_rebuild()


class Outfit(BaseModel):
    title: str
    occasion: Occasion
    style: StylePref
    # AI 추천 모드(선호 스타일 없음)에서만 채운다. 선호 스타일을 골랐으면 null.
    role: Optional[Role] = None
    # 선호 스타일을 골랐을 때만 서버가 채운다(AI가 쓴 값은 덮어쓴다). AI 추천 모드와 예전 기록은 null.
    kind: Optional[OutfitKind] = None
    items: list[Item] = Field(min_length=3, max_length=5)
    reason: str
    # 6단계: 이 코디 스타일을 국내 온라인 쇼핑몰에서 찾을 때 참고할 브랜드 1~3개 (특정 상품이 아님)
    brands: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]] = Field(
        min_length=1, max_length=3)

    @model_validator(mode="after")
    def _unique_brands(self) -> "Outfit":
        seen: list[str] = []
        for b in self.brands:
            if b.lower() not in [s.lower() for s in seen]:
                seen.append(b)
        self.brands = seen
        return self


class CoordiResponse(BaseModel):
    valid: bool
    reason: Optional[str] = None
    analysis: Optional[Analysis] = None
    outfits: Optional[list[Outfit]] = Field(default=None, min_length=3, max_length=3)

    @model_validator(mode="after")
    def _check_consistency(self) -> "CoordiResponse":
        if self.valid:
            # Spring은 valid=true인데 analysis/outfits가 비어 있으면 AI_PARSE_FAILED로 처리한다.
            if self.analysis is None or self.outfits is None:
                raise ValueError("valid=true면 analysis와 outfits가 모두 있어야 한다")
            self.reason = None
        else:
            # 사진 부적합: 결과는 버리고, 앱에 그대로 보일 reason은 비어 있지 않게 한다.
            self.analysis = None
            self.outfits = None
            if not (self.reason and self.reason.strip()):
                self.reason = DEFAULT_INVALID_REASON
        return self


def check_against_request(
    res: CoordiResponse,
    occasion: str,
    style_prefs: list[str] | None = None,
    body_concern: str | None = None,
    feels_like_c: int | None = None,
    weight_kg: int | None = None,
    extra_occasions: list[str] | None = None,
) -> None:
    """요청 값에 따라 달라지는 규칙. 어기면 ValueError → 재시도 대상.
    선호 스타일을 골랐으면 앞쪽 세트는 고른 스타일을 순서대로 1개씩(상황은 요청 값),
    남은 세트는 extra_occasions의 상황 코디다. 스타일 3개면 extra_occasions는 비어 있다."""
    if not res.valid:
        return
    assert res.outfits is not None and res.analysis is not None
    a = res.analysis
    if a.capsule_item is None:
        raise ValueError("capsule_item이 없다")
    if body_concern and not (a.concern_advice and a.concern_advice.strip()):
        raise ValueError("체형 고민을 보냈는데 concern_advice가 없다")
    if not body_concern:
        a.concern_advice = None
    if feels_like_c is not None and not (a.weather_tip and a.weather_tip.strip()):
        raise ValueError("체감 기온을 보냈는데 weather_tip이 없다")
    if feels_like_c is None:
        a.weather_tip = None
    if weight_kg is not None and not (a.size_advice and a.size_advice.strip()):
        raise ValueError("몸무게를 보냈는데 size_advice가 없다")
    if weight_kg is None:
        a.size_advice = None
    if res.outfits[0].occasion != occasion:
        raise ValueError(
            f"첫 세트 occasion이 요청 값과 다르다: {res.outfits[0].occasion} != {occasion}"
        )
    if style_prefs:
        # 선택 모드: 스타일 코디(고른 순서대로) → 상황 코디(AI 맞춤 추천)
        extra = list(extra_occasions or [])
        if len(style_prefs) + len(extra) != len(res.outfits):
            raise ValueError(f"스타일 {len(style_prefs)}개 + 상황 {len(extra)}개가 세트 수와 다르다")
        for i, pref in enumerate(style_prefs):
            o = res.outfits[i]
            if o.style != pref:
                raise ValueError(f"{i + 1}번째 세트 스타일이 {pref}가 아니다: {o.style}")
            if o.occasion != occasion:
                raise ValueError(f"{i + 1}번째 세트 occasion이 요청 값이 아니다: {o.occasion}")
            o.kind = "style"
        for j, occ in enumerate(extra):
            o = res.outfits[len(style_prefs) + j]
            if o.occasion != occ:
                raise ValueError(f"{len(style_prefs) + j + 1}번째 세트 occasion이 {occ}가 아니다: {o.occasion}")
            o.kind = "occasion"
        for o in res.outfits:
            o.role = None
    else:
        # AI 추천 모드: 첫 세트만 요청 상황, 나머지는 다른 상황. 유지 → 조금 변화 → 새 시도 순서
        if any(o.occasion == occasion for o in res.outfits[1:]):
            raise ValueError("나머지 2세트는 요청과 다른 occasion이어야 한다")
        roles = tuple(o.role for o in res.outfits)
        if roles != AUTO_ROLES:
            raise ValueError(f"role 순서가 keep, extend, try가 아니다: {roles}")
        for o in res.outfits:
            o.kind = None


# ---------- 3단계: 아바타(사진 없이) 분석 ----------

# 앱 '가상의 나' 체형·피부 톤 선택지 (front/constants/mockData.js AVATAR_CONFIG)
AvatarBuild = Literal["slim", "standard", "athletic", "curve"]
AvatarSkin = Literal["pale", "natural", "sand", "bronze"]


class AvatarCoordiRequest(BaseModel):
    gender: Gender
    height_cm: int = Field(ge=100, le=250)
    build: AvatarBuild
    skin: AvatarSkin
    occasion: Occasion
    style_prefs: list[StylePref] = Field(default_factory=list, max_length=MAX_STYLE_PREFS)
    body_concern: Optional[BodyConcern] = None
    feels_like_c: Optional[int] = Field(default=None, ge=FEELS_LIKE_RANGE[0], le=FEELS_LIKE_RANGE[1])
    weight_kg: Optional[int] = Field(default=None, ge=WEIGHT_RANGE[0], le=WEIGHT_RANGE[1])

    @model_validator(mode="after")
    def _unique_prefs(self) -> "AvatarCoordiRequest":
        if len(set(self.style_prefs)) != len(self.style_prefs):
            raise ValueError("style_prefs: 중복된 값")
        return self


# ---------- 4·5단계: 코디 이미지 · 가상 피팅 ----------
# Spring이 DB에 저장된 outfits[i]를 그대로 넘긴다. 이미지에 필요한 필드만 읽고 나머지는 무시한다.

class ImageItem(BaseModel):
    category: str = Field(max_length=20)
    name: str = Field(min_length=1, max_length=60)
    color: Optional[str] = Field(default=None, max_length=30)


class ImageOutfit(BaseModel):
    title: str = Field(default="", max_length=80)
    items: list[ImageItem] = Field(min_length=1, max_length=6)


class OutfitImageRequest(BaseModel):
    gender: Gender
    outfit: ImageOutfit
