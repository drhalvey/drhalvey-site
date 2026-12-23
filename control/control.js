// AI control centre (23/12/2026). Talks only to the ai-control edge function; it never sees a key.
(function () {
  "use strict";
  var API = location.hostname === "localhost" ? "http://localhost:8000"
    : "https://bbwjroytqxynborrqylr.supabase.co/functions/v1/ai-control";
  var TOKEN_KEY = "drh-ai-control";
  var $ = function (id) { return document.getElementById(id); };
  var S = null; // last state

  function token() {
    try { var t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null"); return t && t.exp > Date.now() ? t.v : null; }
    catch (e) { return null; }
  }
  function call(body) {
    var h = { "content-type": "application/json" };
    var t = token(); if (t) h.authorization = "Bearer " + t;
    return fetch(API, { method: "POST", headers: h, body: JSON.stringify(body), cache: "no-store" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401 && body.action !== "login" && body.action !== "change_pass") { signedOut(); }
          if (!r.ok) throw new Error(j.error || ("Error " + r.status));
          return j;
        });
      });
  }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "cls") e.className = attrs[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function usd(x) { return x >= 1 ? "US$" + x.toFixed(2) : x > 0 ? "US$" + x.toFixed(x >= 0.01 ? 3 : 4) : "US$0"; }
  function int(x) { return Number(x || 0).toLocaleString("en-AU"); }
  function perthDay(offset) {
    var d = new Date(Date.now() + 8 * 3600e3 - (offset || 0) * 864e5);
    return d.toISOString().slice(0, 10);
  }
  function niceModel(k) {
    if (k === "none") return "No model answered (failed)";
    return k.replace(/^anthropic\//, "Claude: ").replace(/^claude-web\//, "Claude + web: ").replace(/^claude-plan\//, "Claude plan: ")
      .replace(/^claude:/, "Claude: ").replace(/^paid:/, "Gemini (paid): ").replace(/^gemini\//, "Gemini: ").replace(/^groq\//, "Groq: ").replace(/^web\//, "Gemini + Google: ")
      .replace(/claude-(haiku|sonnet|opus)-(\d+)-(\d+)/g, function (_, n, a, b) { return n.charAt(0).toUpperCase() + n.slice(1) + " " + a + "." + b; });
  }
  function banner(text, ok) { var b = $("banner"); b.textContent = text || ""; b.className = "msg" + (ok === false ? " err" : ""); }

  // ---------- sign in ----------
  function signedOut() {
    localStorage.removeItem(TOKEN_KEY);
    $("app").hidden = true; $("topActions").hidden = true; $("login").hidden = false;
    $("pass").focus();
  }
  $("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var m = $("loginMsg"); m.textContent = "Checking..."; m.className = "msg";
    call({ action: "login", pass: $("pass").value }).then(function (j) {
      localStorage.setItem(TOKEN_KEY, JSON.stringify({ v: j.token, exp: Date.now() + j.days * 864e5 - 60e3 }));
      $("pass").value = ""; m.textContent = "";
      load();
    }).catch(function (e) { m.textContent = e.message; m.className = "msg err"; });
  });
  $("logout").addEventListener("click", function () {
    call({ action: "logout" }).catch(function () {}).then(signedOut);
  });
  $("refresh").addEventListener("click", function () { load(); });
  $("passForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var m = $("passMsg");
    call({ action: "change_pass", pass: $("oldPass").value, new_pass: $("newPass").value }).then(function () {
      $("oldPass").value = ""; $("newPass").value = "";
      alertlessSignOut("Passphrase changed. Sign in with the new one.");
    }).catch(function (e) { m.textContent = e.message; m.className = "msg err"; });
  });
  function alertlessSignOut(text) { signedOut(); $("loginMsg").textContent = text; $("loginMsg").className = "msg ok"; }

  // ---------- load and draw ----------
  function load() {
    if (!token()) return signedOut();
    $("updated").textContent = "Loading...";
    return call({ action: "state" }).then(function (s) {
      S = s;
      $("login").hidden = true; $("app").hidden = false; $("topActions").hidden = false;
      draw();
      $("updated").textContent = "Updated " + new Date().toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
    }).catch(function (e) { if (token()) { $("updated").textContent = ""; banner(e.message, false); } });
  }

  function draw() {
    var s = S, today = perthDay(0), month = today.slice(0, 7), from30 = perthDay(29);
    var m = { calls: 0, failed: 0, usd: 0 }, t = { calls: 0, failed: 0, usd: 0 };
    s.usage.forEach(function (u) {
      if (u.day.slice(0, 7) === month) { m.calls += u.calls; m.failed += u.failed; m.usd += u.usd; }
      if (u.day === today) { t.calls += u.calls; t.failed += u.failed; t.usd += u.usd; }
    });
    var medidToday = s.medid.last_24h, medidCap = s.models.medid.per_day;
    var tiles = clear($("tiles"));
    [["Estimated spend this month", usd(m.usd), "estimate, list prices"],
     ["AI calls this month", int(m.calls), int(m.failed) + " got no answer"],
     ["AI calls today", int(t.calls), usd(t.usd) + " estimated"],
     ["Website medicine look-ups", int(medidToday) + " / " + int(medidCap), "new names in the last 24 hours"]
    ].forEach(function (x) {
      tiles.appendChild(el("div", { cls: "tile" }, [el("div", { cls: "k", text: x[0] }), el("div", { cls: "v", text: x[1] }), el("div", { cls: "s", text: x[2] })]));
    });

    // daily series
    var days = []; for (var i = 29; i >= 0; i--) days.push(perthDay(i));
    var by = {}; days.forEach(function (d) { by[d] = { calls: 0, failed: 0, usd: 0 }; });
    s.usage.forEach(function (u) { if (by[u.day]) { by[u.day].calls += u.calls; by[u.day].failed += u.failed; by[u.day].usd += u.usd; } });
    bars($("chartCalls"), days, days.map(function (d) { return by[d].calls; }), days.map(function (d) { return by[d].failed; }), int);
    bars($("chartCost"), days, days.map(function (d) { return by[d].usd; }), null, usd);

    // apps
    var todayBy = {}; s.usage.forEach(function (u) { if (u.day === today) todayBy[u.app] = u.calls; });
    var at = clear($("apps"));
    at.appendChild(el("tr", null, ["App", "Today", "Daily limit", "Limit per device", "Status", ""].map(function (h, i) {
      return el("th", { cls: i === 1 ? "num" : "", text: h });
    })));
    s.apps.forEach(function (a) {
      var cap = el("input", { type: "number", min: "0", max: "100000", step: "1", value: String(a.daily_cap), "aria-label": a.app + " daily limit" });
      var icap = el("input", { type: "number", min: "0", max: "100000", step: "1", value: String(a.install_daily_cap), "aria-label": a.app + " limit per device" });
      var save = el("button", { type: "button", cls: "small", text: "Save" });
      save.addEventListener("click", function () {
        var jobs = [];
        if (Number(cap.value) !== a.daily_cap) jobs.push({ what: "app_cap", target: a.app + ".daily_cap", value: Number(cap.value) });
        if (Number(icap.value) !== a.install_daily_cap) jobs.push({ what: "app_cap", target: a.app + ".install_daily_cap", value: Number(icap.value) });
        if (!jobs.length) return banner("Nothing changed for " + a.app + ".");
        runChanges(jobs, a.app + " limits saved.");
      });
      var tog = el("button", { type: "button", cls: "small ghost", text: a.active ? "Turn off" : "Turn on" });
      tog.addEventListener("click", function () {
        var msg = a.active ? "Turn off AI for " + a.app + "? It will get no AI answers until you turn it back on." : null;
        if (msg && !confirmInline(tog, msg)) return;
        runChanges([{ what: "app_active", target: a.app + ".active", value: !a.active }], a.app + (a.active ? " turned off." : " turned on."));
      });
      at.appendChild(el("tr", null, [
        el("td", { cls: "app-name", text: a.app }),
        el("td", { cls: "num", "data-l": "Today", text: int(todayBy[a.app] || 0) }),
        el("td", { "data-l": "Daily limit" }, [cap]), el("td", { "data-l": "Limit per device" }, [icap]),
        el("td", { "data-l": "Status" }, [el("span", { cls: a.active ? "on" : "off", text: a.active ? "On" : "Off" })]),
        el("td", { cls: "acts" }, [save, " ", tog])
      ]));
    });

    // served breakdown
    var sv = {}, appsSeen = {};
    s.usage.forEach(function (u) {
      if (u.day < from30) return;
      appsSeen[u.app] = 1;
      Object.keys(u.served || {}).forEach(function (k) { sv[k] = sv[k] || {}; sv[k][u.app] = (sv[k][u.app] || 0) + Number(u.served[k]); });
    });
    var apps = Object.keys(appsSeen).sort();
    var st = clear($("served"));
    if (!Object.keys(sv).length) st.appendChild(el("tr", null, [el("td", { text: "No AI calls in the last 30 days." })]));
    else {
      st.appendChild(el("tr", null, [el("th", { text: "Model" })].concat(apps.map(function (a) { return el("th", { cls: "num", text: a }); }))));
      Object.keys(sv).sort(function (x, y) { return tot(sv[y]) - tot(sv[x]); }).forEach(function (k) {
        st.appendChild(el("tr", null, [el("td", { text: niceModel(k) })].concat(apps.map(function (a) { return el("td", { cls: "num", text: sv[k][a] ? int(sv[k][a]) : "" }); }))));
      });
    }

    // settings
    var sb = clear($("settings"));
    Object.keys(s.settings).forEach(function (name) {
      var x = s.settings[name];
      var inp = el("input", { type: "number", min: String(x.min), max: String(x.max), step: "1", value: String(x.value), id: "set-" + name });
      var b = el("button", { type: "button", cls: "small", text: "Save" });
      b.addEventListener("click", function () {
        if (Number(inp.value) === x.value) return banner("Nothing changed.");
        runChanges([{ what: "setting", target: name, value: Number(inp.value) }], x.label + " saved.");
      });
      sb.appendChild(el("div", { cls: "row" }, [el("label", { "for": "set-" + name, text: x.label }), inp, b]));
    });
    sb.appendChild(el("p", { cls: "muted small", text: "The monthly budget only stops apps marked as paid; none are paid today. The web search limit covers Google searches; Claude's own web search is not counted in it." }));

    // models
    var mt = clear($("models"));
    mt.appendChild(el("tr", null, ["Used for", "First choice", "If that fails"].map(function (h) { return el("th", { text: h }); })));
    s.models.relay.forEach(function (r) { mt.appendChild(el("tr", null, [el("td", { text: r.use }), el("td", { text: r.first }), el("td", { text: r.then })])); });
    mt.appendChild(el("tr", null, [el("td", { text: "Website medicine names" }), el("td", { text: s.models.medid.model }), el("td", { text: "None (up to " + s.models.medid.per_day + " new names a day)" })]));
    clear($("medid")).appendChild(el("p", { cls: "muted small", text: "Models are fixed in the relay for now, so they are shown here but not changeable yet." }));

    // keys
    var kl = clear($("keys"));
    Object.keys(s.keys).forEach(function (k) { kl.appendChild(el("li", null, [k + ": ", el("span", { cls: s.keys[k] ? "on" : "off", text: s.keys[k] ? "set" : "not set" })])); });

    // log
    var lt = clear($("log"));
    if (!s.log.length) lt.appendChild(el("tr", null, [el("td", { text: "No changes yet." })]));
    else {
      lt.appendChild(el("tr", null, ["When", "What", "From", "To", ""].map(function (h) { return el("th", { text: h }); })));
      s.log.forEach(function (L) {
        var when = new Date(L.at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        var cell = el("td");
        if (L.undone_of) cell.appendChild(el("span", { cls: "muted small", text: "undo" }));
        else if (L.undone_at) cell.appendChild(el("span", { cls: "muted small", text: "undone" }));
        else {
          var u = el("button", { type: "button", cls: "small ghost", text: "Undo" });
          u.addEventListener("click", function () { u.disabled = true; call({ action: "undo", id: L.id }).then(function () { banner("Undone.", true); return load(); }).catch(function (e) { u.disabled = false; banner(e.message, false); }); });
          cell.appendChild(u);
        }
        lt.appendChild(el("tr", null, [el("td", { text: when }), el("td", { text: label(L) }), el("td", { text: show(L.old_value) }), el("td", { text: show(L.new_value) }), cell]));
      });
    }
  }
  function tot(o) { var n = 0; for (var k in o) n += o[k]; return n; }
  function show(v) { return v === true ? "On" : v === false ? "Off" : v == null ? "" : String(v); }
  function label(L) {
    var p = L.target.split(".");
    if (L.what === "setting") return (S.settings[L.target] || {}).label || L.target;
    if (p[1] === "active") return p[0] + ": on or off";
    return p[0] + ": " + (p[1] === "daily_cap" ? "daily limit" : "limit per device");
  }
  var pending = null;
  function confirmInline(btn, msg) { // second tap confirms; no browser pop-ups
    if (pending === btn) { pending = null; return true; }
    pending = btn; banner(msg + " Tap again to confirm.", false); return false;
  }
  function runChanges(jobs, done) {
    var p = Promise.resolve();
    jobs.forEach(function (j) { p = p.then(function () { return call({ action: "set", what: j.what, target: j.target, value: j.value }); }); });
    p.then(function () { banner(done + " You can undo it under Recent changes.", true); return load(); })
     .catch(function (e) { banner(e.message, false); load(); });
  }

  // simple bar chart (SVG), optional failed overlay
  function bars(node, days, vals, fails, fmt) {
    clear(node);
    var W = Math.max(320, Math.min(1000, node.clientWidth || 720)), H = 170, L = 64, B = 22, T = 8, max = Math.max.apply(null, vals.concat([0]));
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Bar chart by day; highest " + fmt(max));
    function add(tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; }
    var top = max || 1, h = H - B - T, bw = (W - L) / days.length;
    [0, 0.5, 1].forEach(function (f) {
      var y = T + h - f * h;
      add("line", { x1: L, x2: W, y1: y, y2: y, "class": "grid" });
      add("text", { x: L - 6, y: y + 3, "text-anchor": "end", "class": "axis" }, f === 0 ? "0" : fmt(top * f));
    });
    days.forEach(function (d, i) {
      var v = vals[i], x = L + i * bw + 2, w = Math.max(1, bw - 4);
      var bh = v / top * h;
      if (v > 0) { var r = add("rect", { x: x, y: T + h - bh, width: w, height: Math.max(bh, 1) }); r.appendChild(document.createElementNS(NS, "title")).textContent = d + ": " + fmt(v); }
      if (fails && fails[i] > 0) { var fh = fails[i] / top * h; add("rect", { x: x, y: T + h - fh, width: w, height: Math.max(fh, 1), "class": "fail" }); }
      if (i % (W < 500 ? 7 : 5) === (W < 500 ? 1 : 4) || i === days.length - 1) add("text", { x: x + w / 2, y: H - 6, "text-anchor": "middle", "class": "axis" }, d.slice(8) + "/" + d.slice(5, 7));
    });
    node.appendChild(svg);
    if (fails) node.appendChild(el("p", { cls: "legend" }, [el("i", { cls: "k-all" }), "all calls", el("i", { cls: "k-fail" }), "got no answer"]));
  }

  load();
})();
