/* Instagram tab. */
"use strict";

// ---------- Instagram ----------
// A separate surface, not a YouTube input: every number rendered here stays here. Feed posts are judged
// by followers won, never by reach, and reels by the skip gate, because Instagram reports no follows on reels.
async function loadInstagram() {
  const [data, reco] = await Promise.all([
    api("/api/instagram"),
    api("/api/instagram/recommendations").catch((e) => ({ items: [], error: e.message || String(e) })),
  ]);
  state.data.instagram = data;
  state.data.igReco = reco;
  $$("#ig-posts th[data-key]").forEach((th) => th.addEventListener("click", () => {
    const key = th.dataset.key;
    if (state.igSort.key === key) state.igSort.asc = !state.igSort.asc;
    else state.igSort = { key, asc: key === "opening" || key === "date" };
    renderIgPosts();
  }));
  $("#ig-do-all").addEventListener("click", () => { state.igDoAll = !state.igDoAll; renderIgDo(); });
  $("#ig-reel-view").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (!b) return;
    state.igReelView = b.dataset.view;
    $$("#ig-reel-view button").forEach((x) => x.classList.toggle("active", x === b));
    renderIgReels();
  });
  $("#ig-skip-fold").addEventListener("toggle", (e) => { if (e.target.open) renderIgSkip(); });
  renderInstagram();
}
function renderInstagram() {
  renderIgHeader(); renderIgDo(); renderIgGrowth(); renderIgReels(); renderIgCands(); renderIgPosts(); renderIgTrap();
  if ($("#ig-skip-fold").open) renderIgSkip();
}
const igTile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;

function renderIgHeader() {
  const d = state.data.instagram || {};
  const a = d.account || {}, g = d.growth || {}, og = g.observed_growth || null, s = d.reel_stats || {};
  const best = (g.cells || []).filter((c) => !c.thin).sort((x, y) => y.median_follows - x.median_follows)[0];
  const rest = best ? (g.cells || []).filter((c) => !c.thin && c !== best).sort((x, y) => y.median_follows - x.median_follows)[0] : null;
  $("#ig-tiles").innerHTML = [
    igTile("Followers", esc(fmtFull(a.followers)), `${a.username ? `@${esc(a.username)}` : ""}${a.fetched_at ? `, read ${esc(ago(a.fetched_at))}` : ""}`),
    og ? igTile("Growing", `+${esc(fmtFull(Math.round(og.per_day)))} a day`, `over the last ${esc(og.days)} days; ${esc(og.attributed_share_pct)}% traced to feed posts`, og.per_day > 0 ? "good" : "bad") : "",
    best ? igTile("Best kind of post", `${esc(fmtFull(Math.round(best.median_follows)))} followers`, `a typical ${esc(best.label.replace(/^Carousel, /, "carousel, "))}${rest ? `; next best wins ${esc(fmtFull(Math.round(rest.median_follows)))}` : ""}`) : "",
    s.rated ? igTile("Reels past the gate", `${esc(s.pass_gate)} of ${esc(s.rated)}`, `open under ${esc(s.gate_pct)}% skip; the median reel loses ${esc(s.median_skip_pct)}%`, s.pass_gate / s.rated < 0.5 ? "warn" : "good") : "",
  ].join("");
}

function renderIgDo() {
  const r = state.data.igReco || {};
  const body = $("#ig-do-body"), all = $("#ig-do-all");
  const items = r.items || [];
  if (!items.length) {
    body.innerHTML = `<div class="empty">${esc(r.error || "No Instagram posts with insights yet. Run a refresh.")}</div>`; all.hidden = true;
    return;
  }
  const LIMIT = 3, max = Math.max(...items.map((x) => Number(x.at_stake) || 0), 1);
  $("#ig-do-meta").textContent = r.source === "ig_growth" ? "ordered by followers a month at stake at the current pace of posting" : "";
  const shown = state.igDoAll ? items : items.slice(0, LIMIT);
  body.innerHTML = shown.map((it) => {
    const less = it.verdict === "DO LESS", at = Number(it.at_stake) || 0;
    return `<div class="ig-move ${less ? "less" : "more"}">
      <div class="vtop"><span class="pill ${less ? "less" : "more"}">${less ? "Stop" : "Do more"}</span>${it.confidence ? `<span class="hint">${esc(it.confidence)} evidence${it.n ? `, ${esc(it.n)} posts` : ""}</span>` : ""}</div>
      <div class="vtitle">${esc(unmd(it.do))}</div>
      ${at ? `<div class="ig-stake"><b>+${esc(fmtFull(at))}</b> followers a month</div>${hbarHtml((at / max) * 100, less ? "bad" : "good")}` : `<div class="ig-stake small">${esc(unmd(it.number))}</div>`}
      <details class="ig-why"><summary>Why</summary><p>${esc(unmd(it.why))}</p></details>
    </div>`;
  }).join("");
  all.hidden = items.length <= LIMIT;
  all.textContent = state.igDoAll ? "Show the top three" : `Show all ${items.length}`;
}

