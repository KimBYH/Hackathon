"""5단계 완료 기준 점검 스크립트 (실제 Gemini 호출).

준비:
  - .env에 GEMINI_API_KEY 저장
  - 서버 실행: .venv/Scripts/python -m uvicorn main:app --port 8000
  - samples/ 에 사진 넣기. 파일 이름으로 기대값을 정한다.
      body*.jpg / body*.png      → 전신 사진, valid=true 기대
      invalid*.jpg / invalid*.png → 풍경·상반신 사진, valid=false 기대
실행: .venv/Scripts/python check_samples.py [occasion]
"""

import json
import os
import re
import sys
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).parent
load_dotenv(ROOT / ".env")

URL = os.getenv("AI_SERVER_URL", "http://localhost:8000") + "/ai/coordi"
KEY = os.getenv("INTERNAL_API_KEY", "")
OCCASION = sys.argv[1] if len(sys.argv) > 1 else "work"

# 금지 항목(AI-11) 단순 탐지. 걸리면 직접 확인한다.
BANNED = [
    r"\d+\s*kg", r"\d+\s*킬로", r"체중", r"몸무게", r"\d+\s*(살|세)\b", r"\d+대\s*(초반|중반|후반)?",
    r"나이", r"인종", r"아시아인", r"백인", r"흑인", r"건강", r"비만", r"뚱뚱", r"못생", r"단점", r"보완",
]


def mime_of(path: Path) -> str:
    return "image/png" if path.suffix.lower() == ".png" else "image/jpeg"


def banned_hits(data: dict) -> list[str]:
    text = json.dumps(data, ensure_ascii=False)
    return [p for p in BANNED if re.search(p, text)]


def main() -> int:
    photos = sorted(p for p in (ROOT / "samples").iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
    if not photos:
        print("samples/ 에 사진이 없다")
        return 1

    failures = 0
    with httpx.Client(timeout=35) as http:
        # 1) 키 없이 → 401
        r = http.post(URL, files={"body_image": ("x.jpg", b"x", "image/jpeg")}, data={"gender": "male", "occasion": "work"})
        ok = r.status_code == 401
        failures += not ok
        print(f"{'PASS' if ok else 'FAIL'} 키 없이 호출 → {r.status_code}")

        # 2) 샘플 사진
        times = []
        for p in photos:
            expect_valid = not p.name.lower().startswith("invalid")
            started = time.monotonic()
            r = http.post(
                URL, headers={"X-Internal-Key": KEY},
                files={"body_image": (p.name, p.read_bytes(), mime_of(p))},
                data={"gender": "unspecified", "occasion": OCCASION},
            )
            sec = time.monotonic() - started
            if r.status_code != 200:
                failures += 1
                print(f"FAIL {p.name}: {r.status_code} {r.text[:200]} ({sec:.1f}s)")
                continue
            body = r.json()
            hits = banned_hits(body)
            ok = body["valid"] == expect_valid and not hits
            failures += not ok
            if body["valid"]:
                times.append(sec)
                summary = " / ".join(f"{o['occasion']}:{o['title']}" for o in body["outfits"])
            else:
                summary = f"reason={body['reason']}"
            extra = f" 금지어 의심={hits}" if hits else ""
            print(f"{'PASS' if ok else 'FAIL'} {p.name}: valid={body['valid']} ({sec:.1f}s) {summary}{extra}")

    if times:
        avg = sum(times) / len(times)
        print(f"{'PASS' if avg <= 15 else 'FAIL'} 평균 응답 시간 {avg:.1f}s (기준 15초, {len(times)}건)")
        failures += avg > 15
    print("결과:", "모두 통과" if failures == 0 else f"실패 {failures}건")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
