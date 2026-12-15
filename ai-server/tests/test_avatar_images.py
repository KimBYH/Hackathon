"""3단계(아바타 분석) · 4단계(코디 이미지) · 5단계(가상 피팅) 테스트. Gemini는 가짜로 바꿔 키 없이 돈다."""

import asyncio
import copy
import io
import json
import os

import pytest
from fastapi.testclient import TestClient
from PIL import Image

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key-0123456789abcdef")

import gemini_client as gc  # noqa: E402
import image_client as ic  # noqa: E402
import main  # noqa: E402
from schemas import ImageOutfit  # noqa: E402
from tests.test_gemini_client import OK  # noqa: E402

KEY = {"X-Internal-Key": os.environ["INTERNAL_API_KEY"]}
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 100
OUTFIT = {"title": "출근룩", "occasion": "work", "style": "minimal",
          "items": [{"category": "top", "name": "화이트 옥스포드 셔츠", "color": "화이트", "price_min": 1, "price_max": 2},
                    {"category": "bottom", "name": "차콜 세미 와이드 슬랙스", "color": "차콜"}]}


def _png(w=1600, h=2000) -> bytes:
    buf = io.BytesIO()
    Image.new("RGBA", (w, h), (200, 30, 30, 255)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def client():
    return TestClient(main.app)


# ---------- 3단계: 아바타 프롬프트 · 요청 ----------

AVATAR = {"build": "curve", "skin": "pale"}


def test_avatar_prompt_replaces_photo_rules_only():
    p = gc.build_prompt("female", "wedding", 163, [], body_concern="height", feels_like_c=2, avatar=AVATAR)
    assert "사진은 없다" in p and "사진 판정" not in p
    assert "3. 인종" in p and "14. analysis.capsule_item" in p  # 공통 규칙은 그대로
    assert "가상 체형: 볼륨형" in p and "피부 톤: 밝고 쿨한 톤" in p and "키: 163cm" in p
    photo = gc.build_prompt("female", "wedding", 163, [])
    assert "사진 판정" in photo and "가상 체형" not in photo


class _Res:
    def __init__(self, text):
        self.text, self.candidates, self.usage_metadata = text, None, None


class _Fake:
    def __init__(self, script):
        self.script, self.contents = list(script), []
        self.aio = self.models = self

    async def generate_content(self, **kw):
        self.contents.append(kw["contents"])
        return _Res(self.script.pop(0))


def _avatar_ok():
    d = copy.deepcopy(OK)
    d["analysis"]["current_style"] = "casual"
    d["analysis"]["face_shape"] = "계란형"
    d["analysis"]["skin_tone"] = {"brightness": "어두운 편", "undertone": "웜"}
    return json.dumps(d)


def _run_avatar(monkeypatch, script):
    fake = _Fake(script)
    monkeypatch.setattr(gc, "_client", lambda: fake)
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "")
    res = asyncio.run(gc.request_coordi(body=None, body_mime=None, face=None, face_mime=None, gender="male",
                                        occasion="work", height_cm=175, style_prefs=[], avatar=AVATAR))
    return res, fake


def test_avatar_request_sends_text_only_and_fixes_photo_fields(monkeypatch):
    res, fake = _run_avatar(monkeypatch, [_avatar_ok()])
    assert len(fake.contents[0]) == 1 and isinstance(fake.contents[0][0], str)  # 이미지 없음
    a = res.analysis
    assert a.current_style is None and a.face_shape is None
    assert (a.skin_tone.brightness, a.skin_tone.undertone) == ("밝은 편", "쿨")  # 고른 피부 톤으로 덮어씀


def test_avatar_invalid_response_is_retried(monkeypatch):
    res, fake = _run_avatar(monkeypatch, [json.dumps({"valid": False, "reason": "사진 없음"}), _avatar_ok()])
    assert res.valid and len(fake.contents) == 2


