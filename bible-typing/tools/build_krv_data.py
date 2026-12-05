#!/usr/bin/env python3
"""개역한글(1961) -> data/krv/<책ID>.js 변환.
사용법:  python3 -I tools/build_krv_data.py   (bible-typing 폴더에서 실행)

입력 (krv_src/, git 제외): crizin/bible-db 의 krv_holybible.jsonl, krv_bskorea.jsonl
- 기준 본문: holybible.or.kr 사본. 장·절 번호가 현행 한국어 성경(개역개정)·이 앱의 책 목록(1189장)과 같은 체계다.
  (bskorea 사본은 히브리어 장·절 번호를 쓰는 곳이 있어 번호 체계가 다르다.)
- 두 사본의 본문이 다른 구절은 대한성서공회 공식 사이트(개역한글, version=HAN)로 하나씩 확인해 아래 표로 정했다.
- 본문이 '(없음)' 또는 '(N절에 포함되어 있음)'인 자리는 성경 본문이 아니므로 제외한다.
- 본문은 그 외에는 한 글자도 바꾸지 않는다 (대한성서공회: 본문 동일성 유지).
"""
import json, re, sys, unicodedata
from pathlib import Path

SRC = Path("krv_src"); OUT = Path("data/krv")

# 두 사본이 다를 때 공식 사이트 확인 결과에 따라 bskorea 본문을 쓰는 구절 (그 외 차이는 holybible 본문 유지)
USE_BSKOREA = {
    # 공식 사이트로 확인한 글자 차이
    ("GEN",27,41),("NUM",18,11),("DEU",9,12),("1CH",14,11),("1CH",15,17),("JOB",29,18),("ISA",48,13),("MIC",4,13),
    ("MAT",16,5),("LUK",4,40),("ROM",11,30),("PHP",2,7),
    # 구두점 차이: 공식 사이트에서 마침표·쉼표 없음 확인
    ("2KI",24,20),("PSA",72,19),("1CH",9,24),
    # 구두점 차이: 줄임표·줄표 (홀로 다른 부호라 bskorea 사본 기준, 확인 전)
    ("DEU",32,29),("1KI",18,27),("JOB",29,2),("JOB",29,4),("1CO",9,15),("EPH",3,1),
}
# 아래 두 구절은 bskorea 사본에 오타가 있어 holybible 본문이 공식 사이트와 같았다: 1KI 19:16(아벨므흘라), ACT 19:27(경홀이)
SKIP = re.compile(r"^\((없음|\d+절에 포함되어 있음)\)$")

def load(p): return [json.loads(l) for l in (SRC / p).read_text(encoding="utf-8").splitlines() if l.strip()]
def js_safe(s): return s.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
def main():
    ids = set(re.findall(r'\["([0-9A-Z]{3})","', Path("data/books.js").read_text(encoding="utf-8")))
    H = load("krv_holybible.jsonl"); B = {(r["code"], r["chapter"], r["verse"]): r["text"] for r in load("krv_bskorea.jsonl")}
    books, skipped, swapped, total = {}, [], 0, 0
    for r in H:
        b, c, v, t = r["code"], r["chapter"], r["verse"], r["text"]
        if b not in ids: sys.exit("모르는 책 코드: " + b)
        if SKIP.match(t.strip()) or not t.strip(): skipped.append(f"{b} {c}:{v}"); continue
        if (b, c, v) in USE_BSKOREA:
            if (b, c, v) not in B: sys.exit(f"bskorea에 없음: {b} {c}:{v}")
            t = B[(b, c, v)]; swapped += 1
        t = unicodedata.normalize("NFC", t)
        if t != t.strip() or "  " in t: sys.exit(f"공백 이상: {b} {c}:{v}")
        books.setdefault(b, {}).setdefault(str(c), {})[str(v)] = t; total += 1
    if swapped != len(USE_BSKOREA): sys.exit(f"교체 수 불일치 {swapped}/{len(USE_BSKOREA)}")
    OUT.mkdir(parents=True, exist_ok=True)
    for b, data in books.items():
        body = js_safe(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        (OUT / f"{b}.js").write_text(f'/* 개역한글(1961) — 자동 생성(tools/build_krv_data.py), 직접 수정 금지 */\nBT.registerBook("KRV", "{b}", {body});\n', encoding="utf-8")
    print(f"책 {len(books)}권 · 절 {total}개 생성 · 제외 {len(skipped)}개: {', '.join(skipped)} · bskorea 본문 사용 {swapped}개")

if __name__ == "__main__":
    main()
