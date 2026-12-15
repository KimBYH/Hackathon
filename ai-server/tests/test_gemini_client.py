"""스키마 검증과 Gemini 재시도·타임아웃 테스트. 가짜 클라이언트를 쓰므로 키가 없어도 돈다."""

import asyncio
import copy
import json

import pytest
from google.genai import errors as genai_errors
from pydantic import ValidationError

import gemini_client as gc
from schemas import CoordiResponse, check_against_request


def _item(c):
    return {"category": c, "name": "x", "color": "y", "price_min": 29000, "price_max": 59000}


def _outfit(occ, style="casual", role=None):
    return {"title": "t", "occasion": occ, "style": style, "role": role,
            "items": [_item("top"), _item("bottom"), _item("shoes")], "reason": "r", "brands": ["브랜드A", "Brand B"]}


OK = {
    "valid": True, "reason": None,
    "analysis": {
        "body_type": "a", "body_type_desc": "d", "proportions": {"shoulder": "a", "waist": "b", "leg": "c"},
        "face_shape": None, "skin_tone": {"brightness": "밝음", "undertone": "쿨"},
        "recommended_fits": ["a"], "recommended_colors": ["b"], "strengths": [], "capsule_item": {"category": "top", "name": "화이트 옥스포드 셔츠", "color": "화이트",
                         "price_min": 29000, "price_max": 59000, "reason": "어디에나 어울린다"},
    },
    "outfits": [_outfit("work", "amekaji", "keep"), _outfit("date", "minimal", "extend"), _outfit("weekend", "dandy", "try")],
}


def _broken(fn):
    d = copy.deepcopy(OK)
    fn(d)
    return d


# ---------- 스키마 ----------

def _check(data, occasion="work", style_prefs=None):
    check_against_request(CoordiResponse.model_validate(data), occasion, style_prefs)


def test_schema_ok():
    _check(OK)


@pytest.mark.parametrize("data,occasion", [
    (_broken(lambda d: d.update(outfits=d["outfits"][:2])), "work"),
    (_broken(lambda d: d.update(analysis=None)), "work"),
    (OK, "date"),  # 첫 세트 occasion 불일치
    (_broken(lambda d: d["outfits"][1].update(occasion="work")), "work"),  # 나머지 세트가 요청과 같음
    (_broken(lambda d: d["outfits"][0].update(items=d["outfits"][0]["items"][:2])), "work"),
    (_broken(lambda d: d["analysis"]["skin_tone"].update(undertone="중간")), "work"),
    (_broken(lambda d: d["outfits"][0].update(style="goth")), "work"),  # 목록에 없는 스타일
    (_broken(lambda d: d["analysis"].update(current_style="goth")), "work"),
    (_broken(lambda d: d["outfits"][2].update(role="keep")), "work"),  # AI 추천 모드 role 순서
    (_broken(lambda d: d["outfits"][2].update(role=None)), "work"),
    (_broken(lambda d: d["outfits"][0]["items"][0].update(price_min=60000)), "work"),  # min > max
    (_broken(lambda d: d["outfits"][0]["items"][0].update(price_min=0)), "work"),
    (_broken(lambda d: d["outfits"][0]["items"][0].update(price_max=9_000_000)), "work"),
    (_broken(lambda d: d["outfits"][0]["items"][0].pop("price_min")), "work"),
])
def test_schema_rejects(data, occasion):
    with pytest.raises((ValidationError, ValueError)):
        _check(data, occasion)


def _sets(*pairs):
    """(occasion, style) 3쌍으로 코디를 바꾼 응답"""
    return _broken(lambda d: d.update(outfits=[_outfit(o, s, "keep") for o, s in pairs]))


@pytest.mark.parametrize("prefs,extra,pairs,kinds", [
    # 힙합 1개 → 힙합 코디 1 + 상황 코디 2
    (["hiphop"], ["date", "weekend"], [("daily", "hiphop"), ("date", "minimal"), ("weekend", "casual")],
     ["style", "occasion", "occasion"]),
    # 힙합·스트리트 → 스타일 코디 2 + 상황 코디 1
    (["hiphop", "street"], ["weekend"], [("daily", "hiphop"), ("daily", "street"), ("weekend", "dandy")],
     ["style", "style", "occasion"]),
    # 3개 → 스타일 코디만
    (["minimal", "hiphop", "street"], [], [("daily", "minimal"), ("daily", "hiphop"), ("daily", "street")],
     ["style", "style", "style"]),
])
def test_selected_mode_styles_first_then_occasion_looks(prefs, extra, pairs, kinds):
    r = CoordiResponse.model_validate(_sets(*pairs))
    check_against_request(r, "daily", prefs, extra_occasions=extra)
    assert [o.kind for o in r.outfits] == kinds
    assert all(o.role is None for o in r.outfits)


