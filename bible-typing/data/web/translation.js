/* World English Bible (engwebp, 외경 제외). 퍼블릭 도메인 — "World English Bible"은 eBible.org의 상표이므로 본문을 고치지 않는다.
   본문 파일은 tools/build_web_data.py 로 생성한다. */
(function (root) {
  var BT = root.BT;
  BT.registerTranslation({
    id: "WEB", dir: "web", lang: "en", name: "World English Bible", short: "WEB", label: "영문 · WEB",
    sample: false,
    available: BT.BOOKS.map(function (b) { return b.id; }),
    credit: "World English Bible (WEB) — Public Domain. 출처: eBible.org"
  });
})(typeof window !== "undefined" ? window : globalThis);
