#!/usr/bin/env python3
"""On Demand / loop media -> HLS packed into a few big release files (2026-12-30).

Why: slow single-connection archive.org hosts (~4-5 Mbps per connection) stall Roku 4.2.4 on 6-8 Mbps progressive MP4s,
and some files use codecs/containers Roku or browsers can't play. Each title is made into HLS (6 s segments), the
segments are concatenated into "pack" files (<= 1.9 GB each, so 1-3 release assets per title instead of hundreds:
GitHub allows 1000 assets per release and rate-limits uploads), and the watch Worker serves /od/<slug>/sNNNN.ts as a
byte range of the right pack (od/<slug>/idx.json says which). Players see ordinary HLS with one file per segment,
exactly like od/cfvtw.

Usage (in .github/workflows/od-hls-batch.yml):
    od_hls.py <src-file> <slug> <outdir> --tag <release tag> [--mode auto|copy|transcode] [--cap 1080|720|480]
Writes into <outdir>: <slug>-p0.ts [p1 ...] (release assets), idx.json, index.m3u8, master.m3u8, info.json.

Transcode: H.264 High@4.0, keyframe every 2 s (forced, no scene-cut keyframes), 6 s segments, CRF 22 capped at
~2.5 Mbps (1080p) / ~1.8 Mbps (720p) / ~1.2 Mbps (SD), bufsize 2x maxrate, AAC-LC 128k stereo 48 kHz, deinterlaced when
the source is interlaced, timestamps from 0, #EXT-X-INDEPENDENT-SEGMENTS, VOD + ENDLIST, master playlist with
BANDWIDTH / AVERAGE-BANDWIDTH / CODECS / RESOLUTION / FRAME-RATE.
Copy (only when it is already safe everywhere and light: H.264 <= High@4.1 8-bit 4:2:0 progressive, AAC-LC <= 2 ch,
<= ~3 Mbps, <= 1080p30): streams copied, only re-cut into segments.
"""
import json, math, os, re, subprocess, sys

PACK_MAX = 1_900_000_000
SEG = 6
KEY = 2


def sh(cmd, **kw):
    print("+", " ".join(cmd)[:400], flush=True)
    return subprocess.run(cmd, check=True, **kw)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def fps_of(v):
    for k in ("avg_frame_rate", "r_frame_rate"):
        f = v.get(k) or "0/0"
        try:
            a, b = f.split("/")
            if float(b) > 0 and float(a) > 0:
                x = float(a) / float(b)
                if 5 < x < 121:
                    return x
        except Exception:
            pass
    return 29.97