@pytest.mark.parametrize("prefs,extra,pairs", [
    (["hiphop"], ["date", "weekend"], [("daily", "street"), ("date", "minimal"), ("weekend", "casual")]),  # 고른 스타일 아님
    (["hiphop"], ["date", "weekend"], [("daily", "hiphop"), ("work", "minimal"), ("weekend", "casual")]),  # 상황 코디 상황 틀림
    (["hiphop", "street"], ["weekend"], [("daily", "street"), ("daily", "hiphop"), ("weekend", "dandy")]),  # 순서 바뀜
    (["hiphop", "street"], ["weekend"], [("daily", "hiphop"), ("date", "street"), ("weekend", "dandy")]),  # 스타일 코디 상황 틀림
    (["hiphop"], ["date"], [("daily", "hiphop"), ("date", "minimal"), ("weekend", "casual")]),  # 칸 수 불일치
    (["minimal", "hiphop", "street"], [], [("daily", "minimal"), ("daily", "hiphop"), ("daily", "dandy")]),
])
def test_selected_mode_rejects(prefs, extra, pairs):
    with pytest.raises(ValueError):
        check_against_request(CoordiResponse.model_validate(_sets(*pairs)), "daily", prefs, extra_occasions=extra)


def test_auto_mode_clears_kind():
    r = CoordiResponse.model_validate(_broken(lambda d: d["outfits"][0].update(kind="style")))
    check_against_request(r, "work", None)
    assert all(o.kind is None for o in r.outfits)


def test_pick_extra_occasions():
    import random
    from schemas import EXTRA_OCCASION_POOL
    assert gc.pick_extra_occasions([]) == [] and gc.pick_extra_occasions(None) == []
    assert gc.pick_extra_occasions(["a", "b", "c"]) == []
    for prefs, n in ((["hiphop"], 2), (["hiphop", "street"], 1)):
        seen = set()
        for seed in range(30):
            got = gc.pick_extra_occasions(prefs, random.Random(seed))
            assert len(got) == n and len(set(got)) == n and set(got) <= set(EXTRA_OCCASION_POOL)
            seen.update(got)
        assert seen == set(EXTRA_OCCASION_POOL)  # 매번 같은 상황으로 고정되지 않는다


def test_prompt_selected_mode_lists_sets():
    p = gc.build_prompt("male", "daily", None, ["hiphop"], extra_occasions=["date", "weekend"])
    assert "1세트 (고른 스타일): style=hiphop(힙합), occasion=daily" in p
    assert "2세트 (AI 맞춤 추천): occasion=date(데이트)" in p
    assert "3세트 (AI 맞춤 추천): occasion=weekend(주말 나들이)" in p
    assert "나머지 2세트는" not in p and "{" not in p
    p = gc.build_prompt("male", "daily", None, ["minimal", "hiphop", "street"], extra_occasions=[])
    assert "3세트 (고른 스타일): style=street(스트리트)" in p and "AI 맞춤 추천): occasion" not in p
    avatar = gc.build_prompt("male", "daily", 175, ["hiphop"], avatar={"build": "slim", "skin": "pale"},
                             extra_occasions=["date", "daily"])
    assert "1세트 (고른 스타일): style=hiphop(힙합)" in avatar and "3세트 (AI 맞춤 추천): occasion=daily" in avatar
    assert 'occasion은 "daily"이고, 나머지 2세트는' in gc.build_prompt("male", "daily")


