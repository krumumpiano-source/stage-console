
#!/usr/bin/env python3
"""normalize-data-v2.py - rebuild the DATA SONG library on one peak-safe reference.

MUSIC channel : -20.0 LUFS integrated, true peak <= -6.0 dBTP
CLICK channel :  -6.0 dBFS sample peak (matches Stage Console METRO_CLICK_TRIM)
Encoding      : MP3 CBR 256k, dual-mono (-joint_stereo 0), 44.1 kHz

Rules
  * the source file is never modified, deleted or renamed
  * 2-pass loudnorm (measure -> apply) so the target is hit within +/-0.3 LU
  * every result is measured ON THE ENCODED FILE; a miss is corrected and re-encoded (max 3 tries)
  * the new file only replaces the old one after it has been written and measured
"""
import argparse, csv, json, os, re, subprocess, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

MUSIC_LUFS = -20.0
MUSIC_TP = -7.5          # loudnorm ceiling (room for MP3 overshoot)
CLICK_PEAK = -6.0
BITRATE = "256k"
SR = 44100
LUFS_TOL = 0.35
TP_TOL = 0.15
CLICK_TOL = 0.12
MUSIC_TP_FINAL = -6.0       # ceiling measured on the encoded file


def _parse(txt):
    I = tp = pk = None
    in_eb = False
    for line in txt.splitlines():
        m = re.match(r"\[Parsed_(\w+?)_(\d+)\s*@[^\]]*\]\s*(.*)$", line)
        if m:
            kind, body = m.group(1), m.group(3)
            in_eb = kind == "ebur128" and body.startswith("Summary")
            if kind == "astats":
                mp = re.search(r"Peak level dB:\s*(-?\d+(?:\.\d+)?|-inf)", body)
                if mp and pk is None:
                    pk = -120.0 if mp.group(1) == "-inf" else float(mp.group(1))
            continue
        if in_eb:
            mi = re.search(r"\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS", line)
            if mi and I is None:
                I = float(mi.group(1))
            mt = re.search(r"Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", line)
            if mt and tp is None:
                tp = float(mt.group(1))
    return I, tp, pk


def measure(path, ch):
    cmd = ["ffmpeg", "-nostats", "-hide_banner", "-i", str(path), "-filter_complex",
           "[0:a]pan=mono|c0=c%d,ebur128=peak=true,astats=measure_perchannel=none:measure_overall=Peak_level" % ch,
           "-f", "null", "-"]
    r = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    I, tp, pk = _parse((r.stderr or "") + "\n" + (r.stdout or ""))
    return {"I": I, "tp": tp, "pk": pk}


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0",
                        "-show_entries", "stream=bit_rate,sample_rate,channels",
                        "-show_entries", "format=duration", "-of", "json", str(path)],
                       capture_output=True, text=True)
    try:
        j = json.loads(r.stdout)
        st = (j.get("streams") or [{}])[0]
        return {"bitrate": int(st.get("bit_rate") or 0), "sr": int(st.get("sample_rate") or 0),
                "ch": int(st.get("channels") or 0), "dur": float((j.get("format") or {}).get("duration") or 0)}
    except Exception:
        return {"bitrate": 0, "sr": 0, "ch": 0, "dur": 0}


def loudnorm_json(src):
    cmd = ["ffmpeg", "-nostats", "-hide_banner", "-i", str(src), "-filter_complex",
           "[0:a]pan=mono|c0=c0,loudnorm=I=%.1f:TP=%.1f:LRA=11:print_format=json" % (MUSIC_LUFS, MUSIC_TP),
           "-f", "null", "-"]
    r = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    txt = (r.stderr or "") + "\n" + (r.stdout or "")
    i, j = txt.rfind("{"), txt.rfind("}")
    if i < 0 or j < 0:
        return None
    try:
        d = json.loads(txt[i:j + 1])
        if "input_i" in d:
            return d
    except Exception:
        pass
    return None


