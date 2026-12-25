/* Lessons tab (its id in the code is `intel`). */
"use strict";

// ---------- Intelligence ----------
const INTEL_EMPTY = "Run npm run library and npm run scriptcheck";
const pct = (x) => (x === null || x === undefined || Number.isNaN(Number(x)) ? "–" : Math.round(Number(x) * 100) + "%");
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round((s || 0) % 60)).padStart(2, "0")}`;
const failedCount = (v) => (v.checks || []).filter((c) => c.pass === false).length;
const intelRow = (v) => ({
  ...v,
  ret_avg: v.retention ? v.retention.avg : null,
  vs_median: v.retention && v.channelMedian ? v.retention.avg - v.channelMedian.avg : null,
  failed: failedCount(v),
  tags_str: (v.tags || []).join("/"),
});
const intelAll = () => [...(state.data.intel?.long || []), ...(state.data.intel?.short || [])];
const intelFind = (id) => intelAll().find((v) => v.video_id === id);

async function loadIntel() {
  const [intel, pipeline, reco] = await Promise.all([
    api("/api/intel"),
    api("/api/intel/pipeline").catch((e) => ({ pipeline: [], error: e.message || String(e) })),
    api("/api/intel/recommendations").catch(() => null),
  ]);
  const vd = await api("/api/verdicts").catch(() => ({ verdicts: [] }));
  state.data.verdicts = Object.fromEntries((vd.verdicts || []).map((v) => [v.video_id, v]));
  $$("#verdicts-filter .chip-btn").forEach((b) => b.addEventListener("click", () => {
    $$("#verdicts-filter .chip-btn").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    state.verdictFilter = b.dataset.v; renderVerdicts();
  }));
  $("#verdicts-body").addEventListener("click", (e) => {
    const row = e.target.closest("[data-vid]");
    if (!row || e.target.closest("a")) return;
    selectIntel(row.dataset.vid);
    $("#intel-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  state.data.intel = intel;
  state.data.pipeline = pipeline;
  state.data.reco = reco;
  $$(".intel-table").forEach((table) => {
    const kind = table.dataset.kind;
    $$("th[data-key]", table).forEach((th) => th.addEventListener("click", () => {
      const key = th.dataset.key;
      const s = state.intelSort[kind];
      if (s.key === key) s.asc = !s.asc; else state.intelSort[kind] = { key, asc: key === "title" || key === "verdict" || key === "tags_str" };
      renderIntelTable(kind);
    }));
    table.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const tr = e.target.closest("tr[data-id]");
      if (tr) selectIntel(tr.dataset.id);
    });
  });
  $("#intel-detail").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-from]");
    if (!li) return;
    const blk = $(`#intel-detail .script .blk[data-sec="${li.dataset.blk}"]`);
    if (!blk) return;
    blk.scrollIntoView({ block: "center", behavior: "smooth" });
    blk.classList.add("flash");
    setTimeout(() => blk.classList.remove("flash"), 1200);
  });
  if (!state.intelSelected) {
    // Long-form is what the channel is judged on, so the newest long-form opens first.
    const newest = (xs) => (xs || []).slice().sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))[0];
    const first = newest(intel.long) || newest(intelAll());
    if (first) state.intelSelected = first.video_id;
  }
  renderIntel();
  if (state.intelSelected) fetchIntelVideo(state.intelSelected);
}
function renderIntel() { renderMistakePicker(); renderPlaybook(); renderReco(); renderVerdicts(); renderIntelTable("long"); renderIntelTable("short"); renderIntelDetail(); renderPipeline(); }

/**
 * The lead of the Lessons tab: what the script readings add up to. Counted from the verified verdicts only,
 * one format at a time (formats never mix): which mechanisms the videos that worked share, and which ones
 * sank the ones that failed, each with the clearest example. Small samples, so these are leads, not laws.
 */
const MECH = { hook: "Hook", villain: "Villain", context_dump: "Context", structure: "Structure", payoff: "Payoff", stakes: "Stakes",
  lane: "Lane", peg: "News or film peg", search: "Search demand", topic: "Topic", title: "Title", length: "Length" };
