/* ============================================================
   Projects — terminal file browser
   desktop: hover / focus / arrow keys pick a row → preview pane on the
            right "decodes" its bitmap into the clean image
   phones:  tap a row to open it in place (accordion)
   filters: [all] research awards open-source, with live renumbering
   ============================================================ */
(() => {
  const sec = document.getElementById("projects");
  if (!sec) return;

  const items = [...sec.querySelectorAll(".prj-item")];
  const grid = sec.querySelector(".prj-grid");
  const count = sec.querySelector(".prj-count");
  const filters = [...sec.querySelectorAll(".prj-filters button")];
  const wide = matchMedia("(min-width: 900px)");
  const play = (li, on, restart) =>
    window.DitherThumbs && window.DitherThumbs.play(li.querySelector(".prj-img"), on, restart);

  let active = null, seen = false, resolveTimer;
  const visibleItems = () => items.filter((li) => !li.hidden);

  function fitHeight() {
    // the preview pane is absolutely positioned; make sure the box grows to fit it
    grid.style.minHeight = wide.matches && active ? active.querySelector(".prj-detail").offsetHeight + "px" : "";
  }

  function activate(li) {
    if (active === li) return;
    if (active) {
      active.classList.remove("is-active");
      active.querySelector(".prj-row").setAttribute("aria-expanded", "false");
      play(active, false);
    }
    active = li;
    clearTimeout(resolveTimer);
    if (!li) return fitHeight();
    li.classList.add("is-active");
    li.querySelector(".prj-row").setAttribute("aria-expanded", "true");
    fitHeight();
    // show the coarse bitmap for a beat, then decode it into the image
    play(li, false, true);
    resolveTimer = setTimeout(() => play(li, true), 160);
  }

  items.forEach((li) => {
    const row = li.querySelector(".prj-row");
    row.addEventListener("click", () => {
      if (wide.matches) return activate(li);
      activate(active === li ? null : li); // accordion toggle
      if (active === li) setTimeout(() => li.scrollIntoView({ block: "nearest", behavior: "smooth" }), 30);
    });
    row.addEventListener("pointerenter", (e) => wide.matches && e.pointerType === "mouse" && activate(li));
    row.addEventListener("focus", () => wide.matches && activate(li));
  });

  // ↑ / ↓ move between visible rows
  sec.querySelector(".prj-list").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const vis = visibleItems(), i = vis.indexOf(e.target.closest(".prj-item"));
    const next = vis[Math.max(0, Math.min(vis.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) { e.preventDefault(); next.querySelector(".prj-row").focus(); }
  });

  function applyFilter(f) {
    filters.forEach((b) => b.classList.toggle("is-on", b.dataset.filter === f));
    let n = 0;
    items.forEach((li) => {
      const show = f === "all" || li.dataset.cat.split(" ").includes(f);
      li.hidden = !show;
      if (show) li.querySelector(".prj-idx").textContent = String(++n).padStart(2, "0");
    });
    if (count) count.textContent = `${n} item${n === 1 ? "" : "s"}`;
    if (active && active.hidden) activate(null);
    if (wide.matches && !active) activate(visibleItems()[0] || null);
  }
  filters.forEach((b) => b.addEventListener("click", () => applyFilter(b.dataset.filter)));
  applyFilter("all");

  // first decode plays when the section actually comes into view (desktop)
  activate(null);
  new IntersectionObserver(([e]) => {
    if (!e.isIntersecting || seen) return;
    seen = true;
    if (wide.matches) activate(visibleItems()[0]);
  }, { threshold: 0.25 }).observe(grid);

  wide.addEventListener("change", () => {
    const keep = active;
    activate(null);
    if (wide.matches) activate(keep || visibleItems()[0]);
  });
  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(fitHeight, 150); });
})();
