/* Goal tab. */
"use strict";

// ---------- Goal ----------
// A plan, not a verdict: the required path, the levers that add up to it, and whether this month is on it.
// Nothing is computed here beyond formatting; src/intel/goal.ts owns every number.
const STATUS_CLS = { ahead: "ahead", "on track": "ontrack", behind: "behind", watch: "watch" };
// Plain YYYY-MM-DD dates are UTC midnight to Date(); pin them to midday so a browser west of UTC shows the right day.
const fmtDay = (iso) => (iso ? fmtDate(String(iso).slice(0, 10) + "T12:00:00") : "–");
const perDay = (x) => (x === null || x === undefined ? "–" : `${fmtFull(Math.round(Number(x)))}/day`);
async function loadGoal() {
  state.data.goal = await api("/api/goal");
  if (!state.goalPlan) state.goalPlan = state.data.goal.default_plan;
  renderGoal();
  renderGoalStrip(state.data.goal);
}
async function loadGoalStrip() {
  try { const g = await api("/api/goal"); state.data.goal = g; renderGoalStrip(g); } catch { /* the strip is optional */ }
}
function renderGoalStrip(g) {
  const el = $("#goal-strip");
  if (!el || !g || !g.current) return;
  const m = g.this_month;
  const need = m ? m.required_per_day : g.required_today?.per_day;
  const ok = m ? m.actual_per_day_7d >= m.required_per_day : false;
  el.innerHTML = `<b>${esc(fmtFull(g.current.subs))}</b> / ${esc(fmtFull(g.config.target))}`
    + ` <span class="sep">·</span> need ${esc(perDay(need))} this month, ${esc(perDay(g.straight_line_per_day))} avg`
    + ` <span class="sep">·</span> <span class="${ok ? "ok" : "short"}">7-day ${esc(perDay(g.pace.per_day_7d))}</span>`;
  el.title = `Progress to ${fmtFull(g.config.target)} by ${g.config.deadline}. The ramp asks ${need}/day this month; a straight line would need ${g.straight_line_per_day}/day. Actual 7-day rate ${g.pace.per_day_7d}/day (channel-wide, data through ${g.data_through || "n/a"}). Opens the Goal tab.`;
  el.hidden = false;
  renderTodayStatus();
  renderHealth();
}

/** What each lever counts, in plain words. The numbers are net subscribers this month from that source. */
function leverHelp(g) {
  const th = g.thresholds || {};
  return {
    breakouts: `Subscribers from any one video that brings in ${fmtFull(th.breakout ?? 500)} or more on its own. These are the rare big jumps, usually a video timed to a film or a date.`,
    long: "Subscribers from long-form videos published this month.",
    shorts: "Subscribers from Shorts published this month.",
    community: "Subscribers who joined from a community post or the channel page, not from watching a video.",
    tail: "Subscribers from your older videos, those published more than 90 days ago, that are still being found and watched. The back catalogue working on its own.",
    hits: `Videos that land in your top tenth, ${fmtFull(th.hit ?? 65)} or more subscribers each, but are not breakouts.`,
  };
}
const hbarHtml = (fill, cls, mark, markLabel) => `<div class="hbar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, fill)).toFixed(1)}%"></i>${mark != null ? `<u style="left:${Math.max(0, Math.min(100, mark)).toFixed(1)}%" title="${esc(markLabel || "")}"></u>` : ""}</div>`;
/** One bar per lever, shared by Today and Goal. `detail` adds what the target is made of and the channel's best. */
function leverBlocks(g, detail) {
  const help = leverHelp(g);
  const pct = (a, b) => (b ? (a / b) * 100 : 0);
  return (g.levers || []).filter((l) => l.target_subs > 0 || l.actual_subs > 0).map((l) => {
    const paced = l.basis === "28-day pace";
    const got = paced ? l.pace_subs : l.actual_subs;
    return `<div class="lever">
      <div class="lever-top"><span class="lever-name">${esc(l.label)}</span><span class="pill ${STATUS_CLS[l.status] || "watch"}">${esc(l.status)}</span><span class="lever-num"><b>${esc(fmtFull(got))}</b> of ${esc(fmtFull(l.target_subs))}</span></div>
      ${hbarHtml(pct(got, l.target_subs), l.status === "behind" ? "bad" : l.status === "ahead" ? "good" : "info", l.target_subs && !paced ? pct(l.expected_by_now ?? 0, l.target_subs) : null, "where it should be by today")}
      <div class="lever-help">${esc(help[l.lever] || "")}${l.status === "behind" && l.closes_gap ? ` <b>To close it:</b> ${esc(l.closes_gap)}` : ""}</div>
      ${detail ? `<div class="lever-facts"><span><b>Target</b> ${esc(l.target_production)}</span><span><b>So far</b> ${esc(paced ? l.pace_production : l.actual_production)}</span><span><b>Best shown</b> ${esc(l.demonstrated_best)}</span></div>` : ""}
    </div>`;
  }).join("");
}

