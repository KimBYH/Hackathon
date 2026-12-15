"""Gemini 호출 모듈: 프롬프트 조립 → Gemini 호출 → 응답 검증 → 1회 재시도.

시간 예산은 재시도를 포함한 전체 GEMINI_TIMEOUT_SEC(기본 35초)다.
Spring이 30초에서 끊으므로, 그 전에 반드시 결과나 오류를 돌려준다.

대체 모델(GEMINI_FALLBACK_MODEL)이 있으면 기본 모델이 과부하(503 등)·무응답일 때 재시도를 대체 모델로 보낸다.
SDK 자체 재시도는 끈다. 켜 두면 SDK가 503을 혼자 계속 재시도하느라 25초를 다 써 버린다.
"""

import asyncio
import logging
import os
import random
import time
from functools import lru_cache
from pathlib import Path

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError

from schemas import EXTRA_OCCASION_POOL, OUTFIT_COUNT, CoordiResponse, SkinTone, check_against_request

log = logging.getLogger("ai.gemini")

DEFAULT_MODEL = "gemini-3.8-flash"
PROMPT_PATH = Path(__file__).parent / "prompts" / "coordi_v1.txt"
# 아바타(사진 없음) 모드: 사진 판정 규칙(1~2)만 이 파일로 바꾸고 3번 규칙부터는 coordi_v1.txt를 그대로 쓴다.
AVATAR_HEAD_PATH = Path(__file__).parent / "prompts" / "coordi_avatar_head.txt"
SHARED_RULES_MARKER = "3. 인종"
# 남은 시간이 이보다 적으면 재시도하지 않는다(어차피 끝나지 못한다).
MIN_RETRY_SEC = 6.0
MAX_ATTEMPTS = 2
# 대체 모델이 있을 때 1차 시도의 상한. 기본 모델이 응답 없이 매달리면 여기서 끊고 대체 모델로 넘어간다.
FIRST_ATTEMPT_CAP_SEC = 22.0
# 호출 1번의 출력 토큰 상한(응답 본문 + 생각 토큰). 비용 상한용. 실측 분석 1,300~1,800, 이미지 약 1,500.
# 넘으면 응답이 잘려 JSON이 깨지고 → 형식 오류로 한 번 더 시도한다.
MAX_OUTPUT_TOKENS = 5000

GENDER_LABELS = {"male": "남성", "female": "여성", "unspecified": "미입력"}
OCCASION_LABELS = {
    "work": "출근", "date": "데이트", "weekend": "주말 나들이", "daily": "데일리", "wedding": "하객룩(결혼식 하객)",
}
# schemas.BodyConcern. 프롬프트에는 "무엇을 살릴지"로 쓴다 (단점 표현 금지, 규칙 3).
BODY_CONCERN_LABELS = {
    "legs": "하체·골반 라인을 자연스럽게 정리하고 싶음",
    "shoulder": "어깨선이 더 넓어 보이고 싶음",
    "belly": "복부·허리 라인을 편하게 정리하고 싶음",
    "skinny": "마른 체형에 볼륨감을 더하고 싶음",
    "height": "키가 커 보이고 다리가 길어 보이고 싶음",
}
# schemas.StylePref와 같은 순서·같은 키. 앱 화면 표기도 이 이름을 쓴다.
STYLE_LABELS = {
    "minimal": "미니멀",
    "casual": "캐주얼",
    "street": "스트리트",
    "hiphop": "힙합",
    "amekaji": "아메카지",
    "preppy": "너드·프레피",
    "classic": "클래식",
    "dandy": "댄디",
    "sporty": "스포티",
    "gorpcore": "고프코어",
    "feminine": "페미닌",
    "vintage": "빈티지",
}

STYLE_RULE_SELECTED = (
    "사용자가 고른 선호 스타일({codes})은 규칙 4에서 '고른 스타일'로 정한 세트에 그대로 쓴다. "
    "'AI 맞춤 추천' 세트는 선호 스타일에 얽매이지 말고 체형과 그 상황에 가장 잘 어울리는 스타일로 고른다. "
    "role과 kind는 모두 null로 둔다."
)
# 규칙 4: 세트 구성. AI 추천 모드는 상황 3가지, 선택 모드는 고른 스타일 → 남은 칸만 상황 코디
OUTFIT_RULE_AUTO = (
    '코디는 정확히 3세트. 첫 세트의 occasion은 "{occasion}"이고, 나머지 2세트는\n'
    '   "{occasion}"이 아닌 서로 다른 occasion으로 고른다.'
)
OUTFIT_RULE_SELECTED_HEAD = "코디는 정확히 3세트이고, 아래 순서와 style·occasion 값을 그대로 따른다."
OUTFIT_RULE_SELECTED_TAIL = "   세트끼리 같은 아이템 조합을 반복하지 않는다."