def test_request_uses_same_extra_occasions_on_retry(monkeypatch):
    """선택 모드: 서버가 고른 상황을 프롬프트와 검사에 같이 쓰고, 재시도해도 바꾸지 않는다."""
    picks = []
    monkeypatch.setattr(gc, "pick_extra_occasions", lambda prefs: picks.append(1) or ["date", "weekend"])
    good = json.dumps(_sets(("daily", "hiphop"), ("date", "minimal"), ("weekend", "casual")))
    wrong = json.dumps(_sets(("daily", "hiphop"), ("work", "minimal"), ("weekend", "casual")))
    monkeypatch.setenv("GEMINI_TIMEOUT_SEC", "25")
    monkeypatch.setenv("GEMINI_MODEL", "primary")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "")
    fake = _FakeClient([wrong, good])
    monkeypatch.setattr(gc, "_client", lambda: fake)
    res = asyncio.run(gc.request_coordi(body=b"x", body_mime="image/png", face=None, face_mime=None,
                                        gender="male", occasion="daily", height_cm=None, style_prefs=["hiphop"]))
    assert fake.calls == 2 and len(picks) == 1
    assert [o.kind for o in res.outfits] == ["style", "occasion", "occasion"]


def test_skin_tone_optional():
    _check(_broken(lambda d: d["analysis"].update(skin_tone=None)))
    _check(_broken(lambda d: d["analysis"].pop("skin_tone")))


def test_prompt_allows_partial_photo():
    p = gc.build_prompt("male", "work")
    assert "머리·얼굴, 어깨 일부, 발은 잘려도 된다" in p
    assert "애매하면 valid=true" in p
    assert "앉아 있거나 무릎 위에서 잘려" in p


def test_current_style_optional():
    _check(_broken(lambda d: d["analysis"].update(current_style=None)))
    _check(_broken(lambda d: d["analysis"].update(current_style="amekaji")))


def test_invalid_photo_is_normalized():
    r = CoordiResponse.model_validate({"valid": False, "reason": "", "analysis": OK["analysis"]})
    assert r.analysis is None and r.outfits is None and r.reason


def test_prompt_defaults_and_labels():
    p = gc.build_prompt("unspecified", "daily")
    assert "성별: 미입력 / 키: 미입력 / 몸무게: 미입력 / 선호 스타일: 없음 (AI 추천) / 상황: 데일리" in p
    assert "keep, extend, try" in p and "amekaji(아메카지)" in p
    assert "price_min, price_max" in p
    p = gc.build_prompt("female", "work", 165, ["minimal", "classic"], has_face=True)
    assert "성별: 여성 / 키: 165cm / 몸무게: 미입력 / 선호 스타일: 미니멀, 클래식 / 상황: 출근" in p
    assert "두 번째 이미지는 얼굴 정면 사진" in p
    assert "선호 스타일(minimal, classic)은 규칙 4에서" in p and "keep, extend, try" not in p


def test_style_labels_match_schema():
    from schemas import STYLE_PREFS
    assert list(gc.STYLE_LABELS) == list(STYLE_PREFS)


# ---------- 재시도·타임아웃 ----------

GOOD, BAD = json.dumps(OK), '{"valid": true}'


class _Res:
    def __init__(self, text):
        self.text = text
        self.candidates = None


class _FakeClient:
    def __init__(self, script):
        self.script, self.calls, self.models_used = list(script), 0, []
        self.aio = self.models = self

    async def generate_content(self, **kwargs):
        self.calls += 1
        self.models_used.append(kwargs["model"])
        step = self.script.pop(0)
        if isinstance(step, float):
            await asyncio.sleep(step)
            return _Res(GOOD)
        if step == "503":
            raise genai_errors.ServerError(503, {"error": {"message": "overloaded"}})
        return _Res(step)


def _run(monkeypatch, script, timeout="25", fallback=""):
    monkeypatch.setenv("GEMINI_TIMEOUT_SEC", timeout)
    monkeypatch.setenv("GEMINI_MODEL", "primary")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", fallback)
    fake = _FakeClient(script)
    _run.fake = fake
    monkeypatch.setattr(gc, "_client", lambda: fake)
    coro = gc.request_coordi(body=b"x", body_mime="image/png", face=None, face_mime=None,
                             gender="male", occasion="work", height_cm=None, style_prefs=[])
    try:
        asyncio.run(coro)
        return "OK", fake.calls
    except (gc.AiParseFailed, gc.AiTimeout) as e:
        return type(e).__name__, fake.calls


@pytest.mark.parametrize("script,timeout,expected", [
    ([GOOD], "25", ("OK", 1)),
    ([BAD, GOOD], "25", ("OK", 2)),
    ([BAD, BAD], "25", ("AiParseFailed", 2)),
    (["503", GOOD], "25", ("OK", 2)),
    ([3.0], "1", ("AiTimeout", 1)),
    ([BAD, GOOD], "5", ("AiParseFailed", 1)),  # 남은 시간이 6초 미만이면 재시도하지 않는다
])
def test_retry_and_timeout(monkeypatch, script, timeout, expected):
    assert _run(monkeypatch, script, timeout) == expected