function renderGoal() {
  const g = state.data.goal;
  if (!g) return;
  const t = theme();
  const c = g.current, rq = g.required_today, m = g.this_month;
  $("#goal-current").textContent = fmtFull(c.subs);
  $("#goal-target").textContent = `/ ${fmtFull(g.config.target)}`;
  $("#goal-current-sub").textContent = `${fmtFull(c.gained_since_start)} gained since ${fmtDay(g.config.start_date)} · ${fmtFull(g.config.target - c.subs)} to go by ${fmtDay(g.config.deadline)}`;
  const gap = rq ? rq.gap : 0;
  const need = m ? m.required_per_day : rq?.per_day;
  const paceOk = need != null && g.pace.per_day_7d >= need;
  // The verdict: position against the path, then whether the current rate is enough.
  const v = $("#goal-verdict");
  v.className = `hbanner ${gap > 0 && !paceOk ? "bad" : gap > 0 || !paceOk ? "warn" : "good"}`;
  v.innerHTML = `<b>${gap > 0 ? `${esc(fmtFull(gap))} behind the path` : gap < 0 ? `${esc(fmtFull(-gap))} ahead of the path` : "On the path"}</b>
    <span>${paceOk ? `gaining ${esc(g.pace.per_day_7d.toFixed(1))} a day over the last 7 days, above the ${esc(Number(need).toFixed(1))} this month needs` : `gaining ${esc(g.pace.per_day_7d.toFixed(1))} a day over the last 7 days, below the ${esc(Number(need ?? 0).toFixed(1))} this month needs`}${m && m.shortfall > 0 ? `; still on course to end the month ${esc(fmtFull(m.shortfall))} short` : ""}</span>`;
  v.hidden = false;
  const pct = Math.max(0, Math.min(100, (c.subs / g.config.target) * 100));
  const reqPct = rq ? Math.max(0, Math.min(100, (rq.subs / g.config.target) * 100)) : pct;
  $("#goal-bar-fill").style.width = `${pct}%`;
  $("#goal-bar-mark").style.left = `${reqPct}%`;
  const bar = $("#goal-bar");
  bar.setAttribute("aria-valuenow", String(Math.round(pct)));
  bar.setAttribute("aria-valuetext", `${fmtFull(c.subs)} of ${fmtFull(g.config.target)} subscribers`);
  const tile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;
  $("#goal-hero-nums").innerHTML = [
    tile("Rate now", `${esc(g.pace.per_day_7d.toFixed(1))} <span class="of">a day, last 7 days</span>`, `${esc(g.pace.per_day_28d.toFixed(1))} a day over 28 days`, paceOk ? "good" : "bad"),
    tile("Rate this month needs", `${esc(Number(need ?? 0).toFixed(1))} <span class="of">a day</span>`, `the path asks more every month, growing ${esc(Number(g.ramp.monthly_growth_pct).toFixed(1))}% a month`),
    tile("Rate needed by the end", `${esc(fmtFull(Math.round(g.ramp.end_per_day)))} <span class="of">a day</span>`, `by ${esc(fmtDay(g.config.deadline))}; a straight line would need ${esc(String(g.straight_line_per_day))} a day from today`),
    tile("Time left", `${esc(fmtFull(c.days_left))} <span class="of">days</span>`, `${esc(String(c.days_elapsed))} days in`),
  ].join("");
  $("#goal-ramp-note").textContent = unmd(g.ramp.explanation);

  // Chart: actual history, the ramp, the straight line, milestone dots.
  const range = state.goalRange || "near";
  const endIso = range === "year" ? g.config.deadline : (() => { const d = new Date(g.today + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 90); return d.toISOString().slice(0, 10); })();
  const inRange = (d) => d <= endIso;
  const actual = (g.series.actual || []).map((p) => [p.date, p.subs]);
  const req = (g.series.required || []).filter((p) => inRange(p.date)).map((p) => [p.date, p.subs]);
  const straight = (g.series.straight || []).filter((p) => inRange(p.date)).map((p) => [p.date, p.subs]);
  const miles = (g.milestones || []).filter((x) => inRange(x.end)).map((x) => ({ value: [x.end, x.required_subs], m: x }));
  if (!req.length) chart("goal-chart", null, { empty: true });
  else chart("goal-chart", {
    ...baseOption(t),
    legend: { ...baseOption(t).legend, top: 0, data: ["Actual", "The path", "Straight line", "Month-end milestone"] },
    tooltip: { ...baseOption(t).tooltip, trigger: "axis", formatter: (ps) => {
      const d = ps[0] && (Array.isArray(ps[0].value) ? ps[0].value[0] : ps[0].axisValue);
      const rows = ps.filter((p) => p.seriesName !== "Month-end milestone").map((p) => `${p.marker}${esc(p.seriesName)} ${fmtFull(p.value[1])}`);
      const ms = ps.find((p) => p.seriesName === "Month-end milestone");
      return `<b>${esc(fmtDay(typeof d === "number" ? new Date(d).toISOString() : d))}</b><br>${rows.join("<br>")}${ms ? `<br>${esc(ms.data.m.label)} milestone: ${fmtFull(ms.data.m.required_subs)} (${fmtFull(ms.data.m.required_per_day)}/day that month)` : ""}`;
    } },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: { type: "time", ...axisStyle(t), splitLine: { show: false }, axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true, formatter: (x) => fmtDay(new Date(x).toISOString()) } },
    yAxis: valueAxis(t, { scale: true }),
    series: [
      { name: "The path", type: "line", data: req, showSymbol: false, lineStyle: { width: 2, color: t.s1 }, itemStyle: { color: t.s1 }, areaStyle: { color: t.s1, opacity: 0.06 } },
      { name: "Straight line", type: "line", data: straight, showSymbol: false, lineStyle: { width: 1.5, type: "dashed", color: t.muted }, itemStyle: { color: t.muted } },
      { name: "Actual", type: "line", data: actual, showSymbol: actual.length < 40, symbolSize: 5, step: "end", lineStyle: { width: 3, color: t.accent }, itemStyle: { color: t.accent }, z: 5 },
      { name: "Month-end milestone", type: "scatter", data: miles, symbolSize: 8, itemStyle: { color: t.surface, borderColor: t.s1, borderWidth: 2 }, z: 4 },
    ],
  });

  // This month: where it is heading, and the ways to close what is missing.
  if (!m) { $("#goal-month-body").innerHTML = `<div class="empty">The goal period has ended or has not started.</div>`; }
  else {
    const ms = m.milestone;
    $("#goal-month-title").textContent = `This month: ${ms.label}`;
    $("#goal-month-meta").textContent = `day ${m.days_into} of ${ms.days} · subscriber data through ${fmtDay(g.data_through)}`;
    const ok = m.shortfall <= 0;
    // Month bar on the scale of the milestone: where the count is, where the current rate lands, where it must land.
    const lo = Math.min(c.subs, m.projected_end_subs, ms.required_subs) - Math.max(200, ms.required_net * 0.5);
    const pos = (x) => ((x - lo) / (Math.max(ms.required_subs, m.projected_end_subs) * 1.0 - lo)) * 100;
    // closes_with is "<where it lands>. That is A, or B, or C." Split the options out when it has that shape.
    const txt = String(m.closes_with || ""), at = txt.indexOf("That is ");
    const opts = !ok && at >= 0 ? txt.slice(at + 8).replace(/\.$/, "").split(/,\s+or\s+/).map((s) => s.trim()).filter(Boolean) : [];
    $("#goal-month-body").innerHTML = `
      <div class="hrow"><div class="hrow-top"><span class="lever-name">Heading for ${esc(fmtFull(m.projected_end_subs))} by ${esc(fmtDay(ms.end))}</span><span class="lever-num">${ok ? "milestone" : `<b>${esc(fmtFull(m.shortfall))}</b> short of`} ${esc(fmtFull(ms.required_subs))}</span></div>
        <div class="hbar month"><i class="ink" style="width:${Math.max(0, Math.min(100, pos(c.subs))).toFixed(1)}%"></i><i class="proj ${ok ? "good" : "bad"}" style="left:${Math.max(0, Math.min(100, pos(c.subs))).toFixed(1)}%;width:${Math.max(0, Math.min(100, pos(m.projected_end_subs)) - Math.max(0, Math.min(100, pos(c.subs)))).toFixed(1)}%"></i><u style="left:${Math.max(0, Math.min(100, pos(ms.required_subs))).toFixed(1)}%" title="the month-end milestone"></u></div>
        <div class="goal-bar-key hint"><span><i class="fill ink"></i>today, ${esc(fmtFull(c.subs))}</span><span><i class="fill ${ok ? "good" : "bad"}"></i>the next ${esc(String(m.days_remaining))} days at ${esc(Number(m.projection_rate).toFixed(1))} a day</span><span><i class="tick"></i>milestone, ${esc(fmtFull(ms.required_subs))}</span></div></div>
      ${opts.length > 1 ? `<div class="hsub">Any one of these closes the ${esc(fmtFull(m.shortfall))}</div><div class="goal-opts">${opts.map((o) => `<div class="goal-opt">${esc(o.charAt(0).toUpperCase() + o.slice(1))}</div>`).join("")}</div>`
        : `<p class="goal-closes"><span class="lbl">${ok ? "Keep it" : "Closes the gap"}</span>${esc(txt)}</p>`}`;
  }

  // Levers, as bars.
  const levers = g.levers || [];
  $("#goal-levers-meta").textContent = levers[0]?.basis === "28-day pace" ? "fewer than 7 days of this month's data yet, so these are the last 28 days scaled to the month" : "month to date";
  const hits = levers.find((l) => l.lever === "hits");
  $("#goal-levers").innerHTML = (leverBlocks(g, true) || `<div class="empty">No lever data yet</div>`)
    + (hits ? `<div class="lever watchline"><div class="lever-top"><span class="lever-name">${esc(hits.label)}</span><span class="pill watch">early sign</span></div><div class="lever-help">${esc(leverHelp(g).hits)} ${esc(hits.basis === "28-day pace" ? hits.pace_production : hits.actual_production)}. ${esc(hits.closes_gap)}</div></div>` : "");

  renderGoalPlan();

  // Evidence.
  const demo = g.demonstrated || {};
  const dfmt = (k, d) => (/pct/.test(k) ? `${Number(d.value).toFixed(1)}%` : /per_1k/.test(k) ? `${Number(d.value).toFixed(1)}/1k` : /per_day|per_month/.test(k) ? Number(d.value).toFixed(2) : fmtFull(Math.round(d.value)));
  $("#goal-demo tbody").innerHTML = Object.entries(demo).map(([k, d]) => `<tr><td>${esc(d.label)}</td><td class="num">${esc(dfmt(k, d))}</td><td class="hint">${esc(d.basis)}</td></tr>`).join("");
  $("#goal-breakouts").innerHTML = (g.breakouts || []).map((b) => `<li><a href="${ytUrl(b.video_id)}" target="_blank" rel="noopener">${esc(b.title)}</a> <span class="hint">${esc(b.is_short ? "Short" : "long-form")} · ${esc(fmtDay(b.published_at))} · ${esc(fmtFull(b.views))} views · <b>${esc(fmtFull(b.net_subs))}</b> net subs${b.newsjack ? ` · ${esc(b.newsjack)}` : ""}</span></li>`).join("") || `<li class="hint">None yet.</li>`;
  $("#goal-notes").innerHTML = (g.notes || []).map((n) => `<li>${esc(n)}</li>`).join("");
}