def test_avatar_endpoint(client, monkeypatch):
    calls = []

    async def fake(**kw):
        calls.append(kw)
        from schemas import CoordiResponse
        return CoordiResponse.model_validate(OK)

    monkeypatch.setattr(gc, "request_coordi", fake)
    body = {"gender": "female", "height_cm": 163, "build": "curve", "skin": "sand", "occasion": "wedding",
            "style_prefs": ["feminine"], "body_concern": "height", "feels_like_c": 3}
    r = client.post("/ai/coordi/avatar", headers=KEY, json=body)
    assert r.status_code == 200 and r.json()["valid"] is True
    c = calls[0]
    assert c["body"] is None and c["avatar"] == {"build": "curve", "skin": "sand"}
    assert c["occasion"] == "wedding" and c["style_prefs"] == ["feminine"] and c["height_cm"] == 163


@pytest.mark.parametrize("patch", [
    {"build": "fat"}, {"skin": "white"}, {"height_cm": 99}, {"occasion": "party"},
    {"style_prefs": ["minimal", "minimal"]}, {"style_prefs": ["a", "b", "c", "d"]}, {"feels_like_c": 46},
])
def test_avatar_endpoint_rejects(client, monkeypatch, patch):
    monkeypatch.setattr(gc, "request_coordi", lambda **kw: pytest.fail("호출되면 안 됨"))
    body = {"gender": "male", "height_cm": 175, "build": "slim", "skin": "pale", "occasion": "work", **patch}
    assert client.post("/ai/coordi/avatar", headers=KEY, json=body).status_code == 422


def test_avatar_endpoint_requires_key(client):
    assert client.post("/ai/coordi/avatar", json={}).status_code == 401


# ---------- 4·5단계: 이미지 ----------

def test_to_jpeg_resizes_and_converts():
    out = ic.to_jpeg(_png())
    assert out.startswith(b"\xff\xd8\xff") and len(out) <= ic.MAX_OUTPUT_BYTES
    with Image.open(io.BytesIO(out)) as im:
        assert im.format == "JPEG" and max(im.size) == ic.MAX_SIDE and not im.info.get("exif")


def test_prompts_list_only_outfit_items():
    o = ImageOutfit.model_validate(OUTFIT)
    p = ic.outfit_prompt("male", o)
    assert "- 화이트 옥스포드 셔츠" in p and "- 차콜 세미 와이드 슬랙스" in p and "남성복" in p and "마네킹 없이" in p
    f = ic.fitting_prompt("female", o)
    assert "얼굴" in f and "체형" in f and "여성복" in f


class _ImgPart:
    def __init__(self, data):
        self.inline_data = type("D", (), {"data": data})()


class _ImgRes:
    def __init__(self, data, reason="STOP"):
        parts = [_ImgPart(data)] if data else []
        content = type("C", (), {"parts": parts})()
        self.candidates = [type("Cand", (), {"content": content, "finish_reason": reason})()]
        self.usage_metadata = None


class _ImgFake:
    def __init__(self, res=None, delay=0.0):
        self.res, self.delay, self.calls = res, delay, []
        self.aio = self.models = self

    async def generate_content(self, **kw):
        self.calls.append(kw)
        await asyncio.sleep(self.delay)
        return self.res


def test_outfit_image_endpoint_returns_jpeg(client, monkeypatch):
    fake = _ImgFake(_ImgRes(_png(400, 500)))
    monkeypatch.setattr(ic, "_client", lambda: fake)
    r = client.post("/ai/outfit-image", headers=KEY, json={"gender": "male", "outfit": OUTFIT})
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert r.content.startswith(b"\xff\xd8\xff")
    assert fake.calls[0]["model"] == ic.DEFAULT_IMAGE_MODEL
    assert fake.calls[0]["config"].image_config.aspect_ratio == "3:4"


