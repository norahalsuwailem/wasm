#!/usr/bin/env python3
"""
build_map.py - Riyadh flood hotspots map + storm scenarios (Person 3).

Builds a self-contained HTML map of Riyadh flood hotspots (underpasses and
wadi crossings). Each hotspot gets a water depth over time, a status level
(L0-L3) and per-vehicle advice. A JSON file with the same data is written
next to the HTML so the dashboard / app can reuse it.

Two looks:
  --ui app     iPhone (iOS 26 style) app demo with a presenter panel (default)
  --ui review  plain map for the Day 1 location check (default for --source static)

Sources:
  --source storm   simulate a moving rain storm (no model needed)
  --source model   read the CV model outputs (CSV) instead of simulating
  --source static  only plot the hotspots (handy for the Day 1 location check)

Examples:
  python build_map.py --source storm
  python build_map.py --source storm --seed 3 --peak 25 --radius 10 --out riyadh_light.html
  python build_map.py --source storm --seed 7 --peak 60 --radius 18 --out riyadh_heavy.html
  python build_map.py --source model --pred model_predictions.csv --out riyadh_model.html
  python build_map.py --check            # print the hotspot list and warnings only

Only the Python standard library is used.
"""

import argparse
import csv
import json
import math
import random
import sys
from pathlib import Path

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

RIYADH_CENTER = (24.7136, 46.6753)
RIYADH_BBOX = (24.35, 46.35, 25.05, 47.05)  # lat_min, lon_min, lat_max, lon_max

# Depth levels in cm (Maghsoodifar et al. 2025, IJDRR 130:105805:
# Low 0.2-4, Medium 4-10, High 10-20, Closed > 20 cm).
LEVEL_BOUNDS_CM = [4.0, 10.0, 20.0]  # L0 < 4 <= L1 < 10 <= L2 < 20 <= L3
LEVEL_REPRESENTATIVE_CM = [2.0, 7.0, 15.0, 30.0]  # used when the model gives a level only

# Max safe depth per vehicle type (cm), based on Table 2 of the same paper
# (70% of ground clearance), taking conservative values:
#   small = sedan / compact (7.3-11.9 cm)   suv = SUV / jeep (10.5-17.8 cm)
#   truck = trucks; set at the closure line (20 cm) to stay conservative
#           (buses / large vehicles in the paper: 22.1-24.9 cm)
# Final values should be agreed with Civil Defense guidance.
VEHICLE_LIMITS_CM = {"small": 10.0, "suv": 15.0, "truck": 20.0}

# Simulated "official closure": depth >= this for N consecutive steps.
OFFICIAL_CLOSURE_CM = 30.0
OFFICIAL_CLOSURE_STEPS = 3

# Simple bucket model per hotspot type.
#   gain:  cm of water added per mm of rain (runoff collected from the area)
#   drain: cm removed per 5-minute step (pumps / drainage / outflow)
#   lag:   number of steps of rain averaged (wadis react later than underpasses)
TYPE_PARAMS = {
    "underpass":     {"gain": 1.0, "drain": 1.2, "lag": 1},
    "wadi_crossing": {"gain": 1.25, "drain": 1.1, "lag": 6},
}

TYPE_LABELS_AR = {"underpass": "نفق", "wadi_crossing": "عبور وادي"}

# App demo: the user's location and saved destinations. Each destination
# names the hotspot ("via") that its route crosses. Coordinates are
# approximate - adjust them after the Day 1 check.
USER_LOCATION = [24.6650, 46.7350]
# "alt" is the hotspot crossed by an alternative route (suggested when the
# main route is risky).
DESTINATIONS = [
    {"name": "الجامعة", "icon": "🎓", "lat": 24.7230, "lon": 46.6280, "via": "U03", "alt": "U05"},
    {"name": "العمل", "icon": "💼", "lat": 24.7650, "lon": 46.6420, "via": "U02", "alt": "U04"},
    {"name": "بيت الأهل", "icon": "🏠", "lat": 24.5560, "lon": 46.7080, "via": "U01", "alt": "U07"},
    {"name": "الدرعية", "icon": "🏛️", "lat": 24.7340, "lon": 46.5720, "via": "W01", "alt": "U04"},
    {"name": "البطحاء", "icon": "🛍️", "lat": 24.6330, "lon": 46.7180, "via": "W06", "alt": "U03"},
]


