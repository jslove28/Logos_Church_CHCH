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

  // ---------- 클라우드 동기화 (apiUrl이 비어 있으면 통째로 꺼져 있음) ----------
  var cloudOn = BT.cloud.enabled(), syncTimer = null, syncing = false, needPos = false;
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function setStatus(t) { var e = $("sync-status"); if (e) e.textContent = t || ""; }
  function ensureIds(p) { p.records.forEach(function (r) { if (!r.id) r.id = newId(); }); }
  function mergeRecords(p, remote) {
    var have = {}; p.records.forEach(function (r) { have[r.id] = 1; });
    (remote || []).forEach(function (r) { if (!have[r.id]) { r.name = p.name; r.s = 1; p.records.push(r); } });
    p.records.sort(function (a, b) { return a.at - b.at; });
  }

  // ---------- 절별 진행 ----------
  // P.progress["번역본:책ID:장"] = { tid, bookId, bookKo, chapter, all:"전체 절", done:"읽은 절", at, d:1 }  (d=서버에 아직 안 올린 변경)
  // 절 목록은 "1~5,8"처럼 연속 구간을 ~로 줄여 저장한다.
  function packV(a) {
    a = a.slice().sort(function (x, y) { return x - y; });
    var out = [], i = 0;
    while (i < a.length) { var j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? a[i] + "~" + a[j] : String(a[i])); i = j + 1; }
    return out.join(",");
  }
  function unpackV(s) {
    var r = [];
    String(s || "").replace(/^v/, "").split(",").forEach(function (t) {
      var m = t.trim().match(/^(\d+)(?:~(\d+))?$/); if (!m) return;
      var a = +m[1], b = m[2] ? +m[2] : a; if (b < a || b - a > 400) return;
      for (var i = a; i <= b; i++) r.push(i);
    });
    return r;
  }
  function ck(tid, bookId, chap) { return tid + ":" + bookId + ":" + chap; }
  function progOf(tid, bookId, chap) { return (P && P.progress && P.progress[ck(tid, bookId, chap)]) || null; }
  function setOf(s) { var o = {}; unpackV(s).forEach(function (n) { o[n] = 1; }); return o; }
  function isFullEntry(e) { var all = unpackV(e.all), d = setOf(e.done); return all.length > 0 && all.every(function (n) { return d[n]; }); }
  function transLabel(tid) { var t = BT.translations[tid]; return t ? (t.label || t.name) : String(tid); }
  function addDone(tid, bookId, chap, n, nums) {      // n절을 읽은 것으로 표시하고 그 장의 진행 항목을 돌려준다
    if (!P.progress) P.progress = {};
    var k = ck(tid, bookId, chap), e = P.progress[k], all = packV(nums);
    if (!e) e = P.progress[k] = { tid: tid, bookId: bookId, bookKo: (bookInfo(bookId) || {}).ko, chapter: chap, all: all, done: "", at: 0, d: 1 };
    if (e.all !== all) { e.all = all; e.d = 1; }
    var d = unpackV(e.done);
    if (d.indexOf(n) < 0) { d.push(n); e.done = packV(d); e.d = 1; }
    e.at = Date.now();
    return e;
  }
  function chapProg(tid, bookId, chap, nums) {      // 예전 기록(완독 기록만 있고 절별 진행이 없는 장)은 전체 읽음으로 채워 준다
    var e = progOf(tid, bookId, chap);
    if (e || !P) return e;
    var last = 0, any = false;
    P.records.forEach(function (r) { if (r.tid === tid && r.bookId === bookId && r.chapter === chap) { any = true; if (r.at > last) last = r.at; } });
    if (!any) return null;
    if (!P.progress) P.progress = {};
    e = P.progress[ck(tid, bookId, chap)] = { tid: tid, bookId: bookId, bookKo: (bookInfo(bookId) || {}).ko, chapter: chap, all: packV(nums), done: packV(nums), at: last, d: 1 };
    persist();
    return e;
  }
  function dirtyProg(p) { return Object.keys(p.progress || {}).map(function (k) { return p.progress[k]; }).filter(function (e) { return e.d; }); }
  function mergeProgress(p, remote) {      // 서버 것과 합친다(절은 늘어나기만 함). 서버에 없는 것은 다시 올리도록 표시
    if (!Array.isArray(remote)) return;
    if (!p.progress) p.progress = {};
    var seen = {};
    remote.forEach(function (r) {
      var k = ck(r.tid, r.bookId, r.chapter); seen[k] = 1;
      var e = p.progress[k];
      if (!e) { p.progress[k] = { tid: r.tid, bookId: r.bookId, bookKo: r.bookKo, chapter: Number(r.chapter), all: r.all || r.v, done: r.v, at: r.at || 0 }; return; }
      var rd = unpackV(r.v), rset = setOf(r.v), have = setOf(e.done), d = unpackV(e.done), added = false;
      rd.forEach(function (n) { if (!have[n]) { d.push(n); added = true; } });
      var extra = d.some(function (n) { return !rset[n]; });
      if (added) e.done = packV(d);
      var as = setOf(e.all), a = unpackV(e.all), aAdd = false;
      unpackV(r.all).forEach(function (n) { if (!as[n]) { a.push(n); aAdd = true; } });
      if (aAdd) e.all = packV(a);
      if ((r.at || 0) > (e.at || 0)) e.at = r.at;
      if (extra) e.d = 1;
    });
    Object.keys(p.progress).forEach(function (k) { if (!seen[k]) p.progress[k].d = 1; });
  }

  function errText(r) {
    var m = { bad_login: "이름 또는 비밀번호가 맞지 않아요. 처음이면 '처음이에요'를 체크해 주세요.", name_taken: "이미 쓰는 이름이에요. 본인이면 체크를 풀고 비밀번호로 들어가세요.",
      bad_pin: "비밀번호는 숫자 4~8자리로 해 주세요.", bad_name: "이름에 쓸 수 없는 문자가 있어요 (맨 앞에 = + - @ 불가).",
      locked: "비밀번호를 여러 번 틀려서 잠겼어요. " + (r.minutes || 10) + "분 뒤에 다시 시도해 주세요." };
    return m[r.error] || "서버 오류가 났어요. 잠시 뒤 다시 시도해 주세요.";
  }
  function login(nm, pin, isNew) {          // 성공하면 true
    setStatus("서버에 연결하는 중…");
    return BT.cloud.call({ action: isNew ? "register" : "login", name: nm, pin: pin }).then(function (r) {
      if (!r.ok) { setStatus(""); $("login-msg").textContent = errText(r); return false; }
      selectProfile(r.name);
      ensureIds(P); mergeRecords(P, r.records); mergeProgress(P, r.progress);
      P.token = r.token; P.loginAt = Date.now();
      if (!P.position && r.position && r.position.tid) P.position = { tid: r.position.tid, bookId: r.position.bookId, chapter: r.position.chapter, verseNum: r.position.verseNum };
      persist(); $("inp-name").value = P.name; $("inp-pin").value = ""; $("chk-new").checked = false; $("login-msg").textContent = "";
      fillBooks(); fillChapters(true); renderHistory(); renderAccount(); setStatus("서버와 연결됨");
      queueSync(0, false);                   // 로그인 전에 쌓인 로컬 기록도 올린다
      return true;
    }).catch(function () { setStatus(""); $("login-msg").textContent = "서버에 연결하지 못했어요. 인터넷을 확인해 주세요."; return false; });
  }
  function queueSync(delay, withPos) {
    if (!cloudOn || !P || !P.token) return;
    if (withPos) needPos = true;
    clearTimeout(syncTimer); syncTimer = setTimeout(doSync, delay);
  }
  function doSync() {
    if (!cloudOn || !P || !P.token || syncing) return;
    var prof = P, pend = prof.records.filter(function (r) { return !r.s; }), pos = prof.position, sendPos = needPos;
    var pg = dirtyProg(prof), sent = pg.map(function (e) { return [e, e.done, e.all]; });
    ensureIds(prof);
    var body = { action: "sync", name: prof.name, token: prof.token, records: pend.map(function (r) {
      return { id: r.id, at: r.at, tid: r.tid, bookId: r.bookId, bookKo: r.bookKo || (bookInfo(r.bookId) || {}).ko, chapter: r.chapter, verses: r.verses, chars: r.chars, ms: r.ms, wpm: r.wpm, acc: r.acc }; }) };
    if (pg.length) body.progress = pg.map(function (e) { return { tid: e.tid, bookId: e.bookId, bookKo: e.bookKo, chapter: e.chapter, v: e.done, all: e.all }; });
    if (sendPos && pos) { var b = bookInfo(pos.bookId); body.position = { tid: pos.tid, bookId: pos.bookId, bookKo: b && b.ko, chapter: pos.chapter, verseNum: pos.verseNum }; }
    else if (sendPos && !pos) body.clearPosition = true;
    if (!pend.length && !sendPos && !pg.length) return;
    syncing = true; needPos = false;
    BT.cloud.call(body).then(function (r) {
      syncing = false;
      if (!r.ok) {
        if (r.error === "auth") { prof.token = ""; persist(); setStatus(""); if (prof === P) { $("login-msg").textContent = "로그인이 만료됐어요. 이름과 비밀번호를 다시 입력해 주세요."; renderAccount(); } }
        else { needPos = needPos || sendPos; setStatus("동기화 실패 — 나중에 다시 시도해요"); }
        return;
      }
      pend.forEach(function (x) { x.s = 1; });
      if (Array.isArray(r.progress)) {        // 서버가 절별 진행을 지원할 때만 '올림'으로 처리
        sent.forEach(function (x) { if (x[0].done === x[1] && x[0].all === x[2]) delete x[0].d; });
        mergeProgress(prof, r.progress);
      }
      mergeRecords(prof, r.records); persist();
      if (prof === P) renderHistory();
      setStatus("서버에 저장됨 " + new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }));
    }).catch(function () { syncing = false; needPos = needPos || sendPos; setStatus("오프라인 — 기록은 이 기기에 안전하게 있고, 연결되면 올라가요"); });
  }
  window.addEventListener("online", function () { queueSync(500, true); });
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
  }

  function fillBooks() {
    var t = trans(), sel = $("sel-book"), cur = sel.value; sel.innerHTML = "";
    BT.BOOKS.forEach(function (b) {
      var ok = t.available.indexOf(b.id) >= 0;
      var o = document.createElement("option");
      o.value = b.id; o.disabled = !ok;
      o.textContent = b.ko + " · " + b.en + (ok ? "" : " (준비 중)");
      sel.appendChild(o);
    });
    var pos = P && P.position, want = pos && pos.tid === t.id ? pos.bookId : null;
    var first = BT.BOOKS.filter(function (b) { return t.available.indexOf(b.id) >= 0; })[0];
    // 읽던 곳이 있으면 거기로, 없으면 지금 고른 책을 그대로 둔다(로그인 때문에 선택이 풀리지 않게)
    sel.value = want && t.available.indexOf(want) >= 0 ? want : (cur && t.available.indexOf(cur) >= 0 ? cur : (first ? first.id : ""));
    $("credit").textContent = t.credit || "";
    var lic = $("lic"); if (lic) { lic.hidden = !t.licenseUrl; if (t.licenseUrl) { lic.href = t.licenseUrl; lic.textContent = t.licenseLabel || "라이선스 안내"; } }
    showNotice(t.sample ? "테스트 버전: 지금은 샘플 몇 구절만 연결되어 있습니다. 전체 본문은 준비 중이에요." : "");
  }

  function fillChapters(keep) {      // keep=true: 읽던 곳이 없으면 지금 고른 장을 그대로 둔다
    var cs = $("sel-chap"), btn = $("btn-start"), curChap = keep ? Number(cs.value) : 0;
    cs.innerHTML = ""; cs.disabled = true; btn.disabled = true;
    if (!$("sel-book").value) return;
    $("load-msg").textContent = "본문 불러오는 중…";
    BT.loadBook($("sel-trans").value, $("sel-book").value).then(function (data) {
      var chaps = Object.keys(data).map(Number).sort(function (a, b) { return a - b; });
      chaps.forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = c + "장"; cs.appendChild(o); });
      var p = P && P.position;
      if (p && p.tid === $("sel-trans").value && p.bookId === $("sel-book").value && chaps.indexOf(p.chapter) >= 0) cs.value = p.chapter;
      else if (curChap && chaps.indexOf(curChap) >= 0) cs.value = curChap;
      cs.disabled = false; btn.disabled = chaps.length === 0;
      fillVerses();
      $("load-msg").textContent = "";
    }).catch(function () { $("load-msg").textContent = "이 책의 본문을 불러오지 못했어요."; });
  }

  function fillVerses() {      // '시작할 절' 목록: 이미 읽은 절은 ✓, 기본값은 마지막으로 읽던 곳 또는 아직 안 읽은 첫 절
    var vs = $("sel-verse"); vs.innerHTML = ""; vs.disabled = true;
    var data = BT.bookData[key()], chap = Number($("sel-chap").value);
    if (!data || !data[chap]) return;
    var tid = trans().id, book = $("sel-book").value;
    var nums = Object.keys(data[chap]).map(Number).sort(function (a, b) { return a - b; });
    var e = chapProg(tid, book, chap, nums), d = e ? setOf(e.done) : {};
    nums.forEach(function (n) { var o = document.createElement("option"); o.value = n; o.textContent = n + "절" + (d[n] ? " ✓" : ""); vs.appendChild(o); });
    var p = P && P.position, want = nums[0];
    if (p && p.tid === tid && p.bookId === book && p.chapter === chap && nums.indexOf(p.verseNum) >= 0) want = p.verseNum;
    else for (var i = 0; i < nums.length; i++) if (!d[nums[i]]) { want = nums[i]; break; }
    vs.value = want; vs.disabled = false;
  }

  // ---------- 타자 진행 ----------
  function start() {
    var nm = cleanName($("inp-name").value), lm = $("login-msg");
    if (!nm) { lm.textContent = "먼저 이름을 입력해 주세요. 이름별로 기록이 따로 저장됩니다."; $("inp-name").focus(); return; }
    if (cloudOn && !(P && P.token && BT.storage.keyOf(P.name) === BT.storage.keyOf(nm))) {
      var pin = $("inp-pin").value.trim();
      if (!pin) { lm.textContent = "먼저 로그인해 주세요. 이름과 비밀번호(숫자 4~8자리)를 입력해 주세요."; $("inp-pin").focus(); return; }
      login(nm, pin, $("chk-new").checked).then(function (ok) { if (ok) start(); });
      return;
    }
    if (!P || BT.storage.keyOf(P.name) !== BT.storage.keyOf(nm)) { selectProfile(nm); renderHistory(); }
    $("inp-name").value = P.name;
    $("load-msg").textContent = ""; lm.textContent = "";
    var data = BT.bookData[key()], chap = Number($("sel-chap").value), vsel = Number($("sel-verse").value);
    var vs = Object.keys(data[chap]).map(Number).sort(function (a, b) { return a - b; })
      .map(function (n) { return { n: n, text: data[chap][n] }; });
    var nums = vs.map(function (v) { return v.n; }), idx = 0;
    for (var i = 0; i < vs.length; i++) if (vs[i].n === vsel) idx = i;
    var e0 = chapProg(trans().id, $("sel-book").value, chap, nums);
    run = { tid: trans().id, bookId: $("sel-book").value, chap: chap, verses: vs, nums: nums, idx: idx, startIdx: idx,
            fullBefore: !!(e0 && isFullEntry(e0)), recorded: false,
            keys: 0, errors: 0, correct: 0, activeMs: 0, verseStart: 0, prevVal: "" };
    $("summary").hidden = true; $("stage").hidden = false;
    buildPanel(); renderVerse(); $("typed").focus();
  }

  // 타자 창 옆 '절별 체크박스'
  function buildPanel() {
    var ul = $("vlist"); ul.innerHTML = "";
    var e = progOf(run.tid, run.bookId, run.chap), d = e ? setOf(e.done) : {};
    run.verses.forEach(function (v) {
      var li = document.createElement("li"), cb = document.createElement("input"), nb = document.createElement("span");
      cb.type = "checkbox"; cb.disabled = true; cb.tabIndex = -1; cb.checked = !!d[v.n]; cb.setAttribute("aria-label", v.n + "절");
      nb.textContent = v.n; li.id = "vp-" + v.n; li.className = d[v.n] ? "done" : "";
      li.appendChild(cb); li.appendChild(nb); ul.appendChild(li);
    });
  }
  function markPanel() {
    var ul = $("vlist"), e = progOf(run.tid, run.bookId, run.chap), d = e ? setOf(e.done) : {}, cur = run.verses[run.idx].n, cnt = 0;
    Array.prototype.forEach.call(ul.children, function (li) {
      var n = +li.id.slice(3), dn = !!d[n];
      if (dn) cnt++;
      li.classList.toggle("done", dn); li.firstChild.checked = dn; li.classList.toggle("cur", n === cur);
    });
    $("vpanel-title").textContent = "절 진행 " + cnt + "/" + run.verses.length;
    var c = ul.querySelector(".cur");
    if (c && (c.offsetTop < ul.scrollTop || c.offsetTop + c.offsetHeight > ul.scrollTop + ul.clientHeight)) ul.scrollTop = Math.max(0, c.offsetTop - ul.clientHeight / 2);
  }

  function renderVerse() {
    var v = run.verses[run.idx], b = bookInfo(run.bookId);
    $("ref").textContent = b.en + " " + run.chap + ":" + v.n + "  ·  " + b.ko + " " + run.chap + ":" + v.n;
    $("vcount").textContent = (run.idx + 1) + " / " + run.verses.length + "절";
    $("bar").style.width = Math.round(run.idx / run.verses.length * 100) + "%";
    $("typed").value = ""; run.prevVal = ""; run.verseStart = 0; $("typed-hint").textContent = "";
    markPanel();
    paint("");
    updateStats(0);
  }

  function paint(typed, comp) {
    var v = run.verses[run.idx], r = E.compare(v.text, typed, comp), box = $("verse"), chars = Array.from(v.text);
    box.innerHTML = "";
    var curSet = false;
    chars.forEach(function (c, i) {
      var s = document.createElement("span"); s.textContent = c; s.className = r.states[i];
      if (!curSet && r.states[i] === "todo") { s.className += " cur"; curSet = true; }
      box.appendChild(s);
    });
    var hint = "";
    if (r.extra > 0) hint = "글자가 너무 많아요. 지워서 맞춰 주세요.";
    else if (r.awaitingCommit) hint = "마지막 글자는 스페이스바를 눌러 확정해 주세요.";
    else if (!r.complete && Array.from(typed).length === chars.length) hint = "틀린 글자가 있어요. 빨간 글자를 고쳐 주세요.";
    $("typed-hint").textContent = hint;
    return r;
  }

  // comp=true: 한글 등 조합 입력 중. 마지막 글자는 아직 확정 전이라 키 수/오타 계산과 맞고 틀림 판단에서 뺀다.
  function handleValue(comp) {
    var v = run.verses[run.idx], box = $("typed"), val = box.value;
    if (/^\s+$/.test(val) && !/^\s/.test(v.text)) { box.value = ""; run.prevVal = ""; paint("", false); return; }   // 확정용 스페이스가 다음 절에 남은 경우
    if (!comp && val.length > 1 && val.slice(-1) === " " && !/\s$/.test(v.text) && E.compare(v.text, val.slice(0, -1)).complete) val = val.slice(0, -1);   // 마지막 글자 확정용 스페이스
    if (!run.verseStart && val.length) run.verseStart = performance.now();
    var committed = comp ? Array.from(val).slice(0, -1).join("") : val;
    var d = E.keystrokeDelta(v.text, run.prevVal, committed);
    run.keys += d.total; run.errors += d.errors; run.prevVal = committed;
    var r = paint(val, comp);
    updateStats(r.states.filter(function (s) { return s === "ok"; }).length);
    if (r.complete) verseDone(Array.from(v.text).length);
  }

  function updateStats(okChars) {
    var ms = run.activeMs + (run.verseStart ? performance.now() - run.verseStart : 0);
    $("st-wpm").textContent = run.verseStart || run.correct ? E.wpm(run.correct + okChars, ms) : 0;
    $("st-acc").textContent = E.accuracy(run.keys, run.errors);
    $("st-err").textContent = run.errors;
  }

  function runStats() { return { w: E.wpm(run.correct, run.activeMs), a: E.accuracy(run.keys, run.errors) }; }
  function pushRecord() {      // 장 완독 기록(관리자용 요약의 '완료한 장'이 이 기록을 센다)
    var b = bookInfo(run.bookId), st = runStats();
    P.records.push({ id: newId(), bookKo: b.ko, at: Date.now(), name: P.name, tid: run.tid, bookId: run.bookId, chapter: run.chap,
                     verses: run.idx - run.startIdx + 1, chars: run.correct, ms: Math.round(run.activeMs), wpm: st.w, acc: st.a });
  }

  function verseDone(len) {
    run.activeMs += performance.now() - run.verseStart; run.verseStart = 0;
    run.correct += len;
    var v = run.verses[run.idx];
    var e = addDone(run.tid, run.bookId, run.chap, v.n, run.nums);
    if (!run.recorded && !run.fullBefore && isFullEntry(e)) { pushRecord(); run.recorded = true; }   // 이 장의 마지막 빈 절을 채운 순간 완독
    if (run.idx + 1 < run.verses.length) {
      run.idx++;
      P.position = { tid: run.tid, bookId: run.bookId, chapter: run.chap, verseNum: run.verses[run.idx].n };
      persist(); queueSync(8000, true); renderAccount(); renderHistory();
      var box = $("verse"); box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash");
      renderVerse();
    } else {
      chapterDone();
    }
  }

  function chapterDone() {      // 장의 마지막 절까지 쳤을 때
    var b = bookInfo(run.bookId), e = progOf(run.tid, run.bookId, run.chap), full = !!(e && isFullEntry(e));
    if (!run.recorded && run.fullBefore && run.startIdx === 0) { pushRecord(); run.recorded = true; }   // 이미 읽은 장을 처음부터 다시 읽음
    var st = runStats(), typedVerses = run.idx - run.startIdx + 1;
    P.position = null; persist(); queueSync(0, true);
    $("bar").style.width = "100%"; markPanel();
    $("sum-title").textContent = "[" + transLabel(run.tid) + "] " + b.ko + " " + run.chap + "장" +
      (run.startIdx > 0 ? " " + run.verses[run.startIdx].n + "~" + run.verses[run.idx].n + "절" : "");
    var body = typedVerses + "절 · " + st.w + " WPM · 정확도 " + st.a + "% · 오타 " + run.errors + "개";
    if (full) body += run.recorded ? " · 이 장을 모두 읽었어요!" : " · 이 장은 이미 모두 읽은 상태예요";
    else { var dn = setOf(e.done); body += " · 아직 안 읽은 절: " + packV(unpackV(e.all).filter(function (n) { return !dn[n]; })) + "절"; }
    $("sum-body").textContent = body;
    $("stage").hidden = true; $("summary").hidden = false;
    fillVerses(); renderAccount(); renderHistory();
  }

  var histAll = false, histOpen = {};      // histOpen: 펼쳐 둔 장은 목록을 다시 그려도 펼친 채로 둔다
  function renderAccount() {      // 로그인 상태면 이름·비밀번호 칸 대신 환영 메시지와 세션 정보를 보여 준다
    var li = !!(cloudOn && P && P.token);
    $("login-card").hidden = li; $("welcome").hidden = !li;
    if (!li) return;
    $("wel-msg").textContent = "👋 " + P.name + "님, 환영합니다!";
    var s = "로그인 중";
    if (P.loginAt) s += " · " + new Date(P.loginAt).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }) + " 로그인";
    s += " · 이 기기에서 최대 30일 유지";
    var p = P.position, b = p && bookInfo(p.bookId);
    if (b && BT.translations[p.tid]) s += " · 마지막으로 읽던 곳: " + b.ko + " " + p.chapter + ":" + p.verseNum + " (" + transLabel(p.tid) + ")";
    $("wel-sub").textContent = s;
  }

  function histRow(g) {
    var li = document.createElement("li"), det = document.createElement("details"), sm = document.createElement("summary");
    var b = bookInfo(g.bookId), e = g.e, t = BT.translations[g.tid];
    var all = e ? unpackV(e.all) : [], dset = e ? setOf(e.done) : {}, dcount = e ? unpackV(e.done).length : 0, full = !!(e && isFullEntry(e));
    li.className = "hrow";
    var hk = ck(g.tid, g.bookId, g.chapter); det.open = !!histOpen[hk];
    det.addEventListener("toggle", function () { if (det.open) histOpen[hk] = 1; else delete histOpen[hk]; });
    var bd = document.createElement("span"); bd.className = "badge " + (t && t.lang === "ko" ? "ko" : "en"); bd.textContent = transLabel(g.tid);
    var nm = document.createElement("span"); nm.textContent = b.ko + " " + g.chapter + "장";
    var pr = document.createElement("span"); pr.className = "hprog" + (full || (!e && g.recs.length) ? " full" : "");
    pr.textContent = e ? dcount + "/" + all.length + "절" + (full ? " ✓ 완료" : "") : "완료 ✓";
    var wh = document.createElement("span"); wh.className = "hwhen"; wh.textContent = g.at ? new Date(g.at).toLocaleDateString("ko-KR") : "";
    sm.appendChild(bd); sm.appendChild(nm); sm.appendChild(pr); sm.appendChild(wh); det.appendChild(sm);
    if (all.length) {
      var ch = document.createElement("div"); ch.className = "hchips";
      all.forEach(function (n) { var c = document.createElement("span"); c.textContent = n; if (dset[n]) { c.className = "done"; c.title = n + "절 읽음"; } ch.appendChild(c); });
      det.appendChild(ch);
    }
    var meta = [];
    if (g.recs.length) { var last = g.recs[g.recs.length - 1]; meta.push("완독 " + g.recs.length + "회 · 최근 " + last.wpm + " WPM · 정확도 " + last.acc + "%"); }
    if (e && !full) meta.push("아직 안 읽은 절: " + packV(all.filter(function (n) { return !dset[n]; })) + "절");
    if (meta.length) { var m = document.createElement("div"); m.className = "hmeta"; m.textContent = meta.join(" · "); det.appendChild(m); }
    li.appendChild(det);
    return li;
  }

  function renderHistory() {
    var list = $("hist-list"); list.innerHTML = "";
    $("hist-title").textContent = P ? P.name + "님의 기록" : "내 기록";
    $("btn-hist-more").hidden = true;
    if (!P) { $("hist-total").textContent = "이름을 입력하면 그 이름의 기록이 보여요. 기록은 이름별로 따로 저장됩니다."; return; }
    var map = {};
    Object.keys(P.progress || {}).forEach(function (k) { var e = P.progress[k]; map[k] = { tid: e.tid, bookId: e.bookId, chapter: e.chapter, e: e, recs: [], at: e.at || 0 }; });
    P.records.forEach(function (r) {
      var k = ck(r.tid, r.bookId, r.chapter), g = map[k] || (map[k] = { tid: r.tid, bookId: r.bookId, chapter: r.chapter, e: null, recs: [], at: 0 });
      g.recs.push(r); if (r.at > g.at) g.at = r.at;
    });
    var groups = Object.keys(map).map(function (k) { return map[k]; }).filter(function (g) { return bookInfo(g.bookId); })
      .sort(function (a, b) { return b.at - a.at; });
    if (!groups.length) { $("hist-total").textContent = "아직 읽은 절이 없어요."; return; }
    var chaps = 0, ko = 0, en = 0, verses = 0;
    groups.forEach(function (g) {
      var t = BT.translations[g.tid];
      if (g.recs.length || (g.e && isFullEntry(g.e))) { chaps++; if (t && t.lang === "ko") ko++; else en++; }
      verses += g.e ? unpackV(g.e.done).length : g.recs.reduce(function (s, r) { return s + (r.verses || 0); }, 0);
    });
    var rs = P.records, line = "완료한 장 " + chaps + "개 (한글 " + ko + " · 영문 " + en + ") · 읽은 절 " + verses + "절";
    if (rs.length) {
      var aw = Math.round(rs.reduce(function (s, r) { return s + r.wpm; }, 0) / rs.length);
      var aa = Math.round(rs.reduce(function (s, r) { return s + r.acc; }, 0) / rs.length * 10) / 10;
      line += " · 평균 " + aw + " WPM · 평균 정확도 " + aa + "%";
    }
    $("hist-total").textContent = line;
    (histAll ? groups : groups.slice(0, 10)).forEach(function (g) { list.appendChild(histRow(g)); });
    if (groups.length > 10) { var mb = $("btn-hist-more"); mb.hidden = false; mb.textContent = histAll ? "접기" : "더 보기 (" + (groups.length - 10) + ")"; }
  }

  function doLogin() {
    var nm = cleanName($("inp-name").value), pin = $("inp-pin").value.trim(), lm = $("login-msg");
    lm.textContent = "";
    if (!nm) { lm.textContent = "이름을 입력해 주세요."; $("inp-name").focus(); return; }
    if (!pin) { lm.textContent = "비밀번호(숫자 4~8자리)를 입력해 주세요."; $("inp-pin").focus(); return; }
    login(nm, pin, $("chk-new").checked);
  }
  function logout() {
    if (!P) return;
    clearTimeout(syncTimer); doSync();      // 마지막 변경을 올리고(토큰은 지금 쓰고), 이 기기의 로그인만 푼다
    P.token = ""; persist();
    run = null; $("stage").hidden = true; $("summary").hidden = true; setStatus("");
    $("inp-name").value = P.name; $("inp-pin").value = ""; $("login-msg").textContent = "로그아웃했어요.";
    renderAccount();
  }

  // ---------- 이벤트 ----------
  $("sel-trans").addEventListener("change", function () { fillBooks(); fillChapters(); });
  $("sel-book").addEventListener("change", function () { fillChapters(); });
  $("sel-chap").addEventListener("change", fillVerses);
  $("btn-start").addEventListener("click", start);
  $("btn-login").addEventListener("click", doLogin);
  $("btn-logout").addEventListener("click", logout);
  $("btn-hist-more").addEventListener("click", function () { histAll = !histAll; renderHistory(); });
  ["inp-name", "inp-pin"].forEach(function (id) {
    $(id).addEventListener("keydown", function (e) { if (e.key === "Enter" && cloudOn) { e.preventDefault(); doLogin(); } });
  });
  $("btn-again").addEventListener("click", function () { $("sel-verse").selectedIndex = 0; start(); });
  $("btn-next-chap").addEventListener("click", function () {
    var cs = $("sel-chap");
    if (cs.selectedIndex < cs.options.length - 1) { cs.selectedIndex++; fillVerses(); start(); }
    else { $("summary").hidden = true; $("load-msg").textContent = "이 책에서 준비된 마지막 장입니다. 다른 책을 골라 보세요."; }
  });
  $("inp-name").addEventListener("change", function () {
    var before = P ? BT.storage.keyOf(P.name) : "";
    this.value = cleanName(this.value);
    if (P && BT.storage.keyOf(this.value) === before) { this.value = P.name; return; }   // 같은 프로필: 표기만 맞춘다
    run = null; $("stage").hidden = true; $("summary").hidden = true; $("load-msg").textContent = "";
    selectProfile(this.value);
    if (P) this.value = P.name;      // 이미 있는 이름이면 저장된 표기로 맞춘다 (공백/대소문자만 다른 경우)
    fillBooks(); fillChapters(true); renderHistory(); renderAccount();
  });

  var typed = $("typed");
  typed.addEventListener("input", function (e) { if (run) handleValue(composing || !!e.isComposing); });
  typed.addEventListener("compositionstart", function () { composing = true; });
  typed.addEventListener("compositionend", function () { composing = false; if (run) handleValue(false); });
  typed.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });
  ["paste", "drop"].forEach(function (ev) {
    typed.addEventListener(ev, function (e) { e.preventDefault(); $("typed-hint").textContent = "붙여넣기는 막혀 있어요. 직접 쳐 보세요."; });
  });

  // ---------- 시작 ----------
  if (cloudOn) { $("pin-wrap").hidden = false; $("new-wrap").hidden = false; $("btn-login").hidden = false; }
  else $("login-title").textContent = "이름";
  fillTranslations();
  selectProfile(DB.last);
  $("inp-name").value = P ? P.name : "";
  if (P && P.position && BT.translations[P.position.tid]) $("sel-trans").value = P.position.tid;
  fillBooks(); fillChapters();
  renderHistory(); renderAccount();
  if (P) { ensureIds(P); persist(); queueSync(1500, true); }
})();
