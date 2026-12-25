/* Overview tab. */
"use strict";

// ---------- Overview ----------
// Ninety days of trends. Today carries the verdict and the decisions; this tab is the picture behind them.
// Long-form and Shorts are drawn side by side on their own scales and never summed (owner rule).
async function loadOverview() {
  state.data.overview = await api("/api/overview");
  $("#tab-overview").addEventListener("click", (e) => { const b = e.target.closest("[data-lessons]"); if (b) openLessons(b.dataset.lessons); });
  renderOverview();
}
/** Open one video in the Lessons tab, where its mistakes and script are. */
function openLessons(id, kind) {
  state.intelSelected = id;
  if (kind) state.mistakeFormat = kind;
  const loaded = state.loaded.intel;
  activate("intel");
  if (loaded) selectIntel(id);
}
function renderOverview() {
  const d = state.data.overview;
  const t = theme();
  const daily = d.daily || [];
  $("#meta").textContent = d.last_sync ? `synced ${ago(d.last_sync.finished_at || d.last_sync.started_at)}${d.last_sync.ok ? "" : " (failed)"}` : "no sync yet";

  // What the checks flagged: warnings first, each with a way in.
  const an = (d.anomalies || []).slice().sort((a, b) => (a.severity === "warn" ? 0 : 1) - (b.severity === "warn" ? 0 : 1));
  const KIND = { views_surge: "views up", views_drop: "views down", early_dropoff: "early drop-off" };
  $("#ov-anomalies").innerHTML = an.length
    ? an.map((a) => `<li class="${esc(a.severity)}"><span class="kind">${esc(KIND[a.kind] || String(a.kind).replace(/_/g, " "))}</span>${esc(a.message)}${a.data && a.data.video ? ` <button type="button" class="btn ghost" data-lessons="${esc(a.data.video)}">Where viewers dropped</button>` : ""}</li>`).join("")
    : `<li class="info"><span class="kind">all clear</span>Nothing is out of line with the channel's own baselines.</li>`;

  // One panel per format: the last 28 days of data against the 28 before, with the 90-day shape.
  const n = (x) => Number(x) || 0;
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0);
  const panel = (label, rows, lead) => {
    if (!rows.length) return `<div class="card ovf"><div class="card-head"><h2>${label}</h2></div><div class="empty">No data yet</div></div>`;
    const now = rows.slice(-28), prev = rows.slice(-56, -28);
    const stat = (name, f, digits) => {
      const a = sum(now, f), b = prev.length === 28 ? sum(prev, f) : null;
      const pct = b ? ((a - b) / b) * 100 : null, up = (pct ?? 0) >= 0, mx = Math.max(a, b ?? 0, 1);
      return `<div class="week"><div class="week-top"><span class="lever-name">${name}</span>${pct == null ? "" : `<span class="delta ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)}%</span>`}</div>
        <div class="week-row"><span>last 28 days</span>${hbarHtml((a / mx) * 100, up ? "good" : "bad")}<b>${esc(fmtFull(Math.round(a)))}</b></div>
        ${b == null ? "" : `<div class="week-row"><span>28 before</span>${hbarHtml((b / mx) * 100, "muted")}<b>${esc(fmtFull(Math.round(b)))}</b></div>`}</div>`;
    };
    const W = 320, H = 56, mx = Math.max(...rows.map((r) => n(r.views)), 1) * 1.05;
    const pts = rows.map((r, i) => `${((i / Math.max(1, rows.length - 1)) * W).toFixed(1)},${(H - (n(r.views) / mx) * H).toFixed(1)}`).join(" ");
    const ups = (d.uploads || []).filter((u) => Number(u.is_short) === (lead ? 0 : 1) && String(u.published_at).slice(0, 10) >= String(now[0].date)).length;
    return `<div class="card ovf ${lead ? "lead" : ""}">
      <div class="card-head"><h2>${label}</h2><span class="hint">${lead ? "what the channel is judged on" : "the feeder"} · ${ups} upload${ups === 1 ? "" : "s"} in the last 28 days</span></div>
      <svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label} daily views, last 90 days"><polyline class="got" points="${pts}"/></svg>
      <div class="spark-key"><span><i class="got"></i>daily views, ${esc(fmtDate(rows[0].date))} to ${esc(fmtDate(rows.at(-1).date))}</span></div>
      ${stat("Views", (r) => n(r.views))}
      ${stat("Watch hours", (r) => n(r.watch_minutes) / 60)}
      ${stat("Net subscribers", (r) => n(r.subs_gained) - n(r.subs_lost))}
    </div>`;
  };
  $("#ov-formats").innerHTML = panel("Long-form", d.daily_long || [], true) + panel("Shorts", d.daily_shorts || [], false);

  // Subscribers: the count, and gained against lost over the last 28 days of data.
  const snap = d.snapshot || {}, s = d.stats28 || {};
  const net = (s.subs_gained || 0) - (s.subs_lost || 0), tot = Math.max(1, (s.subs_gained || 0) + (s.subs_lost || 0));
  $("#ov-subs-meta").textContent = s.to ? `from videos, ${fmtDate(s.from)} to ${fmtDate(s.to)}; subscribers from community posts and the channel page are on the Goal tab` : "";
  $("#ov-subs-summary").innerHTML = `<div class="ov-subnums">
      <div class="goal-num"><b>${esc(fmtTile(snap.subscribers))}</b><span>subscribers${snap.fetched_at ? `, counted ${esc(ago(snap.fetched_at))}` : ""}</span></div>
      <div class="goal-num"><b class="${net > 0 ? "up" : net < 0 ? "down" : ""}">${net > 0 ? "+" : ""}${esc(fmtFull(net))}</b><span>net in ${esc(String(s.days ?? 0))} days of data</span></div>
      <div class="ov-gl"><div class="split"><i class="g" style="width:${((s.subs_gained || 0) / tot * 100).toFixed(1)}%">${esc(fmtFull(s.subs_gained || 0))} gained</i><i class="l" style="width:${((s.subs_lost || 0) / tot * 100).toFixed(1)}%"></i></div><span class="hint">${esc(fmtFull(s.subs_lost || 0))} lost</span></div>
    </div>`;

  // Daily views: one panel per format, each on its own axis.
  const long = d.daily_long || [], shorts = d.daily_shorts || [];
  if (!long.length && !shorts.length) chart("ov-daily", null, { empty: true });
  else {
    const dates = (long.length ? long : shorts).map((r) => r.date);
    const longBy = new Map(long.map((r) => [r.date, n(r.views)])), shortBy = new Map(shorts.map((r) => [r.date, n(r.views)]));
    const upBy = new Map();
    for (const u of d.uploads || []) { const k = String(u.published_at).slice(0, 10); if (!longBy.has(k) && !shortBy.has(k)) continue; if (!upBy.has(k)) upBy.set(k, []); upBy.get(k).push(u); }
    const marks = (isShort, by) => Array.from(upBy.entries()).filter(([, l]) => l.some((u) => Number(u.is_short) === isShort)).map(([k]) => ({ value: [k, by.get(k) ?? 0] }));
    chart("ov-daily", {
      ...baseOption(t),
      tooltip: { ...baseOption(t).tooltip, trigger: "axis",
        formatter: (ps) => {
          const date = ps[0]?.axisValue, ups = upBy.get(date) || [];
          return `<b>${esc(fmtDate(date))}</b><br>Long-form ${fmtFull(longBy.get(date) ?? 0)}<br>Shorts ${fmtFull(shortBy.get(date) ?? 0)}`
            + (ups.length ? `<br><span style="color:${t.accent}">▲</span> ${ups.map((u) => esc(truncate(u.title, 48)) + (u.is_short ? " (short)" : "")).join("<br>")}` : "");
        } },
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      legend: { ...baseOption(t).legend, data: ["Long-form", "Shorts", "Uploads"], top: 0 },
      grid: [{ left: 8, right: 12, top: 34, height: "38%", containLabel: true }, { left: 8, right: 12, top: "58%", bottom: 8, containLabel: true }],
      xAxis: [catAxis(t, dates, { gridIndex: 0, axisLabel: { show: false }, boundaryGap: false }), catAxis(t, dates, { gridIndex: 1, boundaryGap: false, axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true, formatter: (v) => fmtDate(v) } })],
      yAxis: [valueAxis(t, { gridIndex: 0, name: "Long-form", nameTextStyle: { color: t.muted, align: "left" } }), valueAxis(t, { gridIndex: 1, name: "Shorts", nameTextStyle: { color: t.muted, align: "left" } })],
      series: [
        { name: "Long-form", type: "line", xAxisIndex: 0, yAxisIndex: 0, data: dates.map((k) => longBy.get(k) ?? 0), showSymbol: false, lineStyle: { width: 2.5, color: t.accent }, itemStyle: { color: t.accent }, areaStyle: { color: t.accent, opacity: 0.1 } },
        { name: "Shorts", type: "line", xAxisIndex: 1, yAxisIndex: 1, data: dates.map((k) => shortBy.get(k) ?? 0), showSymbol: false, lineStyle: { width: 2, color: t.s1 }, itemStyle: { color: t.s1 }, areaStyle: { color: t.s1, opacity: 0.08 } },
        { name: "Uploads", type: "scatter", xAxisIndex: 0, yAxisIndex: 0, data: marks(0, longBy), symbol: "triangle", symbolSize: 11, itemStyle: { color: t.accent, borderColor: t.surface, borderWidth: 2 }, z: 5 },
        { name: "Uploads", type: "scatter", xAxisIndex: 1, yAxisIndex: 1, data: marks(1, shortBy), symbol: "triangle", symbolSize: 9, itemStyle: { color: t.s1, borderColor: t.surface, borderWidth: 2 }, z: 5 },
      ],
    });
  }

  if (!daily.length) chart("ov-subs", null, { empty: true });
  else {
    chart("ov-subs", {
      ...baseOption(t),
      tooltip: { ...baseOption(t).tooltip, trigger: "axis", formatter: (ps) => `<b>${esc(fmtDate(ps[0].axisValue))}</b><br>Gained ${fmtFull(ps.find((p) => p.seriesName === "Gained")?.value ?? 0)}<br>Lost ${fmtFull(Math.abs(ps.find((p) => p.seriesName === "Lost")?.value ?? 0))}` },
      legend: { ...baseOption(t).legend, top: 0, data: ["Gained", "Lost"] },
      xAxis: catAxis(t, daily.map((r) => r.date), { axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true, formatter: (v) => fmtDate(v) } }),
      yAxis: valueAxis(t),
      series: [
        { name: "Gained", type: "bar", stack: "s", data: daily.map((r) => r.subs_gained || 0), itemStyle: { color: t.pos, borderRadius: [3, 3, 0, 0] }, barMaxWidth: 14 },
        { name: "Lost", type: "bar", stack: "s", data: daily.map((r) => -(r.subs_lost || 0)), itemStyle: { color: t.neg, borderRadius: [0, 0, 3, 3] }, barMaxWidth: 14 },
      ],
    });
  }
}
