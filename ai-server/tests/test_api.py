"""/ai/coordi 엔드포인트 테스트. Gemini는 가짜로 바꿔서 키 없이 돈다.

실행: .venv/Scripts/python -m pytest -q
"""

import logging
import os

import pytest
from fastapi.testclient import TestClient

os.environ["INTERNAL_API_KEY"] = "test-internal-key-0123456789abcdef"

import gemini_client  # noqa: E402
import main  # noqa: E402
from schemas import CoordiResponse  # noqa: E402

KEY = {"X-Internal-Key": os.environ["INTERNAL_API_KEY"]}
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 100
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100


def _item(c):
    return {"category": c, "name": "화이트 셔츠", "color": "화이트", "price_min": 29000, "price_max": 59000}


def _outfit(occ, style, role):
    return {"title": "t", "occasion": occ, "style": style, "role": role,
            "items": [_item("top"), _item("bottom"), _item("shoes")], "reason": "r", "brands": ["브랜드A"]}


VALID = CoordiResponse.model_validate({
    "valid": True, "reason": None,
    "analysis": {
        "body_type": "역삼각형", "body_type_desc": "d",
        "proportions": {"shoulder": "넓음", "waist": "보통", "leg": "긴 편"},
        "face_shape": None, "skin_tone": {"brightness": "밝음", "undertone": "쿨"},
        "recommended_fits": ["a"], "recommended_colors": ["b"], "strengths": [], "capsule_item": {"category": "top", "name": "화이트 옥스포드 셔츠", "color": "화이트",
                         "price_min": 29000, "price_max": 59000, "reason": "어디에나 어울린다"},
    },
    "outfits": [_outfit("work", "amekaji", "keep"), _outfit("date", "minimal", "extend"), _outfit("weekend", "dandy", "try")],
})


@pytest.fixture
def fake(monkeypatch):
    """gemini_client.request_coordi를 가로채 받은 인자를 기록하고 정해 둔 결과를 돌려준다."""
    state = {"calls": [], "result": VALID}

    async def _fake(**kwargs):
        state["calls"].append(kwargs)
        r = state["result"]
        if isinstance(r, Exception):
            raise r
        return r

    monkeypatch.setattr(gemini_client, "request_coordi", _fake)
    return state


@pytest.fixture
def client():
    return TestClient(main.app)


def post(client, *, headers=KEY, files=None, data=None):
    files = files if files is not None else {"body_image": ("b.jpg", JPEG, "image/jpeg")}
    data = data if data is not None else {"gender": "male", "occasion": "work"}
    return client.post("/ai/coordi", headers=headers, files=files, data=data)


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_success_minimal_fields(client, fake):
    r = post(client)
    assert r.status_code == 200
    body = r.json()
    assert body["valid"] is True and len(body["outfits"]) == 3
    call = fake["calls"][0]
    assert call["face"] is None and call["height_cm"] is None and call["style_prefs"] == []
    assert call["body_mime"] == "image/jpeg"


def test_all_fields_and_png(client, fake):
    files = {
        "body_image": ("body_image.png", PNG, "image/png"),
        "face_image": ("face_image.jpg", JPEG, "image/jpeg"),
    }
    data = {"gender": "female", "occasion": "date", "height_cm": "165", "style_prefs": "amekaji,preppy,gorpcore"}
    assert post(client, files=files, data=data).status_code == 200
    call = fake["calls"][0]
    assert call["body_mime"] == "image/png" and call["face_mime"] == "image/jpeg"
    assert call["height_cm"] == 165 and call["style_prefs"] == ["amekaji", "preppy", "gorpcore"]


def test_mime_detected_from_bytes_not_header(client, fake):
    # Content-Type을 jpeg로 속여도 실제 PNG면 PNG로 전달한다.
    assert post(client, files={"body_image": ("x.jpg", PNG, "image/jpeg")}).status_code == 200
    assert fake["calls"][0]["body_mime"] == "image/png"


def test_empty_face_image_is_ignored(client, fake):
    files = {"body_image": ("b.jpg", JPEG, "image/jpeg"), "face_image": ("", b"", "application/octet-stream")}
    assert post(client, files=files).status_code == 200
    assert fake["calls"][0]["face"] is None


