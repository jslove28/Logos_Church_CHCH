#!/usr/bin/env python3
"""eBible.org WEB(engwebp_vpl.txt) -> data/web/<책ID>.js 변환.
사용법:  python3 -I tools/build_web_data.py   (bible-typing 폴더에서 실행)
- 본문은 한 글자도 바꾸지 않는다 (WEB 이용 조건: 본문을 고치면 'World English Bible'이라 부를 수 없음).
- 본문이 빈 절은 타자 대상에서 제외하고 목록으로 출력한다.
- 출력: data/web/<ID>.js  ->  BT.registerBook("WEB", "<ID>", {"장":{"절":"본문"}})
"""
import json, re, sys
from pathlib import Path

SRC = Path("engwebp_vpl/engwebp_vpl.txt")
OUT = Path("data/web")
# eBible 코드 -> 이 프로젝트의 책 ID (data/books.js)
MAP = {"1JO":"1JN","2JO":"2JN","3JO":"3JN","EZE":"EZK","JAM":"JAS","JOE":"JOL","JOH":"JHN","MAR":"MRK","NAH":"NAM","PHI":"PHP","SOL":"SNG"}
RX = re.compile(r'^([0-9A-Z]{3}) (\d+):(\d+) (.*)$')

def js_safe(s):
    # <script> 안에서 안전하도록 '</' 와 줄구분 문자만 이스케이프 (JSON 값은 그대로)
    return s.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

def main():
    books, skipped, total = {}, [], 0
    for line in SRC.read_text(encoding="utf-8").split("\n"):
        if not line: continue
        m = RX.match(line)
        if not m: sys.exit("형식 오류: " + line[:80])
        b, c, v, t = MAP.get(m[1], m[1]), m[2], m[3], m[4]
        if not t.strip():
            skipped.append(f"{b} {c}:{v}"); continue
        books.setdefault(b, {}).setdefault(c, {})[v] = t; total += 1
    OUT.mkdir(parents=True, exist_ok=True)
    for b, data in books.items():
        body = js_safe(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        (OUT / f"{b}.js").write_text(f'/* WEB — eBible.org engwebp. 자동 생성(tools/build_web_data.py), 직접 수정 금지 */\nBT.registerBook("WEB", "{b}", {body});\n', encoding="utf-8")
    print(f"책 {len(books)}권 · 절 {total}개 생성 · 빈 절 제외 {len(skipped)}개: {', '.join(skipped)}")

if __name__ == "__main__":
    main()
