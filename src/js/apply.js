// 대여 예약 신청서(/apply/), 신청을 받았어요(/apply/done/), '신청한 뒤'의 취소와 바꾸기 칸의 움직임.
// 글과 설정은 페이지에 든 JSON(src/_lib/apply.js 가 만든 것)에서 읽는다. 무엇을 보내는지는 docs/설계/신청서.md.
// - 세 걸음(적기 → 확인 → 보냄)이 같은 주소 안에서 바뀐다. 브라우저의 뒤로 가기로 앞 걸음에 돌아가도 적은 것이 남는다.
// - 적은 것은 이 브라우저 창에만 잠깐 적어 둔다(sessionStorage. 새로 고쳐도 남고, 창을 닫거나 신청을 보내면 지워진다).
// - 신청 받는 주소가 있으면 그리로 보내고, 없거나 보내기에 실패하면 '복사해 보내기'로 간다. 적은 것이 사라지지 않는다.
// - 신청 번호는 신청서를 열 때 여기서 만든다. 같은 신청이 두 번 가도 받는 쪽이 번호로 알아본다.
(function () {
  function $(root, sel) { return root.querySelector(sel); }
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function fill(t, o) { return t.replace(/\{(\w+)\}/g, function (_, k) { return o[k] == null ? "" : o[k]; }); }
  function save(k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장이 안 되는 브라우저에서는 새로 고칠 때만 지워진다 */ } }
  function load(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function stamp() { var d = new Date(); return ymd(d) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function toDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return null; var d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 ? d : null; }
  function param(name) { try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; } }
  // 신청 번호: F + 신청한 날(YYMMDD) + 헷갈리는 글자(0, O, 1, I)를 뺀 네 글자. 개인정보가 들어 있지 않다.
  function makeNo() {
    var abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", d = new Date(), out = "", r = [0, 0, 0, 0];
    try { r = crypto.getRandomValues(new Uint8Array(4)); } catch (e) { for (var i = 0; i < 4; i++) r[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < 4; j++) out += abc.charAt(r[j] % abc.length);
    return "F" + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + out;
  }
  var NO = /^F\d{6}-[2-9A-HJ-NP-Z]{4}$/;
  // 구글 Apps Script 웹앱은 미리 묻는 요청(preflight)을 받지 못해서 글자(text/plain)로 보낸다.
  function post(endpoint, body) {
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    return fetch(endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
      .then(function (res) { if (timer) clearTimeout(timer); if (!res.ok) throw new Error("status " + res.status); return res.json(); })
      .then(function (json) { if (!json || !json.ok) throw new Error("not ok"); return json; });
  }
  function copyFrom(area, status, okMsg, noMsg) {
    function ok() { status.textContent = okMsg; }
    function old() {
      var done = false;
      try { area.focus(); area.select(); done = document.execCommand("copy"); } catch (e) { done = false; }
      status.textContent = done ? okMsg : noMsg;
    }
    status.textContent = "";
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(area.value).then(ok, old);
    else old();
  }
  function setErr(input, err, msg) {
    err.textContent = msg || "";
    err.hidden = !msg;
    if (input) { if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  }

  // ── 1. 신청서 ──
  var box = document.querySelector("[data-apply]");
  if (box) (function () {
    var cfg = JSON.parse($(box, "[data-apply-cfg]").textContent), T = cfg.t;
    var form = $(box, '[data-step="form"]'), confirmEl = $(box, '[data-step="confirm"]'), copyEl = $(box, '[data-step="copy"]');
    var itemsEl = $(box, "[data-items]"), tpl = $(box, "[data-item-tpl]"), addBtn = $(box, "[data-add]"), addHelp = $(box, "[data-add-help]");
    var itemsStatus = $(box, "[data-items-status]"), sum = $(form, ".af-sum"), flow = all(document, "[data-flow] li");
    var dateEl = document.getElementById("af-date"), rush = $(box, "[data-rush]"), addressWrap = $(box, "[data-address]");
    var check = document.getElementById("af-check"), ad = document.getElementById("af-ad");
    var sendBtn = $(box, "[data-send]"), sendName = sendBtn.textContent, sendStatus = $(box, "[data-send-status]"), retryBtn = $(box, "[data-retry]");
    var addHelpText = addHelp.textContent;
    var byId = {};
    cfg.products.forEach(function (p) { byId[p.id] = p; });
    var KEY = "formal-apply";
    var saved = load(KEY) || {};
    var state = { no: NO.test(saved.no || "") ? saved.no : makeNo(), openedAt: saved.openedAt || new Date().toISOString() };
    var seq = 0, current = null, busy = false;
    var el = function (id) { return document.getElementById(id); };
    var f = function (row, name) { return $(row, '[data-f="' + name + '"]'); };
    var w = function (row, name) { return $(row, '[data-w="' + name + '"]'); };
    var rows = function () { return all(itemsEl, ".item"); };
    var errOf = function (input) { return el(/^it-/.test(input.id) ? input.id.replace(/-(\d+)$/, "-err-$1") : input.id + "-err"); };

    function option(sel, value, text) { var o = document.createElement("option"); o.value = value; o.textContent = text; sel.appendChild(o); return o; }
    function options(sel, list, keep) {
      sel.textContent = "";
      list.forEach(function (x) { option(sel, x[0], x[1]); });
      if (keep != null && list.some(function (x) { return x[0] === keep; })) sel.value = keep;
    }

    // 옷 한 칸: 고른 옷에 따라 색, 호수, 키와 몸무게(옷), 발 길이(구두) 칸이 나온다
    function syncRow(row, v) {
      var p = byId[f(row, "product").value];
      var img = $(row, ".item-ph"), see = $(row, ".item-see");
      img.hidden = !(p && p.thumb);
      if (p && p.thumb) img.src = p.thumb;
      see.hidden = !p;
      if (p) $(see, "a").setAttribute("href", p.url);
      var manyColors = !!p && p.colors.length > 1, hasSizes = !!p && p.sizes.length > 0;
      w(row, "color").hidden = !manyColors;
      if (manyColors) options(f(row, "color"), p.colors.map(function (c) { return [c.code, c.name]; }), v.color != null ? v.color : f(row, "color").value);
      w(row, "size").hidden = !hasSizes;
      if (hasSizes) options(f(row, "size"), [["", T.sizeUnknown]].concat(p.sizes.map(function (s) { return [s.key, s.name]; })), v.size != null ? v.size : f(row, "size").value);
      var clothes = !!p && p.notice === "clothes", shoes = !!p && p.notice === "shoes";
      w(row, "height").hidden = w(row, "weight").hidden = w(row, "measure-help").hidden = !clothes;
      w(row, "foot").hidden = !shoes;
      ["height", "weight", "foot"].forEach(function (k) { if (v[k] != null) f(row, k).value = v[k]; });
    }
    function renumber() {
      var list = rows();
      list.forEach(function (row, i) {
        $(row, ".item-h").textContent = fill(T.row, { n: i + 1 });
        $(row, "[data-remove]").textContent = fill(T.remove, { n: i + 1 });
        $(row, ".item-del").hidden = list.length < 2;
      });
      var full = list.length >= cfg.maxItems;
      addBtn.hidden = full;
      addHelp.textContent = full ? T.addMax : addHelpText;
    }
    function addRow(v) {
      seq++;
      var holder = document.createElement("div");
      holder.innerHTML = tpl.innerHTML.replace(/__/g, String(seq));
      var row = holder.firstElementChild, sel = f(row, "product"), cat = null, group = sel;
      option(sel, "", T.productPick);
      var cats = cfg.products.map(function (p) { return p.cat; }).filter(function (c, i, a) { return a.indexOf(c) === i; });
      cfg.products.forEach(function (p) {
        if (cats.length > 1 && p.cat !== cat) { cat = p.cat; group = document.createElement("optgroup"); group.label = cat; sel.appendChild(group); }
        option(group, p.id, p.name);
      });
      v = v || {};
      if (v.id && byId[v.id]) sel.value = v.id;
      sel.addEventListener("change", function () { syncRow(row, {}); remember(); });
      $(row, "[data-remove]").addEventListener("click", function () {
        var n = rows().indexOf(row) + 1;
        row.parentNode.removeChild(row);
        renumber();
        itemsStatus.textContent = fill(T.removed, { n: n });
        (addBtn.hidden ? f(rows()[0], "product") : addBtn).focus();
        remember();
      });
      itemsEl.appendChild(row);
      syncRow(row, v);
      renumber();
      return row;
    }

    function collect() {
      var items = rows().map(function (row) {
        var p = byId[f(row, "product").value];
        if (!p) return { id: "" };
        var it = { id: p.id, name: p.name }, c, s;
        if (p.colors.length > 1) { c = f(row, "color").value; it.color = c; it.colorName = (p.colors.filter(function (x) { return x.code === c; })[0] || {}).name || ""; it.showColor = true; }
        else if (p.colors[0]) { it.color = p.colors[0].code; it.colorName = p.colors[0].name; }
        if (p.sizes.length) { s = f(row, "size").value; it.size = s; it.sizeName = s ? (p.sizes.filter(function (x) { return x.key === s; })[0] || {}).name || "" : T.sizeUnknown; }
        if (p.notice === "clothes") { it.height = f(row, "height").value.trim(); it.weight = f(row, "weight").value.trim(); }
        if (p.notice === "shoes") it.foot = f(row, "foot").value.trim();
        return it;
      });
      var picked = form.querySelector('input[name="method"]:checked');
      var method = cfg.methods.length > 1 ? (picked ? picked.value : "") : cfg.methods.length ? cfg.methods[0].key : "";
      var address = el("af-address");
      return {
        items: items,
        date: dateEl.value,
        method: method,
        address: address && (method === "parcel" || !cfg.methods.length) ? address.value.trim() : "",
        name: el("af-name").value.trim(),
        phone: el("af-phone").value.replace(/\D/g, ""),
        message: el("af-message").value.trim(),
        source: el("af-source").value
      };
    }
    function remember() { save(KEY, { no: state.no, openedAt: state.openedAt, data: collect() }); }

    // 숫자 칸: '78cm', '10,5' 처럼 적어도 받는다. 범위 밖이면 잘못 적은 것으로 본다.
    function num(text, min, max) { var n = parseFloat(String(text).replace(",", ".")); return isNaN(n) || n < min || n > max ? null : n; }
    function validate() {
      var bad = [], d = collect(), seen = {};
      function mark(input, msg) { setErr(input, errOf(input), msg); if (msg) bad.push(input); }
      rows().forEach(function (row, i) {
        var it = d.items[i], p = byId[it.id], key = it.id + "/" + (it.color || "") + "/" + (it.size || "");
        mark(f(row, "product"), !p ? T.errors.product : seen[key] ? T.errors.productTwice : "");
        if (p) seen[key] = true;
        if (p && p.notice === "clothes") {
          mark(f(row, "height"), num(it.height, 40, 180) === null ? T.errors.height : "");
          mark(f(row, "weight"), num(it.weight, 2, 90) === null ? T.errors.weight : "");
        }
        if (p && p.notice === "shoes") mark(f(row, "foot"), num(it.foot, 80, 270) === null ? T.errors.foot : "");
      });
      var day = toDate(d.date);
      mark(dateEl, !day ? T.errors.date : d.date < ymd(new Date()) ? T.errors.datePast : "");
      if (cfg.methods.length > 1) {
        var first = form.querySelector('input[name="method"]');
        setErr(null, el("af-method-err"), d.method ? "" : T.errors.method);
        if (!d.method) bad.push(first);
      }
      var address = el("af-address");
      if (address) mark(address, (d.method === "parcel" || !cfg.methods.length) && !d.address ? T.errors.address : "");
      mark(el("af-name"), d.name ? "" : T.errors.name);
      mark(el("af-phone"), /^01[016789]\d{7,8}$/.test(d.phone) ? "" : T.errors.phone);
      // 화면에 놓인 차례대로 첫 칸을 찾는다
      bad.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
      return { bad: bad, data: d };
    }

    function dateText(s) { var d = toDate(s); return d ? fill(T.dateShow, { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), w: T.weekdays[d.getDay()] }) : s; }
    function phoneText(p) { return p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3"); }
    function methodName(key) { var m = cfg.methods.filter(function (x) { return x.key === key; })[0]; return m ? m.name : ""; }
    function itemText(it) {
      var parts = [it.name], L = T.itemLine;
      if (it.showColor) parts.push(fill(L.color, { v: it.colorName }));
      if (it.sizeName) parts.push(fill(L.size, { v: it.sizeName }));
      if (it.height) parts.push(fill(L.height, { v: it.height }));
      if (it.weight) parts.push(fill(L.weight, { v: it.weight }));
      if (it.foot) parts.push(fill(L.foot, { v: it.foot }));
      return parts.join(", ");
    }
    function review(d) {
      var dl = $(confirmEl, "[data-review]"), L = T.labels;
      dl.textContent = "";
      function line(k, v) { if (!v) return; var dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v; dl.appendChild(dt); dl.appendChild(dd); }
      d.items.forEach(function (it, i) { line(fill(L.item, { n: i + 1 }), itemText(it)); });
      line(L.date, dateText(d.date));
      line(L.method, methodName(d.method));
      line(L.address, d.address);
      line(L.name, d.name);
      line(L.phone, phoneText(d.phone));
      line(L.message, d.message);
      line(L.source, d.source);
    }
    function textOf(d) {
      var X = T.text, out = [X.head, fill(X.no, { v: state.no }), fill(X.date, { v: dateText(d.date) })];
      d.items.forEach(function (it, i) { out.push(fill(X.item, { n: i + 1, v: itemText(it) })); });
      if (d.method) out.push(fill(X.method, { v: methodName(d.method) }));
      if (d.address) out.push(fill(X.address, { v: d.address }));
      out.push(fill(X.who, { name: d.name, phone: phoneText(d.phone) }));
      if (d.message) out.push(fill(X.message, { v: d.message }));
      if (d.source) out.push(fill(X.source, { v: d.source }));
      out.push(fill(X.check, { v: stamp() }));
      if (ad && ad.checked) out.push(X.ad);
      return out.join("\n");
    }
    function payloadOf(d) {
      return {
        type: "apply", v: 1, no: state.no,
        items: d.items.map(function (it) { return { id: it.id, name: it.name, color: it.color || "", colorName: it.colorName || "", size: it.size || "", sizeName: it.sizeName || "", height: it.height || "", weight: it.weight || "", foot: it.foot || "" }; }),
        eventDate: d.date, method: d.method, address: d.address, name: d.name, phone: d.phone, message: d.message, source: d.source,
        ad: !!(ad && ad.checked), confirmedAt: new Date().toISOString(), docs: cfg.docs,
        openedAt: state.openedAt, sentAt: new Date().toISOString(), page: location.href, hp: el("af-website").value
      };
    }

    // 걸음 바꾸기. 걸음마다 브라우저 기록에 한 칸씩 남겨서 뒤로 가기가 앞 걸음으로 간다.
    var STEPS = ["form", "confirm", "copy"];
    function show(step, push) {
      form.hidden = step !== "form"; confirmEl.hidden = step !== "confirm"; copyEl.hidden = step !== "copy";
      flow.forEach(function (li, i) { if (i === STEPS.indexOf(step)) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
      if (push) { try { history.pushState({ afStep: step }, ""); } catch (e) { /* 기록을 못 남겨도 화면은 바뀐다 */ } }
      var head = step === "form" ? f(rows()[0], "product") : $(step === "confirm" ? confirmEl : copyEl, ".af-h");
      window.scrollTo(0, 0);
      head.focus();
    }
    window.addEventListener("popstate", function (e) {
      var step = (e.state && e.state.afStep) || "form";
      if (step !== "form" && !current) step = "form";
      show(step, false);
    });
    try { history.replaceState({ afStep: "form" }, ""); } catch (e) { /* 없어도 됨 */ }

    function showCopy(d, failed) {
      $(copyEl, "[data-copy-title]").textContent = failed ? T.copyTitleFail : T.copyTitle;
      $(copyEl, "[data-copy-lead]").textContent = failed ? T.copyLeadFail : T.copyLead;
      $(copyEl, "[data-copy-no]").textContent = fill(T.noLine, { no: state.no });
      el("af-text").value = textOf(d);
      $(copyEl, "[data-copy-status]").textContent = "";
      show("copy", true);
    }
    function send(from) {
      if (busy || !current) return;
      // 숨긴 칸이 채워져 있으면 자동 프로그램으로 보고, 보내지 않고 끝난 화면만 보여 준다.
      if (el("af-website").value && cfg.endpoint) { location.href = cfg.doneUrl; return; }
      if (!cfg.endpoint || !window.fetch) { showCopy(current, false); return; }
      var name = from.textContent;
      busy = true; from.disabled = true; from.textContent = T.sending; sendStatus.textContent = T.sending;
      post(cfg.endpoint, payloadOf(current)).then(function () {
        save(KEY, null);
        location.href = cfg.doneUrl + "?no=" + encodeURIComponent(state.no);
      }, function () {
        busy = false; from.disabled = false; from.textContent = name; sendStatus.textContent = "";
        if (from === sendBtn) showCopy(current, true);
        else { $(copyEl, "[data-copy-status]").textContent = T.copyLeadFail; from.focus(); }
      });
    }

    // 처음 열 때: 적어 둔 것이 있으면 되살리고, 상세에서 넘어온 옷(?item=)을 넣는다
    var draft = saved.data || {};
    var list = (draft.items || []).filter(function (it) { return byId[it.id]; });
    var want = byId[param("item")] ? { id: param("item"), color: param("color") || null, size: param("size") || null } : null;
    if (want) {
      var same = list.filter(function (it) { return it.id === want.id; })[0];
      if (same) { if (want.color) same.color = want.color; if (want.size) same.size = want.size; }
      else if (list.length <= 1) { if (list[0] && byId[want.id].notice === "clothes") { want.height = list[0].height; want.weight = list[0].weight; } list = [want]; }
      else if (list.length < cfg.maxItems) list.push(want);
    }
    if (!list.length) list = [{}];
    list.forEach(addRow);
    dateEl.min = ymd(new Date());
    if (draft.date) dateEl.value = draft.date;
    if (draft.method) all(form, 'input[name="method"]').forEach(function (r) { r.checked = r.value === draft.method; });
    ["name", "phone", "message", "source", "address"].forEach(function (k) { var x = el("af-" + k); if (x && draft[k]) x.value = draft[k]; });

    function syncForm() {
      var d = collect();
      if (addressWrap && cfg.methods.length > 1) addressWrap.hidden = d.method !== "parcel";
      if (rush) {
        var day = toDate(d.date), now = toDate(ymd(new Date()));
        var left = day ? Math.round((day - now) / 86400000) : null;
        rush.hidden = !(left !== null && left >= 0 && left <= cfg.rushDays);
      }
    }
    syncForm();
    form.addEventListener("change", function () { syncForm(); remember(); });
    addBtn.addEventListener("click", function () { var row = addRow({}); f(row, "product").focus(); remember(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var r = validate();
      remember();
      if (r.bad.length) {
        sum.textContent = fill(T.summary, { n: r.bad.length });
        sum.hidden = false;
        r.bad[0].focus();
        return;
      }
      sum.hidden = true;
      current = r.data;
      review(current);
      show("confirm", true);
    });
    all(box, "[data-edit]").forEach(function (b) { b.addEventListener("click", function () { show("form", true); }); });
    check.addEventListener("change", function () { if (check.checked) setErr(check, el("af-check-err"), ""); });
    sendBtn.addEventListener("click", function () {
      if (!check.checked) { setErr(check, el("af-check-err"), T.errors.check); check.focus(); return; }
      send(sendBtn);
    });
    if (retryBtn) retryBtn.addEventListener("click", function () { send(retryBtn); });
    $(copyEl, "[data-copy]").addEventListener("click", function () { copyFrom(el("af-text"), $(copyEl, "[data-copy-status]"), T.copied, T.copyNo); });
  })();

  // ── 2. 신청을 받았어요: 주소 끝의 신청 번호를 보여 주고, '취소하거나 바꾸려면'에 번호를 실어 보낸다 ──
  var done = document.querySelector("[data-done-no]");
  if (done) (function () {
    var no = param("no").toUpperCase();
    if (!NO.test(no)) return;
    $(done, "b").textContent = no;
    done.hidden = false;
    all(document, 'a[href*="#request"]').forEach(function (a) { a.setAttribute("href", a.getAttribute("href").replace("#", "?no=" + encodeURIComponent(no) + "#")); });
  })();

  // ── 3. '신청한 뒤'의 취소와 바꾸기 칸 ──
  var rq = document.querySelector("[data-request]");
  if (rq) (function () {
    var cfg = JSON.parse($(rq, "[data-request-cfg]").textContent);
    var el = function (id) { return document.getElementById(id); };
    var btn = $(rq, 'button[type="submit"]'), name = btn.textContent, status = $(rq, "[data-rq-status]"), copyBox = $(rq, "[data-rq-copy]"), detailWrap = $(rq, "[data-detail]");
    var busy = false;
    if (NO.test(param("no").toUpperCase())) el("rq-no").value = param("no").toUpperCase();
    function what() { var r = rq.querySelector('input[name="what"]:checked'); return r ? r.value : ""; }
    rq.addEventListener("change", function () { detailWrap.hidden = what() !== "change"; });
    function showCopy(text, failed) {
      status.textContent = failed ? cfg.copyLeadFail : cfg.copyLead;
      el("rq-text").value = text;
      copyBox.hidden = false;
      $(copyBox, "[data-copy]").focus();
    }
    $(copyBox, "[data-copy]").addEventListener("click", function () { copyFrom(el("rq-text"), $(copyBox, "[data-copy-status]"), cfg.copied, cfg.copyNo); });
    rq.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var d = { no: el("rq-no").value.trim().toUpperCase(), last4: el("rq-last4").value.trim(), what: what(), detail: el("rq-detail").value.trim() };
      var bad = [];
      function mark(input, err, msg) { setErr(input, err, msg); if (msg) bad.push(input || rq.querySelector('input[name="what"]')); }
      mark(el("rq-no"), el("rq-no-err"), d.no ? "" : cfg.errors.no);
      mark(el("rq-last4"), el("rq-last4-err"), /^\d{4}$/.test(d.last4) ? "" : cfg.errors.last4);
      mark(null, el("rq-what-err"), d.what ? "" : cfg.errors.what);
      mark(el("rq-detail"), el("rq-detail-err"), d.what === "change" && !d.detail ? cfg.errors.detail : "");
      if (bad.length) { bad[0].focus(); return; }
      var X = cfg.text, lines = [X[d.what], X.no.replace("{v}", d.no), X.last4.replace("{v}", d.last4)];
      if (d.what === "change") lines.push(X.detail.replace("{v}", d.detail));
      var text = lines.join("\n");
      copyBox.hidden = true;
      if (el("rq-website").value && cfg.endpoint) { status.textContent = cfg.ok; return; }
      if (!cfg.endpoint || !window.fetch) { showCopy(text, false); return; }
      busy = true; btn.disabled = true; btn.textContent = cfg.sending; status.textContent = cfg.sending;
      post(cfg.endpoint, { type: "request", v: 1, what: d.what, no: d.no, last4: d.last4, detail: d.what === "change" ? d.detail : "", sentAt: new Date().toISOString(), page: location.href, hp: el("rq-website").value }).then(function () {
        busy = false; btn.disabled = false; btn.textContent = name;
        status.textContent = cfg.ok;
        el("rq-detail").value = "";
      }, function () {
        busy = false; btn.disabled = false; btn.textContent = name;
        showCopy(text, true);
      });
    });
  })();
})();