# ---------- 대체 모델 ----------

@pytest.mark.parametrize("script,expected,models", [
    (["503", GOOD], ("OK", 2), ["primary", "backup"]),            # 과부하 → 대체 모델
    ([BAD, GOOD], ("OK", 2), ["primary", "primary"]),             # 형식 오류 → 같은 모델
    (["503", "503"], ("AiParseFailed", 2), ["primary", "backup"]),
])
def test_fallback_model(monkeypatch, script, expected, models):
    assert _run(monkeypatch, script, fallback="backup") == expected
    assert _run.fake.models_used == models


def test_fallback_after_primary_hangs(monkeypatch):
    # 1차 상한을 짧게 줄여 기본 모델이 매달리면 대체 모델로 넘어가는지 본다.
    monkeypatch.setattr(gc, "FIRST_ATTEMPT_CAP_SEC", 0.5)
    monkeypatch.setattr(gc, "MIN_RETRY_SEC", 0.1)
    assert _run(monkeypatch, [3.0, GOOD], timeout="3", fallback="backup") == ("OK", 2)
    assert _run.fake.models_used == ["primary", "backup"]


def test_timeout_without_time_for_fallback(monkeypatch):
    monkeypatch.setattr(gc, "FIRST_ATTEMPT_CAP_SEC", 0.5)
    assert _run(monkeypatch, [3.0, GOOD], timeout="3", fallback="backup") == ("AiTimeout", 1)


def test_fallback_same_as_primary_is_ignored(monkeypatch):
    monkeypatch.setenv("GEMINI_MODEL", "primary")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "primary")
    assert gc.fallback_model() is None


# ---------- 토큰 사용량 로그 ----------

def test_usage_summary_formats_counts():
    from google.genai import types
    res = types.GenerateContentResponse(usage_metadata=types.GenerateContentResponseUsageMetadata(
        prompt_token_count=3400, candidates_token_count=1500, thoughts_token_count=600, total_token_count=5500,
        prompt_tokens_details=[types.ModalityTokenCount(modality="TEXT", token_count=2300),
                               types.ModalityTokenCount(modality="IMAGE", token_count=1100)]))
    assert gc.usage_summary(res) == "in=3400(text=2300,image=1100) out=1500 think=600 total=5500"


def test_usage_summary_handles_missing():
    from google.genai import types
    assert gc.usage_summary(_Res(GOOD)) is None  # usage_metadata 없음
    res = types.GenerateContentResponse(usage_metadata=types.GenerateContentResponseUsageMetadata(prompt_token_count=10))
    assert gc.usage_summary(res) == "in=10 out=0 think=0 total=0"


def test_usage_logged_even_when_response_invalid(monkeypatch, caplog):
    from google.genai import types

    class _ResWithUsage(_Res):
        usage_metadata = types.GenerateContentResponseUsageMetadata(prompt_token_count=7, total_token_count=9)

    class _Client(_FakeClient):
        async def generate_content(self, **kwargs):
            self.calls += 1
            return _ResWithUsage(self.script.pop(0))

    monkeypatch.setenv("GEMINI_TIMEOUT_SEC", "25")
    fake = _Client([BAD, GOOD])
    monkeypatch.setattr(gc, "_client", lambda: fake)
    with caplog.at_level("INFO", logger=gc.log.name):
        asyncio.run(gc.request_coordi(body=b"x", body_mime="image/png", face=None, face_mime=None, gender="male",
                                      occasion="work", height_cm=None, style_prefs=[], request_id="r1"))
    lines = [r.getMessage() for r in caplog.records if "tokens" in r.getMessage()]
    assert len(lines) == 2  # 실패한 1회차도 기록
    assert all(l.startswith("req=r1 ") and "in=7" in l for l in lines)


# ---------- 체형 고민 · 체감 기온 · 하객룩 · 캡슐 아이템 ----------

def _check_ext(data, body_concern=None, feels_like_c=None, occasion="work"):
    res = CoordiResponse.model_validate(data)
    check_against_request(res, occasion, None, body_concern, feels_like_c)
    return res