def test_outfit_image_blocked_is_502(client, monkeypatch):
    monkeypatch.setattr(ic, "_client", lambda: _ImgFake(_ImgRes(None, "SAFETY")))
    r = client.post("/ai/outfit-image", headers=KEY, json={"gender": "male", "outfit": OUTFIT})
    assert r.status_code == 502 and r.json() == {"error_code": "IMAGE_FAILED"}


def test_outfit_image_timeout_is_504(client, monkeypatch):
    monkeypatch.setenv("GEMINI_IMAGE_TIMEOUT_SEC", "0.2")
    monkeypatch.setattr(ic, "_client", lambda: _ImgFake(_ImgRes(_png(10, 10)), delay=1.0))
    r = client.post("/ai/outfit-image", headers=KEY, json={"gender": "male", "outfit": OUTFIT})
    assert r.status_code == 504 and r.json() == {"error_code": "AI_TIMEOUT"}


@pytest.mark.parametrize("body", [
    {"gender": "male"}, {"gender": "x", "outfit": OUTFIT}, {"gender": "male", "outfit": {"title": "t", "items": []}},
])
def test_outfit_image_rejects(client, body):
    assert client.post("/ai/outfit-image", headers=KEY, json=body).status_code == 422


def test_fitting_sends_photo_then_prompt(client, monkeypatch):
    fake = _ImgFake(_ImgRes(_png(300, 600)))
    monkeypatch.setattr(ic, "_client", lambda: fake)
    r = client.post("/ai/fitting", headers=KEY, files={"body_image": ("b.jpg", JPEG, "image/jpeg")},
                    data={"gender": "female", "outfit": json.dumps(OUTFIT, ensure_ascii=False)})
    assert r.status_code == 200 and r.content.startswith(b"\xff\xd8\xff")
    contents = fake.calls[0]["contents"]
    assert contents[0].inline_data.mime_type == "image/jpeg" and "첫 번째 이미지" in contents[1]
    assert fake.calls[0]["config"].image_config is None  # 원본 비율 유지


@pytest.mark.parametrize("data,files", [
    ({"gender": "male", "outfit": "not json"}, {"body_image": ("b.jpg", JPEG, "image/jpeg")}),
    ({"gender": "male", "outfit": json.dumps(OUTFIT)}, {"body_image": ("b.gif", b"GIF89a", "image/gif")}),
    ({"gender": "male"}, {"body_image": ("b.jpg", JPEG, "image/jpeg")}),
])
def test_fitting_rejects(client, monkeypatch, data, files):
    monkeypatch.setattr(ic, "_client", lambda: pytest.fail("호출되면 안 됨"))
    assert client.post("/ai/fitting", headers=KEY, files=files, data=data).status_code == 422


class _ConfigSpy:
    """generate_content에 넘어간 config를 모아 두고, 이미지 없는 빈 응답을 준다."""
    def __init__(self, text=None):
        self.text, self.configs = text, []
        self.aio = self.models = self

    async def generate_content(self, **kw):
        self.configs.append(kw["config"])
        return _Res(self.text)


def test_analysis_call_caps_output_tokens(monkeypatch):
    spy = _ConfigSpy(_avatar_ok())
    monkeypatch.setattr(gc, "_client", lambda: spy)
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "")
    asyncio.run(gc.request_coordi(body=None, body_mime=None, face=None, face_mime=None, gender="male",
                                  occasion="work", height_cm=175, style_prefs=[], avatar=AVATAR))
    assert gc.MAX_OUTPUT_TOKENS == 5000
    assert [c.max_output_tokens for c in spy.configs] == [5000]


def test_image_call_caps_output_tokens(monkeypatch):
    spy = _ConfigSpy()
    monkeypatch.setattr(ic, "_client", lambda: spy)
    with pytest.raises(ic.ImageFailed):  # 가짜 응답엔 이미지가 없다
        asyncio.run(ic._generate("outfit", ["prompt"], "req-test", None))
    assert [c.max_output_tokens for c in spy.configs] == [5000]
