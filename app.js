(() => {
  "use strict";
  const USER = "akaszhu";
  const TZ = "Asia/Kolkata";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtTitle = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>");
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const istDay = (iso) => dayKey.format(new Date(iso));
  const fmtDate = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  const fmtTime = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
  const fmtDT = (iso) => `${fmtDate.format(new Date(iso))}, ${fmtTime.format(new Date(iso))} IST`;
  const longDay = (key) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(key + "T00:00:00Z"));
  const addDays = (key, n) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b || a + "s"}`;
  // deterministic small tilt per item so cards look hand-hung, not random on each render
  const tilt = (seed, max = 1.6) => { let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) | 0; return (((h % 1000) / 1000) * 2 - 1) * max; };
  const initials = (name) => name.replace(/[^a-z0-9]+/gi, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const ownerImg = (org) =>
    `<img src="https://github.com/${encodeURIComponent(org)}.png?size=48" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'initials',textContent:'${initials(org)}'}))">`;

  const state = { since: "2026-11-27", prs: [] };

  function fromSearch(items) {
    return items
      .map((it) => {
        const repo = it.repository_url.split("/repos/")[1];
        const org = repo.split("/")[0];
        const merged_at = (it.pull_request || {}).merged_at || null;
        return {
          repo, org, number: it.number, title: it.title, url: it.html_url,
          status: merged_at ? "merged" : it.state === "closed" ? "closed" : "open",
          draft: !!it.draft, created_at: it.created_at, merged_at, closed_at: it.closed_at,
        };
      })
      .filter((p) => p.org.toLowerCase() !== USER.toLowerCase())
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  function setSource(kind, text) { $("#source-dot").className = "dot " + kind; $("#source").textContent = text; }

  async function load() {
    let snap = null;
    try { const r = await fetch("data/prs.json", { cache: "no-store" }); if (r.ok) snap = await r.json(); } catch (_) {}
    if (snap) {
      state.since = snap.since || state.since;
      state.prs = snap.prs || [];
      setSource("snap", `Logbook copied ${fmtDT(snap.generated_at)}`);
      render();
    }
    // Live refresh from the public search API (unauthenticated, rate-limited); keep the snapshot on failure.
    try {
      const q = `author:${USER} is:pr created:>=${state.since} -user:${USER}`;
      let items = [], page = 1;
      while (page <= 10) {
        const r = await fetch(`https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=100&page=${page}&sort=created&order=desc`, { headers: { Accept: "application/vnd.github+json" } });
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        items = items.concat(d.items || []);
        if ((d.items || []).length < 100 || items.length >= d.total_count) break;
        page++;
      }
      state.prs = fromSearch(items);
      setSource("live", `Fresh off GitHub · ${fmtDT(new Date().toISOString())}`);
      render();
    } catch (e) {
      if (!snap) { setSource("", "Couldn't reach the lumber yard (GitHub). Try again in a minute."); render(); }
    }
  }

  function render() {
    $("#since").textContent = fmtDate.format(new Date(state.since + "T12:00:00+05:30"));
    renderStats(); renderHeatmap(); renderShelves(); renderLog(); renderHouses();
  }

  function renderStats() {
    const p = state.prs;
    const merged = p.filter((x) => x.status === "merged").length;
    const open = p.filter((x) => x.status === "open").length;
    const closed = p.filter((x) => x.status === "closed").length;
    const resolved = merged + closed;
    const repos = new Set(p.map((x) => x.repo)).size;
    const orgs = new Set(p.map((x) => x.org)).size;
    const tags = [
      ["Boards fixed", p.length, "PRs opened", "var(--walnut)"],
      ["Hung on the pegboard", merged, "merged", "var(--green)"],
      ["Clamped & drying", open, "open, in review", "#9a6a1f"],
      ["Offcuts", closed, "closed unmerged", "var(--rust)"],
      ["Fit rate", resolved ? Math.round((merged / resolved) * 100) + "%" : "—", resolved ? `merged of ${resolved} resolved` : "nothing resolved yet", "#7a5a1e"],
      ["Houses visited", repos, `repos in ${plural(orgs, "org")}`, "#6e4524"],
    ];
    $("#stats").innerHTML = tags.map(([k, n, s, c], i) =>
      `<div class="tag" style="--c:${c};--r:${[-1.5, 1, -0.6, 1.4, -1.1, 0.7][i]}deg"><div class="k">${esc(k)}</div><div class="n">${esc(n)}</div><div class="s">${esc(s)}</div></div>`).join("");
    $("#c-merged").textContent = merged; $("#c-open").textContent = open; $("#c-closed").textContent = closed;
  }

  function renderHeatmap() {
    const opened = {}, merged = {};
    for (const p of state.prs) {
      const d = istDay(p.created_at); opened[d] = (opened[d] || 0) + 1;
      if (p.merged_at) { const m = istDay(p.merged_at); merged[m] = (merged[m] || 0) + 1; }
    }
    const today = istDay(new Date().toISOString());
    const start = addDays(state.since, -new Date(state.since + "T00:00:00Z").getUTCDay());
    let end = addDays(start, 26 * 7 - 1);
    if (today > end) end = addDays(today, 6 - new Date(today + "T00:00:00Z").getUTCDay());
    const lvl = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
    let html = `<div class="mlab" style="grid-column:1"></div>`, lastMonth = "";
    ["", "Mon", "", "Wed", "", "Fri", ""].forEach((l, i) => (html += `<div class="dlab" style="grid-column:1;grid-row:${i + 2}">${l}</div>`));
    let i = 0;
    for (let d = start; d <= end; d = addDays(d, 1), i++) {
      const dow = i % 7, col = Math.floor(i / 7) + 2;
      if (dow === 0) {
        const m = new Date(d + "T00:00:00Z").toLocaleString("en", { month: "short", timeZone: "UTC" });
        if (m !== lastMonth) { html += `<div class="mlab" style="grid-column:${col}">${m}</div>`; lastMonth = m; }
      }
      const o = opened[d] || 0, mg = merged[d] || 0;
      let cls = "cell", tip;
      if (d < state.since) { cls += " before"; tip = `${longDay(d)} · before the bench opened`; }
      else if (d > today) { cls += " future"; tip = `${longDay(d)} · not cut yet`; }
      else { cls += " g" + lvl(o); tip = `${longDay(d)} · ${plural(o, "board")} shipped · ${mg} hung`; }
      if (mg) cls += " knot";
      if (d === today) cls += " today";
      html += `<div class="${cls}" style="grid-column:${col};grid-row:${dow + 2}" data-tip="${esc(tip)}"></div>`;
    }
    $("#heatmap").innerHTML = html;

    let cur = 0, d = opened[today] ? today : addDays(today, -1);
    while (d >= state.since && opened[d]) { cur++; d = addDays(d, -1); }
    let best = 0, run = 0;
    for (let x = state.since; x <= today; x = addDays(x, 1)) { run = opened[x] ? run + 1 : 0; best = Math.max(best, run); }
    const tracked = Math.max(1, Math.round((new Date(today) - new Date(state.since)) / 864e5) + 1);
    $("#streaks").innerHTML =
      `<span class="chip">🔨 <b>${cur}</b> ${cur === 1 ? "day" : "days"} at the bench in a row</span>` +
      `<span class="chip">Longest run <b>${best}</b></span>` +
      `<span class="chip">Days at the bench <b>${Object.keys(opened).length}</b> / ${tracked}</span>`;
  }

  const CLAMP = `<svg class="clamp" viewBox="0 0 46 34" aria-hidden="true"><path d="M4 4h30v7H11v12h23v7H4z" fill="#c8552d" stroke="#2a1a10" stroke-width="2"/><rect x="31" y="2" width="4" height="30" fill="#7d8a93" stroke="#2a1a10" stroke-width="1.5"/><rect x="36" y="13" width="9" height="8" rx="2" fill="#2a1a10"/></svg>`;
  const STRING = `<svg class="string" viewBox="0 0 70 26" aria-hidden="true"><path d="M35 2L4 25M35 2l31 23" stroke="#2a1a10" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;

  function card(p, extra = "") {
    const label = { open: "Clamped", merged: "Merged", closed: "Offcut" }[p.status];
    const dates = [`Opened ${fmtDT(p.created_at)}`];
    if (p.merged_at) dates.push(`Merged ${fmtDT(p.merged_at)}`);
    else if (p.status === "closed" && p.closed_at) dates.push(`Closed ${fmtDT(p.closed_at)}`);
    return `<a class="card" href="${esc(p.url)}" target="_blank" rel="noopener">${extra}
      <div class="top">${ownerImg(p.org)}<span>${esc(p.repo)}</span><span class="num">#${p.number}</span></div>
      <div class="t">${fmtTitle(p.title)}</div>
      <div class="bot"><span class="badge ${p.status}">${label}</span>${p.draft ? `<span class="badge draft">Draft</span>` : ""}${dates.map((d) => `<span>${d}</span>`).join("")}</div></a>`;
  }

  function renderShelves() {
    const by = (s) => state.prs.filter((p) => p.status === s);
    const merged = by("merged"), open = by("open"), closed = by("closed");
    $("#merged").innerHTML = merged.length
      ? merged.map((p) => `<div class="hang" style="--r:${tilt(p.url).toFixed(2)}deg">${STRING}${card(p)}</div>`).join("")
      : `<div class="empty">Nothing on the pegboard yet. Glue's still setting.</div>`;
    $("#open").innerHTML = open.length
      ? open.map((p) => card(p, CLAMP)).join("")
      : `<div class="empty">Rack's empty. Every clamp is free.</div>`;
    $("#closed").innerHTML = closed.length
      ? closed.map((p) => card(p).replace('class="card"', `class="card" style="--r:${tilt(p.url, 1.1).toFixed(2)}deg"`)).join("")
      : `<div class="empty">Offcut bin's empty. Nothing wasted so far.</div>`;
  }

  function renderLog() {
    const days = {};
    const push = (iso, kind, p) => { const k = istDay(iso); (days[k] = days[k] || []).push({ iso, kind, p }); };
    for (const p of state.prs) {
      push(p.created_at, "opened", p);
      if (p.merged_at) push(p.merged_at, "merged", p);
      else if (p.status === "closed" && p.closed_at) push(p.closed_at, "closed", p);
    }
    const keys = Object.keys(days).sort().reverse();
    if (!keys.length) { $("#timeline").innerHTML = `<div class="empty">Logbook's blank. Kettle's on.</div>`; return; }
    const link = (p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.repo.split("/")[1])} #${p.number}</a>`;
    const say = {
      opened: (p) => `Clamped a fix into ${link(p)}.`,
      merged: (p) => `Hung ${link(p)} on the pegboard. It holds.`,
      closed: (p) => `Tossed ${link(p)} in the offcut bin. Measure twice next time.`,
    };
    $("#timeline").innerHTML = keys.map((k) => {
      const ev = days[k].sort((a, b) => a.iso.localeCompare(b.iso));
      const n = (kind) => ev.filter((e) => e.kind === kind).length;
      const sum = [n("opened") && plural(n("opened"), "board") + " in", n("merged") && n("merged") + " hung", n("closed") && plural(n("closed"), "offcut")].filter(Boolean).join(" · ");
      return `<article class="page" style="--r:${tilt(k, 0.9).toFixed(2)}deg"><div class="day">${longDay(k)}<span class="sum">${sum}</span></div>` +
        ev.map((e) => `<div class="ev"><time>${fmtTime.format(new Date(e.iso))}</time><span>${say[e.kind](e.p)}</span></div>`).join("") + `</article>`;
    }).join("");
  }

  function renderHouses() {
    const orgs = {};
    for (const p of state.prs) {
      const o = (orgs[p.org] = orgs[p.org] || { n: 0, merged: 0, repos: {} });
      o.n++; if (p.status === "merged") o.merged++;
      o.repos[p.repo] = (o.repos[p.repo] || 0) + 1;
    }
    const list = Object.entries(orgs).sort((a, b) => b[1].n - a[1].n);
    if (!list.length) { $("#repos").innerHTML = `<div class="empty">No house calls yet. Toolbox is packed.</div>`; return; }
    const ROOF = `<svg viewBox="0 0 62 58" aria-hidden="true"><path d="M31 3L3 26h7v29h42V26h7z" fill="#c9955a" stroke="#2a1a10" stroke-width="3" stroke-linejoin="round"/><path d="M3 26L31 3l28 23" fill="none" stroke="#b4472a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    $("#repos").innerHTML = list.map(([org, o]) =>
      `<div class="house"><div class="roof">${ROOF}${ownerImg(org)}</div><div>
        <h3><a href="https://github.com/${esc(org)}" target="_blank" rel="noopener">${esc(org)}</a></h3>
        <div class="s">${plural(o.n, "board")} fixed · ${o.merged} hung · ${plural(Object.keys(o.repos).length, "room")}</div>
        <ul class="rooms">${Object.entries(o.repos).sort((a, b) => b[1] - a[1]).map(([r, n]) => `<li><a href="https://github.com/${esc(r)}" target="_blank" rel="noopener">${esc(r.split("/")[1])} · ${n}</a></li>`).join("")}</ul>
      </div></div>`).join("");
  }

  const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; document.body.appendChild(tip);
  document.addEventListener("mouseover", (e) => { const c = e.target.closest("[data-tip]"); if (!c) { tip.hidden = true; return; } tip.textContent = c.dataset.tip; tip.hidden = false; });
  document.addEventListener("mousemove", (e) => { if (!tip.hidden) { tip.style.left = e.clientX + 12 + "px"; tip.style.top = e.clientY + 14 + "px"; } });

  load();
})();
