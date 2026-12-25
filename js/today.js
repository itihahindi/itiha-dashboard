/* Today tab (its id in the code is `brief`). */
"use strict";

// ---------- Brief ----------
// Markdown from the brief is data: Claude writes it from comments and news, so raw HTML in it is shown as
// text, and only http(s) links survive.
let md = null;
function renderMd(src) {
  if (typeof marked === "undefined") return `<pre>${esc(src)}</pre>`;
  if (!md) {
    const escHtml = (t) => esc(typeof t === "string" ? t : (t && (t.raw ?? t.text)) || "");
    md = typeof marked.Marked === "function" ? new marked.Marked() : marked;
    md.use({ renderer: { html: escHtml } });
  }
  const box = document.createElement("div");
  box.innerHTML = md.parse(String(src || ""));
  box.querySelectorAll("script, iframe, object, embed, style").forEach((n) => n.remove());
  box.querySelectorAll("*").forEach((n) => { [...n.attributes].forEach((a) => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }); });
  box.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") || "";
    if (!/^(https?:|#|\/)/i.test(href)) a.removeAttribute("href");
    else if (/^https?:/i.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
  });
  return box.innerHTML;
}

async function loadBrief() {
  api("/api/health").then((h) => { state.data.health = h; renderHealth(); }).catch(() => {});
  api("/api/week").then((w) => { state.data.week = w; renderWeek(); }).catch(() => {});
  api("/api/inbox").then((x) => { state.data.inbox = x; renderInbox(); }).catch(() => {});
  $("#inbox-all").addEventListener("click", () => { state.inboxAll = !state.inboxAll; renderInbox(); });
  const [brief, findings, recs, decisions] = await Promise.all([
    api("/api/brief/latest").catch((e) => ({ available: false, error: e.message })),
    api("/api/findings").catch(() => ({ available: false })),
    api("/api/recommendations/history").catch(() => ({ available: false })),
    api("/api/decisions").catch(() => null),
  ]);
  Object.assign(state.data, { brief, findings, recs, decisions });
  renderBrief();
}

/** The parts of the Brief tab that depend on the run status; redrawn on every poll without touching the brief body. */
function renderBriefStatus() {
  const b = state.data.brief;
  if (!b) return;
  const st = run.status || {};
  const notice = $("#brief-notice");
  const fr = st.freshness && st.freshness.available !== false ? st.freshness : null;
  const freshBits = [];
  if (st.last_refresh_ok_at) freshBits.push(`Data refreshed ${ago(st.last_refresh_ok_at)} (${fmtDateTime(st.last_refresh_ok_at)})`);
  if (fr) {
    const stale = (fr.sources || []).filter((x) => x.stale).map((x) => x.name);
    if (stale.length) freshBits.push(`stale: ${stale.join(", ")}`);
    (fr.notes || []).slice(0, 2).forEach((n) => freshBits.push(n));
  }
  $("#brief-freshness").textContent = freshBits.join(" · ");
  const busy = !!(st.running && st.running.job === "brief");
  const writeBtn = busy ? "Today's brief is being written now." : `<button type="button" class="btn" data-act="write-brief">Write today's brief</button>`;
  if (!b.available) { notice.hidden = false; notice.innerHTML = `No brief has been written. ${writeBtn}`; }
  else if (b.is_today) { notice.hidden = true; notice.innerHTML = ""; }
  else { notice.hidden = false; notice.innerHTML = `This is the brief from <b>${esc(fmtDate(b.date))}</b>, not today. ${writeBtn}`; }
  $$("#brief-notice [data-act=write-brief]").forEach((btn) => btn.addEventListener("click", () => startJob("brief")));
}