function renderPlaybook() {
  const body = $("#playbook-body");
  if (!body) return;
  const fmtKey = state.playbookFormat || "long";
  $$("#playbook-format .chip-btn").forEach((b) => {
    const on = b.dataset.f === fmtKey; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on));
    b.onclick = () => { state.playbookFormat = b.dataset.f; renderPlaybook(); };
  });
  const all = Object.values(state.data.verdicts || {}).filter((v) => v.format === fmtKey && v.verified);
  if (!all.length) { body.innerHTML = `<div class="empty">No verified script readings for this format yet.</div>`; $("#playbook-meta").textContent = ""; return; }
  const side = (verdict, rank) => {
    const set = all.filter((v) => v.verdict === verdict);
    const byMech = new Map();
    for (const v of set) for (const w of v.why || []) { if (!byMech.has(w.mechanism)) byMech.set(w.mechanism, []); byMech.get(w.mechanism).push({ v, w }); }
    const top = [...byMech.entries()].map(([m, xs]) => ({ m, n: new Set(xs.map((x) => x.v.video_id)).size, best: xs.slice().sort((a, b) => rank(b.v) - rank(a.v))[0] }))
      .sort((a, b) => b.n - a.n).slice(0, 4);
    return { n: set.length, top };
  };
  const won = side("worked", (v) => v.net_subs || 0), lost = side("failed", (v) => v.views || 0);
  $("#playbook-meta").textContent = `${all.length} ${fmtKey === "long" ? "long-form" : "Shorts"} scripts read: ${won.n} worked, ${lost.n} failed. Leads, not laws.`;
  const fixShown = new Set(); // one video can lead several rows; its fix is printed once
  const item = (x, total, withFix) => { const fix = withFix && x.best.v.fix && !fixShown.has(x.best.v.video_id) && fixShown.add(x.best.v.video_id) ? x.best.v.fix : ""; return `<li>
      <div class="pb-what">${esc(MECH[x.m] || x.m.replace(/_/g, " "))} <span class="hint">in ${x.n} of ${total}</span></div>
      <div class="pb-claim">${esc(x.best.w.claim)}</div>
      <div class="hint">“${esc(truncate(x.best.v.title, 70))}”</div>${fix ? `<div class="pb-fix"><b>Fix</b> ${esc(fix)}</div>` : ""}
    </li>`; };
  const col = (title, cls, s2, withFix) => `<div class="pb-col ${cls}"><h3 class="sub ${cls}">${title}</h3>${s2.top.length ? `<ul class="plain">${s2.top.map((x) => item(x, s2.n, withFix)).join("")}</ul>` : `<p class="hint">none read yet</p>`}</div>`;
  body.innerHTML = col("Do this: what the ones that worked share", "good", won, false) + col("Avoid this: what sank the ones that failed", "bad", lost, true);
}

const VERDICT_PILL = { worked: "pass", partly: "check", failed: "fail" };