def pick_extra_occasions(style_prefs: list[str] | None, rng: random.Random | None = None) -> list[str]:
    """선호 스타일을 고르고 남은 칸 수만큼 상황 코디의 상황을 겹치지 않게 랜덤으로 고른다.
    AI에 맡기면 매번 같은 상황을 고르기 쉬워서 서버가 정한다. 스타일을 안 골랐으면 빈 목록(AI 추천 모드)."""
    if not style_prefs:
        return []
    return (rng or random).sample(EXTRA_OCCASION_POOL, OUTFIT_COUNT - len(style_prefs))


def _outfit_rule(occasion: str, style_prefs: list[str] | None, extra_occasions: list[str]) -> str:
    if not style_prefs:
        return OUTFIT_RULE_AUTO.format(occasion=occasion)
    lines = [OUTFIT_RULE_SELECTED_HEAD]
    for i, code in enumerate(style_prefs, 1):
        lines.append(f"   - {i}세트 (고른 스타일): style={code}({STYLE_LABELS[code]}), occasion={occasion}. "
                     "그 스타일이 한눈에 보이는 대표 아이템으로 구성한다.")
    for i, occ in enumerate(extra_occasions, len(style_prefs) + 1):
        lines.append(f"   - {i}세트 (AI 맞춤 추천): occasion={occ}({OCCASION_LABELS[occ]}). "
                     "style은 체형과 이 상황에 가장 잘 어울리는 것으로 고른다.")
    lines.append(OUTFIT_RULE_SELECTED_TAIL)
    return "\n".join(lines)
STYLE_RULE_AUTO = (
    "사용자가 선호 스타일을 고르지 않았다. 3세트의 role을 순서대로 keep, extend, try로 두고 이렇게 구성한다.\n"
    "   - keep: style은 반드시 current_style과 같은 값으로 둔다. 그 스타일을 유지한 채 첫 세트의 상황과 체형에 맞게 다듬는다\n"
    "     (예: sporty + 출근 → 슬랙스·니트에 깔끔한 스니커즈를 더한 단정한 스포티룩). current_style이 null이면 체형에 가장 무난한 스타일.\n"
    "   - extend: keep의 스타일에 다른 스타일 아이템을 한두 개 섞어 한 단계만 바꾼다.\n"
    "   - try: 체형에 잘 어울리지만 지금과 다른 새 스타일을 제안한다."
)


# schemas.AvatarBuild / AvatarSkin (앱 '가상의 나' 선택지)
AVATAR_BUILD_LABELS = {
    "slim": "슬림형 (호리호리한 일자 실루엣)",
    "standard": "표준형 (어깨·허리·골반이 고른 균형 잡힌 비율)",
    "athletic": "탄탄한 근육형 (어깨·가슴이 발달한 실루엣)",
    "curve": "볼륨형 (골반·하체에 볼륨이 있는 실루엣)",
}
AVATAR_SKIN_LABELS = {
    "pale": "밝고 쿨한 톤", "natural": "밝은 웜 톤", "sand": "중간 밝기의 웜 톤", "bronze": "깊은 웜 톤",
}
# 사용자가 고른 피부 톤을 그대로 결과에 쓴다 (AI가 다르게 적어도 덮어쓴다)
AVATAR_SKIN_TONES = {
    "pale": ("밝은 편", "쿨"), "natural": ("밝은 편", "웜"), "sand": ("중간", "웜"), "bronze": ("어두운 편", "웜"),
}


class AiParseFailed(Exception):
    """재시도 후에도 응답이 스키마에 맞지 않음 → 502 AI_PARSE_FAILED"""


class AiTimeout(Exception):
    """시간 예산 초과 → 504 AI_TIMEOUT"""


def timeout_sec() -> float:
    return float(os.getenv("GEMINI_TIMEOUT_SEC", "35"))


def primary_model() -> str:
    return os.getenv("GEMINI_MODEL") or DEFAULT_MODEL


def fallback_model() -> str | None:
    m = os.getenv("GEMINI_FALLBACK_MODEL", "").strip()
    return m if m and m != primary_model() else None