# ---------------------------------------------------------------------------
# Hotspots
# ---------------------------------------------------------------------------

def load_hotspots(path):
    """Read the hotspots CSV. Rows with check=wrong are skipped."""
    hotspots, skipped, warnings = [], [], []
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            row = {k.strip(): (v or "").strip() for k, v in row.items() if k}
            check = row.get("check", "needs_check") or "needs_check"
            if check == "wrong":
                skipped.append(row["id"])
                continue
            try:
                lat, lon = float(row["lat"]), float(row["lon"])
            except ValueError:
                warnings.append(f"{row.get('id')}: lat/lon is not a number, skipped")
                continue
            if row.get("type") not in TYPE_PARAMS:
                warnings.append(f"{row['id']}: unknown type '{row.get('type')}', using underpass")
                row["type"] = "underpass"
            la0, lo0, la1, lo1 = RIYADH_BBOX
            if not (la0 <= lat <= la1 and lo0 <= lon <= lo1):
                warnings.append(f"{row['id']}: ({lat}, {lon}) is outside Riyadh - check it")
            hotspots.append({
                "id": row["id"], "name": row.get("name_ar", row["id"]),
                "type": row["type"], "lat": lat, "lon": lon,
                "check": check, "notes": row.get("notes", ""),
            })

    # Duplicates / points too close to each other (< 150 m)
    for i, a in enumerate(hotspots):
        for b in hotspots[i + 1:]:
            if a["id"] == b["id"]:
                warnings.append(f"duplicate id {a['id']}")
            elif km_between(a["lat"], a["lon"], b["lat"], b["lon"]) < 0.15:
                warnings.append(f"{a['id']} and {b['id']} are less than 150 m apart")
    return hotspots, skipped, warnings


def km_between(lat1, lon1, lat2, lon2):
    dy = (lat2 - lat1) * 111.0
    dx = (lon2 - lon1) * 111.0 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(dx, dy)


def level_of(depth_cm):
    for i, bound in enumerate(LEVEL_BOUNDS_CM):
        if depth_cm < bound:
            return i
    return 3


# ---------------------------------------------------------------------------
# Storm simulation
# ---------------------------------------------------------------------------

def simulate_storm(hotspots, seed, peak, radius_km, duration_min, dt_min, horizon_min):
    """
    A rain cell enters from the west/south-west and crosses Riyadh.
    Intensity at a hotspot = peak * time_envelope * exp(-(d / radius)^2)  [mm/h]
    Water depth follows a bucket model: depth += gain * rain_mm - drain.
    The run is extended by `horizon_min` so a +1 h forecast exists for every
    displayed step.
    """
    rng = random.Random(seed)
    n = int((duration_min + horizon_min) / dt_min) + 1
    times = [i * dt_min for i in range(n)]

    # Storm track
    heading = math.radians(rng.uniform(-25, 25))       # 0 = moving east
    speed_kmh = rng.uniform(18, 32)
    start_offset_km = rng.uniform(22, 30)                # starts west of the centre
    lateral_km = rng.uniform(-8, 8)
    t_peak = rng.uniform(0.35, 0.5) * duration_min       # strongest around this time
    width = 0.28 * duration_min

    lat_c, lon_c = RIYADH_CENTER
    km_per_deg_lon = 111.0 * math.cos(math.radians(lat_c))
    x0 = -start_offset_km * math.cos(heading) - lateral_km * math.sin(heading)
    y0 = -start_offset_km * math.sin(heading) + lateral_km * math.cos(heading)

    track = []
    for t in times:
        dist = speed_kmh * t / 60.0
        x = x0 + dist * math.cos(heading)
        y = y0 + dist * math.sin(heading)
        env = math.exp(-((t - t_peak) / width) ** 2)
        track.append({
            "lat": round(lat_c + y / 111.0, 5),
            "lon": round(lon_c + x / km_per_deg_lon, 5),
            "radius_km": radius_km,
            "intensity": round(peak * env, 2),
        })

    rain, depth = {}, {}
    for h in hotspots:
        p = TYPE_PARAMS[h["type"]]
        sensitivity = rng.uniform(0.75, 1.3)  # local drainage quality differs
        r_series, d_series, d = [], [], 0.0
        for k, t in enumerate(times):
            s = track[k]
            dist = km_between(h["lat"], h["lon"], s["lat"], s["lon"])
            intensity = s["intensity"] * math.exp(-(dist / radius_km) ** 2)
            r_series.append(round(intensity, 2))
            window = r_series[max(0, k - p["lag"] + 1): k + 1]
            rain_mm = (sum(window) / len(window)) * dt_min / 60.0
            d = max(0.0, d + p["gain"] * sensitivity * rain_mm - p["drain"])
            d = min(d, 150.0)
            d_series.append(round(d, 1))
        rain[h["id"]] = r_series
        depth[h["id"]] = d_series

    meta = {"seed": seed, "peak_mmph": peak, "radius_km": radius_km,
            "speed_kmh": round(speed_kmh, 1), "heading_deg": round(math.degrees(heading), 1),
            "t_peak_min": round(t_peak)}
    return times, rain, depth, track, meta