function renderBrief() {
  const b = state.data.brief || {};
  const doc = $("#brief-doc"), unv = $("#brief-unverified");
  renderBriefStatus();
  if (!b.available) {
    $("#brief-title").textContent = "No brief yet";
    $("#brief-meta").textContent = "";
    doc.innerHTML = `<div class="empty">The brief appears here once the refresh and /brief have run.</div>`;
    unv.hidden = true;
  } else {
    $("#brief-title").textContent = b.is_today ? "What changed" : `What changed (brief of ${fmtDate(b.date)})`;
    $("#brief-meta").textContent = `written ${fmtDateTime(b.written_at)}`;
    $("#brief-headline").textContent = b.headline || "";
    // The front page is the decisions; the brief's sections are the evidence, each closed until wanted. The
    // decisions and the housekeeping list are drawn as their own blocks, so they are left out of the sections.
    const sections = String(b.markdown || "").split(/\n(?=## )/).slice(1).map((sec) => {
      const nl = sec.indexOf("\n");
      return { title: sec.slice(3, nl < 0 ? undefined : nl).trim(), body: nl < 0 ? "" : sec.slice(nl + 1).trim() };
    }).filter((x) => !/^This week:|^Numbers not backed/.test(x.title) && !(b.has_decisions && x.title === "Housekeeping"));
    const plain = (t) => t.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
    doc.innerHTML = sections.map((x) => `<details class="ev"><summary><span class="ev-title">${esc(x.title)}</span><span class="ev-peek">${esc(plain(x.body).slice(0, 130))}…</span></summary><div class="markdown">${renderMd(x.body)}</div></details>`).join("")
      || `<div class="empty">This brief has no sections.</div>`;
    const list = Array.isArray(b.unverified) ? b.unverified : [];
    unv.hidden = !list.length;
    unv.innerHTML = list.length ? `<h3>Numbers not backed by a stored fact</h3><ul>${list.map((x) => `<li>${esc(typeof x === "string" ? x : x.text || x.claim || JSON.stringify(x))}</li>`).join("")}</ul>` : "";
  }
  renderTodayStatus();
  renderHealth();
  renderDecisions();
  renderQuickTasks();
  renderFindings();
  renderRecs();
}

/** Three numbers at the top of Today: where the count is, whether the month is on its path, and the lever furthest behind. */
function renderTodayStatus() {
  const g = state.data.goal, el = $("#today-status");
  if (!el || !g || !g.current) return;
  const m = g.this_month || {};
  const ahead = (m.actual_per_day_7d ?? 0) >= (m.required_per_day ?? Infinity);
  const gap = g.required_today?.gap ?? 0;
  const worst = (g.levers || []).filter((l) => l.status === "behind").sort((a, b) => (b.target_subs - b.actual_subs) - (a.target_subs - a.actual_subs))[0];
  const tile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;
  el.innerHTML = [
    tile("Subscribers", `${esc(fmtFull(g.current.subs))} <span class="of">/ ${esc(fmtFull(g.config.target))}</span>`,
      `${esc(String(g.current.days_left))} days left · ${gap > 0 ? `${esc(fmtFull(gap))} behind the path` : "on the path"}`, gap > 0 ? "warn" : "good"),
    tile("This month's pace", `${esc(perDay(g.pace.per_day_7d))} <span class="of">of ${esc(perDay(m.required_per_day))} needed</span>`,
      m.shortfall > 0 ? `on course to finish ${esc(fmtFull(m.shortfall))} short of ${esc(fmtFull(m.milestone?.required_subs))}` : `on course for ${esc(fmtFull(m.milestone?.required_subs))}`, ahead && !(m.shortfall > 0) ? "good" : "warn"),
    worst ? tile("Biggest gap", `${esc(worst.label)} <span class="of">${esc(fmtFull(worst.actual_subs))} of ${esc(fmtFull(worst.target_subs))}</span>`, esc(String(worst.closes_gap || "").split(". ").slice(1).join(". ") || worst.closes_gap || ""), "bad")
      : tile("Levers", "All on course", "no lever is behind its target this month", "good"),
  ].join("");
  el.hidden = false;
}

/**
 * Channel health as graphics, the same picture the health email draws: the road to the target, the daily rate
 * against what the month needs, each lever against its target, and this week against last. Every number comes
 * from /api/goal or the stored facts; long-form and Shorts are drawn on separate scales and never added together.
 */