def encode(src, dst, r_gain_db, ln, extra_db=0.0, limit_db=None):
    l = "[L]loudnorm=I=%.1f:TP=%.1f:LRA=11" % (MUSIC_LUFS, MUSIC_TP)
    if ln:
        l += (":measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s:linear=false"
              % (ln["input_i"], ln["input_tp"], ln["input_lra"], ln["input_thresh"], ln["target_offset"]))
    if abs(extra_db) > 0.01:
        l += ",volume=%.2fdB" % extra_db
    if limit_db is not None:
        l += ",alimiter=limit=%.4f:level=0" % (10 ** (limit_db / 20.0))
    l += "[Ln]"
    chain = ("[0:a]channelsplit=channel_layout=stereo[L][R];" + l +
             ";[R]volume=%.2fdB[Rn];[Ln][Rn]amerge=inputs=2[out]" % r_gain_db)
    cmd = ["ffmpeg", "-y", "-v", "error", "-hide_banner", "-i", str(src),
           "-filter_complex", chain, "-map", "[out]", "-ar", str(SR),
           "-c:a", "libmp3lame", "-b:a", BITRATE, "-joint_stereo", "0", str(dst)]
    subprocess.run(cmd, check=True, capture_output=True)


def build_one(row, src_dir, dst_dir, execute=True):
    src = src_dir / row["src_name"]
    dst_final = dst_dir / row["dst_name"]
    tmp = dst_dir / ("__tmp__" + row["dst_name"])
    out = dict(row)
    out.update(status="SKIP", before_music_lufs="", before_music_tp="", before_click_pk="",
               after_music_lufs="", after_music_tp="", after_click_pk="", music_gain="",
               click_gain="", bitrate="", notes="")
    if not src.exists():
        out["status"] = "MISSING_SRC"
        return out

    pinfo = probe(src)
    ml = measure(src, 0)
    cl = measure(src, 1)
    out["before_music_lufs"] = "" if ml["I"] is None else "%.2f" % ml["I"]
    out["before_music_tp"] = "" if ml["tp"] is None else "%.2f" % ml["tp"]
    out["before_click_pk"] = "" if cl["pk"] is None else "%.2f" % cl["pk"]
    out["bitrate"] = pinfo["bitrate"]
    flags = []
    if pinfo["dur"] < 20:
        out["status"] = "BROKEN_DUR"
        return out
    if pinfo["ch"] != 2:
        flags.append("NOT_STEREO")
    if ml["I"] is None or ml["I"] < -60:
        out["status"] = "BROKEN_SILENT_L"
        return out
    if pinfo["bitrate"] and pinfo["bitrate"] < 128000:
        flags.append("LOW_BITRATE_SRC(%dk)" % (pinfo["bitrate"] // 1000))
    if ml["tp"] is not None and ml["tp"] > 0:
        flags.append("SRC_MUSIC_CLIPPED(%+.1fdBTP)" % ml["tp"])

    unity = row["mode"] == "BUILD_R_UNITY"
    if unity:
        r_gain = 0.0
        flags.append("CLICK_SIDE_IS_MUSIC")
    elif cl["pk"] is None or cl["pk"] < -119:
        r_gain = 0.0
        flags.append("CLICK_SIDE_SILENT")
    else:
        r_gain = max(-24.0, min(12.0, CLICK_PEAK - cl["pk"]))
        if cl["pk"] > -0.1:
            flags.append("SRC_CLICK_CLIPPED(%+.1fdBFS)" % cl["pk"])
    out["click_gain"] = "%+.1f" % r_gain

    if not execute:
        out["status"] = "DRYRUN"
        out["notes"] = ",".join(flags)
        return out

    ln = loudnorm_json(src)
    if ln is None:
        flags.append("NO_LOUDNORM_JSON")
    extra, limit_db, best = 0.0, MUSIC_TP, None
    for attempt in range(3):
        encode(src, tmp, r_gain, ln, extra, limit_db)
        m2 = measure(tmp, 0)
        c2 = measure(tmp, 1)
        if m2["I"] is None or m2["tp"] is None:
            flags.append("MEASURE_FAIL")
            break
        best = (m2, c2)
        err = MUSIC_LUFS - m2["I"]
        cerr = CLICK_PEAK - (c2["pk"] if c2["pk"] is not None else CLICK_PEAK)
        tp_over = (m2["tp"] is not None) and (m2["tp"] > MUSIC_TP_FINAL + 0.1)
        bad_l = tp_over or (abs(err) > LUFS_TOL)
        bad_r = (not unity) and (c2["pk"] is not None) and abs(cerr) > CLICK_TOL
        if not bad_l and not bad_r:
            break
        if tp_over:
            limit_db -= (m2["tp"] - MUSIC_TP_FINAL) + 0.15
            flags.append("LIMIT_CUT(%+.2f)" % (m2["tp"] - MUSIC_TP_FINAL))
        if abs(err) > LUFS_TOL and not tp_over:
            extra = max(-3.0, min(3.0, extra + err))
            flags.append("RETRY_L(%+.2f)" % err)
        if bad_r:
            r_gain = max(-24.0, min(12.0, r_gain + cerr))
            flags.append("RETRY_R(%+.2f)" % cerr)

    if best is None:
        if tmp.exists():
            tmp.unlink()
        out["status"] = "FAIL"
        out["notes"] = ",".join(flags)
        return out

    m2, c2 = best
    out["after_music_lufs"] = "%.2f" % m2["I"]
    out["after_music_tp"] = "%.2f" % m2["tp"] if m2["tp"] is not None else ""
    out["after_click_pk"] = "%.2f" % c2["pk"] if c2["pk"] is not None else ""
    out["music_gain"] = "%+.1f" % (MUSIC_LUFS - ml["I"])
    out["click_gain"] = "%+.1f" % r_gain
    if abs(m2["I"] - MUSIC_LUFS) > LUFS_TOL:
        flags.append("LUFS_LIMITED(%+.2f)" % (m2["I"] - MUSIC_LUFS))
    if m2["tp"] is not None and m2["tp"] > MUSIC_TP_FINAL + 0.1:
        flags.append("TP_OUT(%+.2f)" % m2["tp"])
    if (not unity) and c2["pk"] is not None and abs(c2["pk"] - CLICK_PEAK) > CLICK_TOL:
        flags.append("CLICK_OUT(%+.2f)" % c2["pk"])

    os.replace(tmp, dst_final)
    out["status"] = "OK"
    out["notes"] = ",".join(flags)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", required=True)
    ap.add_argument("--src", required=True)
    ap.add_argument("--dst", required=True)
    ap.add_argument("--report", default="normalize_report_v2.csv")
    ap.add_argument("--only", default="")
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()

    src_dir, dst_dir = Path(a.src), Path(a.dst)
    rows = [r for r in csv.DictReader(open(a.plan, encoding="utf-8-sig"))
            if r["mode"] in ("BUILD", "BUILD_R_UNITY")]
    if a.only:
        rows = [r for r in rows if a.only.lower() in r["dst_name"].lower()]
    print("%s: %d files, workers=%d" % ("EXECUTE" if a.execute else "DRY-RUN", len(rows), a.workers), flush=True)

    results, t0 = [], time.time()
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        for i, r in enumerate(ex.map(lambda row: build_one(row, src_dir, dst_dir, a.execute), rows), 1):
            results.append(r)
            print("[%d/%d] %-12s %-40s %s -> %s LUFS | TP %s | click %s %s" % (
                i, len(rows), r["status"], r["dst_name"][:38], r["before_music_lufs"],
                r["after_music_lufs"], r["after_music_tp"], r["after_click_pk"], r["notes"]), flush=True)

    fields = ["dst_name", "src_name", "mode", "status", "before_music_lufs", "before_music_tp",
              "before_click_pk", "after_music_lufs", "after_music_tp", "after_click_pk",
              "music_gain", "click_gain", "bitrate", "notes"]
    rep = Path(a.report)
    if not rep.is_absolute():
        rep = dst_dir / rep
    with open(rep, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(results)
    ok = sum(1 for r in results if r["status"] == "OK")
    print("\ndone in %.0fs | OK %d/%d | report: %s" % (time.time() - t0, ok, len(results), rep))


if __name__ == "__main__":
    main()