# ---------------------------------------------------------------------------
# Model outputs (merge point with the CV model)
# ---------------------------------------------------------------------------

def load_model_predictions(path, hotspots, dt_min, duration_min, horizon_min):
    """
    CSV columns: hotspot_id, minute, and either depth_cm or level (L0-L3 / 0-3).
    Missing minutes are filled with the last known value.
    """
    n = int((duration_min + horizon_min) / dt_min) + 1
    times = [i * dt_min for i in range(n)]
    known = {h["id"]: {} for h in hotspots}
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            hid = row.get("hotspot_id", "").strip()
            if hid not in known:
                continue
            minute = int(float(row["minute"]))
            if row.get("depth_cm", "").strip():
                value = float(row["depth_cm"])
            else:
                lvl = row["level"].strip().upper().lstrip("L")
                value = LEVEL_REPRESENTATIVE_CM[int(lvl)]
            known[hid][minute] = value

    depth = {}
    for hid, points in known.items():
        series, last = [], 0.0
        for t in times:
            if t in points:
                last = points[t]
            series.append(round(last, 1))
        depth[hid] = series
    rain = {hid: [0.0] * n for hid in known}
    return times, rain, depth, [], {"source_file": str(path)}


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

def official_closures(depth_series):
    flags, run = [], 0
    for d in depth_series:
        run = run + 1 if d >= OFFICIAL_CLOSURE_CM else 0
        flags.append(1 if run >= OFFICIAL_CLOSURE_STEPS else 0)
    return flags


def build_payload(source, hotspots, times, rain, depth, track, meta, dt_min, duration_min, title,
                  app_name="وَسم", start_clock="16:00"):
    n_display = int(duration_min / dt_min) + 1
    ids = {h["id"] for h in hotspots}
    return {
        "title": title,
        "app_name": app_name,
        "start_clock": start_clock,
        "user_location": USER_LOCATION,
        "destinations": [d for d in DESTINATIONS if d["via"] in ids],
        "source": source,
        "meta": meta,
        "dt_min": dt_min,
        "n_display": n_display,
        "forecast_steps": int(60 / dt_min),
        "times_min": times,
        "level_bounds_cm": LEVEL_BOUNDS_CM,
        "vehicle_limits_cm": VEHICLE_LIMITS_CM,
        "hotspots": hotspots,
        "depth_cm": depth,
        "rain_mmph": rain,
        "official_closed": {hid: official_closures(s) for hid, s in depth.items()},
        "storm_track": track,
    }


def print_check(hotspots, skipped, warnings):
    print(f"\n{len(hotspots)} hotspots loaded, {len(skipped)} skipped (check=wrong)")
    print(f"{'id':5} {'type':14} {'check':12} {'lat':>9} {'lon':>9}  name")
    for h in hotspots:
        print(f"{h['id']:5} {h['type']:14} {h['check']:12} {h['lat']:9.4f} {h['lon']:9.4f}  {h['name']}")
    if warnings:
        print("\nWarnings:")
        for w in warnings:
            print("  -", w)
    pending = [h["id"] for h in hotspots if h["check"] == "needs_check"]
    if pending:
        print(f"\nStill to verify on the map ({len(pending)}): {', '.join(pending)}")


