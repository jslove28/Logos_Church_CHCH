/* engine.js — 타자 비교/통계 순수 로직 (DOM 의존 없음, node로 테스트 가능) */
(function (root) {
  var BT = (root.BT = root.BT || {});

  // 키보드로 바로 칠 수 없는 인쇄용 문자를 일반 문자로 맞춰 비교한다. (1:1 치환이라 길이가 변하지 않음)
  var MAP = {
    "‘": "'", "’": "'", "‛": "'",
    "“": '"', "”": '"',
    "–": "-", "—": "-", "‑": "-",
    " ": " "
  };
  function normalizeChar(ch) { return MAP[ch] !== undefined ? MAP[ch] : ch; }

  // target 각 글자의 상태와 완료 여부
  function compare(target, typed) {
    var t = Array.from(target), u = Array.from(typed);
    var states = t.map(function (c, i) {
      if (i >= u.length) return "todo";
      return normalizeChar(c) === normalizeChar(u[i]) ? "ok" : "bad";
    });
    var extra = Math.max(0, u.length - t.length);
    var complete = extra === 0 && u.length === t.length && states.every(function (s) { return s === "ok"; });
    return { states: states, extra: extra, complete: complete };
  }

  // prev -> next 로 글자가 뒤에 추가된 경우에만 새 키 입력으로 센다 (삭제/붙여넣기 등은 0)
  function keystrokeDelta(target, prev, next) {
    var t = Array.from(target), p = Array.from(prev), n = Array.from(next);
    if (n.length <= p.length) return { total: 0, errors: 0 };
    for (var i = 0; i < p.length; i++) if (p[i] !== n[i]) return { total: 0, errors: 0 };
    var total = 0, errors = 0;
    for (var j = p.length; j < n.length; j++) {
      total++;
      if (j >= t.length || normalizeChar(t[j]) !== normalizeChar(n[j])) errors++;
    }
    return { total: total, errors: errors };
  }

  // 표준 WPM: 5글자 = 1단어. 1초 미만은 1초로 계산해 수치 폭주를 막는다.
  function wpm(correctChars, ms) {
    return Math.round((correctChars / 5) / (Math.max(ms, 1000) / 60000));
  }
  function accuracy(total, errors) {
    return total === 0 ? 100 : Math.round((1 - errors / total) * 1000) / 10;
  }

  BT.engine = { normalizeChar: normalizeChar, compare: compare, keystrokeDelta: keystrokeDelta, wpm: wpm, accuracy: accuracy };
})(typeof window !== "undefined" ? window : globalThis);
