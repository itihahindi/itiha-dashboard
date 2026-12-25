/* The run bar: refresh, write the brief, cancel, stop, and what failed. */
"use strict";

// ---------- run bar: refresh, brief, stop ----------
async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), cache: "no-store" });
  let data = null;
  try { data = await r.json(); } catch { /* empty */ }
  return { ok: r.ok, status: r.status, data };
}
const dur = (s) => { s = Math.max(0, Math.round(s || 0)); if (s < 60) return `${s} s`; const m = Math.floor(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const hhmm = (iso) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };

const run = { status: null, timer: null, wasRunning: null, stopped: false, logOpen: false };

async function pollStatus() {
  if (run.stopped) return;
  clearTimeout(run.timer);
  let st = null;
  try { st = await api("/api/status"); } catch { st = null; }
  run.status = st;
  if (STATIC) {
    $("#run-dot").className = "run-dot good";
    $("#run-text").textContent = `Read-only copy · data as of ${fmtDateTime((st && st.last_refresh_ok_at) || STATIC.at)} · copied ${ago(STATIC.at)}`;
    renderBriefStatus();
    return;
  }
  renderRunBar();
  renderBriefStatus();
  const busy = !!(st && st.running);
  // A job that just ended changes what every tab shows: drop the cached tabs and reload the one on screen.
  if (run.wasRunning && !busy) onJobFinished(run.wasRunning);
  run.wasRunning = busy ? st.running.job : null;
  run.timer = setTimeout(pollStatus, busy ? 5000 : 60000);
}

function onJobFinished(job) {
  const current = ($(".tab.active") || {}).dataset?.tab || "brief";
  if (job === "launch") { api("/api/decisions").then((d) => { state.data.decisions = d; renderDecisions(); }).catch(() => {}); return; }
  if (job === "refresh") { Object.keys(state.loaded).forEach((k) => { if (k !== "search") state.loaded[k] = false; }); if (current !== "goal") loadGoalStrip(); }
  else state.loaded.brief = false;
  if (!state.loaded[current]) activate(current);
}

function renderRunBar() {
  const st = run.status;
  const text = $("#run-text"), dot = $("#run-dot");
  const bRefresh = $("#run-refresh"), bBrief = $("#run-brief"), bCancel = $("#run-cancel"), auto = $("#run-auto");
  const prog = $("#run-progress"), fill = $("#run-progress-fill");
  if (!st) {
    dot.className = "run-dot bad";
    text.textContent = "Server not reachable. Start it with the Itiha Intel icon or npm start.";
    [bRefresh, bBrief, bCancel, auto, $("#run-stop")].forEach((b) => { b.disabled = true; });
    prog.hidden = true;
    return;
  }
  [bRefresh, bBrief, auto, $("#run-stop")].forEach((b) => { b.disabled = false; });
  auto.checked = !!(st.settings && st.settings.autoBrief);
  const r = st.running;
  const other = st.other_lock;
  if (r) {
    dot.className = "run-dot busy";
    if (r.job === "refresh") {
      const p = r.progress || {};
      const idx = p.index || 0, total = p.total || (st.steps || []).length || 10;
      text.textContent = idx ? `Refreshing… step ${idx} of ${total}: ${p.step}, ${dur(r.elapsed_s)}` : `Refreshing… starting, ${dur(r.elapsed_s)}`;
      prog.hidden = false;
      fill.style.width = `${Math.max(3, Math.min(100, (Math.max(idx - 1, 0) + 0.5) / total * 100))}%`;
    } else {
      text.textContent = r.job === "launch" ? `Preparing a launch kit… ${dur(r.elapsed_s)} (Claude Code is drafting it)` : `Writing brief… ${dur(r.elapsed_s)} (Claude Code is reading the pack)`;
      prog.hidden = false;
      fill.style.width = "100%";
      fill.classList.add("indeterminate");
    }
    if (r.job === "refresh") fill.classList.remove("indeterminate");
    bRefresh.disabled = true; bBrief.disabled = true;
    bRefresh.textContent = r.job === "refresh" ? "Refreshing…" : "Refresh now";
    bBrief.textContent = r.job === "brief" ? "Writing brief…" : "Write brief now";
    bCancel.hidden = false;
  } else {
    prog.hidden = true;
    bCancel.hidden = true;
    bRefresh.textContent = "Refresh now";
    if (other) {
      dot.className = "run-dot busy";
      text.textContent = `Another process (pid ${other.pid}) is running ${other.job}, started ${ago(other.started_at)}.`;
      bRefresh.disabled = true; bBrief.disabled = true;
    } else {
      const at = st.last_refresh_ok_at;
      const h = at ? (Date.now() - Date.parse(at)) / 36e5 : null;
      const lr = st.last_refresh;
      const failed = lr && lr.ok === false && (!at || Date.parse(lr.started_at) > Date.parse(at));
      const warns = !failed && lr && lr.ok && Array.isArray(lr.warnings) ? lr.warnings : [];
      dot.className = `run-dot ${failed ? "bad" : warns.length || h === null || h > (st.auto?.stale_hours || 6) ? "warn" : "good"}`;
      text.textContent = [
        at ? `Data refreshed ${ago(at)}` : "Data never refreshed",
        failed ? `last refresh ${lr.cancelled ? "cancelled" : "failed"} ${ago(lr.finished_at || lr.started_at)}, see Log` : null,
        warns.length ? `${warns.length} source${warns.length > 1 ? "s" : ""} or step${warns.length > 1 ? "s" : ""} failed: ${warns.map((w) => w.split(/ failed: | returned nothing: |: /)[0]).join(", ")}` : null,
        st.last_brief && st.last_brief.ok === false && !st.brief_today?.exists ? `brief ${st.last_brief.cancelled ? "cancelled" : "failed"}${st.last_brief.reason ? ` (${st.last_brief.reason})` : ""}, see Log` : null,
      ].filter(Boolean).join(" · ");
      text.title = at ? `Last successful refresh ${fmtDateTime(at)}${st.auto?.enabled ? `. Auto mode: ${st.auto.last_decision || ""}` : ""}${warns.length ? `\n${warns.join("\n")}` : ""}` : "";
    }
    bBrief.textContent = st.brief_today && st.brief_today.exists ? `Brief written ${hhmm(st.brief_today.written_at)}` : "Write brief now";
    bBrief.title = st.brief_today && st.brief_today.exists ? "Today's brief exists. Click to write it again from the newest data." : "Run /brief in Claude Code headless and render today's brief";
  }
  const logEl = $("#run-log");
  if (run.logOpen) {
    const lines = st.tail || [];
    const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 30;
    logEl.textContent = lines.length ? lines.join("\n") : "No job has run since the server started.";
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  }
}

async function startJob(job) {
  if (job === "brief" && run.status?.brief_today?.exists && !confirm("Today's brief already exists. Write it again from the newest data?")) return;
  const r = await post(`/api/run/${job}`);
  if (!r.ok && r.data && r.data.reason) alert(`Not started: ${r.data.reason}`);
  pollStatus();
}

$("#run-refresh").addEventListener("click", () => startJob("refresh"));
$("#run-brief").addEventListener("click", () => startJob("brief"));
$("#run-cancel").addEventListener("click", async () => {
  const job = run.status?.running?.job || "job";
  if (!confirm(`Cancel the running ${job}?`)) return;
  await post("/api/run/cancel");
  setTimeout(pollStatus, 800);
});
$("#run-auto").addEventListener("change", async (e) => {
  const r = await post("/api/settings", { autoBrief: e.target.checked });
  if (!r.ok) e.target.checked = !e.target.checked;
});
$("#run-log-toggle").addEventListener("click", (e) => {
  run.logOpen = !run.logOpen;
  e.currentTarget.setAttribute("aria-expanded", String(run.logOpen));
  $("#run-log").hidden = !run.logOpen;
  renderRunBar();
  if (run.logOpen) $("#run-log").scrollTop = $("#run-log").scrollHeight;
});
$("#run-stop").addEventListener("click", async () => {
  const busy = run.status?.running;
  const msg = busy
    ? `A ${busy.job} is running (${dur(busy.elapsed_s)}). Stop it and shut down the server?`
    : "Stop the Itiha Intel server? Start it again from the Itiha Intel icon.";
  if (!confirm(msg)) return;
  const r = await post("/api/shutdown", { force: !!busy });
  if (!r.ok) { alert((r.data && r.data.error) || "The server refused to stop."); return; }
  run.stopped = true;
  clearTimeout(run.timer);
  document.body.innerHTML = `<main><div class="card stopped"><h2>Server stopped</h2><p>You can close this tab. To start again, double-click <b>Itiha Intel</b> in the project folder, or run <code>npm start</code>.</p></div></main>`;
});
