"""4·5단계: Gemini 이미지 모델로 코디 이미지(플랫레이)와 가상 피팅 이미지를 만든다.

- 코디 이미지: 사람 없이 옷만 놓은 사진. 입력은 코디 아이템 목록뿐이다.
- 가상 피팅: 사용자의 전신 사진에 추천 코디를 입힌 사진. 얼굴·체형·자세·배경은 그대로 둔다.

결과는 항상 JPEG(긴 변 1280px 이하, 메타데이터 없음)로 다시 저장해 Storage 한도(2MB) 안에 들어가게 한다.
이미지 생성은 비싸고(장당 약 0.07~0.1달러) 느려서(약 10초) 재시도하지 않는다.
"""
import asyncio
import io
import logging
import os

from google.genai import errors as genai_errors
from google.genai import types
from PIL import Image, ImageOps

from gemini_client import MAX_OUTPUT_TOKENS, _client, usage_summary
from schemas import ImageOutfit

log = logging.getLogger("ai.image")

DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image"
MAX_SIDE = 1280
JPEG_QUALITY = 88
MAX_OUTPUT_BYTES = 2 * 1024 * 1024

CLOTHES_LABELS = {"male": "남성복", "female": "여성복", "unspecified": "성별 구분 없는 옷"}


class ImageFailed(Exception):
    """이미지가 오지 않음(안전 필터 차단 등) 또는 Gemini 오류 → 502 IMAGE_FAILED"""


class ImageTimeout(Exception):
    """시간 초과 → 504 AI_TIMEOUT"""


def image_model() -> str:
    return os.getenv("GEMINI_IMAGE_MODEL") or DEFAULT_IMAGE_MODEL


def image_timeout_sec() -> float:
    return float(os.getenv("GEMINI_IMAGE_TIMEOUT_SEC", "50"))


def _item_lines(outfit: ImageOutfit) -> str:
    return "\n".join(f"- {i.name}" for i in outfit.items)


def outfit_prompt(gender: str, outfit: ImageOutfit) -> str:
    return (
        "패션 룩북용 코디 사진을 만들어라.\n"
        "사람과 마네킹 없이 옷과 신발만 밝은 단색 배경 위에 가지런히 놓은 플랫레이 사진으로, 위에서 내려다본 구도다.\n"
        f"{CLOTHES_LABELS[gender]}이고, 아래 아이템만 넣는다. 목록에 없는 옷이나 소품은 더하지 않는다.\n"
        f"{_item_lines(outfit)}\n"
        "글자, 로고, 브랜드 표시, 워터마크는 넣지 않는다."
    )


def fitting_prompt(gender: str, outfit: ImageOutfit) -> str:
    return (
        "첫 번째 이미지 속 사람에게 아래 코디를 입힌 사진을 만들어라.\n"
        "옷만 바꾸고 얼굴, 머리 모양, 체형, 키, 자세, 배경, 조명은 원본 그대로 둔다. "
        "체형을 더 마르게 하거나 크게 바꾸지 않는다. 원본에서 잘린 부분을 새로 그려 넣지 않는다.\n"
        f"{CLOTHES_LABELS[gender]} 코디이고, 아이템은 아래와 같다.\n"
        f"{_item_lines(outfit)}\n"
        "글자, 로고, 브랜드 표시, 워터마크는 넣지 않는다."
    )


def to_jpeg(data: bytes) -> bytes:
    """긴 변 MAX_SIDE 이하 RGB JPEG로 다시 저장한다. EXIF 등 메타데이터는 남기지 않는다."""
    with Image.open(io.BytesIO(data)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((MAX_SIDE, MAX_SIDE))
        quality = JPEG_QUALITY
        while True:
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=quality, optimize=True)
            out = buf.getvalue()
            if len(out) <= MAX_OUTPUT_BYTES or quality <= 50:
                return out
            quality -= 15


def _extract_image(res) -> bytes:
    try:
        parts = res.candidates[0].content.parts or []
    except (TypeError, IndexError, AttributeError):
        parts = []
    for p in parts:
        data = getattr(getattr(p, "inline_data", None), "data", None)
        if data:
            return data
    try:
        reason = str(res.candidates[0].finish_reason)
    except (TypeError, IndexError, AttributeError):
        reason = None
    raise ImageFailed(f"이미지 없음 (finish_reason={reason})")


async def _generate(kind: str, contents: list, request_id: str, aspect_ratio: str | None) -> bytes:
    model = image_model()
    config = types.GenerateContentConfig(
        response_modalities=["IMAGE"],
        image_config=types.ImageConfig(aspect_ratio=aspect_ratio) if aspect_ratio else None,
        max_output_tokens=MAX_OUTPUT_TOKENS,
    )
    try:
        res = await asyncio.wait_for(
            _client().aio.models.generate_content(model=model, contents=contents, config=config),
            timeout=image_timeout_sec(),
        )
    except asyncio.TimeoutError:
        log.warning("req=%s kind=%s model=%s timeout", request_id, kind, model)
        raise ImageTimeout() from None
    except genai_errors.APIError as e:
        log.warning("req=%s kind=%s model=%s gemini error code=%s", request_id, kind, model, e.code)
        raise ImageFailed(f"gemini error {e.code}") from None

    usage = usage_summary(res)
    if usage:
        log.info("req=%s kind=%s model=%s tokens %s", request_id, kind, model, usage)
    data = _extract_image(res)
    try:
        return to_jpeg(data)
    except Exception as e:  # 깨진 이미지 바이트
        raise ImageFailed(f"이미지 변환 실패: {type(e).__name__}") from None


async def generate_outfit_image(*, gender: str, outfit: ImageOutfit, request_id: str = "-") -> bytes:
    return await _generate("outfit", [outfit_prompt(gender, outfit)], request_id, "3:4")


async def generate_fitting(*, body: bytes, body_mime: str, gender: str, outfit: ImageOutfit,
                           request_id: str = "-") -> bytes:
    contents = [types.Part.from_bytes(data=body, mime_type=body_mime), fitting_prompt(gender, outfit)]
    # 원본 사진 비율을 그대로 쓰도록 aspect_ratio는 지정하지 않는다
    return await _generate("fitting", contents, request_id, None)
