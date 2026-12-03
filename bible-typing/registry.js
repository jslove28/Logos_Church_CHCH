/* registry.js — 번역본/본문 등록과 로딩. 본문은 data/<번역본>/<책ID>.js 가 BT.registerBook()을 호출하는 방식이라
   fetch가 필요 없고 file:// 로 열어도 동작한다. */
(function (root) {
  var BT = (root.BT = root.BT || {});
  BT.translations = {};
  BT.bookData = {};

  BT.registerTranslation = function (t) { BT.translations[t.id] = t; };
  BT.registerBook = function (tid, bookId, chapters) { BT.bookData[tid + ":" + bookId] = chapters; };

  BT.loadBook = function (tid, bookId) {
    var key = tid + ":" + bookId, t = BT.translations[tid];
    return new Promise(function (resolve, reject) {
      if (BT.bookData[key]) return resolve(BT.bookData[key]);
      var s = document.createElement("script");
      s.src = "data/" + t.dir + "/" + bookId + ".js";
      s.onload = function () { BT.bookData[key] ? resolve(BT.bookData[key]) : reject(new Error("empty")); };
      s.onerror = function () { reject(new Error("not found")); };
      document.head.appendChild(s);
    });
  };
})(typeof window !== "undefined" ? window : globalThis);
