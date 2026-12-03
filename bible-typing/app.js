/* app.js — 화면 동작. 타자 계산은 engine.js, 저장은 storage.js, 본문 로딩은 registry.js */
(function () {
  var BT = window.BT, E = BT.engine;
  var $ = function (id) { return document.getElementById(id); };
  var DB = BT.storage.load();         // 저장 상태: { last, profiles:{ 이름키:{ name, position, records[] } } }
  var P = null;                       // 현재 프로필 (이름이 정해지기 전에는 null)
  var run = null;                     // 진행 중인 장
  var composing = false;
  var saveWarned = false;

  function cleanName(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function selectProfile(raw) {      // 이름에 해당하는 프로필로 전환 (없으면 빈 프로필, 첫 기록 때 저장됨)
    var name = cleanName(raw);
    P = name ? (DB.profiles[BT.storage.keyOf(name)] || { name: name, position: null, records: [] }) : null;
    if (P) DB.last = P.name;
  }
  function persist() {
    if (P) DB.profiles[BT.storage.keyOf(P.name)] = P;
    if (!BT.storage.save(DB) && !saveWarned) {
      saveWarned = true;
      showNotice("이 브라우저에서는 기록을 저장할 수 없어요 (사생활 보호 모드 등). 진행은 가능하지만 창을 닫으면 기록이 사라집니다.");
    }
  }
  function showNotice(msg) { var n = $("notice"); n.textContent = msg; n.hidden = !msg; }
  function bookInfo(id) { return BT.BOOKS.filter(function (b) { return b.id === id; })[0]; }
  function trans() { return BT.translations[$("sel-trans").value]; }
  function key() { return trans().id + ":" + $("sel-book").value; }

  // ---------- 선택 UI ----------
  function fillTranslations() {
    var sel = $("sel-trans"); sel.innerHTML = "";
    Object.keys(BT.translations).forEach(function (id) {
      var o = document.createElement("option"); o.value = id; o.textContent = BT.translations[id].name + " (" + BT.translations[id].short + ")"; sel.appendChild(o);
    });
    var k = document.createElement("option"); k.value = ""; k.disabled = true; k.textContent = "개역한글 (준비 중)"; sel.appendChild(k);
  }

  function fillBooks() {
    var t = trans(), sel = $("sel-book"); sel.innerHTML = "";
    BT.BOOKS.forEach(function (b) {
      var ok = t.available.indexOf(b.id) >= 0;
      var o = document.createElement("option");
      o.value = b.id; o.disabled = !ok;
      o.textContent = b.ko + " · " + b.en + (ok ? "" : " (준비 중)");
      sel.appendChild(o);
    });
    var pos = P && P.position, want = pos && pos.tid === t.id ? pos.bookId : null;
    var first = BT.BOOKS.filter(function (b) { return t.available.indexOf(b.id) >= 0; })[0];
    sel.value = want && t.available.indexOf(want) >= 0 ? want : (first ? first.id : "");
    $("credit").textContent = t.credit || "";
    showNotice(t.sample ? "테스트 버전: 지금은 샘플 몇 구절만 연결되어 있습니다. 전체 본문은 준비 중이에요." : "");
  }

  function fillChapters() {
    var cs = $("sel-chap"), btn = $("btn-start");
    cs.innerHTML = ""; cs.disabled = true; btn.disabled = true;
    if (!$("sel-book").value) return;
    $("load-msg").textContent = "본문 불러오는 중…";
    BT.loadBook($("sel-trans").value, $("sel-book").value).then(function (data) {
      var chaps = Object.keys(data).map(Number).sort(function (a, b) { return a - b; });
      chaps.forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = c + "장"; cs.appendChild(o); });
      var p = P && P.position;
      if (p && p.tid === $("sel-trans").value && p.bookId === $("sel-book").value && chaps.indexOf(p.chapter) >= 0) cs.value = p.chapter;
      cs.disabled = false; btn.disabled = chaps.length === 0;
      $("load-msg").textContent = "";
    }).catch(function () { $("load-msg").textContent = "이 책의 본문을 불러오지 못했어요."; });
  }

  // ---------- 타자 진행 ----------
  function start() {
    var nm = cleanName($("inp-name").value);
    if (!nm) { $("load-msg").textContent = "먼저 이름을 입력해 주세요. 이름별로 기록이 따로 저장됩니다."; $("inp-name").focus(); return; }
    if (!P || BT.storage.keyOf(P.name) !== BT.storage.keyOf(nm)) { selectProfile(nm); renderHistory(); }
    $("inp-name").value = P.name;
    $("load-msg").textContent = "";
    var data = BT.bookData[key()], chap = Number($("sel-chap").value);
    var vs = Object.keys(data[chap]).map(Number).sort(function (a, b) { return a - b; })
      .map(function (n) { return { n: n, text: data[chap][n] }; });
    var idx = 0, p = P.position;
    if (p && p.tid === trans().id && p.bookId === $("sel-book").value && p.chapter === chap) {
      for (var i = 0; i < vs.length; i++) if (vs[i].n === p.verseNum) idx = i;
    }
    run = { tid: trans().id, bookId: $("sel-book").value, chap: chap, verses: vs, idx: idx, startIdx: idx,
            keys: 0, errors: 0, correct: 0, activeMs: 0, verseStart: 0, prevVal: "" };
    $("summary").hidden = true; $("stage").hidden = false;
    renderVerse(); $("typed").focus();
  }

  function renderVerse() {
    var v = run.verses[run.idx], b = bookInfo(run.bookId);
    $("ref").textContent = b.en + " " + run.chap + ":" + v.n + "  ·  " + b.ko + " " + run.chap + ":" + v.n;
    $("vcount").textContent = (run.idx + 1) + " / " + run.verses.length + "절";
    $("bar").style.width = Math.round(run.idx / run.verses.length * 100) + "%";
    $("typed").value = ""; run.prevVal = ""; run.verseStart = 0; $("typed-hint").textContent = "";
    paint("");
    updateStats(0);
  }

  function paint(typed) {
    var v = run.verses[run.idx], r = E.compare(v.text, typed), box = $("verse"), chars = Array.from(v.text);
    box.innerHTML = "";
    var curSet = false;
    chars.forEach(function (c, i) {
      var s = document.createElement("span"); s.textContent = c; s.className = r.states[i];
      if (!curSet && r.states[i] === "todo") { s.className += " cur"; curSet = true; }
      box.appendChild(s);
    });
    var hint = "";
    if (r.extra > 0) hint = "글자가 너무 많아요. 지워서 맞춰 주세요.";
    else if (!r.complete && Array.from(typed).length === chars.length) hint = "틀린 글자가 있어요. 빨간 글자를 고쳐 주세요.";
    $("typed-hint").textContent = hint;
    return r;
  }

  function handleValue() {
    var v = run.verses[run.idx], val = $("typed").value;
    if (!run.verseStart && val.length) run.verseStart = performance.now();
    var d = E.keystrokeDelta(v.text, run.prevVal, val);
    run.keys += d.total; run.errors += d.errors; run.prevVal = val;
    var r = paint(val);
    updateStats(r.states.filter(function (s) { return s === "ok"; }).length);
    if (r.complete) verseDone(Array.from(v.text).length);
  }

  function updateStats(okChars) {
    var ms = run.activeMs + (run.verseStart ? performance.now() - run.verseStart : 0);
    $("st-wpm").textContent = run.verseStart || run.correct ? E.wpm(run.correct + okChars, ms) : 0;
    $("st-acc").textContent = E.accuracy(run.keys, run.errors);
    $("st-err").textContent = run.errors;
  }

  function verseDone(len) {
    run.activeMs += performance.now() - run.verseStart; run.verseStart = 0;
    run.correct += len;
    var v = run.verses[run.idx];
    if (run.idx + 1 < run.verses.length) {
      run.idx++;
      P.position = { tid: run.tid, bookId: run.bookId, chapter: run.chap, verseNum: run.verses[run.idx].n };
      persist();
      var box = $("verse"); box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash");
      renderVerse();
    } else {
      chapterDone();
    }
  }

  function chapterDone() {
    var w = E.wpm(run.correct, run.activeMs), a = E.accuracy(run.keys, run.errors), b = bookInfo(run.bookId);
    var typedVerses = run.verses.length - run.startIdx;   // 이어하기로 시작했다면 이번에 실제로 친 절 수
    P.records.push({ at: Date.now(), name: P.name, tid: run.tid, bookId: run.bookId, chapter: run.chap,
                     verses: typedVerses, chars: run.correct, ms: Math.round(run.activeMs), wpm: w, acc: a });
    P.position = null; persist();
    $("bar").style.width = "100%";
    $("sum-title").textContent = b.ko + " " + run.chap + "장";
    $("sum-body").textContent = typedVerses + "절 · " + w + " WPM · 정확도 " + a + "% · 오타 " + run.errors + "개";
    $("stage").hidden = true; $("summary").hidden = false;
    renderHistory();
  }

  function renderHistory() {
    var list = $("hist-list"); list.innerHTML = "";
    $("hist-title").textContent = P ? P.name + "님의 기록" : "내 기록";
    if (!P) { $("hist-total").textContent = "이름을 입력하면 그 이름의 기록이 보여요. 기록은 이름별로 따로 저장됩니다."; return; }
    var rs = P.records;
    if (!rs.length) { $("hist-total").textContent = "아직 완료한 장이 없어요."; return; }
    var aw = Math.round(rs.reduce(function (s, r) { return s + r.wpm; }, 0) / rs.length);
    var aa = Math.round(rs.reduce(function (s, r) { return s + r.acc; }, 0) / rs.length * 10) / 10;
    $("hist-total").textContent = "완료한 장 " + rs.length + "개 · 평균 " + aw + " WPM · 평균 정확도 " + aa + "%";
    rs.slice(-8).reverse().forEach(function (r) {
      var li = document.createElement("li"), b = bookInfo(r.bookId);
      var l = document.createElement("span"), rt = document.createElement("span");
      l.textContent = b.ko + " " + r.chapter + "장 (" + r.verses + "절)";
      rt.textContent = r.wpm + " WPM · " + r.acc + "% · " + new Date(r.at).toLocaleDateString("ko-KR");
      li.appendChild(l); li.appendChild(rt); list.appendChild(li);
    });
  }

  // ---------- 이벤트 ----------
  $("sel-trans").addEventListener("change", function () { fillBooks(); fillChapters(); });
  $("sel-book").addEventListener("change", fillChapters);
  $("btn-start").addEventListener("click", start);
  $("btn-again").addEventListener("click", start);
  $("btn-next-chap").addEventListener("click", function () {
    var cs = $("sel-chap");
    if (cs.selectedIndex < cs.options.length - 1) { cs.selectedIndex++; start(); }
    else { $("summary").hidden = true; $("load-msg").textContent = "이 책에서 준비된 마지막 장입니다. 다른 책을 골라 보세요."; }
  });
  $("inp-name").addEventListener("change", function () {
    var before = P ? BT.storage.keyOf(P.name) : "";
    this.value = cleanName(this.value);
    if (P && BT.storage.keyOf(this.value) === before) { this.value = P.name; return; }   // 같은 프로필: 표기만 맞춘다
    run = null; $("stage").hidden = true; $("summary").hidden = true; $("load-msg").textContent = "";
    selectProfile(this.value);
    if (P) this.value = P.name;      // 이미 있는 이름이면 저장된 표기로 맞춘다 (공백/대소문자만 다른 경우)
    fillBooks(); fillChapters(); renderHistory();
  });

  var typed = $("typed");
  typed.addEventListener("input", function () { if (!composing && run) handleValue(); });
  typed.addEventListener("compositionstart", function () { composing = true; });
  typed.addEventListener("compositionend", function () { composing = false; if (run) handleValue(); });
  typed.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });
  ["paste", "drop"].forEach(function (ev) {
    typed.addEventListener(ev, function (e) { e.preventDefault(); $("typed-hint").textContent = "붙여넣기는 막혀 있어요. 직접 쳐 보세요."; });
  });

  // ---------- 시작 ----------
  fillTranslations();
  selectProfile(DB.last);
  $("inp-name").value = P ? P.name : "";
  if (P && P.position && BT.translations[P.position.tid]) $("sel-trans").value = P.position.tid;
  fillBooks(); fillChapters();
  renderHistory();
})();