def decide(info, mode, cap):
    vs = [s for s in info["streams"] if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")]
    as_ = [s for s in info["streams"] if s.get("codec_type") == "audio"]
    if not vs:
        raise SystemExit("no video stream")
    v = vs[0]
    a = as_[0] if as_ else None
    dur = float(info["format"].get("duration") or v.get("duration") or 0)
    size = float(info["format"].get("size") or 0)
    br = (size * 8 / dur / 1e6) if dur > 0 and size > 0 else 99
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    fps = fps_of(v)
    fo = (v.get("field_order") or "").lower()
    inter = fo in ("tt", "bb", "tb", "bt")
    safe_v = (v.get("codec_name") == "h264" and (v.get("profile") or "") in ("High", "Main", "Constrained Baseline", "Baseline")
              and int(v.get("level") or 99) <= 41 and (v.get("pix_fmt") or "") in ("yuv420p", "yuvj420p") and not inter
              and h <= 1080 and not (h > 720 and fps > 31))
    safe_a = a is None or (a.get("codec_name") == "aac" and (a.get("profile") or "LC") == "LC" and int(a.get("channels") or 2) <= 2)
    copy_ok = safe_v and safe_a and br <= 3.2 and h <= cap
    m = mode
    if m == "auto":
        m = "copy" if copy_ok else "transcode"
    elif m == "copy" and not (safe_v and safe_a):
        m = "transcode"  # never copy something a device can't decode
    return dict(mode=m, v=v, a=a, dur=dur, br=br, w=w, h=h, fps=fps, inter=inter, fo=fo)


def encode(src, d, cap, segdir):
    os.makedirs(segdir, exist_ok=True)
    pl = os.path.join(segdir, "ff.m3u8")
    common_hls = ["-f", "hls", "-hls_time", str(SEG), "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
                  "-hls_segment_type", "mpegts", "-hls_list_size", "0", "-start_number", "0",
                  "-hls_segment_filename", os.path.join(segdir, "s%04d.ts"), pl]
    amap = ["-map", "0:a:0?"]
    if d["mode"] == "copy":
        sh(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-fflags", "+genpts", "-i", src, "-map", "0:v:0", *amap,
            "-c", "copy", "-avoid_negative_ts", "make_zero", "-muxdelay", "0", "-muxpreload", "0", *common_hls])
        return pl, None
    h = d["h"]
    # display height after making pixels square (anamorphic SD keeps its height)
    th = min(h, cap)
    if th > 720:
        th, rate = min(th, 1080), 2500
    elif th > 480:
        rate = 1800
    else:
        rate = 1200
    th -= th % 2
    fps = d["fps"]
    vf = []
    if d["inter"]:
        vf.append("bwdif=mode=send_frame:parity=auto:deint=all")
    sar = d["v"].get("sample_aspect_ratio") or "1:1"
    if sar not in ("1:1", "0:1", "N/A"):
        vf.append("scale=trunc(iw*sar/2)*2:ih")
    if th != h or sar not in ("1:1", "0:1", "N/A"):
        vf.append("scale=-2:%d:flags=lanczos" % th)
    vf.append("setsar=1")
    ofps = fps
    if th > 720 and fps > 31:  # High@4.0 tops out at 1080p30
        ofps = 30000 / 1001 if abs(fps - 59.94) < 0.1 else fps / 2
        vf.append("fps=%s" % ("30000/1001" if abs(fps - 59.94) < 0.1 else ("%.5f" % ofps)))
    vf.append("format=yuv420p")
    g = max(1, round(ofps * KEY))
    sh(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-fflags", "+genpts", "-i", src, "-map", "0:v:0", *amap,
        "-vf", ",".join(vf), "-c:v", "libx264", "-preset", os.environ.get("X264_PRESET", "veryfast"), "-profile:v", "high",
        "-level:v", "4.0", "-crf", "22", "-maxrate", "%dk" % rate, "-bufsize", "%dk" % (2 * rate),
        "-g", str(g), "-keyint_min", str(g), "-sc_threshold", "0", "-force_key_frames", "expr:gte(t,n_forced*%d)" % KEY,
        "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "48000", "-af", "aresample=async=1:first_pts=0",
        "-avoid_negative_ts", "make_zero", "-muxdelay", "0", "-muxpreload", "0", *common_hls])
    return pl, rate


def parse_pl(pl):
    segs, dur = [], None
    for line in open(pl):
        line = line.strip()
        if line.startswith("#EXTINF:"):
            dur = float(line[8:].split(",")[0])
        elif line and not line.startswith("#"):
            segs.append((line, dur))
    return segs


def codec_str(seg):
    i = probe(seg)
    v = next(s for s in i["streams"] if s["codec_type"] == "video")
    a = next((s for s in i["streams"] if s["codec_type"] == "audio"), None)
    prof = {"High": 0x64, "Main": 0x4D, "Baseline": 0x42, "Constrained Baseline": 0x42}.get(v.get("profile"), 0x64)
    cons = 0xE0 if v.get("profile") == "Constrained Baseline" else 0x00
    lvl = int(v.get("level") or 40)
    cs = "avc1.%02x%02x%02x" % (prof, cons, lvl)
    if a:
        cs += ",mp4a.40.%d" % (5 if (a.get("profile") or "") == "HE-AAC" else 2)
    return cs, v, a