function renderIgGrowth() {
  const d = state.data.instagram || {}, g = d.growth || {}, r = state.data.igReco || {};
  const empty = `<div class="empty">No feed posts with insights yet</div>`;
  const months = (g.follows_by_month || []).slice().reverse();
  const mMax = Math.max(...months.map((m) => m.follows), 1);
  const mName = (m) => { const dt = new Date(`${m}-15T12:00:00`); return Number.isNaN(dt.getTime()) ? m : dt.toLocaleDateString("en-GB", { month: "short", year: "numeric" }); };
  $("#ig-months").innerHTML = months.length ? months.map((m) => audRow(esc(mName(m.month)),
    `<b>${esc(fmtFull(m.follows))}</b> followers · ${esc(m.posts)} posts · ${esc(Number(m.per_1k).toFixed(1))} per 1,000 reached${m.mature ? "" : " · still counting"}`,
    (m.follows / mMax) * 100, m.mature ? "info" : "muted")).join("") : empty;
  $("#ig-months-meta").textContent = d.conversion && d.conversion.total_follows != null ? `${fmtFull(d.conversion.total_follows)} followers traced to carousels and images so far` : "";

  const cells = g.cells || [], cMax = Math.max(...cells.map((c) => c.median_follows), 1);
  $("#ig-cells").innerHTML = cells.length ? cells.map((c) => audRow(esc(c.label),
    `<b>${esc(fmtFull(Math.round(c.median_follows)))}</b> typical · ${esc(fmtFull(Math.round(c.mean_follows)))} average · ${esc(c.n)} posts${c.thin ? " · too few to trust" : ""}`,
    (c.median_follows / cMax) * 100, c.thin ? "muted" : cells.indexOf(c) === 0 ? "ink" : "info")).join("") : empty;

  const sc = r.scenarios || g.scenarios || [], sMax = Math.max(...sc.map((x) => x.expected_follows_per_month), 1);
  $("#ig-scen").innerHTML = sc.length ? sc.map((x) => `<div class="vrow"><div class="lever-top"><span class="lever-name">${esc(x.name)}</span>
    <span class="lever-num"><b>${esc(fmtFull(Math.round(x.expected_follows_per_month)))}</b>${x.vs_current_pct ? ` · ${x.vs_current_pct > 0 ? "+" : ""}${esc(Math.round(x.vs_current_pct))}%` : " · now"}</span></div>
    ${hbarHtml((x.expected_follows_per_month / sMax) * 100, x.vs_current_pct > 0 ? "good" : "ink", (x.floor_follows_per_month / sMax) * 100, `${fmtFull(Math.round(x.floor_follows_per_month))} if no post breaks out`)}</div>`).join("") : empty;
  const cal = g.scenario_calibration;
  $("#ig-months-note").textContent = `Instagram reports follows on carousels and images and never on reels, so every figure here is a lower bound. On the mix bars the tick is what a month yields if no post breaks out.`
    + (cal && cal.ratio > 1.05 ? ` The model ran ${Math.round((cal.ratio - 1) * 100)}% low against the last ${cal.months.length} full months, so read the gaps between the bars, not their levels.` : "");
}

function renderIgCands() {
  const d = state.data.instagram || {};
  const rows = (((d.posts_pack || {}).reel_candidates) || []).filter((c) => !c.covered).slice(0, 4);
  const max = Math.max(...rows.map((c) => c.per1k || 0), 1);
  $("#ig-cands").innerHTML = rows.length ? rows.map((c) => audRow(esc(truncate(c.caption, 64)),
    `<b>${esc(Number(c.per1k).toFixed(1))}</b> per 1,000 · ${esc(fmtFull(c.follows))} followers · ${esc(fmt(c.reach))} reach`, (c.per1k / max) * 100, "info", c.permalink || "")).join("")
    : `<div class="empty">Every converting carousel already has a reel</div>`;
}