function renderGoalPlan() {
  const g = state.data.goal;
  if (!g) return;
  const plans = g.plans || [];
  const key = plans.some((p) => p.key === state.goalPlan) ? state.goalPlan : g.default_plan;
  const seg = $("#goal-plans");
  seg.innerHTML = plans.map((p) => `<button type="button" data-plan="${esc(p.key)}" class="${p.key === key ? "active" : ""}" aria-pressed="${p.key === key}">${esc(p.label)}${p.key === g.default_plan ? " (tracked)" : ""}</button>`).join("");
  const p = plans.find((x) => x.key === key);
  if (!p) return;
  $("#goal-plan-desc").textContent = p.description;
  const tot = p.totals || {};
  const parts = [["Breakouts", tot.breakouts, "--s1"], ["Long-form", tot.long, "--s2"], ["Community", tot.community, "--s3"], ["Shorts", tot.shorts, "--s4"], ["Tail", tot.tail, "--s7"]];
  const sum = Math.max(1, tot.total || 0);
  $("#goal-mix").innerHTML = `<div class="hsub first">Where the ${esc(fmtFull(tot.total || 0))} subscribers come from on this plan</div><div class="goal-mix-bar" role="img" aria-label="${esc(parts.map(([l, v]) => `${l} ${Math.round((v / sum) * 100)}%`).join(", "))}">${parts.map(([l, v, c]) => v > 0 ? `<span style="width:${(v / sum) * 100}%;background:var(${c})" title="${esc(l)}: ${esc(fmtFull(v))} subscribers"></span>` : "").join("")}</div>
    <div class="goal-mix-legend">${parts.map(([l, v, c]) => `<span><i style="background:var(${c})"></i>${esc(l)} <b>${esc(fmtFull(v))}</b> <span class="hint">${Math.round((v / sum) * 100)}%</span></span>`).join("")}</div>`;
  // What the plan needs against what the channel has shown, hardest ask first. The bar is "shown" as a share of "needed".
  const u = (r, x) => (r.unit === "per 1k" ? `${Number(x).toFixed(1)}/1k` : r.unit === "per day" ? `${Number(x).toFixed(1)}/day` : r.unit === "per month" ? `${Number(x).toFixed(1)}/month` : fmtFull(x));
  const reqs = [...(p.requirements || [])].filter((r) => r.required > 0).sort((a, b) => (b.multiple ?? 0) - (a.multiple ?? 0));
  const hard = reqs[0];
  $("#goal-hardest").innerHTML = hard && hard.multiple > 1 ? `<b>The hardest ask:</b> ${esc(hard.label.charAt(0).toLowerCase() + hard.label.slice(1))}. The plan needs ${esc(u(hard, hard.required))}; the channel has shown ${esc(u(hard, hard.demonstrated))} (${esc(hard.demonstrated_label)}). That is ${esc(String(hard.multiple))} times what it has done.` : "";
  $("#goal-reqs").innerHTML = `<div class="hsub">What it needs, against what the channel has shown</div>` + reqs.map((r) => {
    const mult = r.multiple ?? 0, cls = mult > 3 ? "bad" : mult > 1.5 ? "warn" : "good";
    return `<div class="ask">
      <div class="lever-top"><span class="lever-name">${esc(r.label)}</span><span class="lever-num">shown <b>${esc(u(r, r.demonstrated))}</b> · needs <b>${esc(u(r, r.required))}</b></span><span class="ask-mult ${cls}">${r.multiple === null ? "–" : esc(`${r.multiple}x`)}</span></div>
      ${hbarHtml(r.required ? (r.demonstrated / r.required) * 100 : 0, cls)}
      <div class="lever-help">Shown: ${esc(r.demonstrated_label)}.</div>
    </div>`;
  }).join("");
  const months = p.months || [];
  const curIdx = Math.max(0, months.findIndex((mo) => g.this_month && g.this_month.milestone.end === mo.end));
  const n1 = (x) => Number(x).toFixed(1);
  $("#goal-next").innerHTML = months.slice(curIdx, curIdx + 3).map((mo, i) => {
    const ms = (g.milestones || [])[curIdx + i] || {};
    return `<div class="goal-mo ${i === 0 ? "current" : ""}">
      <div class="goal-mo-head"><b>${esc(mo.label)}</b>${i === 0 ? ' <span class="badge own">now</span>' : ""}<span class="hint">reach ${esc(fmtFull(ms.required_subs))}</span></div>
      <div class="goal-mo-big">+${esc(fmtFull(mo.required_net))} <span class="of">subscribers, ${esc(n1(ms.required_per_day ?? mo.required_net / mo.days))} a day</span></div>
      <ul>
        <li><b>${esc(n1(mo.long_per_month))}</b> long-forms at ${esc(fmtFull(mo.long_views_each))} views each</li>
        <li><b>${esc(n1(mo.shorts_per_month))}</b> Shorts</li>
        <li><b>${esc(Number(mo.breakouts_per_month).toFixed(2))}</b> breakouts <span class="hint">(${esc(fmtFull(mo.breakouts_subs))} subscribers)</span></li>
        <li><b>${esc(n1(mo.community_per_day))}</b> a day from community posts and the channel page</li>
      </ul></div>`;
  }).join("");
  $("#goal-months tbody").innerHTML = months.map((mo, i) => {
    const ms = (g.milestones || [])[i] || {};
    const cur = g.this_month && g.this_month.milestone.end === mo.end;
    return `<tr class="${cur ? "current" : ""}">
      <td>${esc(mo.label)}${cur ? ' <span class="badge own">now</span>' : ""}</td>
      <td class="num">${esc(fmtFull(ms.required_subs))}</td>
      <td class="num">${esc(fmtFull(mo.required_net))}</td>
      <td class="num">${esc(mo.long_per_month)}</td>
      <td class="num">${esc(fmtFull(mo.long_views_each))}</td>
      <td class="num">${esc(mo.long_subs_per_1k)}</td>
      <td class="num">${esc(mo.shorts_per_month)}</td>
      <td class="num">${esc(Number(mo.breakouts_per_month).toFixed(2))}</td>
      <td class="num">${esc(mo.community_per_day)}</td>
      <td class="num">${esc(mo.tail_per_day)}</td>
    </tr>`;
  }).join("");
}
$("#goal-plans")?.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-plan]");
  if (!b) return;
  state.goalPlan = b.dataset.plan;
  renderGoalPlan();
  $(`#goal-plans button[data-plan="${CSS.escape(state.goalPlan)}"]`)?.focus();
});
$("#goal-range")?.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-range]");
  if (!b) return;
  state.goalRange = b.dataset.range;
  $$("#goal-range button").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
  renderGoal();
});