def main():
    src, slug, out = sys.argv[1], sys.argv[2], sys.argv[3]
    mode = "auto"
    cap = 1080
    tag = ""
    args = sys.argv[4:]
    for i, x in enumerate(args):
        if x == "--mode":
            mode = args[i + 1]
        if x == "--cap":
            cap = int(args[i + 1])
        if x == "--tag":
            tag = args[i + 1]
    assert re.fullmatch(r"[a-z0-9][a-z0-9._-]{1,60}", tag), "--tag <release tag> required (the watch Worker reads it from idx.json)"
    assert re.fullmatch(r"[a-z0-9-]{2,40}", slug), slug
    os.makedirs(out, exist_ok=True)
    info = probe(src)
    d = decide(info, mode, cap)
    print("decide:", {k: d[k] for k in ("mode", "dur", "br", "w", "h", "fps", "inter", "fo")}, flush=True)
    segdir = os.path.join(out, "seg")
    pl, rate = encode(src, d, cap, segdir)
    segs = parse_pl(pl)
    assert segs, "no segments"
    # pack
    packs, idx, cur, curf, off = [], [], None, None, 0
    for name, du in segs:
        p = os.path.join(segdir, name)
        n = os.path.getsize(p)
        if curf is None or off + n > PACK_MAX:
            if curf:
                curf.close()
            pn = "%s-p%d.ts" % (slug, len(packs))
            packs.append(pn)
            curf = open(os.path.join(out, pn), "wb")
            off = 0
        with open(p, "rb") as f:
            curf.write(f.read())
        idx.append([len(packs) - 1, off, n, round(du, 6)])
        off += n
        os.remove(p)
    curf.close()
    # playlists
    cs, v, a = codec_str(os.path.join(out, packs[0]))  # first segment = start of p0 (ffprobe reads the head)
    tmax = max(x[3] for x in idx)
    lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:%d" % math.ceil(tmax), "#EXT-X-MEDIA-SEQUENCE:0",
             "#EXT-X-PLAYLIST-TYPE:VOD", "#EXT-X-INDEPENDENT-SEGMENTS"]
    for i, x in enumerate(idx):
        lines += ["#EXTINF:%.6f," % x[3], "s%04d.ts" % i]
    lines.append("#EXT-X-ENDLIST")
    open(os.path.join(out, "index.m3u8"), "w").write("\n".join(lines) + "\n")
    total = sum(x[2] for x in idx)
    tdur = sum(x[3] for x in idx)
    peak = max(x[2] * 8 / max(x[3], 0.5) for x in idx)
    avg = total * 8 / tdur
    vfr = fps_of(v)
    master = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS",
              '#EXT-X-STREAM-INF:BANDWIDTH=%d,AVERAGE-BANDWIDTH=%d,CODECS="%s",RESOLUTION=%dx%d,FRAME-RATE=%.3f'
              % (math.ceil(peak * 1.05), math.ceil(avg), cs, v["width"], v["height"], vfr), "index.m3u8"]
    open(os.path.join(out, "master.m3u8"), "w").write("\n".join(master) + "\n")
    json.dump({"t": tag, "f": packs, "s": [x[:3] for x in idx]}, open(os.path.join(out, "idx.json"), "w"), separators=(",", ":"))
    meta = {"slug": slug, "tag": tag, "mode": d["mode"], "src_dur": round(d["dur"], 3), "hls_dur": round(tdur, 3), "segs": len(idx),
            "packs": packs, "pack_sizes": [os.path.getsize(os.path.join(out, p)) for p in packs], "codecs": cs,
            "res": "%dx%d" % (v["width"], v["height"]), "fps": round(vfr, 3), "avg_bps": round(avg), "peak_bps": round(peak),
            "src_br_mbps": round(d["br"], 2), "src_res": "%dx%d" % (d["w"], d["h"]), "interlaced_src": d["inter"],
            "src_vcodec": d["v"].get("codec_name"), "src_acodec": d["a"].get("codec_name") if d["a"] else None,
            "maxrate_k": rate}
    json.dump(meta, open(os.path.join(out, "info.json"), "w"), indent=1)
    print(json.dumps(meta), flush=True)
    os.rmdir(segdir) if not os.listdir(segdir) else None
    # sanity: whole title present, every segment starts with a TS sync byte
    if d["dur"] > 0 and abs(tdur - d["dur"]) > max(3.0, 0.01 * d["dur"]):
        raise SystemExit("duration mismatch: src %.1f hls %.1f" % (d["dur"], tdur))
    for fi, o, n, _ in idx:
        with open(os.path.join(out, packs[fi]), "rb") as f:
            f.seek(o)
            if f.read(1) != b"\x47":
                raise SystemExit("segment at %d/%d not TS-aligned" % (fi, o))


if __name__ == "__main__":
    main()
