#!/usr/bin/env python3
"""Fetch pull requests authored by a GitHub user and write data/prs.json.

Uses the GitHub search API. Set GITHUB_TOKEN for a higher rate limit
(the Actions workflow passes its built-in token); works unauthenticated too.
PRs in repositories owned by the user themself are excluded.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

USER = os.environ.get("TRACK_USER", "akaszhu")
SINCE = os.environ.get("TRACK_SINCE", "2026-11-27")
OUT = os.environ.get("TRACK_OUT", os.path.join(os.path.dirname(__file__), "..", "data", "prs.json"))


def get(url):
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": f"{USER}-oss-contributions",
    }
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (403, 429, 502, 503) and attempt < 3:
                time.sleep(15 * (attempt + 1))
                continue
            raise


def main():
    q = f"author:{USER} is:pr created:>={SINCE} -user:{USER}"
    items, page = [], 1
    while True:
        url = "https://api.github.com/search/issues?" + urllib.parse.urlencode(
            {"q": q, "per_page": 100, "page": page, "sort": "created", "order": "desc"}
        )
        data = get(url)
        if data.get("incomplete_results"):
            print("warning: search returned incomplete results", file=sys.stderr)
        batch = data.get("items", [])
        items.extend(batch)
        if len(batch) < 100 or len(items) >= min(data.get("total_count", 0), 1000):
            break
        page += 1

    prs = []
    for it in items:
        repo = it["repository_url"].split("/repos/", 1)[1]
        owner = repo.split("/", 1)[0]
        if owner.lower() == USER.lower():
            continue
        pr = it.get("pull_request") or {}
        merged_at = pr.get("merged_at")
        if merged_at:
            status = "merged"
        elif it["state"] == "closed":
            status = "closed"
        else:
            status = "open"
        prs.append({
            "repo": repo,
            "org": owner,
            "number": it["number"],
            "title": it["title"],
            "url": it["html_url"],
            "status": status,
            "draft": bool(it.get("draft")),
            "created_at": it["created_at"],
            "merged_at": merged_at,
            "closed_at": it.get("closed_at"),
            "updated_at": it.get("updated_at"),
            "comments": it.get("comments", 0),
            "labels": [l["name"] for l in it.get("labels", [])],
        })
    prs.sort(key=lambda p: p["created_at"], reverse=True)

    out = {
        "user": USER,
        "since": SINCE,
        "query": q,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": len(prs),
        "prs": prs,
    }
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"wrote {len(prs)} PRs to {OUT}")


if __name__ == "__main__":
    main()
