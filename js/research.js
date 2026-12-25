/* Research tab. */
"use strict";

// ---------- Research ----------
// The folder holds a dated copy of every report for every day. The list shows each report once, newest
// copy first, and older copies sit behind the Version menu, so 240 files read as about 40 documents.
const REPORTS = {
  autopsy: ["Script autopsy", "every video's script against its retention"],
  hooks: ["Hook library", "openings that worked, own and competitor"],
  ideas: ["Ideas from outliers", "what broke out for other channels"],
  copy: ["What competitors win with", "topics they have and you have not made"],
  searchgaps: ["Search gaps", "search demand nothing of yours serves"],
  evergreen: ["Library, evergreen", "old videos still earning"],
  distribution: ["Off-platform distribution", "WhatsApp, Google and other outside links"],
  titles: ["Titles and thumbnails", "patterns in what got clicked"],
  timing: ["Posting times", "when uploads do best"],
  crosspromo: ["Cross-promotion", "channels worth approaching"],
  flip: ["Flip queue", "counter-channel videos to answer"],
  species: ["Species baselines", "what each kind of Short usually does"],
  coldtest: ["Cold-test log", "how uploads did with strangers"],
  inbox: ["Comment inbox", "comments worth a reply"],
  growth: ["Growth", "where subscribers came from"],
  gsc: ["Website search", "Google impressions and clicks for itiha.info"],
  "path-to-100k": ["Path to 1 lakh", "the plan behind the goal"],
  instagram: ["Instagram report", "reels and the account"],
  iggrowth: ["Instagram growth", "what wins followers"],
  igposts: ["Instagram feed posts", "carousels and images"],
  crossplatform: ["Instagram x YouTube", "the same scripts on both"],
  "instagram-whats-working": ["Instagram, what is working", "a one-off read"],
  scriptcheck: ["Script check, all recent", "retention against script"],
};
const deslug = (s) => { const t = String(s).replace(/-/g, " ").replace(/ s /g, "'s ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
// A one-off's name comes from its own first heading, with the report-type prefix and quotes removed;
// the file name is only the fallback.
const headName = (f, fallback) => {
  const h = String(f.heading || "").replace(/^(Gate|Keyword research|Idea research|Titles and description|Post-mortem):\s*/i, "").replace(/^["“](.*)["”]$/, "$1").trim();
  return h || fallback;
};
function researchDocs() {
  const d = state.data.research || {};
  const map = new Map();
  const add = (group, key, title, sub, f, date) => {
    const id = `${group}:${key}`;
    if (!map.has(id)) map.set(id, { id, group, title, sub, versions: [] });
    map.get(id).versions.push({ name: f.name, date, size: f.size, mtime: f.mtime });
  };
  for (const f of d.briefs || []) {
    const n = f.name.replace(/\.md$/i, ""); let m;
    if ((m = n.match(/^(\d{4}-\d{2}-\d{2})$/))) add("Briefs", "daily", "Daily brief", "decisions and the evidence for them", f, m[1]);
    else if ((m = n.match(/^weekly-(\d{4}-\d{2}-\d{2})$/))) add("Briefs", "weekly", "Weekly roll-up", "what shipped and whether the advice was taken", f, m[1]);
    else { m = n.match(/^(.*?)-?(\d{4}-\d{2}-\d{2})$/); add("One-offs", n, headName(f, deslug(m ? m[1] : n)), "", f, m ? m[2] : String(f.mtime).slice(0, 10)); }
  }
  for (const f of d.research || []) {
    const m = f.name.replace(/\.md$/i, "").match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
    if (!m) { add("One-offs", f.name, deslug(f.name.replace(/\.md$/i, "")), "", f, String(f.mtime).slice(0, 10)); continue; }
    const [, date, rest] = m; let k;
    if (REPORTS[rest]) add("Reports", rest, REPORTS[rest][0], REPORTS[rest][1], f, date);
    else if ((k = rest.match(/^gate-(.+)$/))) add("Topic checks", k[1], headName(f, deslug(k[1])), "", f, date);
    else if ((k = rest.match(/^(idea|keyword)-(.+)$/))) add("Idea and keyword tests", rest, headName(f, deslug(k[2])), k[1] === "idea" ? "idea test" : "keyword research", f, date);
    else if ((k = rest.match(/^(scriptcheck|postmortem)-(.+)$/))) add("Post-mortems", rest, k[1] === "scriptcheck" ? (f.video_title || `Script check ${k[2]}`) : headName(f, deslug(k[2])), k[1] === "scriptcheck" ? "script check" : "post-mortem", f, date);
    else add("One-offs", rest, headName(f, deslug(rest)), "", f, date);
  }
  const docs = [...map.values()];
  for (const x of docs) { x.versions.sort((a, b) => b.date.localeCompare(a.date) || String(b.mtime).localeCompare(String(a.mtime))); x.date = x.versions[0].date; }
  return docs;
}
const RES_GROUPS = ["Briefs", "Reports", "Topic checks", "Idea and keyword tests", "Post-mortems", "One-offs"];
async function loadResearch() {
  state.data.research = await api("/api/research");
  state.resDocs = researchDocs();
  state.resOpen = {};
  $("#res-filter").addEventListener("input", (e) => { state.resFilter = e.target.value.trim().toLowerCase(); renderResearchList(); });
  $("#res-files").addEventListener("click", (e) => {
    const more = e.target.closest("button[data-more]");
    if (more) { state.resOpen[more.dataset.more] = !state.resOpen[more.dataset.more]; renderResearchList(); return; }
    const b = e.target.closest("button[data-doc]"); if (b) openResearch(b.dataset.doc);
  });
  $("#res-ver").addEventListener("change", (e) => openResearch(state.resCurrent, e.target.value));
  $("#res-toc-list").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-h]"); if (!b) return;
    const h = $$("#res-doc h2")[Number(b.dataset.h)]; if (h) h.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  renderResearch();
  const first = state.resDocs.find((x) => x.id === "Briefs:daily") || state.resDocs[0];
  if (first) openResearch(first.id);
  else $("#res-doc").innerHTML = `<p class="empty">No briefs or reports written yet. They appear after the first refresh.</p>`;
}
function renderResearch() { if (state.resDocs) renderResearchList(); }
function renderResearchList() {
  const q = state.resFilter || "", LIMIT = 6;
  const today = new Date().toISOString().slice(0, 10);
  const old = (date) => (Date.parse(today) - Date.parse(date)) / 864e5 > 14;
  $("#res-files").innerHTML = RES_GROUPS.map((g) => {
    let list = state.resDocs.filter((x) => x.group === g && (!q || `${x.title} ${x.sub}`.toLowerCase().includes(q)));
    if (!list.length) return "";
    const order = Object.keys(REPORTS), pos = (x) => { const i = order.indexOf(x.id.split(":")[1]); return i < 0 ? 99 : i; };
    list.sort((a, b) => (g === "Reports" ? pos(a) - pos(b) : g === "Briefs" ? 0 : b.date.localeCompare(a.date)));
    const all = q || state.resOpen[g] || list.length <= LIMIT + 1;
    const shown = all ? list : list.slice(0, LIMIT);
    return `<h3>${esc(g)} <span>${list.length}</span></h3>` + shown.map((x) => `<button type="button" data-doc="${esc(x.id)}" class="${x.id === state.resCurrent ? "active" : ""}">
      <span class="res-name">${esc(x.title)}</span>
      <span class="when">${x.sub ? `${esc(x.sub)} · ` : ""}<i class="${old(x.date) ? "stale" : ""}">${esc(fmtDay(x.date))}</i>${x.versions.length > 1 ? ` · ${x.versions.length} versions` : ""}</span></button>`).join("")
      + (q || list.length <= LIMIT + 1 ? "" : `<button type="button" class="res-more" data-more="${esc(g)}">${state.resOpen[g] ? "Show fewer" : `Show all ${list.length}`}</button>`);
  }).join("") || `<p class="hint res-none">Nothing matches “${esc(q)}”.</p>`;
}
async function openResearch(id, name) {
  const x = (state.resDocs || []).find((d) => d.id === id); if (!x) return;
  const v = x.versions.find((w) => w.name === name) || x.versions[0];
  state.resCurrent = id;
  $$("#res-files button[data-doc]").forEach((b) => b.classList.toggle("active", b.dataset.doc === id));
  $("#res-head").hidden = false;
  $("#res-title").textContent = x.title;
  $("#res-sub").textContent = `${fmtDay(v.date)}${v !== x.versions[0] ? ", an older version" : ""} · ${v.size > 1e6 ? (v.size / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(v.size / 1024)) + " KB"}`;
  $("#res-ver-wrap").hidden = x.versions.length < 2;
  $("#res-ver").innerHTML = x.versions.map((w, i) => `<option value="${esc(w.name)}" ${w === v ? "selected" : ""}>${esc(fmtDay(w.date))}${i === 0 ? " (newest)" : ""}</option>`).join("");
  const doc = $("#res-doc"), toc = $("#res-toc");
  toc.hidden = true; toc.open = false;
  doc.innerHTML = `<p class="empty">Loading…</p>`;
  try {
    const r = await api(`/api/research/file?name=${encodeURIComponent(v.name)}`);
    if (state.resCurrent !== id) return;
    doc.innerHTML = typeof marked !== "undefined" ? marked.parse(r.markdown || "") : `<pre>${esc(r.markdown)}</pre>`;
    doc.querySelectorAll("a[href]").forEach((a) => { a.target = "_blank"; a.rel = "noopener"; });
    doc.querySelectorAll("table").forEach((t) => { const w = document.createElement("div"); w.className = "table-wrap"; t.replaceWith(w); w.appendChild(t); });
    const hs = $$("#res-doc h2");
    if (hs.length >= 3) {
      toc.hidden = false;
      $("#res-toc-sum").textContent = `Jump to a section (${hs.length})`;
      $("#res-toc-list").innerHTML = hs.slice(0, 60).map((h, i) => `<button type="button" class="chip-btn" data-h="${i}">${esc(truncate(h.textContent, 48))}</button>`).join("");
    }
    doc.scrollTop = 0;
  } catch (e) { doc.innerHTML = `<p class="error">Could not load ${esc(v.name)}: ${esc(e.message)}</p>`; }
}
