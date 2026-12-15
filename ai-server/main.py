"""AI 서버 진입점. 실행: uvicorn main:app --reload --port 8000"""

from pathlib import Path

from dotenv import load_dotenv

# gemini_client 등 다른 모듈보다 먼저 .env를 읽는다. 실행 위치와 상관없이 이 폴더의 .env를 쓴다.
load_dotenv(Path(__file__).parent / ".env")

import logging  # noqa: E402
import os  # noqa: E402
import secrets  # noqa: E402
import time  # noqa: E402
import uuid  # noqa: E402
from typing import Annotated, Optional  # noqa: E402

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402
from pydantic import ValidationError  # noqa: E402
from fastapi.security import APIKeyHeader  # noqa: E402

import gemini_client  # noqa: E402
import image_client  # noqa: E402
from schemas import (  # noqa: E402
    MAX_STYLE_PREFS, STYLE_PREFS, AvatarCoordiRequest, BodyConcern, CoordiResponse, Gender, ImageOutfit,
    Occasion, OutfitImageRequest,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ai.api")

MAX_IMAGE_BYTES = 2 * 1024 * 1024
INTERNAL_KEY_HEADER = "X-Internal-Key"

app = FastAPI(title="Coordi AI Server", version="0.1.0")

# Swagger에 Authorize 버튼을 띄우기 위한 선언. 실제 검사는 아래 미들웨어가 한다.
_api_key_doc = APIKeyHeader(name=INTERNAL_KEY_HEADER, auto_error=False)


def _error(status: int, code: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error_code": code})


@app.middleware("http")
async def internal_auth_and_log(request: Request, call_next):
    """/ai/ 경로는 내부 키부터 검사한다(입력 검증 422보다 먼저 401). 요청 로그도 여기서 남긴다."""
    if not request.url.path.startswith("/ai/"):
        return await call_next(request)

    request_id = request.headers.get("X-Request-Id") or uuid.uuid4().hex[:12]
    request.state.request_id = request_id
    started = time.monotonic()

    expected = os.getenv("INTERNAL_API_KEY", "")
    given = request.headers.get(INTERNAL_KEY_HEADER, "")
    if not expected:
        log.error("INTERNAL_API_KEY가 설정되지 않아 모든 요청을 거부한다")
    if not expected or not secrets.compare_digest(given.encode(), expected.encode()):
        response = _error(401, "UNAUTHORIZED")
    else:
        response = await call_next(request)

    # AI-12: 요청 ID, 소요 시간, 결과 코드만 기록한다.
    result = getattr(request.state, "result", None) or str(response.status_code)
    if response.status_code == 401:
        result = "UNAUTHORIZED"
    log.info(
        "req=%s path=%s status=%d result=%s elapsed_ms=%d",
        request_id, request.url.path, response.status_code, result,
        (time.monotonic() - started) * 1000,
    )
    return response


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _detect_image_type(data: bytes) -> Optional[str]:
    """선언된 Content-Type 대신 파일 시그니처로 판별한다."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return None


async def _read_image(file: UploadFile, field: str) -> tuple[bytes, str]:
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(422, detail=f"{field}: 빈 파일")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(422, detail=f"{field}: 2MB를 넘는 파일")
    mime = _detect_image_type(data)
    if mime is None:
        raise HTTPException(422, detail=f"{field}: JPEG/PNG만 허용")
    return data, mime


def _parse_style_prefs(raw: Optional[str]) -> list[str]:
    if raw is None or not raw.strip():
        return []
    prefs = [s.strip() for s in raw.split(",") if s.strip()]
    invalid = [s for s in prefs if s not in STYLE_PREFS]
    if invalid:
        raise HTTPException(422, detail=f"style_prefs: 허용되지 않는 값 {invalid}")
    if len(prefs) > MAX_STYLE_PREFS:
        raise HTTPException(422, detail=f"style_prefs: 최대 {MAX_STYLE_PREFS}개")
    if len(set(prefs)) != len(prefs):
        raise HTTPException(422, detail="style_prefs: 중복된 값")
    return prefs


@app.post(
    "/ai/coordi",
    response_model=CoordiResponse,
    dependencies=[Depends(_api_key_doc)],
    responses={
        401: {"description": "내부 키 불일치", "content": {"application/json": {"example": {"error_code": "UNAUTHORIZED"}}}},
        502: {"description": "재시도 후에도 응답 검증 실패", "content": {"application/json": {"example": {"error_code": "AI_PARSE_FAILED"}}}},
        504: {"description": "Gemini 응답 시간 초과", "content": {"application/json": {"example": {"error_code": "AI_TIMEOUT"}}}},
    },
)
async def coordi(
    request: Request,
    body_image: Annotated[UploadFile, File(description="전신 사진 (JPEG/PNG, 2MB 이하)")],
    gender: Annotated[Gender, Form()],
    occasion: Annotated[Occasion, Form()],
    face_image: Annotated[Optional[UploadFile], File(description="얼굴 정면 사진 (선택)")] = None,
    height_cm: Annotated[Optional[int], Form(ge=100, le=250)] = None,
    style_prefs: Annotated[Optional[str], Form(description="쉼표 구분, 0~3개")] = None,
    body_concern: Annotated[Optional[BodyConcern], Form(description="체형 고민 (선택)")] = None,
    feels_like_c: Annotated[Optional[int], Form(ge=-30, le=45, description="체감 기온 °C (선택)")] = None,
    weight_kg: Annotated[Optional[int], Form(ge=30, le=200, description="몸무게 kg (선택, 핏·사이즈 참고용)")] = None,
):
    body, body_mime = await _read_image(body_image, "body_image")
    face, face_mime = None, None
    # Swagger에서 파일을 고르지 않으면 이름 없는 빈 파일이 올 수 있어 없는 것으로 본다.
    if face_image is not None and face_image.filename:
        face, face_mime = await _read_image(face_image, "face_image")
    prefs = _parse_style_prefs(style_prefs)

    try:
        result = await gemini_client.request_coordi(
            body=body, body_mime=body_mime, face=face, face_mime=face_mime,
            gender=gender, occasion=occasion, height_cm=height_cm, style_prefs=prefs,
            request_id=request.state.request_id, body_concern=body_concern, feels_like_c=feels_like_c,
            weight_kg=weight_kg,
        )
    except gemini_client.AiTimeout:
        request.state.result = "AI_TIMEOUT"
        return _error(504, "AI_TIMEOUT")
    except gemini_client.AiParseFailed:
        request.state.result = "AI_PARSE_FAILED"
        return _error(502, "AI_PARSE_FAILED")

    request.state.result = "OK" if result.valid else "INVALID_PHOTO"
    return result



# ---------- 3단계: 아바타(사진 없이) 분석 ----------

@app.post(
    "/ai/coordi/avatar",
    response_model=CoordiResponse,
    dependencies=[Depends(_api_key_doc)],
    summary="사진 없이 '가상의 나'(키·체형·피부 톤)로 분석 + 코디 3세트",
    responses={
        502: {"description": "재시도 후에도 응답 검증 실패", "content": {"application/json": {"example": {"error_code": "AI_PARSE_FAILED"}}}},
        504: {"description": "Gemini 응답 시간 초과", "content": {"application/json": {"example": {"error_code": "AI_TIMEOUT"}}}},
    },
)
async def coordi_avatar(request: Request, req: AvatarCoordiRequest):
    try:
        result = await gemini_client.request_coordi(
            body=None, body_mime=None, face=None, face_mime=None,
            gender=req.gender, occasion=req.occasion, height_cm=req.height_cm, style_prefs=list(req.style_prefs),
            request_id=request.state.request_id, body_concern=req.body_concern, feels_like_c=req.feels_like_c,
            avatar={"build": req.build, "skin": req.skin}, weight_kg=req.weight_kg,
        )
    except gemini_client.AiTimeout:
        request.state.result = "AI_TIMEOUT"
        return _error(504, "AI_TIMEOUT")
    except gemini_client.AiParseFailed:
        request.state.result = "AI_PARSE_FAILED"
        return _error(502, "AI_PARSE_FAILED")
    request.state.result = "OK"
    return result


# ---------- 4·5단계: 코디 이미지 · 가상 피팅 ----------
# 성공하면 JPEG 바이트(image/jpeg)를 그대로 돌려준다. 실패: 502 IMAGE_FAILED, 504 AI_TIMEOUT.

_IMAGE_RESPONSES = {
    200: {"content": {"image/jpeg": {}}, "description": "JPEG 이미지"},
    502: {"description": "이미지가 오지 않음(안전 필터 등)", "content": {"application/json": {"example": {"error_code": "IMAGE_FAILED"}}}},
    504: {"description": "시간 초과", "content": {"application/json": {"example": {"error_code": "AI_TIMEOUT"}}}},
}


async def _image_result(request: Request, coro) -> Response:
    try:
        data = await coro
    except image_client.ImageTimeout:
        request.state.result = "AI_TIMEOUT"
        return _error(504, "AI_TIMEOUT")
    except image_client.ImageFailed as e:
        log.warning("req=%s image failed: %s", request.state.request_id, e)
        request.state.result = "IMAGE_FAILED"
        return _error(502, "IMAGE_FAILED")
    request.state.result = "OK"
    return Response(content=data, media_type="image/jpeg")


@app.post("/ai/outfit-image", dependencies=[Depends(_api_key_doc)], response_class=Response,
          summary="코디 아이템으로 플랫레이 이미지 생성", responses=_IMAGE_RESPONSES)
async def outfit_image(request: Request, req: OutfitImageRequest):
    return await _image_result(request, image_client.generate_outfit_image(
        gender=req.gender, outfit=req.outfit, request_id=request.state.request_id))


@app.post("/ai/fitting", dependencies=[Depends(_api_key_doc)], response_class=Response,
          summary="전신 사진에 코디를 입힌 가상 피팅 이미지 생성", responses=_IMAGE_RESPONSES)
async def fitting(
    request: Request,
    body_image: Annotated[UploadFile, File(description="전신 사진 (JPEG/PNG, 2MB 이하)")],
    gender: Annotated[Gender, Form()],
    outfit: Annotated[str, Form(description="코디 1세트 JSON (title, items[{category,name,color}])")],
):
    body, body_mime = await _read_image(body_image, "body_image")
    try:
        parsed = ImageOutfit.model_validate_json(outfit)
    except ValidationError:
        raise HTTPException(422, detail="outfit: 형식이 올바르지 않음") from None
    return await _image_result(request, image_client.generate_fitting(
        body=body, body_mime=body_mime, gender=gender, outfit=parsed, request_id=request.state.request_id))
