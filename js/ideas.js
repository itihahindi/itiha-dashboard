/* Ideas tab. */
"use strict";

// ---------- Ideas ----------
// src/intel/ideas.ts owns every number; this only filters the 365-day set and formats it.
const IDEA_STATUS_CLS = { new: "new", related: "related", in_pipeline: "pipeline", made_other_format: "other", made: "made" };
const fmtDur = (s) => (s == null ? "" : s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : s >= 60 ? `${Math.floor(s / 60)}m` : `${s}s`);
const fmtAge = (d) => (d < 1 ? "today" : d < 60 ? `${d}d ago` : d < 730 ? `${Math.round(d / 30)}mo ago` : `${(d / 365).toFixed(1)}y ago`);
async function loadIdeas() {
  state.data.ideas = await api("/api/ideas");
  state.ideas = state.ideas || { format: "both", window: 90, min: 2, niche: "history", hideMade: false };
  const bindSeg = (id, key, cast) => $(id).addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.ideas[key] = cast(b.dataset.v);
    $$(`${id} button`).forEach((x) => x.classList.toggle("active", x === b));
    renderIdeas();
  });
  bindSeg("#ideas-format", "format", String);
  bindSeg("#ideas-window", "window", Number);
  bindSeg("#ideas-min", "min", Number);
  bindSeg("#ideas-niche", "niche", String);
  $("#ideas-hide-made").addEventListener("change", (e) => { state.ideas.hideMade = e.target.checked; renderIdeas(); });
  renderIdeas();
}
function ideaRows(format) {
  const f = state.ideas; const d = state.data.ideas;
  const niches = f.niche === "history" ? ["history"] : f.niche === "wide" ? ["history", "epic", "world"] : null;
  return (d.rows || []).filter((r) => r.format === format && r.days_ago <= f.window && r.multiple >= f.min
    && (!niches || niches.includes(r.niche)) && (!f.hideMade || r.itiha.status !== "made"))
    .sort((a, b) => b.multiple - a.multiple);
}
function renderIdeas() {
  const d = state.data.ideas; if (!d) return;
  const f = state.ideas; const labels = d.coverage_labels || {};
  for (const format of ["long", "short"]) {
    const card = $(`#ideas-${format}-card`);
    card.hidden = f.format !== "both" && f.format !== format;
    const rows = ideaRows(format);
    $(`#ideas-${format}-count`).textContent = `${rows.length} video${rows.length === 1 ? "" : "s"}, highest multiple first`;
    const tb = $(`#ideas-${format} tbody`);
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="6"><div class="empty">Nothing at ${f.min}× or more in the last ${f.window} days with these filters</div></td></tr>`; continue; }
    // Eight rows until asked: the top of each list is what matters, and 150 rows of thumbnails buried it.
    const showAll = !!(state.ideasAll && state.ideasAll[format]);
    const more = $(`#ideas-${format}-all`);
    if (more) {
      more.hidden = rows.length <= 8;
      more.textContent = showAll ? "Show the top 8" : `Show all ${Math.min(rows.length, 150)}`;
      more.onclick = () => { state.ideasAll = { ...(state.ideasAll || {}), [format]: !showAll }; renderIdeas(); };
    }
    const topMult = Math.max(...rows.map((r) => r.multiple), 2);
    tb.innerHTML = rows.slice(0, showAll ? 150 : 8).map((r) => {
      const st = r.itiha.status;
      const own = r.itiha.title && st !== "new"
        ? `<div class="hint">${r.itiha.video_id ? `<a href="${ytUrl(r.itiha.video_id)}" target="_blank" rel="noopener">${esc(truncate(r.itiha.title, 60))}</a>` : esc(truncate(r.itiha.title, 60))}${r.itiha.views != null ? ` · ${fmt(r.itiha.views)} views` : ""}${r.itiha.format ? ` · ${esc(r.itiha.format)}` : ""}</div>` : "";
      const also = r.also?.length ? `<div class="hint" title="${esc(r.also.map((a) => `${a.title} (${a.channel}, ${a.multiple.toFixed(1)}×)`).join("\n"))}">+${r.also.length} similar: ${esc(truncate(r.also.map((a) => a.channel).filter((c, i, A) => A.indexOf(c) === i).join(", "), 50))}</div>` : "";
      return `<tr>
        <td class="thumb"><a href="${ytUrl(r.video_id)}" target="_blank" rel="noopener">${r.thumbnail ? `<img loading="lazy" src="${esc(r.thumbnail)}" alt="">` : `<span class="thumb-ph"></span>`}</a></td>
        <td class="title"><a href="${ytUrl(r.video_id)}" target="_blank" rel="noopener">${esc(r.title)}</a>
          <div class="hint">${esc(r.channel)} · ${esc(fmtAge(r.days_ago))}${r.duration_sec ? ` · ${esc(fmtDur(r.duration_sec))}` : ""}${r.niche !== "history" ? ` · <span class="badge">${esc(r.niche)}</span>` : ""}</div>${also}</td>
        <td class="num"><span class="idea-mult">${r.multiple >= 10 ? Math.round(r.multiple) : r.multiple.toFixed(1)}×</span><div class="mult-bar"><i style="width:${(Math.log(Math.max(r.multiple, 1.01)) / Math.log(topMult) * 100).toFixed(0)}%"></i></div><div class="hint" title="Median of ${r.baseline_n} same-format videos on this channel">median ${fmt(r.channel_median)}</div></td>
        <td class="num" title="${fmtFull(r.views)}">${fmt(r.views)}</td>
        <td><div>${esc(r.topic || "–")}</div><div class="hint" title="${r.hook.source === "opening" ? "From the transcript opening" : "From the title only (no transcript stored)"}">${esc(r.hook.name)}${r.hook.template ? ` · ${esc(r.hook.template)}` : ""}${r.hook.source === "title" ? " · title" : ""} · ${esc(r.lane)}</div></td>
        <td><span class="idea-st ${IDEA_STATUS_CLS[st] || ""}" title="${r.itiha.shared?.length ? `Matched on: ${esc(r.itiha.shared.join(", "))} (overlap ${r.itiha.coverage}). Title matching, so check it.` : "No shared subject words with any Itiha video or pipeline item"}">${esc(labels[st] || st)}</span>${own}</td>
      </tr>`;
    }).join("");
  }
  const all = [...ideaRows("long"), ...ideaRows("short")];
  const chans = new Set(all.map((r) => r.channel)).size;
  $("#ideas-summary").textContent = `${d.scanned} competitor videos from the last 365 days, each against its own channel's same-format median. ${all.length} pass these filters across ${chans} channels; ${all.filter((r) => r.itiha.status === "new").length} are topics Itiha has never made. Built ${ago(d.generated_at)}.${d.thin_baselines?.length ? ` Skipped for a thin baseline (under 5 videos): ${d.thin_baselines.map((t) => `${t.channel} ${t.format}`).join(", ")}.` : ""}`;
  renderIgIdeas(d, labels);
  renderIdeaPicks();
  const fl = { history: "Indian history", wide: "history, epics, world", all: "everything" };
  $("#ideas-filter-sum").textContent = `last ${f.window} days · ${f.min}× or more · ${fl[f.niche] || f.niche}${f.hideMade ? " · hiding topics already made" : ""}`;
}
/** The lead of the Ideas tab: the three strongest outliers per format on subjects Itiha has never made, as cards. */
function renderIdeaPicks() {
  const box = $("#ideas-picks");
  const pick = (format) => ideaRows(format).filter((r) => r.itiha.status === "new").sort((a, b) => (b.idea_score ?? 0) - (a.idea_score ?? 0) || b.multiple - a.multiple).slice(0, 3);
  const groups = [["Long-form", pick("long")], ["Shorts", pick("short")]].filter(([, xs]) => xs.length && (state.ideas.format === "both" || state.ideas.format === (xs[0].format)));
  if (!groups.length) { box.innerHTML = `<div class="empty">Nothing new to Itiha passes these filters. Open Filters to widen the window or the niche.</div>`; return; }
  const top = Math.max(...groups.flatMap(([, xs]) => xs.map((r) => r.multiple)), 2);
  const card = (r) => `<a class="pickcard" href="${ytUrl(r.video_id)}" target="_blank" rel="noopener">
      ${r.thumbnail ? `<img loading="lazy" src="${esc(r.thumbnail)}" alt="">` : `<span class="thumb-ph"></span>`}
      <div class="pick-body">
        <div class="pick-mult"><b>${r.multiple >= 10 ? Math.round(r.multiple) : r.multiple.toFixed(1)}×</b><span>its channel's normal</span></div>
        <div class="mult-bar wide"><i style="width:${(Math.log(Math.max(r.multiple, 1.01)) / Math.log(top) * 100).toFixed(0)}%"></i></div>
        <div class="pick-title">${esc(truncate(r.title, 90))}</div>
        <div class="hint">${esc(r.channel)} · ${esc(fmt(r.views))} views · ${esc(fmtAge(r.days_ago))}</div>
        <div class="pick-topic"><span class="lbl">Subject</span>${esc(r.topic || "–")}</div>
        ${r.hook && r.hook.form !== "none" ? `<div class="pick-topic"><span class="lbl">Opening</span>${esc(r.hook.name)}</div>` : ""}
      </div></a>`;
  box.innerHTML = groups.map(([label, xs]) => `<div class="pick-group"><h3 class="sub">${label}</h3><div class="pick-row">${xs.map(card).join("")}</div></div>`).join("");
}
// Instagram reels from the newest supervised browser pass (data/ig-browser/). Format filter: shown with "both"
// and "short"; window filter by posted date; niche and hide-made filters as for YouTube. Multiples are against
// the account's own reels and are never compared with the YouTube lists. The niche filter is NOT applied here:
// the accounts are owner-picked, and the title-tuned niche regex misreads captions; the niche shows as a badge.
function renderIgIdeas(d, labels) {
  const ig = d.instagram || { rows: [], accounts: [] }; const f = state.ideas;
  $("#ideas-ig-card").hidden = f.format === "long";
  const rows = (ig.rows || []).filter((r) => r.multiple >= f.min && (r.days_ago == null || r.days_ago <= f.window)
    && (f.niche === "all" || !r.sponsored) && (!f.hideMade || r.itiha.status !== "made"));
  $("#ideas-ig").textContent = ig.date
    ? `From the supervised Claude in Chrome pass of ${ig.date} (${fmtAge(ig.age_days)} old) over ${ig.accounts.length} accounts you listed. ${ig.note}`
    : ig.note;
  $("#ideas-ig-count").textContent = ig.date ? `${rows.length} reel${rows.length === 1 ? "" : "s"} · pass ${ig.date}` : "no pass yet";
  const tb = $("#ideas-igtable tbody");
  if (!ig.date) { tb.innerHTML = `<tr><td colspan="5"><div class="empty">No browser pass yet. Ask Claude Code for an Instagram pass (docs/IG-BROWSER-OUTLIERS.md).</div></td></tr>`; return; }
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="5"><div class="empty">No reels at ${f.min}× or more in the last ${f.window} days with these filters</div></td></tr>`; return; }
  tb.innerHTML = rows.map((r) => {
    const st = r.itiha.status;
    const own = r.itiha.title && st !== "new" ? `<div class="hint">${r.itiha.video_id ? `<a href="${ytUrl(r.itiha.video_id)}" target="_blank" rel="noopener">${esc(truncate(r.itiha.title, 60))}</a>` : esc(truncate(r.itiha.title, 60))}${r.itiha.format ? ` · ${esc(r.itiha.format)}` : ""}</div>` : "";
    const prof = `https://www.instagram.com/${encodeURIComponent(r.handle)}/reels/`;
    return `<tr>
      <td class="title">${esc(r.caption)}
        <div class="hint"><a href="${prof}" target="_blank" rel="noopener">@${esc(r.handle)}</a>${r.days_ago != null ? ` · ${esc(fmtAge(r.days_ago))}` : ""}${r.niche !== "history" ? ` · <span class="badge">${esc(r.niche)}</span>` : ""}${r.sponsored ? ` · <span class="badge">sponsored</span>` : ""}</div></td>
      <td class="num"><span class="idea-mult">${r.multiple >= 10 ? Math.round(r.multiple) : r.multiple.toFixed(1)}×</span><div class="hint">median ${fmt(r.account_median)}</div></td>
      <td class="num">${esc(r.plays_raw)}</td>
      <td><div>${esc(r.topic || "–")}</div><div class="hint">${esc(r.lane)}</div></td>
      <td><span class="idea-st ${IDEA_STATUS_CLS[st] || ""}" title="${r.itiha.shared?.length ? `Matched on: ${esc(r.itiha.shared.join(", "))} (overlap ${r.itiha.coverage}). Title matching, so check it.` : "No shared subject words with any Itiha video or pipeline item"}">${esc(labels[st] || st)}</span>${own}</td>
    </tr>`;
  }).join("");
}
