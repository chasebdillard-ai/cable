#!/usr/bin/env python3
"""Cable Concurrent Stream Health Checker.

Checks every direct HLS & Radio stream URL in live.json concurrently and prints
a clear summary (with optional Markdown report for GitHub Actions Job Summary).

Usage:
  python3 scripts/check_streams.py
  python3 scripts/check_streams.py --limit 15
  python3 scripts/check_streams.py --markdown stream_health.md
"""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import ssl
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def probe_url(url: str, timeout: float) -> tuple[str, int, str]:
    """Return (status_bucket, http_code, detail).
    Buckets: 'ok', 'blocked', 'dead'
    """
    ctx = ssl.create_default_context()
    headers = {"User-Agent": UA, "Accept": "*/*"}

    for method in ("HEAD", "GET"):
        req_headers = dict(headers)
        if method == "GET":
            req_headers["Range"] = "bytes=0-1024"
        req = urllib.request.Request(url, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                code = getattr(resp, "status", 200)
                if 200 <= code < 400:
                    return ("ok", code, "OK")
                return ("dead", code, f"HTTP {code}")
        except urllib.error.HTTPError as e:
            code = e.code
            if method == "HEAD" and code in (400, 403, 405, 501):
                continue  # Many HLS/Icecast servers reject HEAD; retry with ranged GET
            if code in (401, 403, 429, 451):
                return ("blocked", code, f"HTTP {code} (Geo/Auth/Rate-Limit)")
            return ("dead", code, f"HTTP {code}")
        except Exception as exc:
            if method == "HEAD":
                continue
            msg = str(exc).splitlines()[0][:80]
            return ("dead", 0, msg or exc.__class__.__name__)

    return ("dead", 0, "Unreachable")


def check_channel(ch: dict, timeout: float) -> dict:
    t0 = time.monotonic()
    urls = ch.get("hls") or []
    best_bucket = "dead"
    best_code = 0
    best_detail = "No stream URL"
    for u in urls:
        bucket, code, detail = probe_url(u, timeout)
        best_bucket, best_code, best_detail = bucket, code, detail
        if bucket == "ok":
            break
    elapsed_ms = int((time.monotonic() - t0) * 1000)
    return {
        "n": ch["n"],
        "id": ch["id"],
        "name": ch["name"],
        "kind": "Radio" if ch.get("radio") else "HLS TV",
        "bucket": best_bucket,
        "code": best_code,
        "detail": best_detail,
        "ms": elapsed_ms,
        "url": urls[0] if urls else "",
    }


def render_markdown(results: list[dict], elapsed_s: float) -> str:
    ok = [r for r in results if r["bucket"] == "ok"]
    blocked = [r for r in results if r["bucket"] == "blocked"]
    dead = [r for r in results if r["bucket"] == "dead"]
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    lines = [
        f"# 🩺 Cable Stream Health Report ({now})",
        "",
        f"- **Checked:** {len(results)} direct HLS & Radio streams in {elapsed_s:.1f}s",
        f"- **Healthy (2xx):** {len(ok)} ({(100 * len(ok) / max(1, len(results))):.1f}%)",
        f"- **Geo / Bot / Rate-Limited (403/429):** {len(blocked)}",
        f"- **Needs Attention (404 / 5xx / Timeout):** {len(dead)}",
        "",
    ]
    if dead:
        lines += [
            "## ⚠️ Streams Needing Attention",
            "",
            "| Ch | Channel | Type | Status |",
            "|---:|---|---|---|",
        ]
        for r in sorted(dead, key=lambda x: x["n"]):
            lines.append(f"| {r['n']} | {r['name']} (`{r['id']}`) | {r['kind']} | `{r['detail']}` |")
        lines.append("")

    if blocked:
        lines += [
            "<details><summary>🔒 Geo / Datacenter-IP Restricted (" + str(len(blocked)) + " streams)</summary>",
            "",
            "| Ch | Channel | Type | Status |",
            "|---:|---|---|---|",
        ]
        for r in sorted(blocked, key=lambda x: x["n"]):
            lines.append(f"| {r['n']} | {r['name']} (`{r['id']}`) | {r['kind']} | `{r['detail']}` |")
        lines += ["", "</details>", ""]

    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser(description="Check health of Cable HLS & Radio streams.")
    ap.add_argument("--workers", type=int, default=24, help="Concurrent probes (default: 24)")
    ap.add_argument("--timeout", type=float, default=10.0, help="Per-request timeout in seconds")
    ap.add_argument("--limit", type=int, default=0, help="Only check first N streams (for quick tests)")
    ap.add_argument("--markdown", type=str, default="", help="Write Markdown report to this file")
    args = ap.parse_args()

    live = json.loads((ROOT / "live.json").read_text(encoding="utf-8"))
    targets = [c for c in live.get("ch", []) if not c.get("web") and (c.get("hls") or [])]
    targets.sort(key=lambda c: c["n"])
    if args.limit > 0:
        targets = targets[: args.limit]

    t0 = time.monotonic()
    results: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(check_channel, ch, args.timeout) for ch in targets]
        for fut in concurrent.futures.as_completed(futs):
            results.append(fut.result())

    elapsed = time.monotonic() - t0
    ok = sum(1 for r in results if r["bucket"] == "ok")
    blocked = sum(1 for r in results if r["bucket"] == "blocked")
    dead = sum(1 for r in results if r["bucket"] == "dead")

    print(
        f"Stream Health Check: {len(results)} checked in {elapsed:.1f}s -> "
        f"{ok} healthy, {blocked} geo/auth-restricted, {dead} unreachable"
    )
    for r in sorted(results, key=lambda x: x["n"]):
        if r["bucket"] == "dead":
            print(f"  [DEAD] CH {r['n']:>4} {r['name']} ({r['id']}): {r['detail']}")

    if args.markdown:
        md = render_markdown(results, elapsed)
        Path(args.markdown).write_text(md, encoding="utf-8")
        print(f"Wrote Markdown report to {args.markdown}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