def test_invalid_photo_returns_200_valid_false(client, fake):
    fake["result"] = CoordiResponse(valid=False, reason="전신이 보이지 않아요")
    r = post(client)
    assert r.status_code == 200
    assert r.json() == {"valid": False, "reason": "전신이 보이지 않아요", "analysis": None, "outfits": None}


@pytest.mark.parametrize("headers", [{}, {"X-Internal-Key": "wrong"}])
def test_unauthorized_before_validation(client, fake, headers):
    # 필드가 비어 있어도 422가 아니라 401이 먼저 나와야 한다.
    r = client.post("/ai/coordi", headers=headers)
    assert r.status_code == 401 and r.json() == {"error_code": "UNAUTHORIZED"}
    assert fake["calls"] == []


def test_parse_failed_502(client, fake):
    fake["result"] = gemini_client.AiParseFailed()
    r = post(client)
    assert r.status_code == 502 and r.json() == {"error_code": "AI_PARSE_FAILED"}


def test_timeout_504(client, fake):
    fake["result"] = gemini_client.AiTimeout()
    r = post(client)
    assert r.status_code == 504 and r.json() == {"error_code": "AI_TIMEOUT"}


@pytest.mark.parametrize("data", [
    {"gender": "other", "occasion": "work"},
    {"gender": "male", "occasion": "party"},
    {"occasion": "work"},
    {"gender": "male", "occasion": "work", "height_cm": "99"},
    {"gender": "male", "occasion": "work", "height_cm": "251"},
    {"gender": "male", "occasion": "work", "style_prefs": "minimal,goth"},
    {"gender": "male", "occasion": "work", "style_prefs": "minimal,casual,street,classic"},
    {"gender": "male", "occasion": "work", "style_prefs": "minimal,minimal"},
    {"gender": "male", "occasion": "work", "body_concern": "none"},
    {"gender": "male", "occasion": "work", "body_concern": "face"},
    {"gender": "male", "occasion": "work", "feels_like_c": "-31"},
    {"gender": "male", "occasion": "work", "feels_like_c": "46"},
])
def test_invalid_fields_422(client, fake, data):
    assert post(client, data=data).status_code == 422
    assert fake["calls"] == []


@pytest.mark.parametrize("files", [
    {},
    {"body_image": ("a.gif", b"GIF89a" + b"\x00" * 10, "image/gif")},
    {"body_image": ("big.jpg", JPEG + b"\x00" * (2 * 1024 * 1024), "image/jpeg")},
])
def test_invalid_images_422(client, fake, files):
    assert post(client, files=files).status_code == 422
    assert fake["calls"] == []


def test_log_has_no_photo_or_response(client, fake, caplog):
    with caplog.at_level(logging.INFO, logger="ai.api"):
        post(client)
    lines = [r.getMessage() for r in caplog.records if r.name == "ai.api"]
    assert len(lines) == 1
    assert "result=OK" in lines[0] and "elapsed_ms=" in lines[0]
    assert "역삼각형" not in lines[0] and "화이트" not in lines[0]


def test_new_fields_wedding_concern_temperature(client, fake):
    files = {"body_image": ("b.jpg", JPEG, "image/jpeg")}
    data = {"gender": "male", "occasion": "wedding", "body_concern": "shoulder", "feels_like_c": "-3"}
    assert post(client, files=files, data=data).status_code == 200
    call = fake["calls"][0]
    assert call["occasion"] == "wedding" and call["body_concern"] == "shoulder" and call["feels_like_c"] == -3


def test_new_fields_optional(client, fake):
    files = {"body_image": ("b.jpg", JPEG, "image/jpeg")}
    assert post(client, files=files, data={"gender": "male", "occasion": "work"}).status_code == 200
    call = fake["calls"][0]
    assert call["body_concern"] is None and call["feels_like_c"] is None


def test_weight_forwarded_and_validated(client, fake):
    files = {"body_image": ("b.jpg", JPEG, "image/jpeg")}
    assert post(client, files=files, data={"gender": "male", "occasion": "work", "weight_kg": "72"}).status_code == 200
    assert fake["calls"][0]["weight_kg"] == 72
    for bad in ("29", "201", "heavy"):
        assert post(client, files=files, data={"gender": "male", "occasion": "work", "weight_kg": bad}).status_code == 422
    assert len(fake["calls"]) == 1
