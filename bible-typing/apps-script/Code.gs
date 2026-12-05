/* 로고스교회 성경타자통독 — Google Apps Script 서버
   - 이 스크립트는 '로고스교회 성경타자통독' 시트에 묶인(컨테이너 바운드) 스크립트로 쓴다.
   - 탭: 참가자 / 진행 / 기록 / 요약(수식) / _인증(자동 생성, 숨김; PIN 해시·세션)
   - 웹앱으로 배포: 실행 계정 = 나, 액세스 = 모든 사용자. 요청은 text/plain POST(JSON 문자열)로 받는다. */

var SESSION_DAYS = 30;
var MAX_FAIL = 5;
var LOCK_MIN = 10;
var MAX_RECORDS_PER_SYNC = 200;
var MAX_PROGRESS_PER_SYNC = 300;
// 절진행 탭: 이름×번역본×책×장 한 줄. 읽은 절/전체 절은 "v1~5,8" 형태의 글자(숫자·날짜로 바뀌지 않게 v를 붙임)
var PROG_HEAD = ["키", "이름키", "이름", "번역본", "책ID", "책", "장", "읽은 절", "읽은 절 수", "전체 절 수", "전체 절", "갱신"];

function doGet() {
  return out_({ ok: true, service: "logos-bible-typing" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var res;
  try {
    lock.waitLock(25000);
    var req = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    res = route_(req);
  } catch (err) {
    res = { ok: false, error: "server" };
    console.error(String(err && err.stack || err));
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return out_(res);
}

function route_(req) {
  switch (req.action) {
    case "register": return register_(req);
    case "login":    return login_(req);
    case "sync":     return sync_(req);
    default:         return { ok: false, error: "bad_action" };
  }
}

/* ---------- 유틸 ---------- */
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function keyOf_(name) {
  return String(name || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}
function cleanName_(name) {
  return String(name || "").normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
}
function validName_(n) {
  return n.length >= 1 && n.length <= 30 && !/^[=+\-@]/.test(n);
}
function validPin_(p) { return /^\d{4,8}$/.test(String(p || "")); }
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");
}
function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh && name === "_인증") {
    sh = ss.insertSheet("_인증");
    sh.getRange(1, 1, 1, 7).setValues([["이름키", "salt", "PIN 해시", "실패 횟수", "잠금 해제 시각", "세션 해시", "세션 만료"]]);
    sh.hideSheet();
  }
  if (!sh && name === "절진행") {
    sh = ss.insertSheet("절진행");
    sh.getRange(1, 1, 1, 12).setValues([PROG_HEAD]);
    try { sh.setFrozenRows(1); sh.getRange(2, 12, 2000, 1).setNumberFormat("yyyy-mm-dd hh:mm"); } catch (x) {}
  }
  if (!sh) throw new Error("시트 탭 없음: " + name);
  return sh;
}
function colValues_(sh, col) {            // 헤더 제외 한 열 전체
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, col, n, 1).getValues().map(function (r) { return String(r[0]); });
}
function findRow_(sh, col, key) {         // 데이터 행의 시트 행 번호(없으면 0)
  var v = colValues_(sh, col);
  for (var i = 0; i < v.length; i++) if (v[i] === key) return i + 2;
  return 0;
}
function newToken_() { return Utilities.getUuid() + Utilities.getUuid(); }

/* ---------- 가입 / 로그인 ---------- */
function register_(req) {
  var name = cleanName_(req.name), key = keyOf_(name);
  if (!validName_(name)) return { ok: false, error: "bad_name" };
  if (!validPin_(req.pin)) return { ok: false, error: "bad_pin" };
  var people = sheet_("참가자"), auth = sheet_("_인증");
  if (findRow_(people, 1, key)) return { ok: false, error: "name_taken" };
  var salt = Utilities.getUuid(), token = newToken_(), now = new Date();
  people.appendRow([key, name, now, now]);
  auth.appendRow([key, salt, sha_(salt + req.pin), 0, "", sha_(token), new Date(now.getTime() + SESSION_DAYS * 864e5)]);
  return { ok: true, name: name, token: token, position: null, records: [], progress: [] };
}

