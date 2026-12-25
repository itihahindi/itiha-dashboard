/* Which function loads and redraws each tab, then the first page. Loaded last: it names functions from every other file. */
"use strict";

// ---------- boot ----------
const loaders = { brief: loadBrief, goal: loadGoal, search: loadSearch, overview: loadOverview, videos: loadVideos, competitors: loadCompetitors, ideas: loadIdeas, audience: loadAudience, research: loadResearch, instagram: loadInstagram, intel: loadIntel };
const renderers = { brief: renderBrief, goal: renderGoal, search: renderSearch, overview: renderOverview, videos: renderVideos, competitors: renderCompetitors, ideas: renderIdeas, audience: renderAudience, research: renderResearch, instagram: renderInstagram, intel: renderIntel };

if (typeof echarts === "undefined") {
  document.body.insertAdjacentHTML("afterbegin", `<div class="error">ECharts failed to load from the CDN. Charts need network access once; tables still work.</div>`);
  window.echarts = { init: () => ({ setOption() {}, resize() {}, dispose() {}, isDisposed: () => false }) };
}
// Sortable headers are only mouse targets in the markup; give them a role, a tab stop and Enter/Space so
// the tables can be re-sorted without a pointer. Their existing click handlers do the work.
$$("table.data th[data-key]").forEach((th) => {
  th.tabIndex = 0;
  th.setAttribute("role", "button");
  th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); th.click(); } });
});

let initial = (location.hash || "").slice(1);
// The Brief tab is the front page: the owner opens the browser to read today's brief, so a bare URL lands
// there. A hash still deep-links any tab.
if (!loaders[initial] || HIDDEN_TABS.includes(initial)) initial = "brief";
activate(initial);
if (initial !== "goal") loadGoalStrip();
window.addEventListener("hashchange", () => { const t = location.hash.slice(1); if (loaders[t] && !HIDDEN_TABS.includes(t) && !$(`#tab-${t}.active`)) activate(t); });
pollStatus();