function renderHealth() {
  const g = state.data.goal, h = state.data.health, card = $("#health-card");
  if (!card || !g || !g.current) return;
  const m = g.this_month || {}, v = (h && h.v) || {};
  const short = m.shortfall > 0;
  const pctOf = (a, b) => Math.max(0, Math.min(100, b ? (a / b) * 100 : 0));
  const bar = (fill, cls, mark, markLabel) => `<div class="hbar"><i class="${cls}" style="width:${fill.toFixed(1)}%"></i>${mark != null ? `<u style="left:${Math.min(100, mark).toFixed(1)}%" title="${esc(markLabel || "")}"></u>` : ""}</div>`;
  // 7-day rate over time against the rate the path asks for.
  const pts = (g.daily || []).filter((d) => d.net_7d_per_day != null);
  let spark = "";
  if (pts.length > 3) {
    const W = 320, H = 64, max = Math.max(...pts.map((d) => Math.max(d.net_7d_per_day, d.required_per_day || 0)), 1) * 1.1;
    const x = (i) => (i / (pts.length - 1)) * W, y = (val) => H - (Math.max(0, val) / max) * H;
    const line = (f) => pts.map((d, i) => (f(d) == null ? null : `${x(i).toFixed(1)},${y(f(d)).toFixed(1)}`)).filter(Boolean).join(" ");
    spark = `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Net subscribers a day, 7-day rate, against the required rate">
      <polyline class="need" points="${line((d) => d.required_per_day)}"/><polyline class="got" points="${line((d) => d.net_7d_per_day)}"/></svg>
      <div class="spark-key"><span><i class="got"></i>7-day rate since ${esc(fmtDate(pts[0].date))}</span><span><i class="need"></i>what the path asks</span></div>`;
  }
  const paceMax = Math.max(g.pace.per_day_7d, m.required_per_day || 0, 1) * 1.2;
  const levers = leverBlocks(g, false);
  const week = (label, now, prev, wow) => {
    if (now == null || prev == null) return "";
    const mx = Math.max(now, prev, 1), up = (wow ?? 0) >= 0;
    return `<div class="week"><div class="week-top"><span class="lever-name">${label}</span><span class="delta ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(wow ?? 0).toFixed(1)}%</span></div>
      <div class="week-row"><span>this week</span>${bar(pctOf(now, mx), up ? "good" : "bad")}<b>${esc(fmtFull(now))}</b></div>
      <div class="week-row"><span>last week</span>${bar(pctOf(prev, mx), "muted")}<b>${esc(fmtFull(prev))}</b></div></div>`;
  };
  const ls = v["long.net_subs_28d"], ss = v["shorts.net_subs_28d"];
  const split = ls != null && ss != null && ls + ss > 0 ? `<div class="week"><div class="week-top"><span class="lever-name">Subscribers from uploads, 28 days</span></div>
      <div class="split"><i class="a" style="width:${pctOf(ls, ls + ss).toFixed(1)}%">${pctOf(ls, ls + ss) > 18 ? `long-form ${esc(fmtFull(ls))}` : ""}</i><i class="b" style="width:${pctOf(ss, ls + ss).toFixed(1)}%">${pctOf(ss, ls + ss) > 18 ? `Shorts ${esc(fmtFull(ss))}` : ""}</i></div></div>` : "";
  $("#health-meta").textContent = `Analytics through ${g.data_through || "–"}`;
  $("#health-body").innerHTML = `
    <div class="hbanner ${short ? "bad" : "good"}"><b>${short ? "Behind pace this month" : "On pace this month"}</b><span>heading for ${esc(fmtFull(m.projected_end_subs))} by month end${short ? `, ${esc(fmtFull(m.shortfall))} short of ${esc(fmtFull(m.milestone?.required_subs))}` : ""}</span></div>
    <div class="hgrid">
      <div>
        <div class="hrow"><div class="hrow-top"><span class="lever-name">Road to ${esc(fmtFull(g.config.target))}</span><span class="lever-num"><b>${esc(fmtFull(g.current.subs))}</b> · ${pctOf(g.current.subs, g.config.target).toFixed(1)}%</span></div>
          ${bar(pctOf(g.current.subs, g.config.target), "ink", pctOf(g.required_today?.subs ?? 0, g.config.target), "where the path is today")}</div>
        <div class="hrow"><div class="hrow-top"><span class="lever-name">Subscribers a day, last 7 days</span><span class="lever-num"><b>${esc(g.pace.per_day_7d.toFixed(1))}</b> of ${esc(Number(m.required_per_day ?? 0).toFixed(1))} needed</span></div>
          ${bar(pctOf(g.pace.per_day_7d, paceMax), g.pace.per_day_7d >= (m.required_per_day ?? 0) ? "good" : "bad", pctOf(m.required_per_day ?? 0, paceMax), "needed this month")}</div>
        ${spark}
        <div class="hsub">This week against last</div>
        ${week("Long-form views", v["long.views_7d"], v["long.views_prev_7d"], v["long.views_wow_pct"])}
        ${week("Shorts views", v["shorts.views_7d"], v["shorts.views_prev_7d"], v["shorts.views_wow_pct"])}
        ${split}
      </div>
      <div>
        <div class="hsub first">Growth levers this month</div>
        <p class="lever-intro">The month's subscriber target, split by where the subscribers are meant to come from. Each bar is subscribers gained so far against that source's share of the target; the black tick is where the bar should have reached by today.</p>
        ${levers}
      </div>
    </div>`;
  card.hidden = false;
}