// ---------- mistakes, video by video ----------
const clockSec = (s) => { const m = /^(\d+):(\d{2})/.exec(String(s || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/**
 * One video's mistakes, worst first: every retention cliff with the script text under it (and the script
 * reading's diagnosis when one sits within 20 seconds of it), then every channel check the video failed.
 */
function mistakesFor(v) {
  const vd = (state.data.verdicts || {})[v.video_id];
  const read = (vd?.cliffs || []).map((c) => ({ sec: clockSec(c.at), diagnosis: c.diagnosis }));
  const drops = (v.cliffs || []).slice().sort((a, b) => b.lostPct - a.lostPct).map((c) => {
    const near = read.filter((r) => r.sec !== null && Math.abs(r.sec - c.fromSec) <= 20).sort((a, b) => Math.abs(a.sec - c.fromSec) - Math.abs(b.sec - c.fromSec))[0];
    return { ...c, diagnosis: near?.diagnosis || "" };
  });
  const failed = (v.checks || []).filter((c) => c.pass === false);
  return { drops, failed, count: drops.length + failed.length, vd };
}

/** The picker card: which mistakes recur across the format, and the dropdown that chooses the video. */
function renderMistakePicker() {
  const sel = $("#mistakes-select");
  if (!sel) return;
  const kind = state.mistakeFormat || "long";
  $$("#mistakes-format .chip-btn").forEach((b) => {
    const on = b.dataset.f === kind; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on));
    b.onclick = () => {
      state.mistakeFormat = b.dataset.f;
      const first = ((state.data.intel || {})[b.dataset.f] || []).slice().sort((x, y) => String(y.published_at).localeCompare(String(x.published_at)))[0];
      renderMistakePicker();
      if (first) selectIntel(first.video_id, false);
    };
  });
  const rows = ((state.data.intel || {})[kind] || []).slice().sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  const label = kind === "long" ? "long-forms" : "Shorts";
  if (!rows.length) { sel.innerHTML = ""; $("#mistakes-recurring").innerHTML = `<div class="empty">${esc(INTEL_EMPTY)}</div>`; $("#mistakes-meta").textContent = ""; return; }
  const all = rows.map((v) => ({ v, m: mistakesFor(v) }));
  $("#mistakes-meta").textContent = `${rows.length} ${label} with a retention curve · ${all.reduce((n, x) => n + x.m.count, 0)} mistakes found`;
  sel.innerHTML = all.map(({ v, m }) => `<option value="${esc(v.video_id)}" ${v.video_id === state.intelSelected ? "selected" : ""}>${esc(truncate(v.title, 70))} · ${esc(fmtDate(v.published_at))} · ${m.count} mistake${m.count === 1 ? "" : "s"}</option>`).join("");
  sel.onchange = () => selectIntel(sel.value, false);
  // What recurs: the checks failed most often, and how often the biggest drop comes in the first minute.
  const byCheck = new Map();
  for (const { v, m } of all) for (const c of m.failed) { if (!byCheck.has(c.question)) byCheck.set(c.question, []); byCheck.get(c.question).push(v.title); }
  const top = [...byCheck.entries()].filter(([q]) => !/^Transcript available/.test(q)).sort((a, b) => b[1].length - a[1].length).slice(0, 4);
  const worst = all.map((x) => x.m.drops[0]).filter(Boolean);
  const mid = (xs) => { const a = xs.slice().sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
  const items = top.map(([q, titles]) => `<li title="${esc(titles.slice(0, 8).join(" · "))}"><b>${titles.length} of ${rows.length}</b> miss the rule “${esc(q)}”</li>`);
  if (worst.length) items.push(`<li><b>${mmss(mid(worst.map((c) => c.fromSec)))}</b> is where the biggest drop usually starts, costing a median <b>${mid(worst.map((c) => c.lostPct))} points</b></li>`);
  $("#mistakes-recurring").innerHTML = items.length ? `<div class="quick-head">The ones you keep making</div><ul>${items.join("")}</ul>` : "";
}

/** The mistakes block at the top of a video's detail: numbered, worst drop first, each with the script text and the fix. */
function mistakesBlock(v) {
  const { drops, failed, count, vd } = mistakesFor(v);
  const drop = (c) => `<li class="mk drop" data-from="${c.fromSec}" data-blk="${blockSecFor(v, c.fromSec)}" title="Scroll the transcript to this moment">
      <div class="mk-head"><span class="pill fail">−${c.lostPct} points</span> <b>Viewers left at ${mmss(c.fromSec)}</b>${c.chapter ? ` <span class="hint">${esc(c.chapter)}</span>` : ""}</div>
      <blockquote class="mk-quote">“${esc(truncate(c.text, 300))}”</blockquote>
      ${c.diagnosis ? `<div class="mk-why"><b>Why</b> ${esc(c.diagnosis)}</div>` : ""}
    </li>`;
  const check = (c) => `<li class="mk">
      <div class="mk-head"><span class="pill check">rule missed</span> <b>${esc(c.question)}</b></div>
      ${c.evidence ? `<blockquote class="mk-quote">${esc(truncate(c.evidence, 300))}</blockquote>` : ""}
    </li>`;
  return `<div class="mistakes">
    <h3>${count ? `${count} mistake${count === 1 ? "" : "s"} in this video` : "No mistakes found in this video"}${vd ? ` <span class="pill ${VERDICT_PILL[vd.verdict] || "check"}">${esc(vd.verdict)}</span>` : ""}</h3>
    ${vd ? `<p class="mk-verdict">${esc(vd.headline)}${vd.verified ? "" : ` <span class="hint">(reading has an unverified quote or number)</span>`}</p>` : `<p class="hint">No script reading for this video yet; the drops and checks below come straight from the retention curve.</p>`}
    ${count ? `<ol>${drops.map(drop).join("")}${failed.map(check).join("")}</ol>` : ""}
    ${vd?.fix ? `<div class="mk-fix"><b>Fix</b> ${esc(vd.fix)}</div>` : ""}
    ${vd?.lesson ? `<div class="mk-fix"><b>Lesson</b> ${esc(vd.lesson)}</div>` : ""}
    ${vd?.why?.length ? `<details class="reco-more"><summary>The full reading: ${vd.why.length} points</summary><ul class="plain tech">${vd.why.map((w) => `<li><strong>${esc(MECH[w.mechanism] || w.mechanism.replace(/_/g, " "))}:</strong> ${esc(w.claim)}<div class="hint">${esc(w.evidence)}</div></li>`).join("")}</ul></details>` : ""}
  </div>`;
}
function renderVerdicts() {
  const all = Object.values(state.data.verdicts || {});
  const body = $("#verdicts-body");
  if (!all.length) return;
  const f = state.verdictFilter || "all";
  const rows = all.filter((v) => f === "all" || v.format === f || v.verdict === f);
  const n = (k) => all.filter((v) => v.verdict === k).length;
  $("#verdicts-meta").textContent = `${all.length} read: ${n("worked")} worked, ${n("partly")} partly, ${n("failed")} failed; ${all.filter((v) => !v.verified).length} with an unverified quote or number`;
  body.innerHTML = `<div class="table-wrap"><table class="data verdicts"><thead><tr><th>Verdict</th><th>Video</th><th class="num">Lifetime views</th><th class="num">Net subs</th><th>Why</th><th>Lesson</th></tr></thead><tbody>${
    rows.map((v) => `<tr data-vid="${esc(v.video_id)}" tabindex="0" title="Show retention curve and full reading">
      <td><span class="pill ${VERDICT_PILL[v.verdict] || "check"}">${esc(v.verdict)}</span>${v.verified ? "" : ` <span class="hint" title="${esc(v.problems.join("; "))}">unverified</span>`}</td>
      <td><strong>${esc(v.title)}</strong><div class="hint">${v.format === "long" ? "long-form" : "Short"}${v.failure_type ? ` · ${esc(v.failure_type)}` : ""}</div></td>
      <td class="num">${fmt(v.views)}</td><td class="num">${fmt(v.net_subs)}</td>
      <td>${esc(v.headline)}</td><td>${esc(v.lesson)}</td></tr>`).join("")
  }</tbody></table></div>`;
}

function verdictBlock(id) {
  const v = (state.data.verdicts || {})[id];
  if (!v) return "";
  return `<div class="verdict-detail">
    <h3><span class="pill ${VERDICT_PILL[v.verdict] || "check"}">${esc(v.verdict)}</span> ${esc(v.headline)}</h3>
    <ul>${v.why.map((w) => `<li><strong>${esc(w.mechanism.replace(/_/g, " "))}:</strong> ${esc(w.claim)}<div class="hint">${esc(w.evidence)}</div></li>`).join("")}</ul>
    ${v.cliffs.length ? `<p><strong>Where viewers left</strong></p><ul>${v.cliffs.map((c) => `<li>${esc(c.at)}, -${esc(c.lost_pts)} pts: "${esc(c.quote)}"<div class="hint">${esc(c.diagnosis)}</div></li>`).join("")}</ul>` : ""}
    <p><strong>Fix:</strong> ${esc(v.fix)}</p>
    <p><strong>Lesson:</strong> ${esc(v.lesson)}</p>
    ${v.brain_card_note ? `<p class="hint">Against the brain card (${esc(v.brain_card)}): ${esc(v.brain_card_note)}</p>` : ""}
    ${v.verified ? "" : `<p class="hint">Unverified: ${esc(v.problems.join("; "))}</p>`}
  </div>`;
}

function renderReco() {
  const r = state.data.reco;
  // The "make this next" and techniques cards moved to Today (decisions and evidence); only the raw signals remain here.
  const body = $("#intel-reco-body"), tech = $("#intel-techniques"), news = $("#intel-news");
  if (!r) return;
  if (body && tech) renderRecoCards(r, body, tech);
  renderRawSignals(r, news);
}
function renderRecoCards(r, body, tech) {
  if (!r.brief_date) { body.innerHTML = `<div class="empty">No brief yet. Run npm run daily, then /brief in Claude Code.</div>`; return; }
  $("#intel-reco-meta").textContent = `from the ${fmtDate(r.brief_date)} brief${r.trends_generated_at ? `, trends ${fmtDateTime(r.trends_generated_at)}` : ""}`;
  const card = (t, i) => `<div class="reco ${esc(t.urgency)}">
      <div class="reco-head"><span class="reco-n">${i + 1}</span><span class="pill ${t.urgency === "today" ? "fail" : t.urgency === "this_week" ? "pass" : "check"}">${esc(t.urgency.replace("_", " "))}</span><span class="pill check">${esc(t.format)}</span><span class="hint">voltage ${t.voltage_score}/5</span></div>
      <div class="reco-topic">${esc(t.topic)}</div>
      <div class="reco-make"><strong>Make:</strong> ${esc(t.recommendation)}</div>
      <div class="hint">Signal: ${esc(t.signal)}</div></div>`;
  body.innerHTML = `${r.headline ? `<p class="reco-headline">${esc(r.headline)}</p>` : ""}
    <div class="reco-grid">${(r.top3 || []).map(card).join("") || `<div class="empty">No trending items in the brief.</div>`}</div>
    ${r.more?.length ? `<details class="reco-more"><summary>${r.more.length} more from the brief</summary><ul class="plain">${r.more.map((t) => `<li><span class="pill check">${esc(t.urgency.replace("_", " "))}</span> <strong>${esc(t.topic)}</strong>: ${esc(t.recommendation)}</li>`).join("")}</ul></details>` : ""}
    ${r.skipped?.length ? `<details class="reco-more"><summary>${r.skipped.length} trending but skipped, with the reason</summary><ul class="plain">${r.skipped.map((t) => `<li><strong>${esc(t.topic)}</strong>: ${esc(t.recommendation)}</li>`).join("")}</ul></details>` : ""}`;
  tech.innerHTML = `<h3 class="sub good">Do more of this</h3><ul class="plain tech">${(r.whats_working || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li>none</li>"}</ul>
    <h3 class="sub bad">Stop or fix this</h3><ul class="plain tech">${(r.whats_wrong || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li>none</li>"}</ul>
    <h3 class="sub">Actions</h3><ul class="plain tech">${(r.actions || []).map((a) => `<li><span class="pill ${a.priority === "now" ? "fail" : a.priority === "this_week" ? "pass" : "check"}">${esc(a.priority.replace("_", " "))}</span> ${esc(a.action)}</li>`).join("")}</ul>`;
}
function renderRawSignals(r, news) {
  if (!news) return;
  const li = (arr, f) => arr.length ? `<ul class="plain tech">${arr.map(f).join("")}</ul>` : `<p class="hint">none</p>`;
  $("#intel-news-meta").textContent = `news, releases, Wikipedia spikes and dates${r.trends_generated_at ? `, run ${fmtDateTime(r.trends_generated_at)}` : ""}`;
  news.innerHTML = `<h3 class="sub">Film and series releases</h3>${li(r.releases || [], (n) => `<li>${n.link ? `<a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)} <span class="hint">${esc(n.source || "")}</span></li>`)}
    <h3 class="sub">Controversies and discoveries</h3>${li(r.news || [], (n) => `<li><span class="pill check">${esc(n.kind || n.class || "")}</span> ${n.link ? `<a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)} <span class="hint">${esc(n.source || "")}</span></li>`)}
    <h3 class="sub">Wikipedia spikes</h3>${li(r.spikes || [], (x) => `<li><strong>${esc(x.entity)}</strong> ${esc(x.lang || "")}: ${fmt(x.views_per_day_last3)}/day, ${Number(x.ratio).toFixed(1)}x its 30-day median</li>`)}
    <h3 class="sub">Anniversaries, next 14 days</h3>${li(r.anniversaries || [], (a) => `<li><span class="hint">${esc(a.date || a.day || "")}</span> ${esc(a.text || a.title || "")}${(a.entity_match || a.entities)?.length ? ` <span class="hint">[${esc((a.entity_match || a.entities).join(", "))}]</span>` : ""}</li>`)}`;
}

function renderIntelTable(kind) {
  const d = state.data.intel || {};
  const table = $(`#intel-${kind}`);
  const tb = $("tbody", table);
  const cols = $$("th", table).length;
  const rows = (d[kind] || []).map(intelRow);
  const { key, asc } = state.intelSort[kind];
  rows.sort((a, b) => {
    const va = a[key] ?? (typeof a[key] === "string" ? "" : -Infinity), vb = b[key] ?? (typeof b[key] === "string" ? "" : -Infinity);
    const c = typeof va === "string" ? va.localeCompare(vb) : Number(va) - Number(vb);
    return asc ? c : -c;
  });
  $$("th[data-key]", table).forEach((th) => { th.classList.toggle("sorted", th.dataset.key === key); th.classList.toggle("asc", th.dataset.key === key && asc); });
  const med = d.medians?.[kind];
  $(`#intel-${kind}-count`).textContent = rows.length ? `${rows.length} videos with retention data${med ? `, channel median ${pct(med.avg)}` : ""}` : "";
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="${cols}"><div class="empty">${esc(INTEL_EMPTY)}</div></td></tr>`; return; }
  // Newest six by default: the question on this tab is "how did the last few do", not the whole catalogue.
  const showAll = !!(state.intelAll && state.intelAll[kind]);
  const btn = $(`#intel-${kind}-all`);
  if (btn) {
    btn.hidden = rows.length <= 6;
    btn.textContent = showAll ? "Show the newest 6" : `Show all ${rows.length}`;
    btn.onclick = () => { state.intelAll = { ...(state.intelAll || {}), [kind]: !showAll }; renderIntelTable(kind); };
  }
  tb.innerHTML = (showAll ? rows : rows.slice(0, 6)).map((r) => {
    const vs = r.vs_median === null ? "–"
      : `<span class="${r.vs_median >= 0 ? "above" : "below"}">${r.vs_median >= 0 ? "above" : "below"}</span> <span class="hint">${pct(r.ret_avg)} vs ${pct(r.channelMedian.avg)}</span>`;
    return `<tr data-id="${esc(r.video_id)}" class="${r.video_id === state.intelSelected ? "selected" : ""}">
      <td class="title">${esc(truncate(r.title, 60))}<a class="ext" href="${ytUrl(r.video_id)}" target="_blank" rel="noopener" title="Open on YouTube">↗</a></td>
      <td>${esc(fmtDate(r.published_at))}</td>
      <td class="num" title="${fmtFull(r.views)}">${fmt(r.views)}</td>
      <td class="num">${pct(r.ret_avg)}</td>
      <td class="num">${vs}</td>
      <td class="num">${r.failed ? `<span class="below">${r.failed}</span>` : "0"}</td>
      ${kind === "short" ? `<td class="tags">${r.tags_str ? r.tags_str.split("/").map((t) => `<span class="badge">${esc(t)}</span>`).join(" ") : "–"}</td>` : ""}
      <td class="verdict" title="${esc(r.verdict)}">${esc(truncate(r.verdict, 70))}</td>
    </tr>`;
  }).join("");
}

function selectIntel(id, scroll = true) {
  state.intelSelected = id;
  // Keep the picker on the same video, switching its format when a row from the other table was clicked.
  const picked = intelFind(id);
  if (picked && picked.kind !== (state.mistakeFormat || "long")) state.mistakeFormat = picked.kind;
  renderMistakePicker();
  $$(".intel-table tbody tr[data-id]").forEach((tr) => tr.classList.toggle("selected", tr.dataset.id === id));
  renderIntelDetail();
  fetchIntelVideo(id);
  if (scroll) $("#intel-detail").scrollIntoView({ block: "start", behavior: "smooth" });
}
async function fetchIntelVideo(id) {
  if (state.intelVideo[id]) { renderScript(id); return; }
  try {
    state.intelVideo[id] = await api(`/api/intel/video?id=${encodeURIComponent(id)}`);
  } catch (e) {
    state.intelVideo[id] = { error: e.message || String(e) };
  }
  if (state.intelSelected === id) renderScript(id);
}

function renderIntelDetail() {
  const el = $("#intel-detail");
  const v = intelFind(state.intelSelected);
  // The panel is rebuilt from scratch, so the chart instance bound to the old #intel-curve element must go first.
  charts.get("intel-curve")?.dispose(); charts.delete("intel-curve");
  if (!v) {
    el.innerHTML = `<div class="empty">${intelAll().length ? "Select a video above to see its retention curve, cliffs, and checks." : esc(INTEL_EMPTY)}</div>`;
    return;
  }
  const r = v.retention, cm = v.channelMedian;
  const cliffs = v.cliffs || [];
  const checks = v.checks || [];
  const card = v.card_why || v.card_better || v.card_title;
  const openLabel = v.kind === "long" ? "30s" : "3s";
  el.innerHTML = `
    <div class="detail-head">
      <h2><a href="${ytUrl(v.video_id)}" target="_blank" rel="noopener">${esc(v.title)}</a></h2>
      <span class="sub">${v.kind} · ${esc(fmtDate(v.published_at))} · ${mmss(v.duration_sec)} · ${fmtFull(v.views)} views${v.avg_view_pct != null ? ` · ${Number(v.avg_view_pct).toFixed(0)}% avg viewed` : ""}${v.subs_net != null ? ` · ${v.subs_net >= 0 ? "+" : ""}${fmt(v.subs_net)} subs` : ""}${v.rel ? ` · ${Number(v.rel).toFixed(1)}x its month` : ""}</span>
    </div>
    ${mistakesBlock(v)}
    <h3 class="mk-sub">Retention curve</h3>
    <div class="chart tall" id="intel-curve"></div>
    ${r ? `<div class="ret-summary">
      <span>${openLabel} <b>${pct(r.at30s)}</b>${cm ? ` <span class="hint">(${pct(cm.at30s)})</span>` : ""}</span>
      <span>25% <b>${pct(r.at25)}</b>${cm ? ` <span class="hint">(${pct(cm.at25)})</span>` : ""}</span>
      <span>50% <b>${pct(r.at50)}</b>${cm ? ` <span class="hint">(${pct(cm.at50)})</span>` : ""}</span>
      <span>75% <b>${pct(r.at75)}</b>${cm ? ` <span class="hint">(${pct(cm.at75)})</span>` : ""}</span>
      <span>end <b>${pct(r.end)}</b></span>
      <span>average <b>${pct(r.avg)}</b>${cm ? ` <span class="hint">(channel ${pct(cm.avg)})</span>` : ""}</span>
      <span>relative <b>${Number(r.relativeAvg).toFixed(2)}</b></span>
    </div>` : ""}
    <div class="verdict-box">${esc(v.verdict)}</div>
    <div class="intel-detail ${v.kind === "long" ? "" : "single"}">
      <div>
        ${checks.some((c) => c.pass === true) ? `<h3>What it got right</h3>
        <ul class="checks">${checks.filter((c) => c.pass === true).map((c) => `<li><span class="pill pass">PASS</span><div><div class="q">${esc(c.question)}</div><div class="ev">${esc(c.evidence)}</div></div></li>`).join("")}</ul>` : ""}
        ${v.hook || v.ending ? `<h3>Hook and ending</h3>` : ""}
        ${v.hook ? `<blockquote class="quote"><span class="lbl">Hook</span>${esc(v.hook)}</blockquote>` : ""}
        ${v.ending ? `<blockquote class="quote"><span class="lbl">Ending</span>${esc(v.ending)}</blockquote>` : ""}
        ${card ? `<h3>Brain card</h3><div class="brain">
          ${v.card_why ? `<p><span class="lbl">Why</span>${esc(v.card_why)}</p>` : ""}
          ${v.card_better ? `<p><span class="lbl">Better</span>${esc(v.card_better)}</p>` : ""}
          ${v.card_title ? `<p><span class="lbl">Title proposal</span>${esc(v.card_title)}</p>` : ""}
        </div>` : ""}
      </div>
      ${v.kind === "long" ? `<div><h3>Transcript <span class="hint">cliff windows highlighted</span></h3><div class="script" id="intel-script"><div class="empty">Loading…</div></div></div>` : ""}
    </div>`;
  renderIntelCurve(v);
  if (state.intelVideo[v.video_id]) renderScript(v.video_id);
}

function blockSecFor(v, sec) {
  const blocks = state.intelVideo[v.video_id]?.script?.blocks || [];
  let best = null;
  for (const b of blocks) if (b.sec <= sec) best = b.sec; else break;
  return best ?? "";
}

function renderIntelCurve(v) {
  const t = theme();
  const curve = v.curve || [];
  if (!curve.length) { chart("intel-curve", null, { empty: true, emptyText: "No retention curve yet (Analytics lags 2 to 3 days)" }); return; }
  const medCurve = state.data.intel?.median_curves?.[v.kind] || [];
  const cliffs = v.cliffs || [];
  const bandFor = (x) => cliffs.find((c) => x >= c.fromRatio * 100 - 0.5 && x <= c.toRatio * 100 + 0.5);
  const series = [
    { name: "This video", type: "line", showSymbol: false, data: curve.map((p) => [Math.round(p.ratio * 100), Number(p.watchRatio.toFixed(3))]),
      lineStyle: { width: 2.5, color: t.accent }, itemStyle: { color: t.accent }, color: t.accent, areaStyle: { color: t.accent, opacity: 0.06 }, z: 3,
      markArea: cliffs.length ? {
        silent: true, itemStyle: { color: css("--warn"), opacity: 0.22 },
        label: { show: true, position: "insideTop", color: t.ink2, fontSize: 11, formatter: (p) => p.name },
        data: cliffs.map((c) => [{ name: `−${c.lostPct}`, xAxis: Math.round(c.fromRatio * 100) }, { xAxis: Math.round(c.toRatio * 100) }]),
      } : undefined },
  ];
  if (medCurve.length) series.push({ name: "Channel median", type: "line", showSymbol: false, data: medCurve.map((p) => [Math.round(p.ratio * 100), Number(p.watchRatio.toFixed(3))]),
    lineStyle: { width: 1.5, type: "dashed", color: t.comp }, itemStyle: { color: t.comp }, color: t.comp, z: 2 });
  chart("intel-curve", {
    ...baseOption(t),
    tooltip: { ...baseOption(t).tooltip, trigger: "axis", axisPointer: { type: "line", lineStyle: { color: t.axis } },
      formatter: (ps) => {
        const x = ps[0].value[0];
        const band = bandFor(x);
        return `<b>${x}% of video</b> <span style="color:${t.muted}">(${esc(mmss((x / 100) * (v.duration_sec || 0)))})</span><br>`
          + ps.map((p) => `${p.marker} ${esc(p.seriesName)}: ${Math.round(p.value[1] * 100)}%`).join("<br>")
          + (band ? `<br><span style="color:${css("--bad")}">Cliff ${esc(mmss(band.fromSec))} to ${esc(mmss(band.toSec))}: lost ${band.lostPct} points</span>${band.chapter ? `<br><span style="color:${t.muted}">${esc(band.chapter)}</span>` : ""}` : "");
      } },
    legend: { ...baseOption(t).legend, top: 0, data: series.map((s) => s.name) },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: { type: "value", min: 0, max: 100, ...axisStyle(t), axisLabel: { color: t.muted, fontSize: 11, formatter: (x) => x + "%" }, splitLine: { show: false } },
    yAxis: valueAxis(t, { min: 0, axisLabel: { color: t.muted, fontSize: 11, formatter: (y) => Math.round(y * 100) + "%" } }),
    series,
  });
}

function renderScript(id) {
  const box = $("#intel-script");
  if (!box) return;
  const v = intelFind(id);
  const data = state.intelVideo[id];
  if (!data) { box.innerHTML = `<div class="empty">Loading…</div>`; return; }
  if (data.error) { box.innerHTML = `<div class="error">Could not load transcript: ${esc(data.error)}</div>`; return; }
  const script = data.script;
  const blocks = script?.blocks || [];
  if (!blocks.length) {
    box.innerHTML = `<div class="empty">${script?.text ? esc(script.text) : "No transcript in the script library for this video. Run npm run library."}</div>`;
    return;
  }
  const cliffs = (v && v.cliffs) || [];
  const chapters = (script.chapters || []).slice().sort((a, b) => a.sec - b.sec);
  let ci = 0;
  const html = [];
  blocks.forEach((b, i) => {
    const next = blocks[i + 1] ? blocks[i + 1].sec : (v?.duration_sec || b.sec + 30);
    while (ci < chapters.length && chapters[ci].sec <= b.sec) { html.push(`<div class="chap">${esc(mmss(chapters[ci].sec))} ${esc(chapters[ci].title)}</div>`); ci++; }
    const inCliff = cliffs.some((c) => b.sec < c.toSec && next > c.fromSec);
    html.push(`<div class="blk ${inCliff ? "cliff" : ""}" data-sec="${b.sec}"><span class="ts">${esc(mmss(b.sec))}</span><span>${esc(b.text)}</span></div>`);
  });
  box.innerHTML = html.join("");
  // Now that blocks are known, point each cliff at its block so clicking it scrolls the transcript.
  $$("#intel-detail li[data-from]").forEach((li) => { li.dataset.blk = blockSecFor(v, Number(li.dataset.from)); });
}

function renderPipeline() {
  const d = state.data.pipeline || {};
  const tb = $("#intel-pipeline tbody");
  const rows = (d.pipeline || []).slice().sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  $("#intel-pipeline-count").textContent = d.error ? `could not read: ${d.error}` : rows.length ? `${rows.length} items on disk` : "unpublished shorts scripts and long-form drafts on disk";
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="4"><div class="empty">${d.error ? esc(d.error) : "No pipeline files found in the sibling repos (config/sources.json)"}</div></td></tr>`; return; }
  tb.innerHTML = rows.map((p) => `<tr>
    <td><span class="badge">${esc(p.kind)}</span></td>
    <td>${esc(p.name)}</td>
    <td>${esc(p.status)}</td>
    <td class="path">${esc(p.path)}</td>
  </tr>`).join("");
}
