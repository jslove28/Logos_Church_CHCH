/* 성경전서 개역한글판(1961). 대한성서공회 공식 안내에 따르면 저작재산권 보호기간이 2011년 12월 31일에 소멸했다.
   본문 파일은 tools/build_krv_data.py 로 생성한다. 본문을 임의로 고치지 않는다(동일성 유지). */
(function (root) {
  var BT = root.BT;
  BT.registerTranslation({
    id: "KRV", dir: "krv", lang: "ko", name: "개역한글", short: "KRV", label: "한글 · 개역한글",
    sample: false,
    available: BT.BOOKS.map(function (b) { return b.id; }),
    credit: "성경전서 개역한글판 (대한성서공회, 1961) — 저작재산권 보호기간 만료.",
    licenseUrl: "data/krv/license/about.html", licenseLabel: "개역한글 본문 안내"
  });
})(typeof window !== "undefined" ? window : globalThis);