function login_(req) {
  var name = cleanName_(req.name), key = keyOf_(name);
  var auth = sheet_("_인증"), row = findRow_(auth, 1, key);
  if (!row || !validPin_(req.pin)) return { ok: false, error: "bad_login" };   // 존재 여부를 숨긴다
  var r = auth.getRange(row, 1, 1, 7).getValues()[0], now = new Date();
  if (r[4] && new Date(r[4]) > now) return { ok: false, error: "locked", minutes: Math.ceil((new Date(r[4]) - now) / 60000) };
  if (sha_(r[1] + req.pin) !== r[2]) {
    var fails = Number(r[3] || 0) + 1;
    auth.getRange(row, 4, 1, 2).setValues([[fails >= MAX_FAIL ? 0 : fails, fails >= MAX_FAIL ? new Date(now.getTime() + LOCK_MIN * 60000) : ""]]);
    return { ok: false, error: fails >= MAX_FAIL ? "locked" : "bad_login", minutes: fails >= MAX_FAIL ? LOCK_MIN : undefined };
  }
  var token = newToken_();
  auth.getRange(row, 4, 1, 4).setValues([[0, "", sha_(token), new Date(now.getTime() + SESSION_DAYS * 864e5)]]);
  touch_(key, now);
  var people = sheet_("참가자"), prow = findRow_(people, 1, key);
  return { ok: true, name: prow ? people.getRange(prow, 2).getValue() : name, token: token,
           position: readPosition_(key), records: readRecords_(key), progress: readProgress_(key) };
}

function checkToken_(req) {
  var key = keyOf_(req.name), auth = sheet_("_인증"), row = findRow_(auth, 1, key);
  if (!row || !req.token) return null;
  var r = auth.getRange(row, 1, 1, 7).getValues()[0];
  if (!r[5] || sha_(String(req.token)) !== r[5] || !r[6] || new Date(r[6]) < new Date()) return null;
  return key;
}
function touch_(key, now) {
  var people = sheet_("참가자"), row = findRow_(people, 1, key);
  if (row) people.getRange(row, 4).setValue(now || new Date());
}

/* ---------- 동기화 ---------- */
function sync_(req) {
  var key = checkToken_(req);
  if (!key) return { ok: false, error: "auth" };
  var people = sheet_("참가자"), prow = findRow_(people, 1, key);
  var name = prow ? String(people.getRange(prow, 2).getValue()) : cleanName_(req.name);
  var inc = Array.isArray(req.records) ? req.records.slice(0, MAX_RECORDS_PER_SYNC) : [];
  var rec = sheet_("기록");

  if (inc.length) {
    var have = {};
    colValues_(rec, 1).forEach(function (id) { have[id] = 1; });
    var rows = [];
    inc.forEach(function (x) {
      var id = String(x && x.id || "");
      if (!/^[A-Za-z0-9_.-]{6,64}$/.test(id) || have[id]) return;
      have[id] = 1;
      var at = new Date(Number(x.at) || Date.now());
      rows.push([id, at, key, name, String(x.tid || "").slice(0, 12), String(x.bookId || "").slice(0, 8),
                 String(x.bookKo || "").slice(0, 30), num_(x.chapter), num_(x.verses), num_(x.chars),
                 Math.round(num_(x.ms) / 100) / 10, num_(x.wpm), num_(x.acc)]);
    });
    if (rows.length) rec.getRange(rec.getLastRow() + 1, 1, rows.length, 13).setValues(rows);
  }

  if (Array.isArray(req.progress) && req.progress.length) writeProgress_(key, name, req.progress.slice(0, MAX_PROGRESS_PER_SYNC));

  var p = req.position;
  if (p && p.tid && p.bookId && p.chapter) writePosition_(key, name, p);
  else if (req.clearPosition) clearPosition_(key);
  touch_(key);
  return { ok: true, position: readPosition_(key), records: readRecords_(key), progress: readProgress_(key) };
}

function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }

