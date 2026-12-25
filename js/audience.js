/* Audience tab. */
"use strict";

// ---------- Audience ----------
// Long-form and Shorts are never mixed here: every number is one format's 28-day report.
async function loadAudience() {
  state.data.audience = await api("/api/audience");
  state.audFormat = state.audFormat || "long";
  $("#aud-format").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-format]"); if (!b) return;
    state.audFormat = b.dataset.format; state.audSrcAll = false; state.audSearchAll = false;
    $$("#aud-format button").forEach((x) => x.classList.toggle("active", x === b));
    renderAudience();
  });
  $("#aud-traffic-all").addEventListener("click", () => { state.audSrcAll = !state.audSrcAll; renderAudience(); });
  $("#aud-search-all").addEventListener("click", () => { state.audSearchAll = !state.audSearchAll; renderAudience(); });
  renderAudience();
}
const SRC_NAMES = { SHORTS: "Shorts feed", YT_SEARCH: "YouTube search", SUBSCRIBER: "Home feed and subscriptions", YT_CHANNEL: "Channel page", RELATED_VIDEO: "Suggested videos", EXT_URL: "Links outside YouTube", NO_LINK_OTHER: "Direct or unknown", PLAYLIST: "Playlists", NOTIFICATION: "Notifications", YT_OTHER_PAGE: "Other YouTube pages", END_SCREEN: "End screens", HASHTAGS: "Hashtags", SOUND_PAGE: "Sound page", ADVERTISING: "Advertising", PROMOTED: "Promoted", VIDEO_REMIXES: "Remixes", NO_LINK_EMBEDDED: "Embedded players", ANNOTATION: "Cards", CAMPAIGN_CARD: "Campaign card", LIVE_REDIRECT: "Live redirect", SHORTS_CONTENT_LINKS: "Links on Shorts", IMMERSIVE_LIVE: "Live feed", PLAYLIST_PAGE: "Playlist page", SUBSCRIBER_FEED: "Subscriber feed" };
const DEVICE_NAMES = { MOBILE: "Phone", DESKTOP: "Computer", TV: "TV", TABLET: "Tablet", GAME_CONSOLE: "Console" };
const pctText = (x) => (x >= 10 ? Math.round(x) : x >= 1 ? x.toFixed(1).replace(/\.0$/, "") : x > 0 ? "<1" : "0") + "%";
const minText = (m, v) => (v > 0 ? `${(m / v).toFixed(1)} min a view` : "");
/** A share's move against the 28 days before, in points. Neutral colour: a rising share is not good or bad by itself. */
const chgHtml = (now, was) => { if (was == null) return ""; const d = now - was; return Math.abs(d) < 0.5 ? `<span class="chg flat" title="was ${pctText(was)}">no change</span>` : `<span class="chg" title="was ${pctText(was)}">${d > 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1)} pts</span>`; };
/** One source's share of views across every stored 28-day window, as a small line. */
function shareSpark(series, key) {
  const v = (series || []).map((p) => Number(p.s && p.s[key]) || 0);
  if (v.length < 6) return "";
  const W = 64, H = 18, mx = Math.max(...v, 0.1), mn = Math.min(...v);
  const span = Math.max(mx - mn, mx * 0.08, 0.1);
  const pts = v.map((y, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${(H - 2 - ((y - mn) / span) * (H - 4)).toFixed(1)}`).join(" ");
  return `<svg class="mini" viewBox="0 0 ${W} ${H}" role="img" aria-label="share of views over the stored windows"><polyline points="${pts}"/></svg>`;
}
function audRow(name, num, fill, cls = "info", href = "") {
  const label = href ? `<a class="lever-name" href="${esc(href)}" target="_blank" rel="noopener">${name}</a>` : `<span class="lever-name">${name}</span>`;
  return `<div class="vrow"><div class="lever-top">${label}<span class="lever-num">${num}</span></div>${hbarHtml(Math.max(0, Math.min(100, fill)), cls)}</div>`;
}
function renderAudience() {
  const d = state.data.audience || {}; const f = state.audFormat || "long";
  const R = (d.formats && d.formats[f]) || {};
  const rows = (k) => ((R[k] && R[k].rows) || []).map((r) => ({ ...r, views: Number(r.views) || 0, minutes: Number(r.estimatedMinutesWatched) || 0 }));
  const sum = (a, k = "views") => a.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const fname = f === "long" ? "long-form" : "Shorts";
  const any = Object.values(R).find((r) => r);
  $("#aud-range").textContent = any ? `${fmtDay(any.start_date)} to ${fmtDay(any.end_date)}, ${fname} uploads only, fetched ${ago(any.fetched_at)}` : "No report snapshots yet. Run a refresh.";
  const empty = `<div class="empty">No data for this format yet</div>`;
  const tile = (label, big, small, cls = "") => `<div class="tstat ${cls}"><div class="tlabel">${esc(label)}</div><div class="tbig">${big}</div><div class="tsmall">${small}</div></div>`;

  // --- sources
  const src = rows("traffic_sources").sort((a, b) => b.views - a.views);
  const total = sum(src);
  const eng = {};
  if (f === "long" && d.engaged_long) for (const r of d.engaged_long.rows || []) if (Number(r.views) > 0) eng[r.key] = (Number(r.engaged) / Number(r.views)) * 100;
  const share = (k) => { const r = src.find((x) => x.insightTrafficSourceType === k); return r && total ? (r.views / total) * 100 : 0; };
  const P = (d.prev && d.prev[f]) || {}, series = (d.trend && d.trend[f]) || [];
  const prevRows = (k) => ((P[k] && P[k].rows) || []).map((r) => ({ ...r, views: Number(r.views) || 0 }));
  const pSrc = prevRows("traffic_sources"), pTotal = sum(pSrc);
  const wasShare = (k) => { if (!pTotal) return null; const r = pSrc.find((x) => x.insightTrafficSourceType === k); return r ? (r.views / pTotal) * 100 : 0; };
  const SRC_LIMIT = 6;
  const srcShown = state.audSrcAll ? src : src.slice(0, SRC_LIMIT);
  $("#aud-src-meta").textContent = total ? `${fmtFull(total)} ${fname} views in 28 days${P.traffic_sources ? `; arrows compare with the 28 days to ${fmtDay(P.traffic_sources.end_date)}, the line is each share since ${series[0] ? fmtDay(series[0].end) : "the first window"}` : ""}${f === "long" && d.engaged_long ? `; the engaged share is measured since ${fmtDay(d.engaged_long.start_date)}` : ""}` : "";
  $("#aud-traffic").innerHTML = srcShown.length ? srcShown.map((r) => {
    const p = (r.views / total) * 100, e = eng[r.insightTrafficSourceType];
    return audRow(esc(SRC_NAMES[r.insightTrafficSourceType] || r.insightTrafficSourceType),
      `${shareSpark(series, r.insightTrafficSourceType)}${chgHtml(p, wasShare(r.insightTrafficSourceType))} <b>${pctText(p)}</b> · ${esc(fmt(r.views))} views · ${esc(minText(r.minutes, r.views))}${e != null ? ` · ${Math.round(e)}% engaged` : ""}`, p, src.indexOf(r) === 0 ? "ink" : "info");
  }).join("") : empty;
  const sAll = $("#aud-traffic-all"); sAll.hidden = src.length <= SRC_LIMIT; sAll.textContent = state.audSrcAll ? "Show fewer" : `Show all ${src.length}`;
  const doSrc = [];
  const mover = pTotal ? src.map((r) => ({ k: r.insightTrafficSourceType, now: (r.views / total) * 100, was: wasShare(r.insightTrafficSourceType) })).sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was))[0] : null;
  if (mover && Math.abs(mover.now - mover.was) >= 3) doSrc.push(`Biggest shift: ${SRC_NAMES[mover.k] || mover.k} went from ${pctText(mover.was)} to ${pctText(mover.now)} of ${fname} views against the 28 days before.`);
  if (f === "long") {
    if (eng.SUBSCRIBER != null && eng.SUBSCRIBER < 60) doSrc.push(`Only ${Math.round(eng.SUBSCRIBER)}% of Home-feed plays since ${fmtDay(d.engaged_long.start_date)} counted as engaged views, so judge a long-form on engaged views, not views.`);
    const deep = src.filter((r) => r.views / total >= 0.01 && r.insightTrafficSourceType !== "SUBSCRIBER").sort((a, b) => b.minutes / b.views - a.minutes / a.views)[0];
    const home = src.find((r) => r.insightTrafficSourceType === "SUBSCRIBER");
    if (deep && home && deep.minutes / deep.views > (home.minutes / home.views) * 1.5) doSrc.push(`${SRC_NAMES[deep.insightTrafficSourceType] || deep.insightTrafficSourceType}: only ${pctText((deep.views / total) * 100)} of views, but each lasts ${(deep.minutes / deep.views).toFixed(1)} minutes against ${(home.minutes / home.views).toFixed(1)} from the Home feed.`);
  } else if (share("YT_SEARCH") >= 15) doSrc.push(`Search is ${pctText(share("YT_SEARCH"))} of Shorts views. Read the terms below before calling it demand: a film or news name fades in days.`);
  $("#aud-src-do").innerHTML = doSrc.length ? `<b>Read</b> ${esc(doSrc.join(" "))}` : "";

  // --- who: age and gender
  const demo = rows("demographics");
  const ages = Array.from(new Set(demo.map((r) => r.ageGroup))).sort();
  const g = (a, s) => Number(demo.find((r) => r.ageGroup === a && r.gender === s)?.viewerPercentage ?? 0);
  const ageRows = ages.map((a) => ({ a, m: g(a, "male"), w: g(a, "female"), t: sum(demo.filter((r) => r.ageGroup === a), "viewerPercentage") }));
  const ageMax = Math.max(...ageRows.map((r) => r.t), 1);
  $("#aud-demo").innerHTML = ageRows.length ? ageRows.map((r) => `<div class="vrow"><div class="lever-top"><span class="lever-name">${esc(r.a.replace("age", "").replace("-", " to ").replace("65 to", "65 and over"))}</span>
    <span class="lever-num"><b>${pctText(r.t)}</b> · ${pctText(r.m)} men, ${pctText(r.w)} women</span></div>
    <div class="hbar duo"><i class="m" style="width:${(r.m / ageMax) * 100}%"></i><i class="f" style="width:${(r.w / ageMax) * 100}%"></i></div></div>`).join("") : empty;
  const men = sum(demo.filter((r) => r.gender === "male"), "viewerPercentage");
  const topGroup = demo.slice().sort((a, b) => Number(b.viewerPercentage) - Number(a.viewerPercentage))[0];

  // --- who: subscribed
  const ss = rows("subscribed_status");
  const subR = ss.find((r) => r.subscribedStatus === "SUBSCRIBED"), unR = ss.find((r) => r.subscribedStatus === "UNSUBSCRIBED");
  const ssTotal = sum(ss), unPct = ssTotal && unR ? (unR.views / ssTotal) * 100 : null;
  const pSs = prevRows("subscribed_status"), pSsTotal = sum(pSs), pUn = pSs.find((r) => r.subscribedStatus === "UNSUBSCRIBED");
  const wasUn = pSsTotal && pUn ? (pUn.views / pSsTotal) * 100 : null;
  $("#aud-subscribed").innerHTML = unPct != null ? `<div class="split"><i class="a" style="width:${unPct}%">Not subscribed ${pctText(unPct)}</i><i class="b" style="width:${100 - unPct}%"></i></div>
    <p class="hint aud-under">Subscribers are ${pctText(100 - unPct)} of views${subR && unR ? ` and watch ${Math.round(Number(subR.averageViewPercentage))}% of a video; everyone else watches ${Math.round(Number(unR.averageViewPercentage))}%` : ""}.${wasUn != null ? ` In the 28 days before, subscribers were ${pctText(100 - wasUn)} of views.` : ""}</p>` : empty;

  // --- who: screen
  const dev = rows("device_type").sort((a, b) => b.views - a.views), devTotal = sum(dev);
  const tv = dev.find((r) => r.deviceType === "TV"), tvPct = tv && devTotal ? (tv.views / devTotal) * 100 : 0;
  const pDev = prevRows("device_type"), pDevTotal = sum(pDev);
  const wasDev = (k) => { if (!pDevTotal) return null; const r = pDev.find((x) => x.deviceType === k); return r ? (r.views / pDevTotal) * 100 : 0; };
  $("#aud-device").innerHTML = dev.length ? dev.map((r) => audRow(esc(DEVICE_NAMES[r.deviceType] || r.deviceType), `${chgHtml((r.views / devTotal) * 100, wasDev(r.deviceType))} <b>${pctText((r.views / devTotal) * 100)}</b>`, (r.views / devTotal) * 100, r.deviceType === "TV" ? "ink" : "info")).join("") : empty;

  // --- who: country
  const geo = rows("geography").sort((a, b) => b.views - a.views), geoTotal = sum(geo);
  const india = geo.find((r) => r.country === "IN"), abroad = geo.filter((r) => r.country !== "IN");
  const abroadPct = geoTotal ? (sum(abroad) / geoTotal) * 100 : 0;
  const GEO_LIMIT = 5;
  $("#aud-geo").innerHTML = geo.length ? geo.slice(0, GEO_LIMIT).map((r) => audRow(esc(regionName(r.country)), `<b>${pctText((r.views / geoTotal) * 100)}</b> · ${esc(minText(r.minutes, r.views))}`, (r.views / geoTotal) * 100, r.country === "IN" ? "ink" : "info")).join("")
    + (geo.length > GEO_LIMIT ? `<p class="hint aud-under">${geo.length - GEO_LIMIT} more countries make up ${pctText((sum(geo.slice(GEO_LIMIT)) / geoTotal) * 100)}.</p>` : "") : empty;
  const doWho = [];
  if (unPct != null && unPct >= 90) doWho.push(`Almost every view is from someone who has not subscribed, so the opening cannot assume they know the channel.`);
  if (f === "long" && tvPct >= 20) doWho.push(`${pctText(tvPct)} of long-form views are on a TV: keep on-screen text large.`);
  if (india && abroad.length && abroadPct >= 20) {
    const mi = india.minutes / india.views, ma = sum(abroad, "minutes") / sum(abroad);
    doWho.push(`${pctText(abroadPct)} of views are outside India${ma > mi * 1.15 ? ` and those viewers stay longer, ${ma.toFixed(1)} minutes a view against ${mi.toFixed(1)} in India` : ""}.`);
  }
  $("#aud-who-do").innerHTML = doWho.length ? `<b>Read</b> ${esc(doWho.join(" "))}` : "";

  // --- tiles
  const top = src[0];
  $("#aud-tiles").innerHTML = [
    top ? tile("Biggest source", pctText((top.views / total) * 100), `${esc(SRC_NAMES[top.insightTrafficSourceType] || top.insightTrafficSourceType)}${wasShare(top.insightTrafficSourceType) != null ? `; ${pctText(wasShare(top.insightTrafficSourceType))} in the 28 days before` : ""}`) : "",
    unPct != null ? tile("Not subscribed", pctText(unPct), `of ${esc(fname)} views${wasUn != null ? `; ${pctText(wasUn)} in the 28 days before` : ""}`) : "",
    topGroup ? tile("Largest group", pctText(Number(topGroup.viewerPercentage)), `${topGroup.gender === "male" ? "men" : topGroup.gender === "female" ? "women" : "viewers"} aged ${esc(String(topGroup.ageGroup).replace("age", "").replace("-", " to "))}; men are ${pctText(men)} in all`) : "",
    geoTotal ? tile("Outside India", pctText(abroadPct), abroad[0] ? `${esc(regionName(abroad[0].country))} leads with ${pctText((abroad[0].views / geoTotal) * 100)}` : "") : "",
  ].join("") || empty;

  // --- search terms
  const terms = rows("search_terms").sort((a, b) => b.views - a.views);
  const TERM_LIMIT = 8, termMax = Math.max(...terms.map((r) => r.views), 1);
  const termsShown = state.audSearchAll ? terms : terms.slice(0, TERM_LIMIT);
  $("#aud-search-meta").textContent = total ? `YouTube search is ${pctText(share("YT_SEARCH"))} of ${fname} views; the top ${terms.length} terms are shown` : "";
  $("#aud-search").innerHTML = termsShown.length ? termsShown.map((r) => audRow(esc(r.insightTrafficSourceDetail), `<b>${esc(fmtFull(r.views))}</b> views`, (r.views / termMax) * 100, "info",
    `https://www.youtube.com/results?search_query=${encodeURIComponent(r.insightTrafficSourceDetail)}`)).join("") : empty;
  const tAll = $("#aud-search-all"); tAll.hidden = terms.length <= TERM_LIMIT; tAll.textContent = state.audSearchAll ? "Show fewer" : `Show all ${terms.length}`;

  // --- outside and suggested (folded)
  const ext = rows("external_referrers").sort((a, b) => b.views - a.views).slice(0, 6), extMax = Math.max(...ext.map((r) => r.views), 1);
  $("#aud-external").innerHTML = ext.length ? ext.map((r) => audRow(esc(r.insightTrafficSourceDetail), `<b>${esc(fmtFull(r.views))}</b> views · ${esc(minText(r.minutes, r.views))}`, (r.views / extMax) * 100)).join("") : empty;
  const sug = rows("suggested_from").sort((a, b) => b.views - a.views).slice(0, 6), sugMax = Math.max(...sug.map((r) => r.views), 1);
  $("#aud-suggested").innerHTML = sug.length ? sug.map((r) => audRow(
    `${esc(truncate(r.title || "A video outside the watchlist", 48))}${r.title && !Number(r.is_own) ? ` <span class="hint">${esc(r.channel_title || "another channel")}</span>` : ""}`,
    `<b>${esc(fmtFull(r.views))}</b> views`, (r.views / sugMax) * 100, Number(r.is_own) ? "ink" : "info", r.video_id ? ytUrl(r.video_id) : "")).join("") : empty;
  $("#aud-more-meta").textContent = total ? `links outside YouTube are ${pctText(share("EXT_URL"))} of ${fname} views, suggested videos ${pctText(share("RELATED_VIDEO"))}` : "";
}
const regionNames = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; } })();
const regionName = (code) => { try { return (regionNames && code && regionNames.of(code)) || code; } catch { return code; } };
