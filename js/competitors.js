/* Competitors tab. */
"use strict";

// ---------- Competitors ----------
// Who is growing, what broke out, what just went up. Formats stay apart: outliers are picked one format at a time.
async function loadCompetitors() {
  state.data.competitors = await api("/api/competitors");
  $("#comp-log").checked = state.compLog;
  $("#comp-log").addEventListener("change", (e) => { state.compLog = e.target.checked; renderCompChart(); });
  $("#comp-chart-fold").addEventListener("toggle", (e) => { if (e.target.open) renderCompChart(); });
  $("#comp-format").addEventListener("click", (e) => { const b = e.target.closest("button[data-format]"); if (!b) return; state.compFormat = Number(b.dataset.format); state.compOutAll = false; $$("#comp-format button").forEach((x) => x.classList.toggle("active", x === b)); renderOutliers(); });
  $("#comp-growth-all").addEventListener("click", () => { state.compGrowAll = !state.compGrowAll; renderCompGrowth(); });
  $("#comp-outliers-all").addEventListener("click", () => { state.compOutAll = !state.compOutAll; renderOutliers(); });
  $("#comp-uploads-all").addEventListener("click", () => { state.compUpAll = !state.compUpAll; renderUploads(); });
  renderCompetitors();
}
function renderCompetitors() { renderCompGrowth(); renderOutliers(); renderUploads(); renderCompTiles(); renderCompTable(); if ($("#comp-chart-fold").open) renderCompChart(); }
/** Subscribers gained over the last 30 days per channel, from the stored snapshots. */
function compGrowth() {
  const d = state.data.competitors || {};
  return (d.channels || []).map((c) => {
    const s = (c.series || []).filter((p) => p.subscribers != null);
    if (s.length < 2) return null;
    const last = s.at(-1), cut = new Date(last.fetched_at).getTime() - 30 * 86400000;
    const base = s.find((p) => new Date(p.fetched_at).getTime() >= cut) || s[0];
    const days = (new Date(last.fetched_at).getTime() - new Date(base.fetched_at).getTime()) / 86400000;
    if (days < 7 || !base.subscribers) return null;
    const gain = last.subscribers - base.subscribers;
    return { c, gain, pct: (gain / base.subscribers) * 100, days: Math.round(days), subs: last.subscribers };
  }).filter(Boolean).sort((a, b) => b.pct - a.pct);
}
function renderCompGrowth() {
  const rows = compGrowth(), el = $("#comp-growth"), LIMIT = 8;
  if (!rows.length) { el.innerHTML = `<div class="empty">Not enough snapshots yet</div>`; return; }
  $("#comp-growth-meta").textContent = `subscribers gained over the last ${rows[0].days} days, as a share of the channel's size; YouTube rounds counts to three figures, so large channels move in steps`;
  const max = Math.max(...rows.map((r) => r.pct), 0.1);
  let shown = state.compGrowAll ? rows : rows.slice(0, LIMIT);
  const own = rows.find((r) => Number(r.c.is_own));
  if (own && !shown.includes(own)) shown = [...shown, own];
  el.innerHTML = shown.map((r) => {
    const isOwn = Number(r.c.is_own);
    return `<div class="vrow ${isOwn ? "own" : ""}"><div class="lever-top"><span class="lever-name">${rows.indexOf(r) + 1}. ${esc((r.c.title || r.c.handle || "").trim())}${isOwn ? ' <span class="badge own">you</span>' : ""}</span>
      <span class="lever-num"><b>${r.pct >= 0 ? "+" : ""}${esc(r.pct.toFixed(1))}%</b> · ${r.gain >= 0 ? "+" : ""}${esc(fmt(r.gain))} to ${esc(fmt(r.subs))} · ${esc(String(r.c.uploads_30d))} uploads</span></div>
      ${hbarHtml((Math.max(0, r.pct) / max) * 100, isOwn ? "ink" : r.pct > 0 ? "info" : "muted")}</div>`;
  }).join("");
  const all = $("#comp-growth-all");
  all.hidden = rows.length <= LIMIT;
  all.textContent = state.compGrowAll ? "Show fewer" : `Show all ${rows.length}`;
}
function renderCompTiles() {
  const d = state.data.competitors || {};
  const tile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;
  const g = compGrowth(), top = g.find((r) => !Number(r.c.is_own)), own = g.find((r) => Number(r.c.is_own));
  const rank = own ? g.indexOf(own) + 1 : null;
  const o = (d.outliers || []).filter((x) => ageDays(x.published_at) <= 30).sort((a, b) => b.outlier_score - a.outlier_score)[0] || (d.outliers || [])[0];
  const ups = (d.uploads || []).filter((u) => !Number(u.is_own)).sort((a, b) => b.views_per_hour - a.views_per_hour);
  $("#comp-tiles").innerHTML = [
    own ? tile("Your growth rank", `${rank} <span class="of">of ${g.length} channels</span>`, `${own.pct >= 0 ? "+" : ""}${esc(own.pct.toFixed(1))}% in ${own.days} days${top ? `; ${rank === 1 ? "next" : "fastest"} is ${esc((top.c.title || "").trim())} at ${top.pct >= 0 ? "+" : ""}${esc(top.pct.toFixed(1))}%` : ""}`, rank <= Math.ceil(g.length / 3) ? "good" : rank > (g.length * 2) / 3 ? "bad" : "warn")
      : top ? tile("Fastest growing", esc((top.c.title || "").trim()), `+${esc(top.pct.toFixed(1))}% in ${top.days} days`) : "",
    o ? tile("Biggest breakout, 30 days", `${esc(Number(o.outlier_score).toFixed(0))}x <span class="of">${esc((o.channel_title || "").trim())}</span>`, `${esc(truncate(o.title, 70))} · ${esc(fmt(o.views))} views · ${o.is_short ? "Short" : "long-form"}`) : "",
    tile("Uploaded in 48 hours", `${ups.length} <span class="of">videos</span>`, ups[0] ? `fastest: ${esc(truncate(ups[0].title, 56))}, ${esc(fmtFull(Math.round(ups[0].views_per_hour)))} views an hour` : "nothing new"),
  ].join("");
}
function channelColors() {
  const d = state.data.competitors; const t = theme();
  const comps = (d.channels || []).filter((c) => !Number(c.is_own)).slice().sort((a, b) => String(a.added_at).localeCompare(String(b.added_at)));
  const map = new Map();
  for (const c of d.channels || []) if (Number(c.is_own)) map.set(c.id, { color: t.accent, dashed: false });
  comps.forEach((c, i) => map.set(c.id, { color: t.slots[i % t.slots.length], dashed: i >= t.slots.length }));
  return map;
}
function renderCompChart() {
  const d = state.data.competitors; const t = theme();
  const colors = channelColors();
  const chans = (d.channels || []).filter((c) => (c.series || []).some((p) => p.subscribers != null));
  if (!chans.length) { chart("comp-subs", null, { empty: true }); return; }
  chart("comp-subs", {
    ...baseOption(t),
    tooltip: { ...baseOption(t).tooltip, trigger: "axis", formatter: (ps) => `<b>${esc(fmtDateTime(ps[0].value[0]))}</b><br>` + ps.slice().sort((a, b) => b.value[1] - a.value[1]).map((p) => `${p.marker} ${esc(p.seriesName)}: ${fmtFull(p.value[1])}`).join("<br>") },
    legend: { ...baseOption(t).legend, top: 0 },
    grid: { left: 8, right: 16, top: 56, bottom: 8, containLabel: true },
    xAxis: { type: "time", ...axisStyle(t), splitLine: { show: false }, axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true, formatter: (v) => fmtDate(v) } },
    yAxis: valueAxis(t, { type: state.compLog ? "log" : "value", logBase: 10, min: state.compLog ? 1 : undefined }),
    series: chans.map((c) => {
      const col = colors.get(c.id) || { color: t.comp, dashed: false };
      return { name: (c.title || c.handle || c.id).trim(), type: "line", showSymbol: true, symbolSize: 6,
        data: c.series.filter((p) => p.subscribers != null).map((p) => [p.fetched_at, p.subscribers]),
        lineStyle: { width: Number(c.is_own) ? 3 : 2, type: col.dashed ? "dashed" : "solid" }, itemStyle: { color: col.color }, color: col.color };
    }),
  });
}
function renderCompTable() {
  const d = state.data.competitors; const colors = channelColors();
  const tb = $("#comp-table tbody");
  const rows = (d.channels || []).slice().sort((a, b) => Number(b.is_own) - Number(a.is_own) || (b.latest?.subscribers || 0) - (a.latest?.subscribers || 0));
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="6"><div class="empty">No channels yet</div></td></tr>`; return; }
  tb.innerHTML = rows.map((c) => `<tr>
    <td><span class="chip" style="background:${colors.get(c.id)?.color || "var(--comp)"}"></span>${esc((c.title || "").trim())} <span class="hint">${esc(c.handle || "")}</span>${Number(c.is_own) ? ' <span class="badge own">own</span>' : ""}</td>
    <td class="num" title="${fmtFull(c.latest?.subscribers)}">${fmt(c.latest?.subscribers)}</td>
    <td class="num" title="${fmtFull(c.latest?.total_views)}">${fmt(c.latest?.total_views)}</td>
    <td class="num">${fmtFull(c.latest?.video_count)}</td>
    <td class="num">${fmt(c.uploads_30d)}</td>
    <td>${esc(c.last_crawled_at ? ago(c.last_crawled_at) : "–")}</td>
  </tr>`).join("");
}
function renderOutliers() {
  const d = state.data.competitors;
  const el = $("#comp-outliers"), LIMIT = 6;
  const list = (d.outliers || []).filter((o) => Number(o.is_short) === (state.compFormat || 0));
  const all = $("#comp-outliers-all");
  all.hidden = list.length <= LIMIT;
  all.textContent = state.compOutAll ? "Show fewer" : `Show all ${list.length}`;
  if (!list.length) { el.innerHTML = `<div class="empty">No breakouts in this format in the last 90 days</div>`; return; }
  const max = Math.log10(Math.max(...list.map((o) => o.outlier_score), 10));
  el.innerHTML = (state.compOutAll ? list : list.slice(0, LIMIT)).map((o) => `<div class="vcard">
    <a href="${ytUrl(o.video_id)}" target="_blank" rel="noopener">${o.thumbnail ? `<img loading="lazy" src="${esc(o.thumbnail)}" alt="">` : `<div class="thumb-ph"></div>`}</a>
    <div class="vbody">
      <div class="vtop"><span class="vmult">${esc(multText(Number(o.outlier_score)))}</span><span class="hint">${esc((o.channel_title || "").trim())} · ${esc(fmtDate(o.published_at))}</span></div>
      <div class="mult-bar wide"><i style="width:${Math.min(100, (Math.log10(Math.max(1, o.outlier_score)) / max) * 100).toFixed(0)}%"></i></div>
      <div class="vtitle"><a href="${ytUrl(o.video_id)}" target="_blank" rel="noopener">${esc(o.title)}</a></div>
      <div class="vstats"><span><b>${esc(fmt(o.views))}</b> views</span><span>their usual <b>${esc(fmt(Math.round(o.channel_median)))}</b></span></div>
    </div></div>`).join("");
}
function renderUploads() {
  const d = state.data.competitors;
  const el = $("#comp-uploads"), LIMIT = 6;
  const rows = (d.uploads || []).slice().sort((a, b) => b.views_per_hour - a.views_per_hour);
  $("#comp-upload-count").textContent = rows.length ? `${rows.length} in the last 48 hours, fastest first; views an hour is the fair way to compare a 2-hour-old upload with a 40-hour-old one` : "";
  const all = $("#comp-uploads-all");
  all.hidden = rows.length <= LIMIT;
  all.textContent = state.compUpAll ? "Show fewer" : `Show all ${rows.length}`;
  if (!rows.length) { el.innerHTML = `<div class="empty">No uploads in the last 48 hours</div>`; return; }
  const max = Math.max(...rows.map((u) => u.views_per_hour), 1);
  el.innerHTML = (state.compUpAll ? rows : rows.slice(0, LIMIT)).map((u) => `<div class="vrow ${Number(u.is_own) ? "own" : ""}"><div class="lever-top"><a class="lever-name" href="${ytUrl(u.video_id)}" target="_blank" rel="noopener">${esc(truncate(u.title, 78))}</a>
      <span class="lever-num"><b>${esc(fmtFull(Math.round(u.views_per_hour)))}</b> an hour · ${esc(fmt(u.views))} views · ${esc((u.channel_title || "").trim())}${Number(u.is_own) ? ' <span class="badge own">you</span>' : ""} · ${u.is_short ? "Short" : "long-form"} · ${esc(ago(u.published_at))}</span></div>
      ${hbarHtml((u.views_per_hour / max) * 100, Number(u.is_own) ? "ink" : "info")}</div>`).join("");
}