function writePosition_(key, name, p) {
  var sh = sheet_("진행"), row = findRow_(sh, 1, key) || sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 8).setValues([[key, name, String(p.tid), String(p.bookKo || p.bookId), num_(p.chapter),
                                         num_(p.verseNum), new Date(), String(p.bookId)]]);
}
function clearPosition_(key) {
  var sh = sheet_("진행"), row = findRow_(sh, 1, key);
  if (row) sh.deleteRow(row);
}
function readPosition_(key) {
  var sh = sheet_("진행"), row = findRow_(sh, 1, key);
  if (!row) return null;
  var r = sh.getRange(row, 1, 1, 8).getValues()[0];
  return { tid: r[2], bookKo: r[3], chapter: r[4], verseNum: r[5], bookId: r[7] };
}
function readRecords_(key) {
  var sh = sheet_("기록"), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var out = [];
  sh.getRange(2, 1, n, 13).getValues().forEach(function (r) {
    if (String(r[2]) !== key) return;
    out.push({ id: String(r[0]), at: new Date(r[1]).getTime(), tid: r[4], bookId: r[5], bookKo: r[6], chapter: r[7],
               verses: r[8], chars: r[9], ms: Math.round(Number(r[10]) * 1000), wpm: r[11], acc: r[12] });
  });
  return out;
}

/* ---------- 절별 진행 ---------- */
function unpackV_(s) {
  var out = [];
  String(s || "").replace(/^v/, "").split(",").forEach(function (t) {
    var m = t.trim().match(/^(\d+)(?:~(\d+))?$/);
    if (!m) return;
    var a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    if (b < a || b - a > 400 || b > 999) return;
    for (var i = a; i <= b; i++) out.push(i);
  });
  return out;
}
function packV_(arr) {
  var a = arr.slice().sort(function (x, y) { return x - y; }), out = [], i = 0;
  while (i < a.length) {
    var j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? a[i] + "~" + a[j] : String(a[i]));
    i = j + 1;
  }
  return out.join(",");
}
function union_(a, b) {
  var seen = {}, out = [];
  a.concat(b).forEach(function (n) { if (!seen[n]) { seen[n] = 1; out.push(n); } });
  return out;
}
function pre_(s) { return s ? "v" + s : ""; }

// 올라온 읽은 절을 서버에 있던 것과 합친다(절은 지워지지 않고 늘어나기만 한다).
function writeProgress_(key, name, list) {
  var sh = sheet_("절진행"), n = sh.getLastRow() - 1, idx = {};
  if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(function (r, i) { idx[String(r[0])] = i + 2; });
  list.forEach(function (p) {
    var tid = String(p && p.tid || "").slice(0, 12), bid = String(p && p.bookId || "").slice(0, 8), ch = num_(p && p.chapter);
    if (!tid || !bid || ch < 1 || ch > 200) return;
    var add = unpackV_(p.v), all = unpackV_(p.all);
    if (!add.length && !all.length) return;
    var id = key + "|" + tid + "|" + bid + "|" + ch, row = idx[id], cur = [], curAll = [];
    if (row) { var old = sh.getRange(row, 8, 1, 4).getValues()[0]; cur = unpackV_(old[0]); curAll = unpackV_(old[3]); }
    var done = union_(cur, add), allU = union_(union_(curAll, all), done), now = new Date();
    if (row) {
      sh.getRange(row, 8, 1, 5).setValues([[pre_(packV_(done)), done.length, allU.length, pre_(packV_(allU)), now]]);
    } else {
      sh.appendRow([id, key, name, tid, bid, String(p.bookKo || bid).slice(0, 30), ch, pre_(packV_(done)), done.length, allU.length, pre_(packV_(allU)), now]);
      idx[id] = sh.getLastRow();
    }
  });
}
function readProgress_(key) {
  var sh = sheet_("절진행"), n = sh.getLastRow() - 1, out = [];
  if (n < 1) return out;
  sh.getRange(2, 1, n, 12).getValues().forEach(function (r) {
    if (String(r[1]) !== key) return;
    out.push({ tid: String(r[3]), bookId: String(r[4]), bookKo: String(r[5]), chapter: Number(r[6]),
               v: packV_(unpackV_(r[7])), all: packV_(unpackV_(r[10])), at: new Date(r[11]).getTime() || 0 });
  });
  return out;
}