def print_summary(payload):
    n = payload["n_display"]
    print("\nStatus summary (displayed period):")
    for h in payload["hotspots"]:
        s = payload["depth_cm"][h["id"]][:n]
        mx = max(s)
        print(f"  {h['id']:5} max {mx:6.1f} cm  -> L{level_of(mx)}   {h['name']}")
    worst = [level_of(max(payload["depth_cm"][h["id"]][:n])) for h in payload["hotspots"]]
    print("  counts at peak: " + ", ".join(f"L{i}={worst.count(i)}" for i in range(4)))


def write_html(payload, out_path, ui="app"):
    name = "app_template.html" if ui == "app" else "review_template.html"
    template = Path(__file__).with_name(name).read_text(encoding="utf-8")
    data = json.dumps(payload, ensure_ascii=False)
    vendor = Path(__file__).with_name("vendor")
    leaflet_css = (vendor / "leaflet.css").read_text(encoding="utf-8")
    leaflet_js = (vendor / "leaflet.js").read_text(encoding="utf-8")
    # Leaflet is embedded so the map works even if a CDN is blocked.
    # Only the background map tiles need internet.
    html = (template.replace("/*__LEAFLET_CSS__*/", leaflet_css)
                    .replace("/*__LEAFLET_JS__*/", leaflet_js)
                    .replace("/*__DATA__*/null", data)
                    .replace("__TITLE__", payload["title"]))
    Path(out_path).write_text(html, encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Riyadh flood hotspots map and storm scenarios")
    ap.add_argument("--source", choices=["storm", "model", "static"], default="storm")
    ap.add_argument("--hotspots", default=str(Path(__file__).with_name("hotspots_riyadh.csv")))
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--peak", type=float, default=40.0, help="peak rain intensity, mm/h")
    ap.add_argument("--radius", type=float, default=14.0, help="storm radius, km")
    ap.add_argument("--duration", type=int, default=180, help="displayed period, minutes")
    ap.add_argument("--dt", type=int, default=5, help="time step, minutes")
    ap.add_argument("--pred", help="model predictions CSV (for --source model)")
    ap.add_argument("--title", default=None)
    ap.add_argument("--app-name", default="وَسم", help="name shown inside the iPhone app")
    ap.add_argument("--start-clock", default="16:00", help="clock time at minute 0 (HH:MM)")
    ap.add_argument("--ui", choices=["app", "review"], default=None,
                    help="app = iPhone app demo, review = plain map for checking locations "
                         "(default: review for --source static, app otherwise)")
    ap.add_argument("--out", default=None)
    ap.add_argument("--check", action="store_true", help="only print the hotspot check")
    args = ap.parse_args(argv)

    hotspots, skipped, warnings = load_hotspots(args.hotspots)
    print_check(hotspots, skipped, warnings)
    if args.check:
        return 0
    if not hotspots:
        print("No hotspots to map.", file=sys.stderr)
        return 1

    horizon = 60
    if args.source == "storm":
        times, rain, depth, track, meta = simulate_storm(
            hotspots, args.seed, args.peak, args.radius, args.duration, args.dt, horizon)
        title = args.title or f"عاصفة محاكاة - ذروة {args.peak:g} ملم/ساعة"
        out = args.out or "riyadh_storm.html"
    elif args.source == "model":
        if not args.pred:
            ap.error("--source model needs --pred <csv>")
        times, rain, depth, track, meta = load_model_predictions(
            args.pred, hotspots, args.dt, args.duration, horizon)
        title = args.title or "قراءات النموذج"
        out = args.out or "riyadh_model.html"
    else:
        n = int((args.duration + horizon) / args.dt) + 1
        times = [i * args.dt for i in range(n)]
        depth = {h["id"]: [0.0] * n for h in hotspots}
        rain = {h["id"]: [0.0] * n for h in hotspots}
        track, meta = [], {}
        title = args.title or "مواقع الرصد - مراجعة"
        out = args.out or "riyadh_hotspots.html"

    payload = build_payload(args.source, hotspots, times, rain, depth, track, meta,
                            args.dt, args.duration, title, args.app_name, args.start_clock)
    ui = args.ui or ("review" if args.source == "static" else "app")
    write_html(payload, out, ui)
    json_out = Path(out).with_suffix(".json")
    json_out.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    if args.source != "static":
        print_summary(payload)
    print(f"\nWrote {out} and {json_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