@lru_cache
def _client() -> genai.Client:
    # GEMINI_API_KEY 환경 변수를 사용한다. 처음 호출할 때 만들어서 .env 로드 순서 문제를 피한다.
    # 키가 없으면 응답 오류(재시도·502)가 아니라 설정 오류(500)로 드러나게 한다.
    if not os.getenv("GEMINI_API_KEY"):
        log.error("GEMINI_API_KEY가 설정되지 않았다")
        raise RuntimeError("GEMINI_API_KEY is not set")
    return genai.Client(
        http_options=types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1)),
    )


@lru_cache
def _template() -> str:
    return PROMPT_PATH.read_text(encoding="utf-8")


@lru_cache
def _avatar_template() -> str:
    base = _template()
    shared = base[base.index(SHARED_RULES_MARKER):]
    return AVATAR_HEAD_PATH.read_text(encoding="utf-8") + shared


def build_prompt(
    gender: str,
    occasion: str,
    height_cm: int | None = None,
    style_prefs: list[str] | None = None,
    has_face: bool = False,
    body_concern: str | None = None,
    feels_like_c: int | None = None,
    avatar: dict | None = None,
    weight_kg: int | None = None,
    extra_occasions: list[str] | None = None,
) -> str:
    """입력 값은 main.py에서 이미 검증됐다고 가정한다. avatar={build, skin}이면 사진 없는 아바타 프롬프트."""
    styles = ", ".join(STYLE_LABELS[s] for s in style_prefs) if style_prefs else "없음 (AI 추천)"
    style_rule = STYLE_RULE_SELECTED.format(codes=", ".join(style_prefs)) if style_prefs else STYLE_RULE_AUTO
    if style_prefs and extra_occasions is None:
        extra_occasions = pick_extra_occasions(style_prefs)
    template = _avatar_template() if avatar else _template()
    prompt = template.format(
        style_catalog=", ".join(f"{code}({label})" for code, label in STYLE_LABELS.items()),
        style_rule=style_rule,
        outfit_rule=_outfit_rule(occasion, style_prefs, extra_occasions or []),
        gender=GENDER_LABELS[gender],
        height_cm=f"{height_cm}cm" if height_cm is not None else "미입력",
        weight=f"{weight_kg}kg" if weight_kg is not None else "미입력",
        style_prefs=styles,
        occasion=occasion,
        occasion_label=OCCASION_LABELS[occasion],
        face_note="두 번째 이미지는 얼굴 정면 사진이다." if has_face else "얼굴 사진은 없다.",
        body_concern=BODY_CONCERN_LABELS[body_concern] if body_concern else "없음",
        feels_like=f"{feels_like_c}도" if feels_like_c is not None else "미입력",
    )
    if avatar:
        prompt += (f"\n가상 체형: {AVATAR_BUILD_LABELS[avatar['build']]}"
                   f" / 피부 톤: {AVATAR_SKIN_LABELS[avatar['skin']]}")
    return prompt


_CONFIG = types.GenerateContentConfig(
    response_mime_type="application/json",
    response_schema=CoordiResponse,
    thinking_config=types.ThinkingConfig(thinking_level="low"),
    temperature=0.7,
    max_output_tokens=MAX_OUTPUT_TOKENS,
)


def usage_summary(res) -> str | None:
    """Gemini 응답의 토큰 사용량을 로그용 한 줄로 만든다. 숫자만 담고 내용은 담지 않는다.
    in=입력 전체(text/image 내역), out=응답 본문, think=생각 토큰(출력 요금), total=합계"""
    u = getattr(res, "usage_metadata", None)
    if u is None:
        return None
    n = lambda v: v or 0  # noqa: E731
    parts = [f"in={n(u.prompt_token_count)}"]
    details = [f"{str(getattr(d.modality, 'value', d.modality)).lower()}={n(d.token_count)}"
               for d in (u.prompt_tokens_details or [])]
    if details:
        parts[0] += f"({','.join(details)})"
    parts += [f"out={n(u.candidates_token_count)}", f"think={n(u.thoughts_token_count)}",
              f"total={n(u.total_token_count)}"]
    return " ".join(parts)


async def _call_once(model: str, contents: list, occasion: str, style_prefs: list[str],
                     request_id: str = "-", body_concern: str | None = None,
                     feels_like_c: int | None = None, avatar: dict | None = None,
                     weight_kg: int | None = None,
                     extra_occasions: list[str] | None = None) -> CoordiResponse:
    res = await _client().aio.models.generate_content(model=model, contents=contents, config=_CONFIG)
    # 형식이 틀려 재시도하는 회차도 요금이 나가므로 검증 전에 기록한다
    usage = usage_summary(res)
    if usage:
        log.info("req=%s model=%s tokens %s", request_id, model, usage)
    if not res.text:
        # 안전 필터 차단 등으로 본문이 없음
        raise ValueError(f"빈 응답 (finish_reason={_finish_reason(res)})")
    parsed = CoordiResponse.model_validate_json(res.text)
    if avatar is not None and not parsed.valid:
        raise ValueError("아바타 모드인데 valid=false")
    check_against_request(parsed, occasion, style_prefs, body_concern, feels_like_c, weight_kg, extra_occasions)
    return parsed


