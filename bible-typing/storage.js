/* storage.js — 저장소 어댑터. 지금은 브라우저(localStorage), 기록은 '이름별 프로필'로 따로 저장한다.
   나중에 구글시트 저장소로 바꿀 때 load()/save()/keyOf() 모양만 같게 교체하면 된다.
   구조 v2: { v:2, last:"마지막 사용 이름", profiles:{ <이름키>:{ name, position, records[] } } } */
(function (root) {
  var BT = (root.BT = root.BT || {});
  var KEY = "logos_bt_v1";

  function empty() { return { v: 2, last: "", profiles: {} }; }

  // 같은 사람이 공백/대소문자만 다르게 쳐도 같은 프로필이 되도록 키를 맞춘다.
  function keyOf(name) {
    return String(name || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  }

  // v1(이름 구분 없이 하나의 기록)을 잃지 않고 프로필 하나로 옮긴다.
  function migrate(o) {
    if (o && o.v === 2 && o.profiles && typeof o.profiles === "object") return Object.assign(empty(), o);
    var db = empty();
    if (o && Array.isArray(o.records) && o.records.length) {
      var nm = String(o.name || "").trim() || "(이전 기록)";
      db.profiles[keyOf(nm)] = { name: nm, position: o.position || null, records: o.records };
      db.last = nm;
    }
    return db;
  }

  BT.storage = {
    keyOf: keyOf,
    load: function () {
      try {
        var raw = root.localStorage.getItem(KEY);
        return raw ? migrate(JSON.parse(raw)) : empty();
      } catch (e) { return empty(); }
    },
    save: function (db) {
      try { root.localStorage.setItem(KEY, JSON.stringify(db)); return true; }
      catch (e) { return false; }   // 저장 불가(사생활 보호 모드 등)여도 앱은 계속 동작
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
