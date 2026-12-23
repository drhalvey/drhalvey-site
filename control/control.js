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
  function usdQ(x) { if (x <= 0) return "nothing"; if (x >= 0.01) return usd(x); var c = x * 100; return (c < 1 ? String(Number(c.toPrecision(1))) : c.toFixed(1).replace(/\.0$/, "")) + " US cents"; }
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
    var conf = clear($("setAllConfirm"));
    if (!v || !S) return;
    var jobs = [], skipped = 0, now = 0, then = 0;
    S.jobs.filter(function (j) { return j.app !== "Website"; }).forEach(function (j) {
      var want = v === "suggested" ? "" : v, o = j.options.filter(function (x) { return x.v === want; })[0];
      if (want && (!o || o.no)) { skipped++; return; }
      now += perQ(j, modelOf(j)) * perMonth(j); then += perQ(j, want || j.dflt) * perMonth(j);
      if ((j.chosen || "") !== want) jobs.push({ what: "model", target: j.key, value: want });
    });
    if (!jobs.length) return banner("Nothing to change.");
    var done = "Updated " + jobs.length + " job" + (jobs.length > 1 ? "s" : "") + "." + (skipped ? " " + skipped + " job can't use that AI and was left as it was." : "");
    if (then - now < 0.5) return runChanges(jobs, done);
    var yes = el("button", { type: "button", cls: "small", text: "Yes, change them" }), no = el("button", { type: "button", cls: "small ghost", text: "Cancel" });
    yes.addEventListener("click", function () { clear(conf); runChanges(jobs, done); });
    no.addEventListener("click", function () { clear(conf); });
    conf.appendChild(el("div", { cls: "confirm" }, [el("p", { text: "This would cost about " + usd(then) + " a month at your current use (now about " + usd(now) + ")." +
" Change " + jobs.length + " jobs?" }), el("div", { cls: "btns" }, [yes, no])]));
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

  // ---------- cost maths (estimates from list prices) ----------
  function daysIn(month) { var y = +month.slice(0, 4), m = +month.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function jobApp(j) { return j.key.split(".").slice(1).join("."); }
  function perQ(j, model) { // US$ for one question of job j on model
    if (model === "off") return 0;
    var p = S.prices[model] || [0.75, 3.75], t = j.per || TOK[jobApp(j)] || { tin: 3000, tout: 300 };
    return (t.tin * p[0] + t.tout * p[1]) / 1e6 + (t.searches || 0) * 0.01;
  }
  function perMonth(j) { return j.key === "lookup.medid" ? PACE.medid : (PACE[jobApp(j)] || 0); }
  function modelOf(j) { return j.chosen || j.dflt; }
  function costText(j, model) {
    var q = perQ(j, model), n = perMonth(j);
    return model === "off" ? "Free" : "About " + usdQ(q) + " a question" + (n ? ", about " + usd(q * n) + " a month at your current use" : " (not used yet this month)");
  }
  var TOK = {}, PACE = {};

  // ---------- pictures ----------
  function svg(cls, box, parts, label) {
    var NS = "http://www.w3.org/2000/svg", n = document.createElementNS(NS, "svg");
    n.setAttribute("viewBox", box); n.setAttribute("class", cls);
    if (label) { n.setAttribute("role", "img"); n.setAttribute("aria-label", label); } else n.setAttribute("aria-hidden", "true");
    parts.forEach(function (p) { var e = document.createElementNS(NS, p[0]); for (var k in p[1]) e.setAttribute(k, p[1][k]); if (p[2] != null) e.textContent = p[2]; n.appendChild(e); });
    return n;
  }
  var ICONS = {
    "fast.drhalvey-site": [["circle", { cx: 10, cy: 10, r: 6.5 }], ["path", { d: "M15 15l6 6" }]],
    "lookup.medid": [["rect", { x: 1.5, y: 7.5, width: 21, height: 9, rx: 4.5, transform: "rotate(-40 12 12)" }], ["path", { d: "M9.1 8.6l5.8 6.9" }]],
    answers: [["path", { d: "M3 4h18v12H11l-5 5v-5H3z" }], ["path", { d: "M12 6.5l1.1 2.4 2.4 1.1-2.4 1.1L12 13.5l-1.1-2.4L8.5 10l2.4-1.1z" }]]
  };
  function shortUsd(n) { return n < 0.01 ? "under 1c" : n < 0.995 ? Math.round(n * 100) + "c" : "$" + n.toFixed(2); }
  function shortName(o) { return o.v === "off" ? "Google" : o.label.replace(/ \(.*\)$/, "").replace(/^Claude /, "").replace(/ [\d.]+$/, ""); }

  // Website jobs: a picture and a scale of AIs, small to large. Every pick asks first, so a stray tap changes nothing.
  function jobCard(j, holder) {
    var conf = el("div", { cls: "confirm" }), cur = modelOf(j), n = perMonth(j);
    var opts = j.options.filter(function (o) { return !o.no; }).sort(function (a, b) { return perQ(j, a.v) - perQ(j, b.v); });
    var scale = el("div", { cls: "scale", role: "group", "aria-label": "AI for " + j.title });
    opts.forEach(function (o) {
      var on = o.v === cur, size = { off: 0, "claude-haiku-5-5": 1, "claude-sonnet-5-6": 2, "claude-opus-5-6": 3, "claude-fable-5-2": 4 }[o.v];
      var price = o.v === "off" ? "free" : n ? shortUsd(perQ(j, o.v) * n) : "";
      var b = el("button", { type: "button", cls: "step" + (on ? " picked" : ""), "aria-pressed": String(on) }, [
        el("span", { cls: "ballwrap" }, [el("span", { cls: "ball s" + (size == null ? 2 : size), text: on ? "\u2713" : "" })]),
        el("span", { cls: "nm", text: shortName(o) }), el("span", { cls: "pr", text: price })]);
      b.addEventListener("click", function () {
        clear(conf);
        if (on) return;
        var yes = el("button", { type: "button", text: "Yes, use " + shortName(o) }), no = el("button", { type: "button", cls: "ghost", text: "Cancel" });
        yes.addEventListener("click", function () { yes.disabled = true; runChanges([{ what: "model", target: j.key, value: o.v === j.dflt ? "" : o.v }], j.title + ": now " + shortName(o) + "."); });
        no.addEventListener("click", function () { clear(conf); b.focus(); });
        conf.appendChild(el("p", { text: "Use " + shortName(o) + " for this?" + (o.v === "off" ? " It's free." : n ? " About " + usd(perQ(j, o.v) * n) + " a month." : "") +
          (j.slow && /opus|fable/.test(o.v) ? " Patients wait longer for answers." : "") }));
        conf.appendChild(el("div", { cls: "btns" }, [yes, no]));
      });
      scale.appendChild(b);
    });
    holder.appendChild(el("div", { cls: "jobcard" }, [
      el("a", { href: PICS[j.key], target: "_blank", rel: "noopener", cls: "shot" }, [el("img", { src: PICS[j.key], alt: "Where this shows on your website: " + j.title })]),
      el("div", { cls: "jobbody" }, [
        el("div", { cls: "jobhead" }, [svg("ico", "0 0 24 24", ICONS[j.key] || ICONS.answers), el("span", { text: j.title })]),
        scale, el("div", { cls: "ends" }, [el("span", { text: "Cheap, quick" }), el("span", { cls: "wedge" }), el("span", { text: "Clever, dear" })]), conf])]));
  }

  function creditRing(holder, credit, spent) {
    var r = 62, c = 2 * Math.PI * r, used = credit ? Math.min(1, spent / credit) : 0, left = Math.max(0, credit - spent);
    var parts = [["circle", { cx: 80, cy: 80, r: r, "class": credit ? "track" : "track unset" }]];
    if (credit && used < 1) parts.push(["circle", { cx: 80, cy: 80, r: r, "class": "left", "stroke-dasharray": (c * (1 - used)) + " " + c, transform: "rotate(-90 80 80)" }]);
    parts.push(["text", { x: 80, y: 82, "class": "num" }, credit ? "$" + (left >= 100 ? Math.floor(left) : left.toFixed(2)) : "?"]);
    parts.push(["text", { x: 80, y: 102, "class": "cap" }, credit ? "left of US$" + credit : "not set yet"]);
    holder.appendChild(svg("ring", "0 0 160 160", parts, credit ? "Estimated credit left: " + usd(left) + " of " + usd(credit) : "Monthly credit not set yet"));
  }

  function jobRow(j, holder) {
    var sel = el("select", { "aria-label": j.app + " " + j.title });
    sel.appendChild(el("option", { value: "", text: "Suggested (" + j.suggested + ")" }));
    j.options.forEach(function (o) {
      var op = el("option", { value: o.v, text: o.no ? o.label.replace(/ \(.*\)$/, "") + " (not possible here: " + o.no + ")" : o.label });
      if (o.no) op.disabled = true;
      if (o.v === j.chosen) op.selected = true;
      sel.appendChild(op);
    });
    var cost = el("div", { cls: "cost", text: "Now: " + costText(j, modelOf(j)) + "." });
    var conf = el("div", { cls: "confirm" });
    sel.addEventListener("change", function () {
      var v = sel.value, nm = v || j.dflt, now = perQ(j, modelOf(j)) * perMonth(j), then = perQ(j, nm) * perMonth(j);
      clear(conf);
      var go = function () { runChanges([{ what: "model", target: j.key, value: v }], j.app + ", " + j.title + ": changed."); };
      if (then - now < 0.5 && !(j.slow && /opus|fable/.test(nm))) return go();
      var yes = el("button", { type: "button", cls: "small", text: "Yes, change it" }), no = el("button", { type: "button", cls: "small ghost", text: "Cancel" });
      yes.addEventListener("click", go);
      no.addEventListener("click", function () { sel.value = j.chosen || ""; clear(conf); });
      conf.appendChild(el("p", { text: "This would cost about " + usd(then) + " a month at your current use (now about " + usd(now) + ")." +
        (j.slow && /opus|fable/.test(nm) ? " Patients will also wait longer for answers." : "") + " Change it?" }));
      conf.appendChild(el("div", { cls: "btns" }, [yes, no]));
    });
    var kids = [el("div", null, [el("div", { cls: "t", text: j.title }), el("div", { cls: "d", text: j.what }), cost]), sel];
    var pic = PICS[j.key];
    if (pic) { var a = el("a", { href: pic, target: "_blank", rel: "noopener", cls: "pic" }); a.appendChild(el("img", { src: pic, alt: "Where this shows: " + j.title, loading: "lazy" })); kids.push(a); }
    else kids.push(el("div", { cls: "sug", text: "Suggested: " + j.suggested }));
    holder.appendChild(el("div", { cls: "job" + (pic ? " haspic" : "") }, kids));
    holder.appendChild(conf);
  }
  var PICS = { "fast.drhalvey-site": "img/website-search.jpg", "lookup.medid": "img/website-medicine.jpg" };

  function appRow(a, todayBy, holder, limitOnly) {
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
    holder.appendChild(el("div", { cls: "app" }, [
      el("div", null, [el("div", { cls: "name" }, limitOnly ? ["Daily limit for AI answers"] : [appName(a.app) + " ", el("span", { cls: "pill " + (a.active ? "on" : "off"), text: a.active ? "On" : "Off" })]),
        el("div", { cls: "sub", text: int(todayBy[a.app] || 0) + " used today" })]),
      limitOnly ? null : tog,
      el("div", { cls: "cap" }, ["Up to", cap, "a day", save])
    ]));
  }

  // Website: one plain toggle in the card heading for its AI answers, away from the daily limit (Ed 23/12/2026: a mis-tap on the small
  // "Turn off" button beside Save left patients without AI answers for hours). On is one press; off asks first, right here.
  function siteSwitch(a, holder) {
    var on = a.active, conf = el("div", { cls: "confirm" });
    var sw = el("button", { type: "button", cls: "toggle", role: "switch", "aria-checked": String(on), "aria-label": "AI answers on your website" },
      [el("span", { cls: "knob" })]);
    function set(value) {
      sw.disabled = true; clear(conf);
      runChanges([{ what: "app_active", target: a.app + ".active", value: value }], "AI answers on your website turned " + (value ? "on." : "off."));
    }
    sw.addEventListener("click", function () {
      if (!on) return set(true);
      if (conf.firstChild) return clear(conf);
      var keep = el("button", { type: "button", text: "Keep them on" }), off = el("button", { type: "button", cls: "ghost danger", text: "Yes, turn AI answers off" });
      keep.addEventListener("click", function () { clear(conf); sw.focus(); });
      off.addEventListener("click", function () { set(false); });
      conf.appendChild(el("p", { text: "Turn off AI answers? Patients who search your website will get no AI answer until you turn them back on." }));
      conf.appendChild(el("div", { cls: "btns" }, [keep, off]));
      keep.focus();
    });
    holder.appendChild(el("div", { cls: "sitehead " + (on ? "is-on" : "is-off") }, [
      el("h2", { text: "Your website" }),
      el("div", { cls: "togwrap" }, [el("span", { cls: "toglabel", text: "AI answers " + (on ? "on" : "off") }), sw]),
      on ? null : el("p", { cls: "offnote", text: "Your website is still up, but patients get no AI answers." }), conf]));
  }

  function draw() {
    var s = S, today = perthDay(0), month = today.slice(0, 7), dayNo = +today.slice(8), dim = daysIn(month);
    var m = { calls: 0, failed: 0, usd: 0 }, t = { calls: 0, failed: 0, usd: 0 }, byApp = {}, months = {}, tok = {};
    s.usage.forEach(function (u) {
      var mo = u.day.slice(0, 7), x = months[mo] = months[mo] || { calls: 0, usd: 0 }; x.calls += u.calls; x.usd += u.usd;
      var k = tok[u.app] = tok[u.app] || { tin: 0, tout: 0, n: 0 }; k.tin += u.tin || 0; k.tout += u.tout || 0; k.n += u.calls;
      if (mo === month) {
        m.calls += u.calls; m.failed += u.failed; m.usd += u.usd;
        var b = byApp[u.app] = byApp[u.app] || { calls: 0, usd: 0 }; b.calls += u.calls; b.usd += u.usd;
      }
      if (u.day === today) { t.calls += u.calls; t.failed += u.failed; t.usd += u.usd; }
    });
    TOK = {}; Object.keys(tok).forEach(function (a) { if (tok[a].n) TOK[a] = { tin: tok[a].tin / tok[a].n, tout: tok[a].tout / tok[a].n }; });
    PACE = {}; Object.keys(byApp).forEach(function (a) { PACE[a] = byApp[a].calls / dayNo * dim; });
    var medMonth = (s.medid.days || []).filter(function (d) { return d.day.slice(0, 7) === month; }).reduce(function (n, d) { return n + d.looked; }, 0);
    var medToday = (s.medid.days || []).filter(function (d) { return d.day === today; }).reduce(function (n, d) { return n + d.looked; }, 0);
    PACE.medid = medMonth / dayNo * dim;
    var medJob = s.jobs.filter(function (j) { return j.key === "lookup.medid"; })[0];
    var medUsd = !medJob ? 0 : (s.medid.days || []).filter(function (d) { return d.day.slice(0, 7) === month; }).reduce(function (n, d) { // each look-up at the price of the AI that did it
      return n + (d.models ? d.models.reduce(function (x, v) { return x + perQ(medJob, S.prices[v] ? v : modelOf(medJob)); }, 0) : d.looked * perQ(medJob, modelOf(medJob)));
    }, 0);
    var spent = m.usd + medUsd, likely = spent / dayNo * dim;

    // alerts: only things that need Ed
    var al = clear($("alerts"));
    var todayBy = {}; s.usage.forEach(function (u) { if (u.day === today) todayBy[u.app] = u.calls; });
    s.apps.forEach(function (a) {
      if (!a.active) { // the website's own big switch already says so
        if (a.app !== "drhalvey-site") al.appendChild(el("p", { cls: "alert", text: "AI answers for " + appName(a.app) + " are off. The app itself still works." }));
      }
      else if ((todayBy[a.app] || 0) >= a.daily_cap) al.appendChild(el("p", { cls: "alert", text: appName(a.app) + " has used all " + int(a.daily_cap) + " of today's AI questions. It starts again at midnight, or you can raise its limit." }));
    });
    if (t.failed >= 3) al.appendChild(el("p", { cls: "alert", text: int(t.failed) + " questions couldn't be answered today. If it happens again tomorrow, tell Claude." }));
    if (!s.keys["Claude (Anthropic)"]) al.appendChild(el("p", { cls: "alert", text: "The Claude key is missing, so every app is using Google's free AI." }));
    var credit = (s.settings.claude_credit_usd || {}).value || 0;
    if (credit && likely > credit) al.appendChild(el("p", { cls: "alert", text: "At this pace you'll spend about " + usd(likely) + " this month, more than the " + usd(credit) + " of credit you added." }));

    // tiles
    var tiles = clear($("tiles"));
    [["Spent this month", usd(spent), usd(t.usd) + " today, estimate"],
     ["Likely by month end", usd(likely), "at this month's pace"],
     credit ? ["Claude credit left", usd(Math.max(0, credit - spent)), "of " + usd(credit) + " you added, estimate"] : ["Claude credit left", "Not set", "type it in below"],
     ["Questions asked this month", int(m.calls + medMonth), m.failed ? int(m.failed) + " couldn't be answered" : "all answered"]
    ].forEach(function (x) {
      tiles.appendChild(el("div", { cls: "tile" }, [el("div", { cls: "k", text: x[0] }), el("div", { cls: "v", text: x[1] }), el("div", { cls: "s", text: x[2] })]));
    });

    // website
    var sw = byApp["drhalvey-site"] || { calls: 0, usd: 0 }, siteUsd = sw.usd + medUsd;
    var st = clear($("siteStats"));
    [["Search questions", int(todayBy["drhalvey-site"] || 0) + " today", int(sw.calls) + " this month"],
     ["Medicine look-ups", int(medToday) + " today", int(medMonth) + " this month"],
     ["Website cost this month", usd(siteUsd), "estimate"],
     ["Likely by month end", usd(siteUsd / dayNo * dim), "at this month's pace"]
    ].forEach(function (x) { st.appendChild(el("div", { cls: "stat" }, [el("div", { cls: "k", text: x[0] }), el("div", { cls: "v", text: x[1] }), el("div", { cls: "s", text: x[2] })])); });
    var sj = clear($("siteJobs"));
    s.jobs.filter(function (j) { return j.app === "Website"; }).forEach(function (j) { jobCard(j, sj); });
    var sp = clear($("sitePics"));
    s.jobs.filter(function (j) { return PICS[j.key]; }).forEach(function (j) {
      var a = el("a", { href: PICS[j.key], target: "_blank", rel: "noopener", cls: "pic" }, [el("img", { src: PICS[j.key], alt: "Where this shows: " + j.title, loading: "lazy" })]);
      sp.appendChild(el("div", null, [el("div", { cls: "t", text: j.title }), el("div", { cls: "d", text: j.what }), a]));
    });
    var cr0 = clear($("creditRing")); creditRing(cr0, credit, spent); // estimate: only Anthropic's billing page knows the real balance
    $("costLine").textContent = usd(spent) + " spent this month";
    var wd = [], wv = [], perDay = {};
    s.usage.forEach(function (u) { if (u.app === "drhalvey-site") perDay[u.day] = (perDay[u.day] || 0) + u.calls; });
    (s.medid.days || []).forEach(function (d) { perDay[d.day] = (perDay[d.day] || 0) + d.looked; });
    for (var k = 13; k >= 0; k--) { wd.push(perthDay(k)); wv.push(perDay[perthDay(k)] || 0); }
    $("siteToday").textContent = int(wv[13]) + " today";
    if (Math.max.apply(null, wv)) bars($("siteBars"), wd, wv, window.innerWidth > 700 ? 230 : 150); else clear($("siteBars")).appendChild(el("p", { cls: "muted", text: "No questions in the last 2 weeks." }));
    var sl = clear($("siteLimit")), ss = clear($("siteSwitch"));
    s.apps.filter(function (a) { return a.app === "drhalvey-site"; }).forEach(function (a) { siteSwitch(a, ss); appRow(a, todayBy, sl, true); });
    sl.appendChild(el("p", { cls: "muted small", text: "Questions asked while AI answers are off aren't counted. Medicine look-ups have their own limit of " + int(s.models.medid.per_day) + " new names a day. A name is only looked up once." }));

    // spending: by app this month
    var ba = clear($("byApp")), rows = Object.keys(byApp).map(function (a) { return { name: appName(a), calls: byApp[a].calls, usd: a === "drhalvey-site" ? siteUsd : byApp[a].usd }; });
    rows.sort(function (a, b) { return b.usd - a.usd; });
    var top = Math.max.apply(null, rows.map(function (r) { return r.usd; }).concat([0.000001]));
    if (!rows.length) ba.appendChild(el("p", { cls: "muted", text: "No AI use yet this month." }));
    rows.forEach(function (r) {
      var fill = el("div", { cls: "fill" }); fill.style.width = Math.max(1, r.usd / top * 100) + "%";
      ba.appendChild(el("div", { cls: "barrow" }, [el("div", { text: r.name }), el("div", { cls: "track" }, [fill]),
        el("div", { cls: "usd", text: usd(r.usd) }), el("div", { cls: "n", text: int(r.calls) + " questions" })]));
    });
    var mo = clear($("months"));
    Object.keys(months).sort().reverse().slice(0, 3).forEach(function (k) {
      var x = months[k], cur = k === month, name = new Date(k + "-15T00:00:00Z").toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
      mo.appendChild(el("div", { cls: "mrow" }, [el("div", { cls: "name", text: name + (cur ? " (so far)" : "") }),
        el("div", { cls: "usd", text: usd(cur ? spent : x.usd) }), el("div", { cls: "n", text: int(x.calls) + " questions" + (cur ? ", likely " + usd(likely) + " by the end" : "") })]));
    });
    if (Object.keys(months).sort()[0] > "2026-10") mo.appendChild(el("p", { cls: "muted small", text: "Records start in " + new Date(Object.keys(months).sort()[0] + "-15T00:00:00Z").toLocaleDateString("en-AU", { month: "long", timeZone: "UTC" }) + "." }));
    var cr = clear($("credit"));
    var cin = el("input", { type: "number", min: "0", max: "100000", step: "1", value: String(credit || ""), id: "creditIn", placeholder: "0" });
    var cb = el("button", { type: "button", cls: "small", text: "Save" });
    cb.addEventListener("click", function () {
      if (Number(cin.value || 0) === credit) return banner("Nothing changed.");
      runChanges([{ what: "setting", target: "claude_credit_usd", value: Number(cin.value || 0) }], "Credit saved.");
    });
    cr.appendChild(el("div", { cls: "row" }, [el("label", { cls: "lab", "for": "creditIn", text: "Credit you added this month, in US$" }), cin, cb]));

    // jobs (other apps)
    var note = $("modelsNote");
    note.hidden = s.models_live;
    note.textContent = "Your choices are saved, but they only start working once you approve the update I've asked you about in the chat. Until then every job uses its suggested AI.";
    var setAll = $("setAll");
    while (setAll.options.length > 1) setAll.remove(1);
    setAll.appendChild(el("option", { value: "suggested", text: "Suggested for each job" }));
    (s.model_opts || []).forEach(function (o) { setAll.appendChild(el("option", { value: o.v, text: o.label })); });
    var jb = clear($("jobs")), last = "";
    s.jobs.filter(function (j) { return j.app !== "Website"; }).forEach(function (j) {
      if (j.app !== last) { jb.appendChild(el("div", { cls: "group", text: j.app })); last = j.app; }
      jobRow(j, jb);
    });
    jb.appendChild(el("div", { cls: "group", text: "Set somewhere else" }));
    [["Recipe Bank", "Recipes. Uses Claude Sonnet, set inside the Recipe Bank app."],
     ["SIOP", "Pre-op preps. Uses Claude Opus 5.6 on your Mac and your Claude subscription. Change it on SIOP's own Usage page."]]
      .forEach(function (x) { jb.appendChild(el("div", { cls: "job fixed" }, [el("div", null, [el("div", { cls: "t", text: x[0] }), el("div", { cls: "d", text: x[1] })])])); });

    // other apps: daily limit + on/off
    var ap = clear($("apps"));
    s.apps.filter(function (a) { return a.app !== "drhalvey-site"; }).forEach(function (a) { appRow(a, todayBy, ap); });

    // log
    var lg = clear($("log"));
    if (!s.log.length) lg.appendChild(el("p", { cls: "muted", text: "No changes yet." }));
    s.log.forEach(function (L) {
      var when = new Date(L.at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      var right;
      if (L.target === "drhalvey-site.active") right = el("span", { cls: "muted small", text: "use the switch" }); // no one-tap way to turn it off
      else if (L.undone_of) right = el("span", { cls: "muted small", text: "(an undo)" });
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
      if (name === "claude_credit_usd") return;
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
    if (L.what === "setting") return ((S.settings[L.target] || {}).label || L.target) + ": " + (L.old_value == null ? "not set" : nice(L.old_value)) + " to " + nice(L.new_value);
    if (p[1] === "active") return appName(p[0]) + " AI answers turned " + (L.new_value ? "on" : "off");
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
    p.then(function () { banner(done + (jobs[0].target === "drhalvey-site.active" ? "" : " You can undo it under Recent changes and undo."), true); return load(); })
     .catch(function (e) { banner(e.message, false); load(); });
  }
  function bars(node, days, vals, height) {
    clear(node);
    var W = Math.max(240, Math.min(1000, node.clientWidth || 700)), H = height || 150, L = 40, B = 20, T = 8, max = Math.max.apply(null, vals.concat([0]));
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "AI questions per day; highest " + max);
    function add(tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; }
    var top = max || 1, h = H - B - T, bw = (W - L) / days.length, step = W < 500 ? 7 : 5;
    [0, 1].forEach(function (f) { var y = T + h - f * h; add("line", { x1: L, x2: W, y1: y, y2: y, "class": "grid" }); add("text", { x: L - 6, y: y + 4, "text-anchor": "end", "class": "axis" }, f ? String(top) : "0"); });
    days.forEach(function (d, i) {
      var x = L + i * bw + 2, w = Math.max(1, bw - 4), bh = vals[i] / top * h;
      if (vals[i] > 0) { var r = add("rect", { x: x, y: T + h - bh, width: w, height: Math.max(bh, 1) }); r.appendChild(document.createElementNS(NS, "title")).textContent = d + ": " + vals[i]; }
      if (i % step === step - 1 || i === days.length - 1) add("text", { x: i === days.length - 1 ? W : x + w / 2, y: H - 4, "text-anchor": i === days.length - 1 ? "end" : "middle", "class": "axis" }, Number(d.slice(8)) + "/" + Number(d.slice(5, 7)));
    });
    node.appendChild(svg);
  }

  load();
})();
