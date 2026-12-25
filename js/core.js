/* Shared by every tab: formatting, charts, the API reader, page state and the tab bar. Loaded first. */
"use strict";

// ---------- helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// The intel modules write Markdown emphasis into their verdict strings; this panel renders text, not HTML,
// so the markers would otherwise show up as literal asterisks.
const unmd = (s) => String(s ?? "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
const truncate = (s, n = 34) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const fmt = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "–";
  n = Number(n);
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "k";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};
const fmtFull = (n) => (n === null || n === undefined ? "–" : Number(n).toLocaleString("en-IN"));
// Headline numbers are read, not scanned: 25,614 beats 25.6k when there is room for it. Compact form is
// kept above a million, where the separators stop helping and start wrapping the tile.
const fmtTile = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) ? "–" : Math.abs(Number(n)) < 1e6 ? fmtFull(Math.round(Number(n))) : fmt(n));
const fmtDate = (iso) => { if (!iso) return "–"; const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" }); };
const fmtDateTime = (iso) => { if (!iso) return "–"; const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
const ago = (iso) => { if (!iso) return ""; const h = (Date.now() - Date.parse(iso)) / 36e5; return h < 1 ? `${Math.round(h * 60)} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };
const ytUrl = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;

const SLOTS = ["--s1", "--s3", "--s4", "--s5", "--s6", "--s7", "--s8"]; // s2 reserved for Itiha
const theme = () => ({
  ink: css("--ink"), ink2: css("--ink-2"), muted: css("--muted"), grid: css("--grid"), axis: css("--axis"),
  surface: css("--surface"), accent: css("--accent"), comp: css("--comp"), pos: css("--pos"), neg: css("--neg"),
  slots: SLOTS.map(css), s1: css("--s1"), s2: css("--s2"),
});

const charts = new Map(); // id -> echarts instance
function chart(id, option, { empty = false, emptyText = "No data yet" } = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  let inst = charts.get(id);
  if (empty) {
    if (inst) { inst.dispose(); charts.delete(id); }
    el.innerHTML = `<div class="empty">${esc(emptyText)}</div>`;
    return;
  }
  if (!inst || inst.isDisposed()) { el.innerHTML = ""; inst = echarts.init(el, null, { renderer: "canvas" }); charts.set(id, inst); }
  inst.setOption(option, true);
}
function baseOption(t) {
  return {
    textStyle: { fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", color: t.ink2 },
    color: t.slots,
    animationDuration: 300,
    tooltip: {
      backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 },
      confine: true, appendToBody: false,
    },
    legend: { textStyle: { color: t.ink2, fontSize: 11 }, itemWidth: 14, itemHeight: 8, icon: "roundRect", type: "scroll", pageTextStyle: { color: t.muted } },
    grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
  };
}
const axisStyle = (t) => ({
  axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false },
  axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true }, splitLine: { lineStyle: { color: t.grid } },
});
const valueAxis = (t, extra = {}) => ({ type: "value", ...axisStyle(t), axisLine: { show: false }, axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => fmt(v) }, ...extra });
const catAxis = (t, data, extra = {}) => ({ type: "category", data, ...axisStyle(t), splitLine: { show: false }, ...extra });

// A read-only copy made by `npm run cli -- share` sets ITIHA_STATIC: every read comes from a saved file, and
// nothing on the page can write, refresh or start a job.
const STATIC = window.ITIHA_STATIC || null;
const staticName = (p) => { const [a, q = ""] = p.replace(/^\/api\//, "").split("?"); const v = new URLSearchParams(q).values().next().value; return a.replace(/\//g, "_") + (v ? `__${String(v).replace(/[^\w.-]/g, "_")}` : ""); };
const HIDDEN_TABS = STATIC ? ["research", "search", ...(STATIC.hide || [])] : [];
if (STATIC) { document.documentElement.classList.add("static"); HIDDEN_TABS.forEach((t) => { const b = document.querySelector(`.tab[data-tab="${t}"]`); if (b) b.hidden = true; }); }
async function api(path) {
  const r = await fetch(STATIC ? `api/${staticName(path)}.json` : path, { cache: "no-store" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}
function showError(panelId, e) {
  const p = document.getElementById(panelId);
  const div = document.createElement("div");
  div.className = "error";
  div.textContent = `Could not load: ${e.message || e}`;
  p.prepend(div);
  console.error(e);
}

// ---------- state ----------
const state = {
  loaded: {}, data: {}, videoFormat: 0, sort: { key: "published_at", asc: false }, compLog: true, relative: false,
  intelSort: { long: { key: "published_at", asc: false }, short: { key: "published_at", asc: false } }, intelSelected: null, intelVideo: {},
  igSort: { key: "per_1k", asc: false }, igShowAll: false,
};

// ---------- tabs ----------
// One line per tab, saying which decision it serves. With seven tabs the first thing to get lost was
// "where am I and what is this screen for", and every one of these sentences is a rule from CLAUDE.md.
const PURPOSE = {
  brief: "",
  goal: "The road to 100,000 subscribers by 28 September 2027: where the channel stands against the path, what this month needs, and what the plan asks against what the channel has already done.",
  search: "Find where a name, place or phrase was said.",
  overview: "The last 90 days as trends: what the automatic checks flagged, then long-form and Shorts side by side, never added together. Today has the verdict; this is the picture behind it.",
  videos: "Your own uploads, one format at a time: how the latest did against your usual video, which ones bring subscribers, then the curves and the full list. Judge a launch on day three, not on day one.",
  competitors: "The Indian-history watchlist: who is growing fastest, which of their videos broke out against their own usual, and what went up in the last 48 hours.",
  ideas: "What beat its own channel's normal in the niche: views over that channel's own same-format median. Long-form and Shorts are separate lists.",
  audience: "Who watches and how they found you, one format at a time. Studio's “Browse features” is counted here inside the Home feed.",
  research: "Every brief and report, each listed once. Older copies are under Version.",
  instagram: "A separate platform, judged on followers, not reach. Nothing here may drive a YouTube decision.",
  intel: "Your mistakes video by video, with the moment viewers left and what the script said there; then what the script readings add up to.",
};

/**
 * Loading state. Every loader hits SQLite and some walk the whole catalogue, so a tab can sit blank for
 * seconds on its first open; a blank table reads as broken rather than as not-yet.
 */
function setBusy(tab, on) {
  const panel = document.getElementById(`tab-${tab}`);
  if (!panel) return;
  const existing = panel.querySelector(":scope > .loading-bar");
  if (!on) { if (existing) existing.remove(); return; }
  if (!existing) {
    const bar = document.createElement("div");
    bar.className = "loading-bar";
    bar.setAttribute("role", "status");
    bar.textContent = "Reading the database…";
    panel.prepend(bar);
  }
  $$(`#tab-${tab} table.data tbody`).forEach((tb) => { if (!tb.children.length) tb.innerHTML = `<tr><td colspan="12"><div class="empty">Loading…</div></td></tr>`; });
  $$(`#tab-${tab} .chart`).forEach((el) => { if (!el.children.length) el.innerHTML = `<div class="empty">Loading…</div>`; });
}

function activate(tab) {
  $$(".tab").forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1; // roving tabindex: one stop for the whole tablist, arrows move within it
  });
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
  const purpose = $("#purpose");
  if (purpose) purpose.textContent = PURPOSE[tab] || "";
  document.body.dataset.tab = tab; // Today draws the goal as its own tiles, so the strip in the bar hides there (style.css)
  try { localStorage.setItem("itiha.tab", tab); } catch { /* ignore */ }
  if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
  if (!state.loaded[tab]) {
    state.loaded[tab] = true;
    setBusy(tab, true);
    loaders[tab]().then(() => setBusy(tab, false)).catch((e) => { state.loaded[tab] = false; setBusy(tab, false); showError(`tab-${tab}`, e); });
  } else requestAnimationFrame(() => charts.forEach((c) => c.resize()));
}
const tabButtons = $$(".tab");
tabButtons.forEach((b, i) => {
  b.id = `tabbtn-${b.dataset.tab}`;
  b.setAttribute("aria-controls", `tab-${b.dataset.tab}`);
  b.addEventListener("click", () => activate(b.dataset.tab));
  b.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const jump = e.key === "Home" ? 0 : e.key === "End" ? tabButtons.length - 1 : null;
    if (!step && jump === null) return;
    e.preventDefault();
    const next = jump !== null ? jump : (i + step + tabButtons.length) % tabButtons.length;
    tabButtons[next].focus();
    activate(tabButtons[next].dataset.tab);
  });
});
window.addEventListener("resize", () => charts.forEach((c) => c.resize()));
const mq = window.matchMedia("(prefers-color-scheme: dark)");
mq.addEventListener?.("change", () => { Object.keys(state.loaded).forEach((k) => { if (state.loaded[k] && renderers[k]) renderers[k](); }); });
