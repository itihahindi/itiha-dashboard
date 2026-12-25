/* Videos tab. */
"use strict";

// ---------- Videos ----------
// One format at a time (owner rule: formats never mix). "Usual" is the median of the same format over 180 days,
// the same baseline the outlier score uses; conversion figures are the 90-day analytics window.
async function loadVideos() {
  state.data.videos = await api("/api/videos");
  $("#vid-format").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; state.videoFormat = Number(b.dataset.format); state.videoAll = false; $$("#vid-format button").forEach((x) => x.classList.toggle("active", x === b)); renderVideos(); });
  $("#vid-relative").addEventListener("change", (e) => { state.relative = e.target.checked; renderVideoCharts(); });
  $("#vid-all").addEventListener("click", () => { state.videoAll = !state.videoAll; renderVideoTable(); });
  $("#tab-videos").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lessons]");
    if (!b) return;
    state.intelSelected = b.dataset.lessons;
    state.mistakeFormat = state.videoFormat ? "short" : "long";
    const loaded = state.loaded.intel;
    activate("intel");
    if (loaded) selectIntel(b.dataset.lessons);
  });
  $$("#vid-table th[data-key]").forEach((th) => th.addEventListener("click", () => {
    const key = th.dataset.key;
    if (state.sort.key === key) state.sort.asc = !state.sort.asc; else state.sort = { key, asc: key === "title" };
    renderVideoTable();
  }));
  renderVideos();
}
const median = (xs) => { const a = xs.filter((x) => x != null && !Number.isNaN(Number(x))).map(Number).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
const ageDays = (iso) => (Date.now() - new Date(iso).getTime()) / 86400000;
/** The chosen format's videos and its baselines. */
function videoSet() {
  const d = state.data.videos || {};
  const rows = (d.videos || []).filter((v) => Number(v.is_short) === state.videoFormat);
  const base = rows.filter((v) => ageDays(v.published_at) >= 3 && ageDays(v.published_at) <= 180);
  return { rows, base, usualViews: median(base.map((v) => v.views)), usualConv: median(base.map((v) => v.subs_per_1k)), usualWatch: median(base.map((v) => v.avg_view_pct)) };
}
const multOf = (v) => (v.outlier_score == null ? null : Number(v.outlier_score));
const verdictOf = (v) => {
  if (ageDays(v.published_at) < 3) return ["too early", "watch"];
  const m = multOf(v);
  if (m == null) return ["no baseline", "watch"];
  return m >= 3 ? ["breakout", "ahead"] : m >= 1.2 ? ["above usual", "ahead"] : m >= 0.8 ? ["usual", "ontrack"] : ["below usual", "behind"];
};
const multText = (m) => (m == null ? "–" : `${m >= 10 ? m.toFixed(0) : m.toFixed(1)}x`);
function renderVideos() { renderVideoSummary(); renderVideoCharts(); renderVideoTable(); }
function renderVideoSummary() {
  const s = videoSet(), word = state.videoFormat ? "Short" : "long-form";
  $("#vid-basis").textContent = `${s.rows.length} ${state.videoFormat ? "Shorts" : "long-form videos"} · "usual" is the median of the ${s.base.length} published in the last 180 days`;
  const tile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;
  const judged = s.rows.filter((v) => ageDays(v.published_at) >= 3 && ageDays(v.published_at) <= 30);
  const beat = judged.filter((v) => (multOf(v) ?? 0) >= 1).length;
  const last = s.rows.find((v) => ageDays(v.published_at) >= 3) || s.rows[0];
  const lv = last ? verdictOf(last) : null;
  $("#vid-tiles").innerHTML = [
    last ? tile(`Latest ${word} to judge`, `${esc(multText(multOf(last)))} <span class="of">your usual</span>`, `${esc(truncate(last.title, 60))} · ${esc(fmtFull(last.views))} views`, lv[1] === "ahead" ? "good" : lv[1] === "behind" ? "bad" : "") : "",
    tile(`Your usual ${word}`, `${esc(s.usualViews == null ? "–" : fmtFull(Math.round(s.usualViews)))} <span class="of">views</span>`, `${s.usualWatch == null ? "" : `${esc(s.usualWatch.toFixed(0))}% watched · `}${s.usualConv == null ? "" : `${esc(s.usualConv.toFixed(1))} subscribers per 1,000 views`}`),
    tile("Last 30 days", `${beat} of ${judged.length} <span class="of">beat the usual</span>`, judged.length ? `${judged.length - beat} came in under it` : "nothing old enough to judge yet", !judged.length ? "" : beat * 2 >= judged.length ? "good" : "warn"),
  ].join("");

  // Latest six, each against the usual.
  const cmp = (x, usual, unit, digits = 0) => (x == null ? `<b>–</b>` : `<b>${esc(Number(x).toFixed(digits))}${unit}</b>${usual == null ? "" : ` <span class="${x >= usual ? "up" : "down"}">${x >= usual ? "▲" : "▼"}</span>`}`);
  $("#vid-latest").innerHTML = s.rows.slice(0, 6).map((v) => {
    const m = multOf(v), [label, cls] = verdictOf(v), early = label === "too early";
    const fill = m == null ? 0 : Math.min(100, (m / 3) * 100);
    return `<div class="vcard">
      <a href="${ytUrl(v.id)}" target="_blank" rel="noopener">${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" loading="lazy">` : `<div class="thumb-ph"></div>`}</a>
      <div class="vbody">
        <div class="vtop"><span class="vmult ${cls}">${early ? "–" : esc(multText(m))}</span><span class="pill ${cls}">${esc(label)}</span><span class="hint">${esc(fmtDate(v.published_at))}</span></div>
        ${hbarHtml(early ? 0 : fill, cls === "behind" ? "bad" : cls === "ahead" ? "good" : "info", 100 / 3, "1x, your usual video")}
        <div class="vtitle">${esc(v.title)}</div>
        <div class="vstats"><span>${`<b>${esc(fmt(v.views))}</b>`} views</span><span>${cmp(v.avg_view_pct, s.usualWatch, "%")} watched</span><span>${cmp(v.subs_per_1k, s.usualConv, "", 1)} subs /1k</span></div>
        ${early ? `<div class="hint">Under three days old. Judge it on day three.</div>` : `<button type="button" class="btn ghost" data-lessons="${esc(v.id)}">Where viewers dropped</button>`}
      </div></div>`;
  }).join("") || `<div class="empty">No videos in this format yet</div>`;

  // Conversion: the best, and the well-watched that do not convert. 90-day analytics window.
  const withConv = s.rows.filter((v) => v.subs_per_1k != null && v.analytics_views != null);
  const floor = median(withConv.map((v) => v.analytics_views)) ?? 0;
  const row = (v, max, cls) => `<div class="vrow"><div class="lever-top"><a class="lever-name" href="${ytUrl(v.id)}" target="_blank" rel="noopener">${esc(truncate(v.title, 62))}</a><span class="lever-num"><b>${esc(Number(v.subs_per_1k).toFixed(1))}</b> /1k · ${esc(fmt(v.analytics_views))} views · ${v.subs_net > 0 ? "+" : ""}${esc(fmtFull(v.subs_net))} subs</span></div>${hbarHtml(max ? (Math.max(0, v.subs_per_1k) / max) * 100 : 0, cls)}</div>`;
  const best = withConv.filter((v) => v.analytics_views >= floor).sort((a, b) => b.subs_per_1k - a.subs_per_1k).slice(0, 5);
  const leak = withConv.filter((v) => v.analytics_views >= floor && (s.usualConv == null || v.subs_per_1k < s.usualConv * 0.8)).sort((a, b) => b.analytics_views - a.analytics_views).filter((v) => !best.includes(v)).slice(0, 5);
  const max = Math.max(...best.map((v) => v.subs_per_1k), 1);
  $("#vid-convert").innerHTML = best.map((v) => row(v, max, "good")).join("") || `<div class="empty">Not enough data yet</div>`;
  $("#vid-leak").innerHTML = leak.map((v) => row(v, max, "bad")).join("") || `<div class="empty">Nothing well-watched is converting below the usual</div>`;
  $("#vid-convert-do").innerHTML = best.length ? `<b>Do</b> Point end screens and pinned comments on new uploads at these, and treat their topics as the lane to repeat.` : "";
  $("#vid-leak-do").innerHTML = leak.length ? `<b>Do</b> These have the audience and lose it. Add a pinned comment and an end screen leading to one of the videos on the left.` : "";
}
function renderVideoCharts() {
  const d = state.data.videos; const t = theme();
  const detail = (d.detail || []).filter((v) => Number(v.is_short) === state.videoFormat).slice(0, 6);
  const colorFor = (i) => t.slots[i % t.slots.length];
  const styleFor = (i) => ({ width: 2, type: i >= t.slots.length ? "dashed" : "solid" });
  const names = detail.map((v) => truncate(v.title, 30));

  const withLaunch = detail.filter((v) => (v.launch || []).length);
  if (!withLaunch.length) chart("vid-launch", null, { empty: true, emptyText: "No launch data yet for this format" });
  else {
    chart("vid-launch", {
      ...baseOption(t),
      tooltip: { ...baseOption(t).tooltip, trigger: "axis", formatter: (ps) => `<b>Day ${ps[0].axisValue}</b><br>` + ps.filter((p) => p.value != null).sort((a, b) => b.value - a.value).map((p) => `${p.marker} ${esc(p.seriesName)}: ${fmtFull(p.value)}`).join("<br>") },
      legend: { ...baseOption(t).legend, top: 0 },
      grid: { left: 8, right: 16, top: names.length > 3 ? 56 : 36, bottom: 8, containLabel: true },
      xAxis: catAxis(t, Array.from({ length: 10 }, (_, i) => String(i + 1)), { name: "day", nameTextStyle: { color: t.muted } }),
      yAxis: valueAxis(t),
      series: detail.map((v, i) => ({
        name: names[i], type: "line", showSymbol: false, symbolSize: 8,
        data: (v.launch || []).slice(0, 10).map((p) => p.cum), lineStyle: styleFor(i), itemStyle: { color: colorFor(i) }, color: colorFor(i),
        endLabel: i < 3 ? { show: true, formatter: (p) => fmt(p.value), color: t.ink2, fontSize: 11 } : undefined,
      })),
    });
  }

  const withRet = detail.filter((v) => (v.retention || []).length);
  if (!withRet.length) chart("vid-retention", null, { empty: true, emptyText: "No retention curves yet for this format" });
  else {
    const series = [];
    withRet.forEach((v) => {
      const i = detail.indexOf(v);
      series.push({ name: names[i], type: "line", showSymbol: false, data: v.retention.map((p) => [Math.round(p.ratio * 100), Number(p.watchRatio.toFixed(3))]), lineStyle: styleFor(i), itemStyle: { color: colorFor(i) }, color: colorFor(i) });
      if (state.relative) series.push({ name: names[i] + " (relative)", type: "line", showSymbol: false, data: v.retention.map((p) => [Math.round(p.ratio * 100), Number((p.relative ?? 0).toFixed(3))]), lineStyle: { width: 1.5, type: "dashed" }, itemStyle: { color: colorFor(i) }, color: colorFor(i), tooltip: { show: true } });
    });
    chart("vid-retention", {
      ...baseOption(t),
      tooltip: { ...baseOption(t).tooltip, trigger: "axis", formatter: (ps) => `<b>${ps[0].axisValue}% of video</b><br>` + ps.map((p) => `${p.marker} ${esc(p.seriesName)}: ${Math.round(p.value[1] * 100)}%`).join("<br>") },
      legend: { ...baseOption(t).legend, top: 0, data: series.filter((x) => !x.name.endsWith("(relative)")).map((x) => x.name) },
      grid: { left: 8, right: 16, top: withRet.length > 3 ? 56 : 36, bottom: 8, containLabel: true },
      xAxis: { type: "value", min: 0, max: 100, ...axisStyle(t), axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => v + "%" }, splitLine: { show: false } },
      yAxis: valueAxis(t, { min: 0, axisLabel: { color: t.muted, fontSize: 11, formatter: (v) => Math.round(v * 100) + "%" } }),
      series,
    });
  }
}
function renderVideoTable() {
  const d = state.data.videos;
  const rows = videoSet().rows.slice();
  const { key, asc } = state.sort;
  rows.sort((a, b) => {
    const va = a[key] ?? (typeof a[key] === "string" ? "" : -Infinity), vb = b[key] ?? (typeof b[key] === "string" ? "" : -Infinity);
    const c = typeof va === "string" ? va.localeCompare(vb) : Number(va) - Number(vb);
    return asc ? c : -c;
  });
  $$("#vid-table th[data-key]").forEach((th) => { th.classList.toggle("sorted", th.dataset.key === key); th.classList.toggle("asc", th.dataset.key === key && asc); });
  $("#vid-table-title").textContent = state.videoFormat ? "All Shorts" : "All long-form videos";
  $("#vid-count").textContent = rows.length ? `${rows.length} videos · click a column to sort${!state.videoFormat && d.orphan_metrics ? ` · ${d.orphan_metrics} older videos have analytics but no metadata yet` : ""}` : "";
  const tb = $("#vid-table tbody"), LIMIT = 8;
  const all = $("#vid-all");
  all.hidden = rows.length <= LIMIT;
  all.textContent = state.videoAll ? "Show fewer" : `Show all ${rows.length}`;
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="8"><div class="empty">No videos in this format yet</div></td></tr>`; return; }
  tb.innerHTML = (state.videoAll ? rows : rows.slice(0, LIMIT)).map((r) => {
    const v = Number(r.views) || 0, m = multOf(r), [, cls] = verdictOf(r);
    return `<tr>
      <td class="title"><a href="${ytUrl(r.id)}" target="_blank" rel="noopener">${esc(r.title)}</a></td>
      <td>${esc(fmtDate(r.published_at))}</td>
      <td class="num" title="${fmtFull(v)}">${fmt(v)}</td>
      <td class="num"><b class="vmult-s ${cls}">${esc(multText(m))}</b><div class="mult-bar"><i style="width:${m == null ? 0 : Math.min(100, (m / 3) * 100).toFixed(0)}%"></i></div></td>
      <td class="num">${r.avg_view_pct == null ? "–" : Number(r.avg_view_pct).toFixed(0) + "%"}</td>
      <td class="num">${r.subs_net == null || r.metrics_at == null ? "–" : (r.subs_net > 0 ? "+" : "") + fmt(r.subs_net)}</td>
      <td class="num ${r.subs_per_1k != null && r.subs_per_1k >= 10 ? "above" : ""}">${r.subs_per_1k == null ? "–" : Number(r.subs_per_1k).toFixed(1)}</td>
      <td class="num" title="${r.engaged_views == null ? "No engaged-views data yet" : `${fmtFull(r.engaged_views)} engaged of ${fmtFull(r.analytics_views)} analytics views, 90 days`}">${r.engaged_pct == null ? "–" : Number(r.engaged_pct).toFixed(0) + "%"}</td>
    </tr>`;
  }).join("");
}
