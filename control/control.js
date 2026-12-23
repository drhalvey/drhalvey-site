// AI control centre (23/12/2026). Talks only to the ai-control edge function; it never sees a key.
(function () {
  "use strict";
  var API = location.hostname === "localhost" ? "http://localhost:8000"
    : "https://bbwjroytqxynborrqylr.supabase.co/functions/v1/ai-control";
  var TOKEN_KEY = "drh-ai-control";
  var APP_NAMES = { "diary": "Diary", "drhalvey-site": "Website", "placebank": "Place Bank", "memebank": "Memebank", "recipebank": "Recipe Bank" };
  var $ = function (id) { return document.getElementById(id); };
  var S = null;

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
          if (r.status === 401 && body.action !== "login" && body.action !== "change_pass") signedOut();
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
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function usd(x) { return x >= 10 ? "US$" + x.toFixed(0) : x >= 0.995 ? "US$" + x.toFixed(2) : x >= 0.005 ? (Math.round(x * 100) === 1 ? "1 US cent" : Math.round(x * 100) + " US cents") : x > 0 ? "under 1 US cent" : "US$0"; }
  function int(x) { return Number(x || 0).toLocaleString("en-AU"); }
  function perthDay(offset) { return new Date(Date.now() + 8 * 3600e3 - (offset || 0) * 864e5).toISOString().slice(0, 10); }
  function appName(a) { return APP_NAMES[a] || a; }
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
    }).catch(function (e) { m.textContent = e.message.replace("passphrase", "password"); m.className = "msg err"; });
  });
  $("logout").addEventListener("click", function () { call({ action: "logout" }).catch(function () {}).then(signedOut); });
  $("refresh").addEventListener("click", function () { load(); });
  $("passForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var m = $("passMsg");
    call({ action: "change_pass", pass: $("oldPass").value, new_pass: $("newPass").value }).then(function () {
      $("oldPass").value = ""; $("newPass").value = "";
      signedOut(); $("loginMsg").textContent = "Password changed. Sign in with the new one."; $("loginMsg").className = "msg ok";
    }).catch(function (e) { m.textContent = e.message.replace("passphrase", "password"); m.className = "msg err"; });
  });
  $("setAll").addEventListener("change", function () {
    var v = this.value; this.value = "";
    if (!v || !S) return;
    var jobs = [];
    S.jobs.forEach(function (j) {
      var want = v === "suggested" ? "" : v;
      if (want && !j.options.some(function (o) { return o.v === want; })) return; // not allowed for this job
      if ((j.chosen || "") !== want) jobs.push({ what: "model", target: j.key, value: want });
    });
    if (!jobs.length) return banner("Nothing to change.");
    runChanges(jobs, "Updated " + jobs.length + " job" + (jobs.length > 1 ? "s" : "") + ".");
  });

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
    var s = S, today = perthDay(0), month = today.slice(0, 7);
    var m = { calls: 0, failed: 0, usd: 0 }, t = { calls: 0, failed: 0, usd: 0 }, byApp = {};
    s.usage.forEach(function (u) {
      if (u.day.slice(0, 7) === month) {
        m.calls += u.calls; m.failed += u.failed; m.usd += u.usd;
        var b = byApp[u.app] = byApp[u.app] || { calls: 0, usd: 0 }; b.calls += u.calls; b.usd += u.usd;
      }
      if (u.day === today) { t.calls += u.calls; t.failed += u.failed; t.usd += u.usd; }
    });

    // alerts: only things that need Ed
    var al = clear($("alerts"));
    var todayBy = {}; s.usage.forEach(function (u) { if (u.day === today) todayBy[u.app] = u.calls; });
    s.apps.forEach(function (a) {
      if (!a.active) al.appendChild(el("p", { cls: "alert", text: appName(a.app) + " is turned off, so it gets no AI answers." }));
      else if ((todayBy[a.app] || 0) >= a.daily_cap) al.appendChild(el("p", { cls: "alert", text: appName(a.app) + " has used all " + int(a.daily_cap) + " of today's AI questions. It starts again at midnight, or you can raise its limit below." }));
    });
    if (t.failed >= 3) al.appendChild(el("p", { cls: "alert", text: int(t.failed) + " AI questions got no answer today. If this keeps happening, ask Claude to check the relay." }));
    if (!s.keys["Claude (Anthropic)"]) al.appendChild(el("p", { cls: "alert", text: "The Claude key is missing, so every app is using Google's free AI." }));
    if (!al.firstChild) al.appendChild(el("p", { cls: "note", text: "All fine. Nothing needs you." }));

    var tiles = clear($("tiles"));
    [["Spent this month", usd(m.usd), "estimate"],
     ["Spent today", usd(t.usd), "estimate"],
     ["AI questions this month", int(m.calls), int(t.calls) + " today"],
     ["Got no answer", int(m.failed), "this month"]
    ].forEach(function (x) {
      tiles.appendChild(el("div", { cls: "tile" }, [el("div", { cls: "k", text: x[0] }), el("div", { cls: "v", text: x[1] }), el("div", { cls: "s", text: x[2] })]));
    });

    // cost by app
    var ba = clear($("byApp")), apps = Object.keys(byApp).sort(function (a, b) { return byApp[b].usd - byApp[a].usd; });
    var top = Math.max.apply(null, apps.map(function (a) { return byApp[a].usd; }).concat([0.000001]));
    if (!apps.length) ba.appendChild(el("p", { cls: "muted", text: "No AI use yet this month." }));
    apps.forEach(function (a) {
      var fill = el("div", { cls: "fill" }); fill.style.width = Math.max(1, byApp[a].usd / top * 100) + "%";
      ba.appendChild(el("div", { cls: "barrow" }, [el("div", { text: appName(a) }), el("div", { cls: "track" }, [fill]),
        el("div", { cls: "usd", text: usd(byApp[a].usd) }), el("div", { cls: "n", text: int(byApp[a].calls) + " questions" })]));
    });
    var med = (s.medid.days || []).filter(function (d) { return d.day.slice(0, 7) === month; }).reduce(function (n, d) { return n + d.looked; }, 0);
    if (med) ba.appendChild(el("p", { cls: "muted small", text: "Also " + int(med) + (med == 1 ? " website medicine look-up" : " website medicine look-ups") + " this month (each costs about 1 to 3 US cents)." }));

    // jobs
    var note = $("modelsNote");
    note.hidden = s.models_live;
    note.textContent = "Your choices are saved, but they only start working once you approve the update I've asked you about in the chat. Until then every job uses its suggested AI.";
    var setAll = $("setAll");
    while (setAll.options.length > 1) setAll.remove(1);
    setAll.appendChild(el("option", { value: "suggested", text: "Suggested for each job" }));
    (s.jobs[0] ? s.jobs[0].options : []).forEach(function (o) { setAll.appendChild(el("option", { value: o.v, text: o.label })); });
    var jb = clear($("jobs")), last = "";
    s.jobs.forEach(function (j) {
      if (j.app !== last) { jb.appendChild(el("div", { cls: "group", text: j.app })); last = j.app; }
      var sel = el("select", { "aria-label": j.app + " " + j.title });
      sel.appendChild(el("option", { value: "", text: "Suggested" }));
      j.options.forEach(function (o) { var op = el("option", { value: o.v, text: o.label }); if (o.v === j.chosen) op.selected = true; sel.appendChild(op); });
      sel.addEventListener("change", function () {
        runChanges([{ what: "model", target: j.key, value: sel.value }], j.app + ", " + j.title + ": changed.");
      });
      jb.appendChild(el("div", { cls: "job" }, [el("div", null, [el("div", { cls: "t", text: j.title }), el("div", { cls: "d", text: j.what })]),
        sel, el("div", { cls: "sug", text: "Suggested: " + j.suggested })]));
    });
    jb.appendChild(el("div", { cls: "group", text: "Set somewhere else" }));
    [["Recipe Bank", "Recipes. Uses Claude Sonnet, set inside the Recipe Bank app."],
     ["SIOP", "Pre-op preps. Uses Claude Opus 5.6 on your Mac and your Claude subscription. Change it on SIOP's own Usage page."]]
      .forEach(function (x) { jb.appendChild(el("div", { cls: "job fixed" }, [el("div", null, [el("div", { cls: "t", text: x[0] }), el("div", { cls: "d", text: x[1] })])])); });

    // apps: daily limit + on/off
    var ap = clear($("apps"));
    s.apps.forEach(function (a) {
      var cap = el("input", { type: "number", min: "0", max: "100000", step: "1", value: String(a.daily_cap), "aria-label": appName(a.app) + " daily limit" });
      var save = el("button", { type: "button", cls: "small", text: "Save" });
      save.addEventListener("click", function () {
        if (Number(cap.value) === a.daily_cap) return banner("Nothing changed.");
        runChanges([{ what: "app_cap", target: a.app + ".daily_cap", value: Number(cap.value) }], appName(a.app) + " limit saved.");
      });
      var tog = el("button", { type: "button", cls: "small ghost", text: a.active ? "Turn off" : "Turn on" });
      tog.addEventListener("click", function () {
        if (a.active && !confirmInline(tog, "Turn off AI for " + appName(a.app) + "? It will get no AI answers until you turn it back on.")) return;
        runChanges([{ what: "app_active", target: a.app + ".active", value: !a.active }], appName(a.app) + (a.active ? " turned off." : " turned on."));
      });
      ap.appendChild(el("div", { cls: "app" }, [
        el("div", null, [el("div", { cls: "name" }, [appName(a.app) + " ", el("span", { cls: "pill " + (a.active ? "on" : "off"), text: a.active ? "On" : "Off" })]),
          el("div", { cls: "sub", text: int(todayBy[a.app] || 0) + " used today" })]),
        tog,
        el("div", { cls: "cap" }, ["Up to", cap, "a day", save])
      ]));
    });

    // log
    var lg = clear($("log"));
    if (!s.log.length) lg.appendChild(el("p", { cls: "muted", text: "No changes yet." }));
    s.log.forEach(function (L) {
      var when = new Date(L.at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      var right;
      if (L.undone_of) right = el("span", { cls: "muted small", text: "(an undo)" });
      else if (L.undone_at) right = el("span", { cls: "muted small", text: "undone" });
      else {
        right = el("button", { type: "button", cls: "small ghost", text: "Undo" });
        right.addEventListener("click", function () {
          right.disabled = true;
          call({ action: "undo", id: L.id }).then(function () { banner("Undone.", true); return load(); })
            .catch(function (e) { right.disabled = false; banner(e.message, false); });
        });
      }
      lg.appendChild(el("div", { cls: "logrow" }, [el("div", { cls: "when", text: when }), el("div", { text: describe(L) }), right]));
    });

    // more: chart, device limits, settings, keys
    var days = []; for (var i = 29; i >= 0; i--) days.push(perthDay(i));
    var per = {}; days.forEach(function (d) { per[d] = 0; });
    s.usage.forEach(function (u) { if (u.day in per) per[u.day] += u.calls; });
    bars($("chartCalls"), days, days.map(function (d) { return per[d]; }));

    var dv = clear($("devices"));
    s.apps.forEach(function (a) {
      var inp = el("input", { type: "number", min: "0", max: "100000", step: "1", value: String(a.install_daily_cap), id: "dev-" + a.app });
      var b = el("button", { type: "button", cls: "small", text: "Save" });
      b.addEventListener("click", function () {
        if (Number(inp.value) === a.install_daily_cap) return banner("Nothing changed.");
        runChanges([{ what: "app_cap", target: a.app + ".install_daily_cap", value: Number(inp.value) }], appName(a.app) + " device limit saved.");
      });
      dv.appendChild(el("div", { cls: "row" }, [el("label", { cls: "lab", "for": "dev-" + a.app, text: appName(a.app) + ": up to this many a day per device" }), inp, b]));
    });
    var sb = clear($("settings"));
    var plain = { monthly_budget_usd: "Monthly budget for paid apps, in US$ (no app is paid at the moment)", web_daily_cap: "Google web searches a day, all apps together" };
    Object.keys(s.settings).forEach(function (name) {
      var x = s.settings[name];
      var inp = el("input", { type: "number", min: String(x.min), max: String(x.max), step: "1", value: String(x.value), id: "set-" + name });
      var b = el("button", { type: "button", cls: "small", text: "Save" });
      b.addEventListener("click", function () {
        if (Number(inp.value) === x.value) return banner("Nothing changed.");
        runChanges([{ what: "setting", target: name, value: Number(inp.value) }], "Saved.");
      });
      sb.appendChild(el("div", { cls: "row" }, [el("label", { cls: "lab", "for": "set-" + name, text: plain[name] || x.label }), inp, b]));
    });
    var kl = clear($("keys"));
    Object.keys(s.keys).forEach(function (k) { kl.appendChild(el("li", null, [k + ": ", el("span", { cls: s.keys[k] ? "on" : "off", text: s.keys[k] ? "set up" : "not set up" })])); });
  }

  function nice(v) {
    if (v === true) return "on"; if (v === false) return "off";
    if (v === "" || v == null) return "suggested";
    if (S) for (var i = 0; i < S.jobs.length; i++) for (var k = 0; k < S.jobs[i].options.length; k++) if (S.jobs[i].options[k].v === v) return S.jobs[i].options[k].label.replace(/ \(.*\)$/, "");
    return String(v);
  }
  function describe(L) {
    var p = L.target.split(".");
    if (L.what === "model") {
      var j = (S.jobs || []).filter(function (x) { return x.key === L.target; })[0];
      return (j ? j.app + ", " + j.title : L.target) + ": " + nice(L.old_value) + " to " + nice(L.new_value);
    }
    if (L.what === "setting") return ((S.settings[L.target] || {}).label || L.target) + ": " + nice(L.old_value) + " to " + nice(L.new_value);
    if (p[1] === "active") return appName(p[0]) + " turned " + (L.new_value ? "on" : "off");
    return appName(p[0]) + (p[1] === "daily_cap" ? " daily limit: " : " limit per device: ") + nice(L.old_value) + " to " + nice(L.new_value);
  }
  var pending = null;
  function confirmInline(btn, msg) { // second tap confirms; no pop-ups
    if (pending === btn) { pending = null; return true; }
    pending = btn; banner(msg + " Tap again to confirm.", false); return false;
  }
  function runChanges(jobs, done) {
    var p = Promise.resolve();
    jobs.forEach(function (j) { p = p.then(function () { return call({ action: "set", what: j.what, target: j.target, value: j.value }); }); });
    p.then(function () { banner(done + " You can undo it under Recent changes.", true); return load(); })
     .catch(function (e) { banner(e.message, false); load(); });
  }
  function bars(node, days, vals) {
    clear(node);
    var W = Math.max(300, Math.min(1000, node.clientWidth || 700)), H = 150, L = 40, B = 20, T = 8, max = Math.max.apply(null, vals.concat([0]));
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "AI questions per day; highest " + max);
    function add(tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; }
    var top = max || 1, h = H - B - T, bw = (W - L) / days.length, step = W < 500 ? 7 : 5;
    [0, 1].forEach(function (f) { var y = T + h - f * h; add("line", { x1: L, x2: W, y1: y, y2: y, "class": "grid" }); add("text", { x: L - 6, y: y + 4, "text-anchor": "end", "class": "axis" }, f ? String(top) : "0"); });
    days.forEach(function (d, i) {
      var x = L + i * bw + 2, w = Math.max(1, bw - 4), bh = vals[i] / top * h;
      if (vals[i] > 0) { var r = add("rect", { x: x, y: T + h - bh, width: w, height: Math.max(bh, 1) }); r.appendChild(document.createElementNS(NS, "title")).textContent = d + ": " + vals[i]; }
      if (i % step === step - 1 || i === days.length - 1) add("text", { x: x + w / 2, y: H - 4, "text-anchor": "middle", "class": "axis" }, Number(d.slice(8)) + "/" + Number(d.slice(5, 7)));
    });
    node.appendChild(svg);
  }

  load();
})();