def test_prompt_includes_concern_and_temperature():
    p = gc.build_prompt("male", "wedding", 175, [], body_concern="shoulder", feels_like_c=-3)
    assert "어깨선이 더 넓어 보이고 싶음" in p and "체감 기온: -3도" in p and "하객룩" in p
    p = gc.build_prompt("male", "work")
    assert "체형 고민: 없음" in p and "체감 기온: 미입력" in p


def test_capsule_item_required():
    with pytest.raises(ValueError):
        _check_ext(_broken(lambda d: d["analysis"].pop("capsule_item")))


def test_concern_advice_required_only_when_concern_sent():
    with pytest.raises(ValueError):
        _check_ext(OK, body_concern="belly")
    res = _check_ext(_broken(lambda d: d["analysis"].update(concern_advice="허리선을 높여 정리했어요.")), body_concern="belly")
    assert res.analysis.concern_advice
    # 고민을 보내지 않았는데 채워 왔으면 비운다
    res = _check_ext(_broken(lambda d: d["analysis"].update(concern_advice="x")))
    assert res.analysis.concern_advice is None


def test_weather_tip_required_only_when_temperature_sent():
    with pytest.raises(ValueError):
        _check_ext(OK, feels_like_c=5)
    res = _check_ext(_broken(lambda d: d["analysis"].update(weather_tip="코트 안에 니트를 겹쳐 입으세요.")), feels_like_c=0)
    assert res.analysis.weather_tip
    res = _check_ext(_broken(lambda d: d["analysis"].update(weather_tip="x")))
    assert res.analysis.weather_tip is None


def test_wedding_occasion_valid():
    data = _broken(lambda d: (d["outfits"][0].update(occasion="wedding")))
    _check_ext(data, occasion="wedding")


def test_capsule_item_price_rules():
    with pytest.raises((ValidationError, ValueError)):
        _check_ext(_broken(lambda d: d["analysis"]["capsule_item"].update(price_min=90000)))


# ---------- 6단계: 추천 브랜드 ----------

@pytest.mark.parametrize("brands", [[], ["a", "b", "c", "d"], [""], ["   "], ["x" * 31]])
def test_brands_rejected(brands):
    with pytest.raises((ValidationError, ValueError)):
        _check(_broken(lambda d: d["outfits"][0].update(brands=brands)))


def test_brands_trimmed_and_deduplicated():
    res = CoordiResponse.model_validate(_broken(lambda d: d["outfits"][0].update(brands=[" Brand B ", "brand b", "브랜드A"])))
    assert res.outfits[0].brands == ["Brand B", "브랜드A"]


def test_prompt_has_brand_rule():
    p = gc.build_prompt("male", "work")
    assert "15. 각 세트의 brands" in p and "지어내지 않는다" in p
    assert "15. 각 세트의 brands" in gc.build_prompt("male", "work", avatar={"build": "slim", "skin": "pale"})


# ---------- 몸무게 ----------

def test_prompt_includes_weight_and_rules():
    p = gc.build_prompt("female", "date", 163, [], weight_kg=55)
    assert "몸무게: 55kg" in p and "16. 몸무게가" in p and "몸무게로 몸을 판단하는 말" in p
    assert "몸무게: 미입력" in gc.build_prompt("female", "date")
    assert "몸무게: 70kg" in gc.build_prompt("male", "work", 175, avatar={"build": "slim", "skin": "pale"}, weight_kg=70)


def test_prompt_has_proportion_wording_rule():
    """체형 지표는 앱에서 '어깨' 등 이름 옆에 보이므로 부위 이름으로 시작하지 않게 한다 (사진·아바타 공통)"""
    for p in (gc.build_prompt("male", "daily"),
              gc.build_prompt("male", "daily", 175, avatar={"build": "slim", "skin": "pale"})):
        assert "17. analysis.proportions" in p and "부위 이름(어깨·허리·다리)으로 시작하지 말고" in p


def test_size_advice_required_only_when_weight_sent():
    res = CoordiResponse.model_validate(OK)
    with pytest.raises(ValueError):
        check_against_request(res, "work", None, weight_kg=60)
    ok = CoordiResponse.model_validate(_broken(lambda d: d["analysis"].update(size_advice="레귤러 핏을 고르세요.")))
    check_against_request(ok, "work", None, weight_kg=60)
    assert ok.analysis.size_advice
    extra = CoordiResponse.model_validate(_broken(lambda d: d["analysis"].update(size_advice="x")))
    check_against_request(extra, "work", None)
    assert extra.analysis.size_advice is None
