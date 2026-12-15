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
from fastapi.responses import JSONResponse  # noqa: E402
from fastapi.security import APIKeyHeader  # noqa: E402

import gemini_client  # noqa: E402
from schemas import MAX_STYLE_PREFS, STYLE_PREFS, CoordiResponse, Gender, Occasion  # noqa: E402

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
            request_id=request.state.request_id,
        )
    except gemini_client.AiTimeout:
        request.state.result = "AI_TIMEOUT"
        return _error(504, "AI_TIMEOUT")
    except gemini_client.AiParseFailed:
        request.state.result = "AI_PARSE_FAILED"
        return _error(502, "AI_PARSE_FAILED")

    request.state.result = "OK" if result.valid else "INVALID_PHOTO"
    return result
