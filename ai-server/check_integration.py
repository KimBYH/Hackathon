"""Spring(8080) ↔ FastAPI(8000) 연동 점검. 앱이 하는 순서 그대로 Spring만 호출한다.

준비: 두 서버 실행, samples/ 에 body*·invalid* 사진
실행: .venv/Scripts/python check_integration.py
주의: 실제 Supabase에 테스트 사용자 1명과 분석 기록이 생긴다(마지막에 ID 출력).
"""

import sys
import time
import uuid
from pathlib import Path

import httpx

SPRING = "http://localhost:8080"
ROOT = Path(__file__).parent
results: list[tuple[bool, str]] = []


def check(ok: bool, name: str, detail: str = "") -> bool:
    results.append((ok, name))
    print(f"{'PASS' if ok else 'FAIL'} {name}" + (f" — {detail}" if detail else ""))
    return ok


def photo(prefix: str) -> Path:
    found = sorted(p for p in (ROOT / "samples").iterdir() if p.name.lower().startswith(prefix))
    if not found:
        sys.exit(f"samples/ 에 {prefix}* 사진이 없다")
    return found[0]


def upload(http, token, path: Path, occasion: str, style_prefs: str | None = None):
    mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    data = {"occasion": occasion}
    if style_prefs:
        data["stylePrefs"] = style_prefs
    started = time.monotonic()
    r = http.post(f"{SPRING}/api/analyses", headers={"Authorization": f"Bearer {token}"},
                  files={"bodyImage": (path.name, path.read_bytes(), mime)}, data=data)
    return r, time.monotonic() - started


def summarize(body: dict) -> str:
    a = body["analysis"]
    sets = " / ".join(f"{o['occasion']}·{o['style']}·{o.get('role')}" for o in body["outfits"])
    return f"체형={a['body_type']}, 지금 스타일={a.get('current_style')}, 세트=[{sets}]"


def main() -> int:
    body_photo, invalid_photo = photo("body"), photo("invalid")
    created: list[str] = []

    with httpx.Client(timeout=40) as http:
        # 1. 사용자 등록
        r = http.post(f"{SPRING}/api/users", json={"deviceId": str(uuid.uuid4()), "gender": "unspecified"})
        if not check(r.status_code in (200, 201) and "token" in r.json(), "사용자 등록", f"{r.status_code}"):
            return 1
        user_id, token = r.json()["userId"], r.json()["token"]
        auth = {"Authorization": f"Bearer {token}"}
        count = lambda: len(http.get(f"{SPRING}/api/analyses", headers=auth).json())  # noqa: E731

        # 2. 정상 사진 (AI 추천 모드) → 201
        r, sec = upload(http, token, body_photo, "work")
        if check(r.status_code == 201, "정상 사진 → 201", f"{r.status_code} ({sec:.1f}s) {r.text[:200] if r.status_code != 201 else ''}"):
            b = r.json()
            created.append(b["analysisId"])
            print("     ", summarize(b))
            outfits = b["outfits"]
            check(len(outfits) == 3, "코디 3세트")
            check(b["analysis"].get("current_style") is not None and all("style" in o for o in outfits),
                  "새 필드 전달: current_style, style")
            check([o.get("role") for o in outfits] == ["keep", "extend", "try"], "AI 추천 모드 role 순서 keep→extend→try")
            items = [i for o in outfits for i in o["items"]]
            check(all("price_min" in i and "price_max" in i for i in items), "새 필드 전달: 아이템 가격대",
                  ", ".join(f"{i['name']} {i['price_min']:,}~{i['price_max']:,}" for i in items[:2]) + " …")
            check("body_type" in b["analysis"] and "bodyType" not in b["analysis"], "analysis 키가 snake_case 그대로")
            check(sec < 30, "Spring 30초 제한 안에 응답", f"{sec:.1f}s")

            # 3. 상세 조회 + 사진 URL
            d = http.get(f"{SPRING}/api/analyses/{b['analysisId']}", headers=auth)
            check(d.status_code == 200 and d.json()["outfits"] == outfits, "상세 조회 → 저장된 결과와 동일")
            img = http.get(d.json()["bodyImageUrl"])
            check(img.status_code == 200 and img.headers.get("content-type", "").startswith("image/png"),
                  "Storage 사진 signed URL 열림 (PNG 그대로)", f"{img.status_code} {img.headers.get('content-type')}")

        # 4. 선택 모드 (스타일 지정) → 고른 스타일 안에서만
        r, sec = upload(http, token, body_photo, "date", "amekaji,dandy")
        if check(r.status_code == 201, "스타일 지정(amekaji,dandy) → 201", f"{r.status_code} ({sec:.1f}s)"):
            b = r.json()
            created.append(b["analysisId"])
            print("     ", summarize(b))
            check(all(o["style"] in ("amekaji", "dandy") for o in b["outfits"]), "모든 세트가 고른 스타일 안")
            check(all(o.get("role") is None for o in b["outfits"]), "선택 모드 role은 null")
            check(b["outfits"][0]["occasion"] == "date", "첫 세트가 요청 상황(date)")

        # 5. 부적합 사진 → 422, DB 행 없음
        before = count()
        r, sec = upload(http, token, invalid_photo, "work")
        check(r.status_code == 422 and "INVALID_PHOTO" in r.text, "부적합 사진 → 422 INVALID_PHOTO",
              f"{r.status_code} {r.text[:150]} ({sec:.1f}s)")
        check(count() == before, "부적합 사진은 기록이 생기지 않음")

        # 6. 잘못된 스타일 → 400
        r, _ = upload(http, token, body_photo, "work", "goth")
        check(r.status_code == 400, "허용되지 않은 스타일 → 400", str(r.status_code))

        # 7. 목록
        lst = http.get(f"{SPRING}/api/analyses", headers=auth).json()
        check(len(lst) == len(created), "목록 조회 개수", f"{len(lst)}건")

    print(f"\n테스트 사용자 userId={user_id}")
    print(f"생성된 분석 analysisId={created}")
    failed = [n for ok, n in results if not ok]
    print("결과:", "모두 통과" if not failed else f"실패 {len(failed)}건: {failed}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
