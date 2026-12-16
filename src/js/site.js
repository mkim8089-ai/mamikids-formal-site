// 화면의 작은 움직임. 자바스크립트가 꺼져 있어도 글과 링크, 옷과 사진은 다 보인다.
// 1. 휴대폰의 '메뉴' 단추  2. 옷 목록의 걸러 보기  3. 옷 상세의 사진 넘기기, 크게 보기, 호수 고르기, 주소 보내기, 붙어 따라오는 단추
(function () {
  function each(root, sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }

  // 1. 메뉴 단추(펼치고 접기, Esc 로 접기)
  (function () {
    var btn = document.querySelector("[data-menu-btn]");
    var panel = document.getElementById("panel");
    if (!btn || !panel) return;
    function set(open) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      panel.hidden = !open;
    }
    btn.addEventListener("click", function () {
      set(btn.getAttribute("aria-expanded") !== "true");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && btn.getAttribute("aria-expanded") === "true") {
        set(false);
        btn.focus();
      }
    });
    // 넓은 화면으로 바뀌면 펼친 메뉴를 접는다(넓은 화면에는 메뉴 줄이 따로 있다).
    var wide = window.matchMedia("(min-width: 960px)");
    var onWide = function () { if (wide.matches) set(false); };
    if (wide.addEventListener) wide.addEventListener("change", onWide);
  })();

  // 2. 걸러 보기: 묶음마다 하나만 고른다(다시 누르면 풀림). 고른 조건은 딱지와 벌 수로 보이고 주소의 물음표 뒤에도 적힌다.
  //    그래서 걸러 본 주소를 보내면 걸러진 채로 열린다(docs/설계/메뉴와페이지.md 4-2).
  each(document, "[data-list]", function (sec) {
    var filter = sec.querySelector(".filter");
    if (!filter) return;
    var cards = Array.prototype.slice.call(sec.querySelectorAll(".list-cards > li"));
    var groups = Array.prototype.slice.call(sec.querySelectorAll(".fgroup"));
    var count = sec.querySelector(".count"), chips = sec.querySelector(".chips"), clear = sec.querySelector(".clear");
    var empty = sec.querySelector(".empty"), list = sec.querySelector(".list-cards");
    var moreBtn = sec.querySelector(".fmore-btn"), more = sec.querySelector(".fmore");
    var t = sec.dataset;
    function picked() {
      var p = {};
      groups.forEach(function (g) { var b = g.querySelector('[aria-pressed="true"]'); if (b) p[g.dataset.group] = b; });
      return p;
    }
    function draw(write) {
      var p = picked(), keys = Object.keys(p), n = 0;
      cards.forEach(function (li) {
        var ok = keys.every(function (k) { return (li.getAttribute("data-" + k) || "").split(" ").indexOf(p[k].dataset.v) > -1; });
        li.hidden = !ok;
        if (ok) n++;
      });
      count.textContent = t.tCount.replace("{n}", n);
      chips.textContent = "";
      keys.forEach(function (k) {
        var b = document.createElement("button"), x = document.createElement("i"), s = document.createElement("span");
        b.type = "button"; b.className = "chip"; b.dataset.k = k;
        b.appendChild(document.createTextNode(p[k].textContent));
        x.setAttribute("aria-hidden", "true"); b.appendChild(x);
        s.className = "vh"; s.textContent = " " + t.tRemove; b.appendChild(s);
        chips.appendChild(b);
      });
      clear.hidden = keys.length === 0;
      empty.hidden = n > 0;
      list.hidden = n === 0;
      if (moreBtn) {
        var inMore = keys.filter(function (k) { return more.contains(p[k]); }).length;
        moreBtn.textContent = inMore ? t.tMorePicked.replace("{n}", inMore) : t.tMore;
      }
      if (write) {
        try {
          var q = keys.map(function (k) { return k + "=" + encodeURIComponent(p[k].dataset.v); }).join("&");
          history.replaceState(null, "", location.pathname + (q ? "?" + q : ""));
        } catch (e) { /* 주소를 못 고쳐도 걸러 보기는 그대로 된다 */ }
      }
    }
    function reset(k) {
      groups.forEach(function (g) {
        if (!k || g.dataset.group === k) each(g, ".fbtn", function (b) { b.setAttribute("aria-pressed", "false"); });
      });
      draw(true);
    }
    sec.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      if (b.classList.contains("fbtn")) {
        var on = b.getAttribute("aria-pressed") === "true";
        each(b.closest(".fgroup"), ".fbtn", function (x) { x.setAttribute("aria-pressed", "false"); });
        if (!on) b.setAttribute("aria-pressed", "true");
        draw(true);
      } else if (b.classList.contains("chip")) {
        reset(b.dataset.k);
        (clear.hidden ? filter.querySelector(".fbtn") : clear).focus();
      } else if (b.classList.contains("clear") || b.classList.contains("clear-all")) {
        reset();
        filter.querySelector(".fbtn").focus();
      } else if (b === moreBtn) {
        var open = moreBtn.getAttribute("aria-expanded") === "true";
        moreBtn.setAttribute("aria-expanded", open ? "false" : "true");
        more.hidden = open;
      }
    });
    // 조건이 적힌 주소로 바로 열었을 때
    try {
      location.search.slice(1).split("&").forEach(function (kv) {
        var a = kv.split("="), g = sec.querySelector('.fgroup[data-group="' + a[0].replace(/[^a-z]/g, "") + '"]');
        if (!g) return;
        var b = g.querySelector('.fbtn[data-v="' + decodeURIComponent(a[1] || "").replace(/[^a-z0-9-]/gi, "") + '"]');
        if (!b) return;
        b.setAttribute("aria-pressed", "true");
        if (more && more.contains(b)) { more.hidden = false; moreBtn.setAttribute("aria-expanded", "true"); }
      });
    } catch (e) { /* 주소를 읽지 못하면 걸러 보지 않은 채로 연다 */ }
    draw(false);
  });

  // 3. 옷 상세
  each(document, "[data-pd]", function (pd) {
    // 사진: 한 장씩 보인다. 앞뒤 단추, 작은 사진, 손가락으로 옆으로 밀기
    var shots = Array.prototype.slice.call(pd.querySelectorAll(".shot-list > li"));
    var thumbs = Array.prototype.slice.call(pd.querySelectorAll(".thumbs button"));
    var now = pd.querySelector(".now"), box = pd.querySelector(".shots"), zoomBtn = pd.querySelector(".zoom-btn"), model = pd.querySelector(".model");
    var cur = 0;
    function show(i) {
      cur = (i + shots.length) % shots.length;
      shots.forEach(function (li, k) { li.classList.toggle("on", k === cur); });
      thumbs.forEach(function (b, k) { b.setAttribute("aria-current", k === cur ? "true" : "false"); });
      if (now) now.textContent = cur + 1;
      var im = shots[cur].querySelector("img");
      if (zoomBtn) zoomBtn.hidden = !im.dataset.zoom;
      if (model) { model.textContent = im.dataset.model || ""; model.hidden = !im.dataset.model; }
    }
    each(pd, ".shot-nav.prev", function (b) { b.addEventListener("click", function () { show(cur - 1); }); });
    each(pd, ".shot-nav.next", function (b) { b.addEventListener("click", function () { show(cur + 1); }); });
    thumbs.forEach(function (b, k) { b.addEventListener("click", function () { show(k); }); });
    if (shots.length > 1) {
      var x0 = null;
      box.addEventListener("touchstart", function (e) { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
      box.addEventListener("touchend", function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0;
        x0 = null;
        if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }

    // 크게 보기: 화면 가득 띄우고, 사진을 누르면 두 배로 커진다. 큰 원본이 있는 사진만.
    var zoom = pd.querySelector(".zoom");
    if (zoom && zoomBtn) {
      var zimg = zoom.querySelector("img");
      zoomBtn.addEventListener("click", function () {
        var im = shots[cur].querySelector("img");
        zimg.src = im.dataset.zoom; zimg.alt = im.alt; zimg.classList.remove("big");
        if (zoom.showModal) zoom.showModal(); else zoom.setAttribute("open", "");
      });
      zoom.querySelector(".zoom-close").addEventListener("click", function () { if (zoom.close) zoom.close(); else zoom.removeAttribute("open"); });
      zimg.addEventListener("click", function () { zimg.classList.toggle("big"); });
    }

    // 호수: 하나만 고른다. 고른 호수는 신청 주소에 적히고, 대여가 안 되는 호수를 고르면 '대여 예약 신청'이, 구매가 안 되는 호수를 고르면 '구매하기'가 빠진다.
    // 카페24 화면에는 고른 호수가 넘어가지 않는다(거기서 다시 고른다).
    var sizes = Array.prototype.slice.call(pd.querySelectorAll(".sbtn")), note = pd.querySelector(".size-note");
    function apply() {
      var b = pd.querySelector('.sbtn[aria-pressed="true"]');
      var rent = !b || b.dataset.rent === "1", buy = !b || b.dataset.buy === "1";
      each(pd, "a.buy, .buy-note", function (a) { a.hidden = !buy; });
      each(pd, "a.rent", function (a) {
        a.hidden = !rent;
        a.setAttribute("href", a.dataset.base + (b ? "&size=" + encodeURIComponent(b.dataset.v) : ""));
      });
      if (note) note.textContent = b ? b.dataset.note : "";
    }
    sizes.forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("aria-disabled") === "true") { if (note) note.textContent = b.dataset.note; return; }
        var on = b.getAttribute("aria-pressed") === "true";
        sizes.forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
        if (!on) b.setAttribute("aria-pressed", "true");
        apply();
      });
    });

    // 주소 보내기: 휴대폰은 보내기 창을 띄우고, 없으면 주소를 복사한다
    each(pd, ".share", function (sb) {
      sb.addEventListener("click", function () {
        var msg = pd.querySelector(".share-msg"), url = location.href.split("#")[0];
        function ok() { msg.textContent = pd.dataset.tShareOk; }
        function no() { msg.textContent = pd.dataset.tShareNo; }
        try {
          if (navigator.share) navigator.share({ title: document.title, url: url }).catch(function () {});
          else if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, no);
          else no();
        } catch (e) { no(); }
      });
    });

    // 휴대폰: 본문의 단추 묶음이 화면 밖으로 나가면 아래에 단추가 붙어 따라온다
    var bar = pd.querySelector(".buybar"), cta = pd.querySelector(".cta");
    if (bar && cta) {
      if ("IntersectionObserver" in window) new IntersectionObserver(function (en) { bar.hidden = en[0].isIntersecting; }, { threshold: 0 }).observe(cta);
      else bar.hidden = false;
    }
  });
})();
