# akaszhu · open-source contributions

"Patch's Workshop" — a live dashboard of the pull requests I've opened to open-source projects
since **2026-11-27**, focused on AI/ML and LLM tooling.

**Live page:** https://akaszhu.github.io/oss-contributions/

## What it shows
- Totals: PRs opened, merged, open, closed, merge rate, repos contributed to
- A GitHub-style daily heatmap and streak of PRs opened and merged
- A day-by-day timeline
- A breakdown by organisation and repository
- A card for every PR with its status and dates (IST)

## How it stays current
- `scripts/fetch_prs.py` queries the GitHub search API for
  `author:akaszhu is:pr created:>=2026-11-27`, skipping repos I own, and writes `data/prs.json`.
- `.github/workflows/update-and-deploy.yml` runs it every 3 hours (and on demand),
  commits `data/prs.json` when something changed, and redeploys GitHub Pages.
- The page renders from `data/prs.json` and also tries a live refresh from the public
  GitHub search API in your browser, falling back to the saved snapshot if that's rate-limited.

Plain HTML, CSS and JavaScript — no build step. Run `python3 scripts/fetch_prs.py`
and open `index.html` through any static server to preview locally.
