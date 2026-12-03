/* cloud.js — 구글시트(Apps Script) 연결. 요청은 text/plain POST라 CORS 사전요청이 없다. */
(function (root) {
  var BT = (root.BT = root.BT || {});
  function url() { return (BT.config && BT.config.apiUrl) || ""; }
  BT.cloud = {
    enabled: function () { return !!url(); },
    call: function (payload) {
      return root.fetch(url(), { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) })
        .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); });
    }
  };
})(window);
