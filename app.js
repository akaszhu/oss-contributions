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
  const avatar = (org) => `https://github.com/${encodeURIComponent(org)}.png?size=48`;

  let state = { since: "2026-11-27", prs: [], filter: "all" };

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
          comments: it.comments || 0,
        };
      })
      .filter((p) => p.org.toLowerCase() !== USER.toLowerCase())
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async function load() {
    let snap = null;
    try {
      const r = await fetch("data/prs.json", { cache: "no-store" });
      if (r.ok) snap = await r.json();
    } catch (_) {}
    if (snap) {
      state.since = snap.since || state.since;
      state.prs = snap.prs || [];
      setSource("snap", `Snapshot updated ${fmtDT(snap.generated_at)}`);
      render();
    }
    // Live refresh from the public search API (60 req/hr unauthenticated); fall back silently.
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
      setSource("live", `Live from GitHub · ${fmtDT(new Date().toISOString())}`);
      render();
    } catch (e) {
      if (!snap) setSource("", "Couldn't load data right now — try again in a minute.");
    }
  }

  function setSource(kind, text) {
    $("#source-dot").className = "dot " + kind;
    $("#source").textContent = text;
  }

  function render() {
    $("#since").textContent = longDay(state.since);
    renderStats();
    renderHeatmap();
    renderTimeline();
    renderRepos();
    renderPRs();
  }

  function countUp(el, to, suffix = "") {
    const from = 0, dur = 900, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * e) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderStats() {
    const p = state.prs;
    const merged = p.filter((x) => x.status === "merged").length;
    const open = p.filter((x) => x.status === "open").length;
    const closed = p.filter((x) => x.status === "closed").length;
    const resolved = merged + closed;
    const repos = new Set(p.map((x) => x.repo)).size;
    const orgs = new Set(p.map((x) => x.org)).size;
    const items = [
      ["PRs opened", p.length, "", `since ${fmtDate.format(new Date(state.since + "T12:00:00+05:30"))}`, "var(--cyan)"],
      ["Merged", merged, "", "landed upstream", "var(--violet)"],
      ["Open", open, "", "in review", "var(--green)"],
      ["Closed", closed, "", "not merged", "var(--red)"],
      ["Merge rate", resolved ? Math.round((merged / resolved) * 100) : null, "%", resolved ? `of ${resolved} resolved` : "none resolved yet", "var(--amber)"],
      ["Repos", repos, "", `across ${orgs} org${orgs === 1 ? "" : "s"}`, "#f472b6"],
    ];
    const box = $("#stats");
    box.innerHTML = items.map(([k, , , s, c]) => `<div class="stat reveal" style="--accent:${c}"><div class="k">${k}</div><div class="n">0</div><div class="s">${esc(s)}</div></div>`).join("");
    box.querySelectorAll(".n").forEach((el, i) => {
      const [, v, suf] = items[i];
      if (v === null) el.textContent = "—"; else countUp(el, v, suf);
    });
    observe();
  }

  function dayCounts() {
    const opened = {}, merged = {};
    for (const p of state.prs) {
      const d = istDay(p.created_at); opened[d] = (opened[d] || 0) + 1;
      if (p.merged_at) { const m = istDay(p.merged_at); merged[m] = (merged[m] || 0) + 1; }
    }
    return { opened, merged };
  }

  function renderHeatmap() {
    const { opened, merged } = dayCounts();
    const today = istDay(new Date().toISOString());
    const sinceDow = new Date(state.since + "T00:00:00Z").getUTCDay();
    const start = addDays(state.since, -sinceDow); // Sunday on/before start
    let end = addDays(start, 26 * 7 - 1);
    if (today > end) { const td = new Date(today + "T00:00:00Z").getUTCDay(); end = addDays(today, 6 - td); }
    const lvl = (n) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
    let html = "", col = 0, lastMonth = "";
    html += `<div class="mlab" style="grid-column:1"></div>`;
    ["", "Mon", "", "Wed", "", "Fri", ""].forEach((l, i) => (html += `<div class="dlab" style="grid-column:1;grid-row:${i + 2}">${l}</div>`));
    let i = 0;
    for (let d = start; d <= end; d = addDays(d, 1), i++) {
      const dow = i % 7; col = Math.floor(i / 7) + 2;
      if (dow === 0) {
        const m = new Date(d + "T00:00:00Z").toLocaleString("en", { month: "short", timeZone: "UTC" });
        if (m !== lastMonth) { html += `<div class="mlab" style="grid-column:${col}">${m}</div>`; lastMonth = m; }
      }
      const o = opened[d] || 0, mg = merged[d] || 0;
      let cls = "cell";
      if (d < state.since) cls += " before";
      else if (d > today) cls += " future";
      else cls += " l" + lvl(o);
      if (mg) cls += " m";
      if (d === today) cls += " today";
      const tip = d < state.since ? `${longDay(d)} · before tracking` : d > today ? `${longDay(d)} · upcoming` : `${longDay(d)} · ${o} opened · ${mg} merged`;
      html += `<div class="${cls}" style="grid-column:${col};grid-row:${dow + 2};animation-delay:${Math.min(i * 4, 900)}ms" data-tip="${esc(tip)}"></div>`;
    }
    $("#heatmap").innerHTML = html;

    // streaks of days with at least one PR opened (IST days)
    let cur = 0, d = opened[today] ? today : addDays(today, -1);
    while (d >= state.since && opened[d]) { cur++; d = addDays(d, -1); }
    let best = 0, run = 0;
    for (let x = state.since; x <= today; x = addDays(x, 1)) { run = opened[x] ? run + 1 : 0; best = Math.max(best, run); }
    const active = Object.keys(opened).length;
    const tracked = Math.max(1, Math.round((new Date(today) - new Date(state.since)) / 864e5) + 1);
    $("#streaks").innerHTML =
      `<span class="pill">🔥 Current streak <b>${cur}</b> day${cur === 1 ? "" : "s"}</span>` +
      `<span class="pill">Longest <b>${best}</b></span>` +
      `<span class="pill">Active days <b>${active}</b> / ${tracked}</span>`;
  }

  function renderTimeline() {
    const days = {};
    const push = (iso, kind, p) => { const k = istDay(iso); (days[k] = days[k] || []).push({ iso, kind, p }); };
    for (const p of state.prs) {
      push(p.created_at, "opened", p);
      if (p.merged_at) push(p.merged_at, "merged", p);
      else if (p.status === "closed" && p.closed_at) push(p.closed_at, "closed", p);
    }
    const keys = Object.keys(days).sort().reverse();
    if (!keys.length) { $("#timeline").innerHTML = `<li><div class="empty">No activity yet.</div></li>`; return; }
    const icon = { opened: "🟢", merged: "🟣", closed: "🔴" };
    $("#timeline").innerHTML = keys.map((k) => {
      const ev = days[k].sort((a, b) => b.iso.localeCompare(a.iso));
      const n = (kind) => ev.filter((e) => e.kind === kind).length;
      const summary = ["opened", "merged", "closed"].filter(n).map((x) => `${n(x)} ${x}`).join(" · ");
      return `<li><div class="day">${longDay(k)}<span class="cnt">${summary}</span></div>` +
        ev.map((e) => `<div class="ev"><time>${fmtTime.format(new Date(e.iso))}</time><span>${icon[e.kind]} ${e.kind} <a href="${esc(e.p.url)}" target="_blank" rel="noopener">${esc(e.p.repo)}#${e.p.number}</a></span></div>`).join("") +
        `</li>`;
    }).join("");
  }

  function renderRepos() {
    const orgs = {};
    for (const p of state.prs) {
      const o = (orgs[p.org] = orgs[p.org] || { n: 0, merged: 0, open: 0, closed: 0, repos: {} });
      o.n++; o[p.status]++;
      o.repos[p.repo] = (o.repos[p.repo] || 0) + 1;
    }
    const list = Object.entries(orgs).sort((a, b) => b[1].n - a[1].n);
    if (!list.length) { $("#repos").innerHTML = `<div class="empty">No PRs yet.</div>`; return; }
    $("#repos").innerHTML = list.map(([org, o]) => {
      const w = (x) => ((x / o.n) * 100).toFixed(1);
      return `<div class="org"><div class="org-head"><img src="${avatar(org)}" alt="" loading="lazy"><a href="https://github.com/${esc(org)}" target="_blank" rel="noopener">${esc(org)}</a><span class="c">${o.n} PR${o.n === 1 ? "" : "s"} · ${o.merged} merged</span></div>
        <div class="bar"><span class="bm" data-w="${w(o.merged)}"></span><span class="bo" data-w="${w(o.open)}"></span><span class="bc" data-w="${w(o.closed)}"></span></div>
        ${Object.entries(o.repos).sort((a, b) => b[1] - a[1]).map(([r, n]) => `<div class="repo-row"><a href="https://github.com/${esc(r)}" target="_blank" rel="noopener">${esc(r.split("/")[1])}</a><span>${n}</span></div>`).join("")}</div>`;
    }).join("") + `<div class="legend"><i style="background:var(--violet)"></i>merged <i style="background:var(--green);margin-left:8px"></i>open <i style="background:var(--red);margin-left:8px"></i>closed</div>`;
    requestAnimationFrame(() => setTimeout(() => document.querySelectorAll(".bar span").forEach((s) => (s.style.width = s.dataset.w + "%")), 60));
  }

  function renderPRs() {
    const list = state.prs.filter((p) => state.filter === "all" || p.status === state.filter);
    if (!list.length) { $("#prs").innerHTML = `<div class="empty">Nothing ${state.filter === "all" ? "" : state.filter + " "}yet.</div>`; return; }
    $("#prs").innerHTML = list.map((p) => {
      const label = { open: "● Open", merged: "⮌ Merged", closed: "✕ Closed" }[p.status];
      const dates = [`Opened ${fmtDT(p.created_at)}`];
      if (p.merged_at) dates.push(`Merged ${fmtDT(p.merged_at)}`);
      else if (p.status === "closed" && p.closed_at) dates.push(`Closed ${fmtDT(p.closed_at)}`);
      return `<a class="pr" href="${esc(p.url)}" target="_blank" rel="noopener">
        <div class="top"><img src="${avatar(p.org)}" alt="" loading="lazy"><span>${esc(p.repo)}</span><span class="num">#${p.number}</span></div>
        <div class="t">${fmtTitle(p.title)}</div>
        <div class="bot"><span class="badge ${p.status}">${label}</span>${p.draft ? `<span class="badge draft">Draft</span>` : ""}${dates.map((d) => `<span>${d}</span>`).join("")}</div>
      </a>`;
    }).join("");
  }

  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.filter = b.dataset.f;
    document.querySelectorAll("#filters button").forEach((x) => x.classList.toggle("on", x === b));
    renderPRs();
  });

  // tooltip for heatmap cells
  const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; document.body.appendChild(tip);
  document.addEventListener("mouseover", (e) => { const c = e.target.closest("[data-tip]"); if (!c) { tip.hidden = true; return; } tip.textContent = c.dataset.tip; tip.hidden = false; });
  document.addEventListener("mousemove", (e) => { if (!tip.hidden) { tip.style.left = e.clientX + 12 + "px"; tip.style.top = e.clientY + 14 + "px"; } });

  let io;
  function observe() {
    io = io || new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && (x.target.classList.add("in"), io.unobserve(x.target))), { threshold: 0.08 });
    document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
  }
  observe();
  load();
})();
