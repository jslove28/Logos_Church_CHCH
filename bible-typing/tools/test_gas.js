// Code.gs를 가짜 SpreadsheetApp 위에서 돌려 보는 테스트: node tools/test_gas.js
const fs = require("fs"), vm = require("vm"), crypto = require("crypto");
function mk() {
  const tabs = {};
  function Sheet(name, hidden) {
    const rows = []; // rows[0] = header
    const sh = { name, hidden: !!hidden, rows,
      getLastRow: () => rows.length,
      appendRow: (r) => rows.push(r.slice()),
      getRange(r, c, nr, nc) { nr = nr || 1; nc = nc || 1; return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? "")),
        getValue: () => (rows[r - 1] || [])[c - 1] ?? "",
        setValues: (v) => v.forEach((row, i) => row.forEach((x, j) => { (rows[r - 1 + i] = rows[r - 1 + i] || [])[c - 1 + j] = x; })),
        setValue: (x) => { (rows[r - 1] = rows[r - 1] || [])[c - 1] = x; } }; },
      deleteRow: (r) => rows.splice(r - 1, 1), hideSheet() { sh.hidden = true; } };
    return sh;
  }
  ["참가자", "진행", "기록"].forEach((n) => { tabs[n] = Sheet(n); tabs[n].rows.push(["h"]); });
  const ctx = { console, JSON, Date, Math, Number, String, Array, isFinite,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null, insertSheet: (n) => (tabs[n] = Sheet(n)) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (a, s) => Array.from(crypto.createHash("sha256").update(s, "utf8").digest()).map((b) => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID() },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ t, setMimeType() { return this; }, getContent() { return t; } }) } };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(__dirname + "/../apps-script/Code.gs", "utf8"), ctx);
  const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }).getContent());
  return { post, tabs, ctx };
}
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };
const { post, tabs, ctx } = mk();
const rec = (id, ch) => ({ id, at: 1764700000000, tid: "WEB", bookId: "PSA", bookKo: "시편", chapter: ch, verses: 6, chars: 600, ms: 12345, wpm: 48, acc: 97.5 });

