"""Facebook Watch On Demand rows on Roku (2026-12-28, Chase).

Web/apps play facebook.com rows in Facebook's official embedded player (app.js cbFbPlay). Roku has no iframe player, so
its data points these rows at the "watch" Worker (workers/watch/worker.js): /fb/<videoId>.mp4 answers with a 302 to the
video's current progressive MP4 on Facebook's CDN (public, signed-out, redirect only). Roku plays it as format mp4.
"""
import re

SITE = "https://watch.cable-tv.workers.dev/"
FB_RE = re.compile(r"^https://(?:www\.|m\.)?facebook\.com/(?:[^/?#]+/videos/(?:[^/?#]+/)?(\d{5,25})|watch/?\?v=(\d{5,25})|video\.php\?v=(\d{5,25}))", re.I)


def fb_id(vid):
    m = FB_RE.match(vid or "")
    return next((x for x in m.groups() if x), None) if m else None


def fb_roku(vid):
    """Roku stream URL for a facebook.com video row, else None."""
    i = fb_id(vid)
    return SITE + "fb/" + i + ".mp4" if i else None


def roku_src(vid):
    """The URL Roku plays for a catalog row: Facebook rows -> Worker redirect, everything else unchanged."""
    if vid and "facebook.com/" in vid:
        return fb_roku(vid) or vid
    return vid


def fb_unplayable(vid):
    """True for a facebook.com row Roku can't play (no video id to resolve)."""
    return bool(vid) and "facebook.com/" in vid and not fb_id(vid)