function renderIgSkip() {
  const d = state.data.instagram || {}; const t = theme();
  const s = d.reel_stats || {};
  const gate = s.gate_pct || 45, bar = s.big_reach || 20000;
  const reels = (d.reels || []).filter((r) => r.skip_rate != null && (r.reach || 0) > 0);
  $("#ig-skip-meta").textContent = s.median_skip_pct != null
    ? `${s.rated} reels, median skip ${s.median_skip_pct}%; of the ${s.over_big} above ${fmt(bar)} reach the worst was ${s.worst_skip_over_big}%`
    : "";
  if (!reels.length) { chart("ig-skip", null, { empty: true, emptyText: "No reels with a skip rate yet" }); return; }
  const pt = (r) => ({ value: [r.skip_rate, r.reach], name: r.caption, permalink: r.permalink });
  const over = reels.filter((r) => (r.reach || 0) >= bar).map(pt);
  const under = reels.filter((r) => (r.reach || 0) < bar).map(pt);
  chart("ig-skip", {
    ...baseOption(t),
    tooltip: { ...baseOption(t).tooltip, trigger: "item", formatter: (p) => `${esc(truncate(p.data.name, 60))}<br>skip ${p.value[0]}%, reach ${fmtFull(p.value[1])}` },
    legend: { ...baseOption(t).legend, top: 0, data: [`Above ${fmt(bar)} reach`, "The rest"] },
    grid: { left: 8, right: 16, top: 34, bottom: 8, containLabel: true },
    xAxis: { type: "value", ...axisStyle(t), name: "skip rate", nameLocation: "middle", nameGap: 26, nameTextStyle: { color: t.muted, fontSize: 11 },
      axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => v + "%" }, splitLine: { show: false } },
    yAxis: valueAxis(t, { type: "log", logBase: 10, min: 100 }),
    series: [
      { name: "The rest", type: "scatter", data: under, symbolSize: 7, itemStyle: { color: t.comp, opacity: 0.55 } },
      { name: `Above ${fmt(bar)} reach`, type: "scatter", data: over, symbolSize: 10, itemStyle: { color: t.accent },
        // The gate is drawn on the winning series so its label sits on top: no reel has ever cleared the
        // reach bar from the right of this line.
        markLine: { silent: true, symbol: "none", lineStyle: { color: css("--bad"), type: "dashed", width: 1.5 },
          label: { show: true, color: t.ink2, fontSize: 11, formatter: `${gate}% gate` },
          data: [{ xAxis: gate }] },
        markArea: { silent: true, itemStyle: { color: css("--bad"), opacity: 0.06 }, data: [[{ xAxis: gate }, { xAxis: 100 }]] } },
    ],
  });
}

const igRate = (x) => (x === null || x === undefined ? "–" : Number(x).toFixed(1));
function igLink(row, text) {
  return row.permalink ? `<a href="${esc(row.permalink)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);
}

function renderIgPosts() {
  const d = state.data.instagram || {};
  const rows = (d.posts || []).slice();
  const c = d.conversion || {};
  const { key, asc } = state.igSort;
  rows.sort((a, b) => {
    const va = a[key] ?? (typeof a[key] === "string" ? "" : -Infinity), vb = b[key] ?? (typeof b[key] === "string" ? "" : -Infinity);
    const cc = typeof va === "string" ? va.localeCompare(vb) : Number(va) - Number(vb);
    return asc ? cc : -cc;
  });
  $$("#ig-posts th[data-key]").forEach((th) => { th.classList.toggle("sorted", th.dataset.key === key); th.classList.toggle("asc", th.dataset.key === key && asc); });
  $("#ig-posts-meta").textContent = rows.length ? `${rows.length} posts above 2,000 reach, the floor below which the rate is noise` : "";
  $("#ig-posts-note").textContent = c.min == null ? ""
    : `The conversion rate spans ${Number(c.min).toFixed(2)} to ${Number(c.max).toFixed(1)} follows per 1,000 reach, a ${Math.round(c.max / Math.max(c.min, 0.01))}x range, median ${c.median}. ${fmtFull(c.total_follows)} follows across all feed posts. Sorting this table by reach ranks it by noise.`;
  const tb = $("#ig-posts tbody");
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="7"><div class="empty">No rated feed posts yet. Run npm run ig -- --all.</div></td></tr>`; return; }
  const top = rows.length >= 4 ? rows.map((r) => r.per_1k).sort((a, b) => a - b)[Math.floor(0.75 * rows.length)] : Infinity;
  // 114 rows push everything below the fold, so the table opens at the top 25 and expands on request.
  const shown = state.igShowAll ? rows : rows.slice(0, 25);
  tb.innerHTML = shown.map((r) => `<tr class="${r.per_1k >= top ? "q-top" : ""}">
    <td class="num"><b>${igRate(r.per_1k)}</b></td>
    <td class="num" title="${fmtFull(r.follows)} follows">${fmtFull(r.follows)}</td>
    <td class="num hint" title="${fmtFull(r.reach)} accounts reached">${fmt(r.reach)}</td>
    <td class="num">${igRate(r.shares_per_1k)}</td>
    <td class="num">${r.cards == null ? "–" : r.cards}</td>
    <td>${esc(fmtDate(r.date))}</td>
    <td class="title">${igLink(r, truncate(r.opening, 90))}</td>
  </tr>`).join("");
  const more = $("#ig-posts-more");
  if (more) {
    more.innerHTML = rows.length > 25
      ? `<button type="button">${state.igShowAll ? `Show the top 25 only` : `Show all ${rows.length} posts`}</button>`
      : "";
    const btn = more.querySelector("button");
    if (btn) btn.addEventListener("click", () => { state.igShowAll = !state.igShowAll; renderIgPosts(); });
  }
}