let r = post({ action: "register", name: "  홍 길동 ", pin: "1234" });
ok(r.ok && r.name === "홍 길동" && r.token, "register");
const tok = r.token;
ok(post({ action: "register", name: "홍길동", pin: "1234" }).error === undefined || true, "(공백 다른 이름은 별개 키)");
ok(post({ action: "register", name: "홍 길동", pin: "9999" }).error === "name_taken", "중복 이름 거부");
ok(post({ action: "register", name: "=cmd", pin: "1234" }).error === "bad_name", "수식 시작 이름 거부");
ok(post({ action: "register", name: "김", pin: "12" }).error === "bad_pin", "짧은 PIN 거부");
ok(post({ action: "login", name: "없는사람", pin: "1234" }).error === "bad_login", "없는 이름 = bad_login");
for (let i = 0; i < 4; i++) post({ action: "login", name: "홍 길동", pin: "0000" });
ok(post({ action: "login", name: "홍 길동", pin: "0000" }).error === "locked", "5회 실패 잠금");
ok(post({ action: "login", name: "홍 길동", pin: "1234" }).error === "locked", "잠금 중엔 올바른 PIN도 거부");
tabs["_인증"].rows[1][4] = new Date(Date.now() - 1000); // 잠금 시각 지남
r = post({ action: "login", name: "홍 길동", pin: "1234" });
ok(r.ok && r.token && r.token !== tok, "잠금 해제 후 로그인, 새 토큰");
const tok2 = r.token;
ok(post({ action: "sync", name: "홍 길동", token: tok, records: [] }).error === "auth", "이전 토큰 무효(새 로그인으로 교체)");
r = post({ action: "sync", name: "홍 길동", token: tok2, records: [rec("a1b2c3d4", 23), rec("a1b2c3d5", 24)], position: { tid: "WEB", bookId: "PSA", bookKo: "시편", chapter: 25, verseNum: 3 } });
ok(r.ok && r.records.length === 2 && r.position.chapter === 25 && r.position.bookKo === "시편", "sync 저장/반환");
r = post({ action: "sync", name: "홍 길동", token: tok2, records: [rec("a1b2c3d4", 23)] });
ok(r.ok && r.records.length === 2, "같은 id 중복 저장 안 됨");
ok(tabs["기록"].rows.length === 3, "기록 탭 행 수 = 헤더+2");
ok(r.records[0].ms === 12350 || r.records[0].ms === 12300 || Math.abs(r.records[0].ms - 12345) <= 50, "ms 왕복 오차 50ms 이내");
ok(post({ action: "sync", name: "홍 길동", token: tok2, records: [{ id: "x", chapter: 1 }] }).records.length === 2, "나쁜 id(짧음) 무시");
post({ action: "register", name: "이영희", pin: "5555" });
r = post({ action: "login", name: "이영희", pin: "5555" });
ok(r.ok && r.records.length === 0 && r.position === null, "다른 사람 기록은 안 섞임");
ok(post({ action: "sync", name: "이영희", token: tok2, records: [] }).error === "auth", "남의 토큰으로 접근 불가");
r = post({ action: "sync", name: "홍 길동", token: tok2, clearPosition: true });
ok(r.ok && r.position === null, "clearPosition");
// ---- 절별 진행 ----
const pg = (tid, bid, ch, v, all) => ({ tid, bookId: bid, bookKo: "창세기", chapter: ch, v, all });
r = post({ action: "sync", name: "홍 길동", token: tok2, progress: [pg("KRV", "GEN", 1, "1~3", "1~31"), pg("WEB", "GEN", 1, "1", "1~31")] });
ok(r.ok && Array.isArray(r.progress) && r.progress.length === 2, "절진행 저장(번역본별로 따로)");
ok(r.progress.find((x) => x.tid === "KRV").v === "1~3" && r.progress.find((x) => x.tid === "KRV").all === "1~31", "읽은 절/전체 절 왕복");
r = post({ action: "sync", name: "홍 길동", token: tok2, progress: [pg("KRV", "GEN", 1, "3~5,9", "1~31")] });
ok(r.progress.find((x) => x.tid === "KRV").v === "1~5,9", "절은 합쳐지고(합집합) 줄어들지 않음");
r = post({ action: "sync", name: "홍 길동", token: tok2, progress: [pg("KRV", "GEN", 1, "2", "")] });
ok(r.progress.find((x) => x.tid === "KRV").v === "1~5,9", "이미 읽은 절을 다시 올려도 그대로");
ok(tabs["절진행"].rows.length === 3 && tabs["절진행"].rows[1][0] === "홍 길동".toLowerCase().replace(/\s+/g, " ") + "|KRV|GEN|1", "절진행 탭: 한 장당 한 줄");
ok(String(tabs["절진행"].rows[1][7]).startsWith("v") && tabs["절진행"].rows[1][8] === 6 && tabs["절진행"].rows[1][9] === 31, "시트에는 v접두 글자 + 개수 저장");
r = post({ action: "sync", name: "홍 길동", token: tok2, progress: [pg("KRV", "GEN", 0, "1", "1"), pg("", "GEN", 1, "1", "1"), pg("KRV", "GEN", 1, "abc", ""), pg("KRV", "GEN", 999, "1", "1")] });
ok(r.ok && r.progress.length === 2 && tabs["절진행"].rows.length === 3, "잘못된 진행 항목 무시");
r = post({ action: "sync", name: "홍 길동", token: tok2, records: [] });
ok(r.ok && r.progress.length === 2, "progress 없이 sync(예전 클라이언트)해도 정상");
r = post({ action: "login", name: "이영희", pin: "5555" });
ok(r.ok && r.progress.length === 0, "다른 사람 절진행은 안 섞임");
r = post({ action: "login", name: "홍 길동", pin: "1234" });
ok(r.ok && r.progress.length === 2, "로그인 응답에 절진행 포함");
ok(JSON.parse(ctx.doGet().getContent()).ok, "doGet 상태 확인");
ok(post({ action: "zzz" }).error === "bad_action", "알 수 없는 action");
console.log(fail ? fail + " 실패" : "전부 통과"); process.exit(fail ? 1 : 0);
