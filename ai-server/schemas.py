"""Gemini 응답 스키마 (기획서 4장).

CoordiResponse는 Gemini structured output의 response_schema로도 쓰인다.
필드 구조는 기획서를 따르고, 스타일 관련 필드(current_style, style, role)를 추가했다.
스키마로 표현할 수 없는 규칙은 validator와 check_against_request로 검사한다.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

Gender = Literal["male", "female", "unspecified"]
Occasion = Literal["work", "date", "weekend", "daily"]
# 사용자 선택과 AI 응답이 같은 목록을 쓴다. 한국어 이름은 gemini_client.STYLE_LABELS.
StylePref = Literal[
    "minimal", "casual", "street", "hiphop", "amekaji", "preppy",
    "classic", "dandy", "sporty", "gorpcore", "feminine", "vintage",
]
# 선호 스타일을 고르지 않았을 때(AI 추천) 세트별 역할: 지금 스타일 유지 / 조금 변화 / 새 시도
Role = Literal["keep", "extend", "try"]
AUTO_ROLES: tuple[str, ...] = ("keep", "extend", "try")

GENDERS: tuple[str, ...] = Gender.__args__
OCCASIONS: tuple[str, ...] = Occasion.__args__
STYLE_PREFS: tuple[str, ...] = StylePref.__args__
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


class Outfit(BaseModel):
    title: str
    occasion: Occasion
    style: StylePref
    # AI 추천 모드(선호 스타일 없음)에서만 채운다. 선호 스타일을 골랐으면 null.
    role: Optional[Role] = None
    items: list[Item] = Field(min_length=3, max_length=5)
    reason: str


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


def check_against_request(res: CoordiResponse, occasion: str, style_prefs: list[str] | None = None) -> None:
    """요청 값에 따라 달라지는 규칙. 어기면 ValueError → 재시도 대상."""
    if not res.valid:
        return
    assert res.outfits is not None
    if res.outfits[0].occasion != occasion:
        raise ValueError(
            f"첫 세트 occasion이 요청 값과 다르다: {res.outfits[0].occasion} != {occasion}"
        )
    if any(o.occasion == occasion for o in res.outfits[1:]):
        raise ValueError("나머지 2세트는 요청과 다른 occasion이어야 한다")

    if style_prefs:
        # 선택 모드: 모든 세트가 고른 스타일 안에서 나와야 한다.
        outside = [o.style for o in res.outfits if o.style not in style_prefs]
        if outside:
            raise ValueError(f"선택하지 않은 스타일이 섞였다: {outside}")
        for o in res.outfits:
            o.role = None
    else:
        # AI 추천 모드: 유지 → 조금 변화 → 새 시도 순서
        roles = tuple(o.role for o in res.outfits)
        if roles != AUTO_ROLES:
            raise ValueError(f"role 순서가 keep, extend, try가 아니다: {roles}")