/**
 * The publishing calendar: one row per platform, a dot per item, seven days back and two weeks ahead. Filled
 * dots went out, rings are due. The platforms sit side by side and are never added together.
 */
const LANES = [["long", "Long-form"], ["short", "Shorts"], ["ig", "Instagram"], ["date", "Dates to hit"], ["task", "Tasks"]];
const LANE_NAME = Object.fromEntries(LANES);
function renderWeek() {
  const w = state.data.week, card = $("#week-card");
  if (!card || !w || !Array.isArray(w.days)) return;
  const items = w.items || [];
  const dOnly = (ymd, opt) => new Date(`${ymd}T12:00:00`).toLocaleDateString("en-GB", opt);
  const diff = (ymd) => Math.round((Date.parse(ymd) - Date.parse(w.today)) / 86400000);
  const lanes = LANES.filter(([k]) => k !== "task" || items.some((i) => i.lane === "task"));
  const head = `<div class="cal-lane"></div>` + w.days.map((d) => `<div class="cal-day${d === w.today ? " today" : d < w.today ? " past" : ""}"><span>${esc(dOnly(d, { weekday: "narrow" }))}</span><b>${esc(String(Number(d.slice(8))))}</b></div>`).join("");
  const dot = (i) => {
    const late = i.state === "due" && i.lane !== "date" && /overdue/.test(i.note || "");
    const tip = `${i.title}${i.note ? ` (${i.note})` : ""}`;
    const cls = `cdot ${i.state} l-${i.lane}${late ? " late" : ""}`;
    return i.url ? `<a class="${cls}" href="${esc(i.url)}" target="_blank" rel="noopener" title="${esc(tip)}"></a>` : `<i class="${cls}" title="${esc(tip)}"></i>`;
  };
  const rows = lanes.map(([k, name]) => `<div class="cal-lane">${esc(name)}</div>` + w.days.map((d) => {
    const here = items.filter((i) => i.lane === k && i.date === d);
    return `<div class="cal-cell${d === w.today ? " today" : d < w.today ? " past" : ""}">${here.slice(0, 4).map(dot).join("")}${here.length > 4 ? `<span class="cal-more">+${here.length - 4}</span>` : ""}</div>`;
  }).join("")).join("");
  $("#week-grid").innerHTML = head + rows;
  $("#week-meta").textContent = `${dOnly(w.days[0], { day: "numeric", month: "short" })} to ${dOnly(w.days[w.days.length - 1], { day: "numeric", month: "short" })} · hover a dot for its title`;

  // Coming up: every due item, by date.
  const due = items.filter((i) => i.state === "due");
  const when = (i) => { const n = diff(i.date); return n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`; };
  $("#week-next").innerHTML = due.length ? due.map((i) => {
    const late = /overdue/.test(i.note || "");
    return `<div class="ag-row"><div class="ag-date${late ? " late" : ""}"><b>${esc(dOnly(i.date, { day: "numeric", month: "short" }))}</b><span>${esc(late ? "overdue" : when(i))}</span></div>
      <div class="ag-main"><div class="ag-title"><span class="badge l-${i.lane}">${esc(LANE_NAME[i.lane])}</span> ${esc(i.title)}</div><div class="hint">${esc(i.note || "")}</div></div></div>`;
  }).join("") : `<div class="empty">Nothing is due in the next two weeks.</div>`;

  // Went out: a count per platform and the best of each, never a total across them.
  const out = items.filter((i) => i.state === "out");
  $("#week-out").innerHTML = ["long", "short", "ig"].map((k) => {
    const mine = out.filter((i) => i.lane === k), best = mine.slice().sort((a, b) => (b.views || 0) - (a.views || 0))[0];
    return `<div class="ag-row"><div class="ag-count"><b>${mine.length}</b><span>${esc(LANE_NAME[k])}</span></div>
      <div class="ag-main">${best ? `<div class="ag-title"><a href="${esc(best.url || "#")}" target="_blank" rel="noopener">${esc(truncate(best.title, 70))}</a></div><div class="hint">${mine.length > 1 ? "the most watched: " : ""}${esc(best.note || "")}</div>` : `<div class="hint">Nothing went out.</div>`}</div></div>`;
  }).join("");

  // Shorts scripts on disk with no date: what could fill an empty day.
  const und = Array.isArray(w.undated) ? w.undated : [], ubox = $("#week-undated");
  const sure = und.filter((u) => !u.maybe_out), ready = sure.filter((u) => u.stage !== "written");
  ubox.hidden = !und.length;
  if (und.length) {
    const STAGE = { recorded: ["Recorded", "pass"], locked: ["Script locked", "ontrack"], written: ["Written", "check"] };
    const shown = state.weekUndAll ? und : und.slice(0, 4);
    ubox.innerHTML = `<div class="hsub">Shorts on disk with no date <span class="hint">${sure.length} not out yet, ${ready.length} of them recorded or locked</span></div>
      <div class="und">${shown.map((u) => `<div class="und-row"><span class="pill ${STAGE[u.stage][1]}">${STAGE[u.stage][0]}</span> <b>${esc(u.name)}</b>${u.maybe_out ? ` <span class="hint">may already be out as “${esc(truncate(u.maybe_out, 54))}”</span>` : ""}</div>`).join("")}</div>
      ${und.length > 4 ? `<button type="button" class="btn ghost show-all" id="week-und-all">${state.weekUndAll ? "Show fewer" : `Show all ${und.length}`}</button>` : ""}`;
    const b = $("#week-und-all"); if (b) b.addEventListener("click", () => { state.weekUndAll = !state.weekUndAll; renderWeek(); });
  }
  const shortDays = new Set(items.filter((i) => i.lane === "short" && i.date > w.today).map((i) => i.date));
  const emptyAhead = w.days.filter((d) => d > w.today && !shortDays.has(d)).length;

  const read = [];
  const overdue = due.filter((i) => /overdue/.test(i.note || ""));
  if (overdue.length) read.push(`${overdue.length} decision${overdue.length === 1 ? " is" : "s are"} past due.`);
  const nextLong = due.find((i) => i.lane === "long");
  read.push(nextLong ? `The next long-form is due ${when(nextLong)}${/no launch kit/.test(nextLong.note || "") ? ", and it has no launch kit yet" : ""}.` : "No long-form is due in the next two weeks, and long-form is what the channel is judged on.");
  const noKit = due.filter((i) => i.lane !== "long" && /no launch kit/.test(i.note || "") && diff(i.date) <= 5);
  if (noKit.length) read.push(`${noKit.length} video${noKit.length === 1 ? "" : "s"} due within five days ${noKit.length === 1 ? "has" : "have"} no launch kit.`);
  if (ready.length && emptyAhead) read.push(`${shortDays.size} of the next ${w.days.filter((d) => d > w.today).length} days have a Short due; ${ready.length} recorded or locked script${ready.length === 1 ? " has" : "s have"} no date.`);
  $("#week-do").innerHTML = `<b>Read</b> ${esc(read.join(" "))}`;

  // Click-through rate comes only from a manual Studio export; say how far it runs.
  const s = w.studio, ctr = $("#week-ctr");
  if (!s) ctr.innerHTML = `<span class="pill fail">no click-through data</span> Nothing has been exported from Studio yet. Say /studio-export in Claude Code.`;
  else if (s.days_old > 10) ctr.innerHTML = `<span class="pill fail">export due</span> Click-through data stops at ${esc(fmtDay(s.through))}, ${s.days_old} days ago. Say /studio-export in Claude Code to load the newer days.`;
  else ctr.textContent = `Click-through data runs to ${fmtDay(s.through)} (loaded ${ago(s.imported_at)}). It only arrives from a Studio export.`;
  card.hidden = false;
  // On a narrow screen the grid scrolls sideways; start it at today, not a week back.
  const wrap = $(".cal-wrap", card), tday = $(".cal-day.today", card);
  if (wrap && tday && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft = Math.max(0, tday.offsetLeft - 112);
}

/** The comments worth an answer, three at a time. Done records the comment as handled so it stops coming back. */
const INBOX_KIND = { correction: ["Correction", "fail"], question: ["Question", "ontrack"], request: ["Request", "pass"], objection: ["Objection", "fail"], testimony: ["Their story", "check"] };
function renderInbox() {
  const x = state.data.inbox, card = $("#inbox-card");
  if (!card || !x || !x.available) return;
  const items = x.items || [];
  card.hidden = !items.length;
  if (!items.length) return;
  const c = x.counts || {};
  const bits = [["correction", "corrections"], ["question", "questions"], ["request", "requests"], ["objection", "objections"]].filter(([k]) => c[k]).map(([k, n]) => `${c[k]} ${n}`);
  $("#inbox-meta").textContent = `last ${x.days} days on your own videos: ${bits.join(", ")}`;
  const LIMIT = 3, shown = state.inboxAll ? items : items.slice(0, LIMIT);
  $("#inbox-list").innerHTML = shown.map((i) => {
    const [label, cls] = INBOX_KIND[i.kind] || [i.kind, "check"];
    return `<div class="cm-row" data-id="${esc(i.id)}">
      <div class="cm-main"><div class="cm-text"><span class="pill ${cls}">${esc(label)}</span> ${esc(i.text)}</div>
        <div class="hint">${esc(i.author)}${i.superfan ? " · regular commenter" : ""}${i.likes ? ` · ${esc(fmtFull(i.likes))} likes` : ""} · ${esc(ago(i.at))} · on “${esc(truncate(i.video_title, 60))}”</div></div>
      <div class="dbtns"><a class="btn" href="${esc(ytUrl(i.video_id))}&lc=${encodeURIComponent(i.id)}" target="_blank" rel="noopener">Reply</a><button type="button" class="btn ghost" data-done>Done</button></div></div>`;
  }).join("");
  const all = $("#inbox-all"); all.hidden = items.length <= LIMIT; all.textContent = state.inboxAll ? "Show fewer" : `Show ${items.length}${x.total > items.length ? ` of ${x.total}` : ""}`;
  $$("#inbox-list button[data-done]").forEach((btn) => btn.addEventListener("click", async () => {
    btn.disabled = true;
    const r = await post("/api/inbox/handled", { id: btn.closest(".cm-row").dataset.id });
    if (!r.ok) { alert("Could not save"); btn.disabled = false; return; }
    state.data.inbox = r.data; renderInbox();
  }));
}

/** Housekeeping from the brief: small tasks that are not worth a decision slot. A plain list, no state. */
function renderQuickTasks() {
  const b = state.data.brief || {}, el = $("#quick-tasks");
  const tasks = b.available && b.has_decisions && Array.isArray(b.actions) ? b.actions : [];
  el.hidden = !tasks.length;
  if (!tasks.length) return;
  $("#decisions-card").hidden = false;
  el.innerHTML = `<div class="quick-head">Small tasks</div><ul>${tasks.map((a) => `<li><span class="quick-what">${esc(a.action)}</span> <span class="hint">${esc(a.rationale || "")}</span></li>`).join("")}</ul>`;
}

/** The decision ledger: at most three open, each with Done and Drop. Closing one is the only thing the owner has to do. */
function renderDecisions() {
  const d = state.data.decisions;
  const card = $("#decisions-card");
  const open = d && Array.isArray(d.open) ? d.open : [];
  const closed = d && Array.isArray(d.recently_closed) ? d.recently_closed : [];
  card.hidden = !open.length && !closed.length;
  if (card.hidden) return;
  const t = (d && d.tally) || {};
  $("#decisions-meta").textContent = `${open.length} open of 3 · so far ${t.done || 0} done, ${t.dropped || 0} dropped, ${t.lapsed || 0} lapsed`;
  const busy = !!(run.status && run.status.running), preparing = busy && run.status.running.job === "launch";
  // Date-only strings: format at noon local so the day never shifts with the timezone.
  const dOnly = (ymd) => new Date(`${String(ymd).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const due = (x) => x.days_to_due < 0 ? `<span class="pill fail">${-x.days_to_due}d overdue</span>` : x.days_to_due === 0 ? `<span class="pill fail">due today</span>` : `<span class="pill ${x.days_to_due <= 2 ? "watch" : "ontrack"}">due in ${x.days_to_due}d</span>`;
  $("#decisions-open").innerHTML = open.map((x) => `<li data-id="${esc(x.id)}">
      <div class="dmain">
        <div class="dmake">${esc(x.make)}</div>
        <div class="hint">${due(x)} <span class="badge">${esc(x.format)}</span> due ${esc(dOnly(x.due))} · ${x.days_open > 0 ? `open ${x.days_open} day${x.days_open === 1 ? "" : "s"}` : "new today"}</div>
        <div class="dwhy"><b>Why</b> ${esc(x.why || "")}</div>
        <div class="dwhy"><b>First step</b> ${esc(x.first_step || "")}</div>
        ${x.launch ? (x.launch.has_kit
          ? `<details class="kit" data-key="${esc(x.launch.key)}"><summary>Launch kit ready: titles, thumbnail words, description, pinned comment, posts, schedule</summary><div class="kit-body markdown"><div class="empty">Loading…</div></div></details>`
          : `<div class="kit-none">${preparing ? `<span class="hint">A launch kit is being prepared; this row fills in when it is done.</span>` : `<button type="button" class="btn ghost" data-kit="${esc(x.id)}" ${busy ? "disabled" : ""}>Prepare launch kit</button> <span class="hint">titles, description, pinned comment and posts for each platform, drafted for pasting; a few minutes</span>`}</div>`) : ""}
      </div>
      <div class="dbtns"><button type="button" class="btn" data-state="done">Done</button><button type="button" class="btn ghost" data-state="dropped">Drop</button></div>
    </li>`).join("") || `<li class="empty">Nothing open. The next brief proposes up to three.</li>`;
  $("#decisions-closed-wrap").hidden = !closed.length;
  $("#decisions-closed-sum").textContent = `${closed.length} closed recently`;
  $("#decisions-closed").innerHTML = closed.map((x) => `<li data-id="${esc(x.id)}">
      <span class="pill ${x.state === "done" ? "pass" : x.state === "lapsed" ? "fail" : "check"}">${esc(x.state)}</span>
      <span>${esc(x.make)} <span class="hint">· ${esc(dOnly(x.closed_on))}${x.by ? ` by ${esc(x.by === "auto" ? "the system" : x.by === "brief" ? "the brief" : "you")}` : ""}${x.note ? ` · ${esc(x.note)}` : ""}</span></span>
      ${x.by === "owner" || x.state === "lapsed" ? `<button type="button" class="btn ghost" data-state="open">Reopen</button>` : ""}
    </li>`).join("");
  // Launch kits: prepare one on request; an existing one loads when its row is opened, with a copy button per block.
  $$("#decisions-card button[data-kit]").forEach((btn) => btn.addEventListener("click", async () => {
    btn.disabled = true;
    const r = await post("/api/run/launch", { id: btn.dataset.kit });
    if (!r.ok) { alert(`Not started: ${(r.data && (r.data.reason || r.data.error)) || "unknown reason"}`); btn.disabled = false; return; }
    await pollStatus();
    renderDecisions();
  }));
  $$("#decisions-card details.kit").forEach((el) => el.addEventListener("toggle", async () => {
    if (!el.open || el.dataset.loaded) return;
    el.dataset.loaded = "1";
    const box = $(".kit-body", el);
    const k = await api(`/api/launch/kit?key=${encodeURIComponent(el.dataset.key)}`).catch(() => ({ available: false }));
    if (!k.available) { box.innerHTML = `<div class="empty">The kit could not be read.</div>`; return; }
    box.innerHTML = renderMd(String(k.markdown).replace(/^# .*\n/, ""));
    $$("pre", box).forEach((pre) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost copy"; b.textContent = "Copy";
      b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(pre.innerText.replace(/\nCopy$/, "")); b.textContent = "Copied"; setTimeout(() => { b.textContent = "Copy"; }, 1500); } catch { b.textContent = "Select and copy"; } });
      pre.before(b);
    });
    // The WhatsApp line opens WhatsApp with the text ready; choosing who gets it stays with the owner.
    $$("h2, h3", box).filter((h) => /whatsapp/i.test(h.textContent)).forEach((h) => {
      let n = h.nextElementSibling; while (n && n.tagName !== "PRE" && !/^H[23]$/.test(n.tagName)) n = n.nextElementSibling;
      if (!n || n.tagName !== "PRE") return;
      const a = document.createElement("a");
      a.className = "btn ghost wa"; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Open in WhatsApp";
      a.href = `https://wa.me/?text=${encodeURIComponent(n.innerText.trim())}`;
      h.after(a);
    });
  }));
  $$("#decisions-card button[data-state]").forEach((btn) => btn.addEventListener("click", async () => {
    const id = btn.closest("li").dataset.id, st = btn.dataset.state;
    let note = "";
    if (st === "dropped") { note = prompt("Why drop it? (optional; the next brief reads this)"); if (note === null) return; }
    btn.disabled = true;
    try {
      const res = await fetch("/api/decisions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, state: st, note }) });
      const body = await res.json();
      if (!res.ok) { alert(body.error || "Could not save"); btn.disabled = false; return; }
      state.data.decisions = body;
      renderDecisions();
    } catch (e) { alert(String(e.message || e)); btn.disabled = false; }
  }));
}

function renderFindings() {
  const f = state.data.findings || {};
  const box = $("#findings-body");
  if (!f.available) { box.innerHTML = `<div class="empty">Findings are not available yet.</div>`; $("#findings-meta").textContent = ""; return; }
  const all = Array.isArray(f.findings) ? f.findings : [];
  if (!all.length) { box.innerHTML = `<div class="empty">No findings stored yet. They are checked on every refresh.</div>`; return; }
  const order = { drifted: 0, live: 1, retired: 2 };
  const sorted = all.slice().sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
  const counts = ["drifted", "live", "retired"].map((k) => `${all.filter((x) => x.status === k).length} ${k}`).join(" · ");
  $("#findings-meta").textContent = counts;
  const item = (x) => {
    const hist = Array.isArray(x.history) ? x.history.slice(-12) : [];
    const spark = hist.length ? `<span class="fhist" aria-label="last ${hist.length} checks">${hist.map((h) => `<i class="${h.ok ? "ok" : "no"}" title="${esc(fmtDate(h.checked_at))}: ${esc(h.value)}"></i>`).join("")}</span>` : "";
    return `<li class="finding ${esc(x.status)}">
      <span class="pill ${x.status === "drifted" ? "fail" : x.status === "live" ? "pass" : "check"}">${esc(x.status)}</span>
      <div>
        <div class="fclaim">${esc(x.claim)}</div>
        <div class="hint">now <b>${esc(x.last_value ?? "–")}</b> · expected ${esc(x.expectation ?? "–")} · checked ${esc(x.last_checked ? ago(x.last_checked) : "never")} ${spark}</div>
      </div>
    </li>`;
  };
  const active = sorted.filter((x) => x.status !== "retired");
  const retired = sorted.filter((x) => x.status === "retired");
  box.innerHTML = `<ul class="findings">${active.map(item).join("")}</ul>` +
    (retired.length ? `<details class="reco-more"><summary>${retired.length} retired</summary><ul class="findings">${retired.map(item).join("")}</ul></details>` : "");
}

function renderRecs() {
  const r = state.data.recs || {};
  const tb = $("#recs-table tbody");
  if (!r.available) { tb.innerHTML = `<tr><td colspan="6"><div class="empty">The track record is not available yet.</div></td></tr>`; return; }
  const rows = Array.isArray(r.rows) ? r.rows.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
  const shipped = rows.filter((x) => x.shipped_video_id).length;
  $("#recs-meta").textContent = rows.length ? `${rows.length} recommendations in 60 days, ${shipped} shipped` : "what the briefs said to make in the last 60 days, and what happened";
  if (!rows.length) { tb.innerHTML = `<tr><td colspan="6"><div class="empty">No recommendations recorded in the last 60 days.</div></td></tr>`; return; }
  tb.innerHTML = rows.map((x) => `<tr>
    <td>${esc(fmtDate(x.date))}</td>
    <td><span class="badge">${esc(x.section)}</span></td>
    <td class="title">${esc(x.title)}</td>
    <td>${esc(x.format ?? "–")}</td>
    <td>${x.shipped_video_id ? `<a href="${ytUrl(x.shipped_video_id)}" target="_blank" rel="noopener">yes ↗</a>` : `<span class="hint">no</span>`}</td>
    <td>${esc(x.outcome ?? "–")}</td>
  </tr>`).join("");
}