def _apply_avatar(res: CoordiResponse, avatar: dict) -> None:
    """사진이 없으므로 사진에서만 알 수 있는 값은 비우고, 피부 톤은 사용자가 고른 값으로 맞춘다."""
    res.valid, res.reason = True, None
    if res.analysis is not None:
        res.analysis.face_shape = None
        res.analysis.current_style = None
        brightness, undertone = AVATAR_SKIN_TONES[avatar["skin"]]
        res.analysis.skin_tone = SkinTone(brightness=brightness, undertone=undertone)


def _finish_reason(res: types.GenerateContentResponse) -> str | None:
    try:
        return str(res.candidates[0].finish_reason)
    except (TypeError, IndexError, AttributeError):
        return None


async def request_coordi(
    *,
    body: bytes | None,
    body_mime: str | None,
    face: bytes | None,
    face_mime: str | None,
    gender: str,
    occasion: str,
    height_cm: int | None,
    style_prefs: list[str],
    request_id: str = "-",
    body_concern: str | None = None,
    feels_like_c: int | None = None,
    avatar: dict | None = None,
    weight_kg: int | None = None,
) -> CoordiResponse:
    """호출 순서: [전신 이미지, (얼굴 이미지), 프롬프트]. mime은 업로드된 파일의 실제 형식을 쓴다.
    avatar={build, skin}이면 이미지 없이 프롬프트만 보낸다(3단계 '가상의 나')."""
    contents: list = []
    if avatar is None:
        if body is None:
            raise ValueError("body or avatar is required")
        contents.append(types.Part.from_bytes(data=body, mime_type=body_mime or "image/jpeg"))
        if face:
            contents.append(types.Part.from_bytes(data=face, mime_type=face_mime or "image/jpeg"))
    # 재시도에도 같은 상황을 쓰도록 요청마다 한 번만 고른다
    extra_occasions = pick_extra_occasions(style_prefs)
    contents.append(build_prompt(gender, occasion, height_cm, style_prefs, has_face=bool(face) and avatar is None,
                                 body_concern=body_concern, feels_like_c=feels_like_c, avatar=avatar,
                                 weight_kg=weight_kg, extra_occasions=extra_occasions))

    deadline = time.monotonic() + timeout_sec()
    fallback = fallback_model()
    model = primary_model()
    timed_out = False
    for attempt in range(1, MAX_ATTEMPTS + 1):
        remaining = deadline - time.monotonic()
        limit = min(remaining, FIRST_ATTEMPT_CAP_SEC) if attempt == 1 and fallback else remaining
        try:
            result = await asyncio.wait_for(
                _call_once(model, contents, occasion, style_prefs, request_id, body_concern, feels_like_c, avatar,
                           weight_kg, extra_occasions),
                timeout=limit)
            log.info("req=%s attempt=%d model=%s ok", request_id, attempt, model)
            if avatar is not None:
                _apply_avatar(result, avatar)
            return result
        except asyncio.TimeoutError:
            log.warning("req=%s attempt=%d model=%s timeout after %.1fs", request_id, attempt, model, limit)
            timed_out = True
            if not fallback or model == fallback:
                raise AiTimeout() from None
            model = fallback  # 응답 없이 매달림 → 대체 모델로
        except (ValidationError, ValueError) as e:
            # 응답 원문은 남기지 않는다(AI-12). 오류 종류만 기록. 형식 문제는 같은 모델로 다시 시도.
            log.warning("req=%s attempt=%d model=%s invalid response: %s", request_id, attempt, model, type(e).__name__)
            timed_out = False
        except genai_errors.APIError as e:
            # 429·503(과부하) 등 Gemini 쪽 오류 → 대체 모델이 있으면 그쪽으로 다시 시도.
            log.warning("req=%s attempt=%d model=%s gemini error code=%s", request_id, attempt, model, e.code)
            timed_out = False
            if fallback:
                model = fallback

        if deadline - time.monotonic() < MIN_RETRY_SEC:
            break
    if timed_out:
        raise AiTimeout()
    raise AiParseFailed()
