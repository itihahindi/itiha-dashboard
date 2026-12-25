/* Search tab. */
"use strict";

// ---------- Search ----------
const search = { kind: "", q: "", seq: 0, timer: null, bound: false };
const KIND_LABEL = { comments: "Comment", transcripts: "Transcript", scripts: "Script", instagram: "Instagram", news: "News", comment: "Comment", transcript: "Transcript", script: "Script", caption: "Instagram", ig_caption: "Instagram", trend: "News" };
// Everything is escaped, then the <mark> tags the search index put around matches are let back in.
const snippetHtml = (s) => esc(s).replace(/&lt;(\/?)mark&gt;/g, "<$1mark>");

async function loadSearch() {
  if (!search.bound) {
    search.bound = true;
    $("#search-form").addEventListener("submit", (e) => { e.preventDefault(); runSearch(); });
    $("#search-q").addEventListener("input", () => { clearTimeout(search.timer); search.timer = setTimeout(runSearch, 350); });
    $$("#search-kinds .chip-btn").forEach((b) => b.addEventListener("click", () => {
      search.kind = b.dataset.kind;
      $$("#search-kinds .chip-btn").forEach((x) => { const on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", String(on)); });
      runSearch();
    }));
    $("#search-examples").addEventListener("click", (e) => { const b = e.target.closest("button[data-q]"); if (!b) return; $("#search-q").value = b.dataset.q; runSearch(); });
  }
  renderSearch();
  requestAnimationFrame(() => $("#search-q").focus());
}

async function runSearch() {
  const q = $("#search-q").value.trim();
  search.q = q;
  const seq = ++search.seq;
  if (!q) { state.data.search = null; renderSearch(); return; }
  $("#search-meta").textContent = "Searching…";
  try {
    const d = await api(`/api/search?q=${encodeURIComponent(q)}&kind=${encodeURIComponent(search.kind)}`);
    if (seq !== search.seq) return; // a newer query has already been sent
    state.data.search = d;
  } catch (e) {
    if (seq !== search.seq) return;
    state.data.search = { error: e.message };
  }
  renderSearch();
}

function renderSearch() {
  const d = state.data.search;
  const meta = $("#search-meta"), list = $("#search-results");
  $("#search-empty").hidden = !!d;
  if (!d) { meta.textContent = ""; list.innerHTML = ""; return; }
  if (d.error) { meta.textContent = `Search failed: ${d.error}`; list.innerHTML = ""; return; }
  if (d.available === false) { meta.textContent = "Search is not available yet: the search index has not been built. It is built during a refresh."; list.innerHTML = ""; return; }
  const rows = Array.isArray(d.results) ? d.results : [];
  const counts = {}; rows.forEach((r) => { const k = KIND_LABEL[r.kind] || r.kind; counts[k] = (counts[k] || 0) + 1; });
  meta.textContent = rows.length ? `${rows.length >= 50 ? "The first 50" : rows.length} results for “${d.q}”: ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k.toLowerCase()}${n > 1 && !/s$|Instagram/i.test(k) ? "s" : ""}`).join(", ")}` : `No results for “${d.q}”${search.kind ? ". Try All sources." : ""}`;
  list.innerHTML = rows.map((r) => {
    const link = r.video_id ? `<a href="${ytUrl(r.video_id)}" target="_blank" rel="noopener">${esc(r.title || r.video_id)} ↗</a>` : esc(r.title || "");
    return `<li class="result k-${esc(String(r.kind))}">
      <div class="result-head"><span class="badge">${esc(KIND_LABEL[r.kind] || r.kind)}</span><span class="result-title">${link}</span></div>
      <div class="result-snippet">${snippetHtml(r.snippet)}</div>
      <div class="hint">${[r.channel ? esc(r.channel) : null, r.published_at ? esc(fmtDate(r.published_at)) : null, r.likes ? `${fmtFull(r.likes)} likes` : null].filter(Boolean).join(" · ")}</div>
    </li>`;
  }).join("");
}