function renderIgTrap() {
  const d = state.data.instagram || {};
  const rows = d.reach_trap || [];
  const tb = $("#ig-trap tbody");
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="6"><div class="empty">No feed posts yet</div></td></tr>`; return; }
  tb.innerHTML = rows.map((r) => `<tr>
    <td class="num" title="${fmtFull(r.reach)}">${fmt(r.reach)}</td>
    <td class="num">${fmt(r.follows)}</td>
    <td class="num ${r.per_1k != null && r.per_1k < 1 ? "below" : ""}">${igRate(r.per_1k)}</td>
    <td class="num">${r.cards == null ? "–" : r.cards}</td>
    <td>${esc(fmtDate(r.date))}</td>
    <td class="title">${igLink(r, truncate(r.opening, 90))}</td>
  </tr>`).join("");
}

function renderIgReels() {
  const d = state.data.instagram || {};
  const s = d.reel_stats || {};
  const gate = s.gate_pct || 45, bar = s.big_reach || 20000;
  const all = (d.reels || []).slice();
  const view = state.igReelView || "latest";
  const list = (view === "biggest" ? all.sort((a, b) => (b.reach || 0) - (a.reach || 0)) : all.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))).slice(0, 6);
  const el = $("#ig-reels");
  $("#ig-reels-meta").textContent = s.rated ? `judged on the opening: under ${gate}% skipping is a pass` : "";
  if (!list.length) { el.innerHTML = `<div class="empty">No reels yet</div>`; $("#ig-reels-note").textContent = ""; return; }
  el.innerHTML = list.map((r) => {
    const pass = r.skip_rate != null && r.skip_rate < gate;
    return `<div class="ocard">
    ${r.permalink ? `<a href="${esc(r.permalink)}" target="_blank" rel="noopener">` : ""}
    ${r.thumbnail ? `<img class="reel" loading="lazy" src="${esc(r.thumbnail)}" alt="" onerror="this.className='reel-ph';this.removeAttribute('src')">` : `<div class="reel-ph"></div>`}
    ${r.permalink ? `</a>` : ""}
    <div class="body">
      <div class="vtop"><span class="vmult-s ${r.skip_rate == null ? "" : pass ? "ahead" : "behind"}">${r.skip_rate == null ? "–" : esc(Math.round(r.skip_rate)) + "%"}</span><span class="hint">${r.skip_rate == null ? "no skip rate" : pass ? "skipped · passes" : "skipped · fails"}</span></div>
      <div class="title">${igLink(r, truncate(r.caption, 60))}</div>
      <div class="stats"><span title="${fmtFull(r.reach)} reach"><b>${esc(fmt(r.reach))}</b> reach</span><span>${esc(fmtDay(r.published_at))}</span></div>
    </div>
  </div>`; }).join("");
  const big = all.filter((r) => (r.reach || 0) >= bar && r.skip_rate != null);
  const bigPass = big.filter((r) => r.skip_rate < gate).length;
  $("#ig-reels-note").textContent = big.length ? `${bigPass} of the ${big.length} reels that passed ${fmt(bar)} reach opened under the gate. The median reel reaches ${fmtFull(((d.types || []).find((t) => t.type === "Reel") || {}).median_reach || 0)}.` : "";
}
