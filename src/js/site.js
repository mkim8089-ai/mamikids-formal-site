// 화면의 작은 움직임. 자바스크립트가 꺼져 있어도 글과 링크는 다 보인다.
// D1: 휴대폰의 '메뉴' 단추(펼치고 접기, Esc 로 접기). 걸러 보기와 사진 넘기기는 D2 에서 더한다.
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
