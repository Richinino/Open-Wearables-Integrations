"""What the web shows of a stored day, as compact plain data for the MCP tools.

The input is a day exactly as `GET /v1/days` serves it (serve.py); nothing is recomputed from
raw data. The small rules that the web applies on top of the API (which sleep score the user
chose, Samsung's own number over owi's estimate, "≈" for estimates, the Slovak labels and
bands) are ported here from web/src/lib/*.ts and must stay in step with them:

- scores.ts          score values, estimate notes, bands, component labels
- detail-sleep.ts    sleep kinds, nightScore, lastNight
- detail-energy.ts   samsungEnergy, comparison (Pearson, MAE)
- day-values.ts      measured/derived/estimated values of distance, kcal, resting HR
- metrics.ts         averages, workout totals

Estimates are marked with `"approx": true` (the web's "≈"); Samsung's own numbers carry
`"source": "samsung"`.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

Day = Mapping[str, Any]

SLEEP_KINDS = ("performance", "apple", "samsung")
DEFAULT_SLEEP_KIND = "performance"
SLEEP_KIND_LABELS = {
    "performance": "Sleep Performance (WHOOP)",
    "apple": "Sleep Score (Apple)",
    "samsung": "Samsung Sleep Score",
}
MIN_CORRELATION_DAYS = 5
LEARNING_NOTE = "learning"
NEEDED_DEFAULT = 10
FLAT_CHANGE = 0.02  # a change under 2 % counts as "flat" in a trend

COMPONENT_LABELS = {
    "sleep": "spánok",
    "resting_hr": "pokojový tep",
    "activity_balance": "vyváženosť aktivity",
    "sleep_balance": "spánková bilancia",
    "previous_day_activity": "včerajšia aktivita",
    "recovery_index": "zotavenie v noci",
    "sleep_regularity": "pravidelnosť spánku",
    "hrv_balance": "variabilita tepu oproti vlastnému priemeru",
    "hours_vs_needed": "spánok oproti potrebe",
    "consistency": "pravidelnosť",
    "efficiency": "efektivita spánku",
    "duration": "dĺžka",
    "bedtime": "čas zaspatia",
    "interruptions": "prerušenia",
    "meet_daily_targets": "denné ciele",
    "stay_active": "menej sedenia",
    "training_volume": "objem tréningu",
    "training_frequency": "frekvencia tréningov",
    "move_every_hour": "pohyb každú hodinu",
    "recovery_time": "čas na oddych",
    "sleep_duration": "dĺžka spánku",
    "sleep_consistency": "pravidelnosť spánku",
    "steps": "kroky",
    "zone_1_3": "zóny 1–3",
    "zone_4_5": "zóny 4–5",
    "strength": "silový tréning",
    "vo2max": "VO2max",
    "lean_mass": "svalová hmota",
    "deep": "hlboký spánok",
    "rem": "REM spánok",
    "latency": "zaspávanie",
    "timing": "načasovanie spánku",
    "regularity": "pravidelnosť spánku",
    "load": "včerajšia záťaž",
    "night_hr": "nočný tep",
}
NOTE_TEXTS = {
    "estimate": "odhad",
    "too little history": "zatiaľ málo dát",
    "no data": "bez dát",
    "no sleep recorded": "spánok sa nezaznamenal",
    "no heart rate recorded": "tep sa nezaznamenal",
    "no sleep need from the day before": "chýba potreba spánku z predošlého dňa",
    "age missing": "chýba vek",
    "no sleep stages, no stage deductions": "bez fáz spánku",
    "learning": "učí sa",
}
WORKOUT_LABELS = {
    "running": "Beh",
    "trail_running": "Trailový beh",
    "treadmill": "Bežecký pás",
    "walking": "Chôdza",
    "hiking": "Turistika",
    "cycling": "Bicykel",
    "mountain_biking": "Horský bicykel",
    "indoor_cycling": "Stacionárny bicykel",
    "swimming": "Plávanie",
    "pool_swimming": "Plávanie",
    "open_water_swimming": "Plávanie vonku",
    "strength_training": "Silový tréning",
    "cardio_training": "Kardio",
    "yoga": "Joga",
    "pilates": "Pilates",
    "stretching": "Strečing",
    "soccer": "Futbal",
    "basketball": "Basketbal",
    "volleyball": "Volejbal",
    "tennis": "Tenis",
    "badminton": "Bedminton",
    "table_tennis": "Stolný tenis",
    "hockey": "Hokej",
    "floorball": "Florbal",
    "rowing": "Veslovanie",
    "dance": "Tanec",
    "alpine_skiing": "Lyžovanie",
    "downhill_skiing": "Lyžovanie",
    "cross_country_skiing": "Bežky",
    "snowboarding": "Snowboard",
    "ice_skating": "Korčuľovanie",
    "rock_climbing": "Lezenie",
    "indoor_climbing": "Lezenie",
    "bouldering": "Lezenie",
    "generic": "Tréning",
    "other": "Tréning",
    "sport": "Tréning",
}
STEPS_SOURCE_LABELS = {
    "samsung_health_total": "Samsung Health",
    "samsung_hourly": "Samsung (hodinové)",
    "phone": "Telefón",
}
CARDIO_LABELS = {
    "detraining": "pokles formy",
    "recovering": "zotavovanie",
    "maintaining": "udržiavanie",
    "productive": "produktívna záťaž",
    "overreaching": "preťaženie",
}
NIGHT_SIGNAL_LABELS = {"green": "zelená", "yellow": "žltá", "red": "červená"}


# ---------------------------------------------------------------------------------------
# small helpers


def num(value: Any) -> float | None:
    """A finite number or None; booleans and strings are not numbers."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value) if math.isfinite(value) else None


def rnd(value: Any, digits: int = 0) -> int | float | None:
    number = num(value)
    if number is None:
        return None
    return round(number) if digits == 0 else round(number, digits)


def clean(value: Any) -> Any:
    """Drop None values and empty objects so the JSON stays short; lists are kept."""
    if isinstance(value, dict):
        out = {key: clean(item) for key, item in value.items() if item is not None}
        return {key: item for key, item in out.items() if item != {}}
    if isinstance(value, list | tuple):
        return [clean(item) for item in value]
    return value


def parse_utc(text: Any) -> datetime | None:
    if not isinstance(text, str):
        return None
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None


def local_time(text: Any, tz: ZoneInfo) -> str | None:
    """An ISO instant as local `YYYY-MM-DDTHH:MM`."""
    moment = parse_utc(text)
    return moment.astimezone(tz).strftime("%Y-%m-%dT%H:%M") if moment else None


def note_text(note: Any) -> str | None:
    if not note:
        return None
    parts = []
    for part in (p.strip() for p in str(note).split(";")):
        if part.startswith("without "):
            names = ", ".join(COMPONENT_LABELS.get(p, p) for p in part[8:].split(", "))
            parts.append(f"bez: {names}")
        else:
            parts.append(NOTE_TEXTS.get(part, part))
    return "; ".join(parts)


def is_estimate(score: Mapping[str, Any] | None) -> bool:
    return bool(score) and "estimate" in [
        p.strip() for p in str((score or {}).get("note") or "").split(";")
    ]


def is_learning(score: Mapping[str, Any] | None) -> bool:
    return bool(score) and LEARNING_NOTE in [
        p.strip() for p in str((score or {}).get("note") or "").split(";")
    ]


def learning_text(score: Mapping[str, Any] | None) -> str | None:
    if not is_learning(score):
        return None
    components = (score or {}).get("components") or {}
    have = num(components.get("entries")) or 0
    need = num(components.get("needed"))
    gap = max(0, math.ceil((NEEDED_DEFAULT if need is None else need) - have))
    if gap == 0:
        return "učí sa"
    if gap == 1:
        return "učí sa, chýba ešte 1 zápis"
    if gap <= 4:
        return f"učí sa, chýbajú ešte {gap} zápisy"
    return f"učí sa, chýba ešte {gap} zápisov"


# ---------------------------------------------------------------------------------------
# bands (scores.ts)


def _pick(value: float | None, bands: Sequence[tuple[float, str]], last: str) -> str | None:
    if value is None:
        return None
    for start, label in bands:
        if value >= start:
            return label
    return last


def band(kind: str, value: Any) -> str | None:
    number = num(value)
    if kind == "strain":
        return _pick(
            number,
            [(18, "maximálna záťaž"), (14, "vysoká záťaž"), (10, "stredná záťaž")],
            "ľahká záťaž",
        )
    if kind == "readiness":
        return _pick(number, [(85, "optimálna"), (70, "dobrá"), (60, "slabšia")], "nízka")
    if kind == "performance":
        return _pick(number, [(85, "optimálny"), (70, "dostačujúci")], "slabý")
    if kind == "apple":
        rounded = None if number is None else round(number)
        return _pick(
            rounded,
            [(96, "veľmi vysoké"), (81, "vysoké"), (61, "v poriadku"), (41, "nízke")],
            "veľmi nízke",
        )
    if kind == "samsung":
        return _pick(number, [(90, "výborné"), (70, "dobré"), (50, "priemerné")], "slabé")
    if kind == "activity":
        return _pick(number, [(85, "optimálna"), (70, "dobrá")], "nízka")
    if kind == "day_score":
        return _pick(
            number, [(85, "výborný deň"), (70, "dobrý deň"), (60, "priemerný deň")], "slabší deň"
        )
    return None


# ---------------------------------------------------------------------------------------
# scores


def score_value(score: Mapping[str, Any] | None) -> float | None:
    return num((score or {}).get("value"))


def score_view(
    score: Mapping[str, Any] | None,
    kind: str,
    *,
    parts: bool = True,
    force_estimate: bool = False,
) -> dict[str, Any] | None:
    """One owi score: value (rounded), band, `approx` for an estimate, its parts and note."""
    if score is None:
        return None
    value = score_value(score)
    learning = learning_text(score)
    components: dict[str, Any] = {}
    if parts and not is_learning(score):
        for key, part in (score.get("components") or {}).items():
            if (rounded := rnd(part, 1)) is not None:
                components[COMPONENT_LABELS.get(key, key.replace("_", " "))] = rounded
    return {
        "value": rnd(value),
        "band": band(kind, value),
        "approx": True if value is not None and (force_estimate or is_estimate(score)) else None,
        "note": learning or note_text(score.get("note")),
        "parts": components,
    }


def sleep_kind(setting: Any) -> str:
    return setting if setting in SLEEP_KINDS else DEFAULT_SLEEP_KIND


def night_score(day: Day, kind: str) -> dict[str, Any]:
    """The night's number for a kind, as the web's nightScore: for Samsung its own number when
    it sent one, else owi's estimate."""
    scores = day.get("scores") or {}
    score = {
        "performance": scores.get("sleep_performance"),
        "apple": scores.get("apple_sleep"),
        "samsung": scores.get("samsung_sleep"),
    }[kind]
    sent = num((day.get("samsung_auto") or {}).get("sleep_score")) if kind == "samsung" else None
    if sent is not None:
        view = score_view(score, kind) or {}
        return {
            **view,
            "value": rnd(sent),
            "band": band(kind, sent),
            "approx": None,
            "source": "samsung",
            "note": None,
            "estimate_value": rnd(score_value(score)),
        }
    # Samsung's own estimate is always one, whatever its note says.
    view = score_view(score, kind, force_estimate=kind == "samsung") or {}
    if kind == "samsung":
        view["source"] = "estimate" if view.get("value") is not None else "none"
    return view


def energy_of(day: Day | None) -> dict[str, Any]:
    """Samsung Energy Score: its own number, else owi's estimate (approx), else nothing."""
    scores = (day or {}).get("scores") or {}
    score = scores.get("energy_score")
    estimate = score_value(score)
    sent = num(((day or {}).get("samsung_auto") or {}).get("energy_score"))
    if sent is not None:
        return {
            "value": rnd(sent),
            "source": "samsung",
            "estimate_value": rnd(estimate),
            "band": band("readiness", sent),
        }
    if estimate is not None:
        return {
            "value": rnd(estimate),
            "source": "estimate",
            "approx": True,
            "band": band("readiness", estimate),
        }
    return {
        "value": None,
        "source": "none",
        "reason": learning_text(score)
        or note_text((score or {}).get("note"))
        or "zatiaľ bez skóre",
    }


def readiness_of(day: Day | None) -> dict[str, Any] | None:
    score = ((day or {}).get("scores") or {}).get("readiness")
    return score_view(score, "readiness") if score is not None else None


# ---------------------------------------------------------------------------------------
# values with a source (day-values.ts)


def day_value(day: Day, metric: str) -> tuple[float | None, str | None]:
    """(value, source) of distance_m, active_kcal, total_kcal or resting_hr as the web picks
    them: the device's value when the day carries it, else the estimate."""
    fields = {
        "distance": ("distance_m", "distance_m_source", "distance_m_est"),
        "active_kcal": ("active_kcal", "active_kcal_source", "activity_kcal_est"),
        "total_kcal": ("total_kcal", "total_kcal_source", "total_kcal_est"),
        "resting_hr": ("resting_hr", "resting_hr_source", "hr_resting"),
    }
    field, source_field, fallback = fields[metric]
    if metric == "resting_hr":
        value = num(day.get(field))
        value = num(day.get(fallback)) if value is None else value
        if value is None:
            return None, None
        if day.get(field) is None:
            return value, "derived"
        return value, _source(day.get(source_field))
    if field in day:
        value = num(day.get(field))
        return value, _source(day.get(source_field)) if value is not None else None
    value = num(day.get(fallback))
    return value, "estimated" if value is not None else None


def _source(value: Any) -> str | None:
    return value if value in ("measured", "derived", "estimated") else None


def _with_source(value: float | None, source: str | None, digits: int = 0) -> dict[str, Any] | None:
    if value is None:
        return None
    return {
        "value": rnd(value, digits),
        "source": source,
        "approx": True if source == "estimated" else None,
    }


# ---------------------------------------------------------------------------------------
# sleep


def sleep_of(day: Day, kind: str, tz: ZoneInfo, *, detail: bool = False) -> dict[str, Any] | None:
    """The night that ended on this day, with the three sleep scores."""
    scores = day.get("scores") or {}
    has_sleep = num(day.get("sleep_minutes")) is not None or day.get("sleep_start")
    if not has_sleep:
        return None
    start, end = parse_utc(day.get("sleep_start")), parse_utc(day.get("sleep_end"))
    in_bed = (end - start).total_seconds() / 60 if start and end else None
    selected = night_score(day, kind)
    kinds = {name: night_score(day, name) for name in SLEEP_KINDS}
    if not detail:
        kinds = {
            name: {k: v for k, v in view.items() if k != "parts"} for name, view in kinds.items()
        }
    result: dict[str, Any] = {
        "night_ended_on": day.get("day"),
        "bedtime": local_time(day.get("sleep_start"), tz),
        "wake_time": local_time(day.get("sleep_end"), tz),
        "asleep_min": rnd(day.get("sleep_minutes")),
        "in_bed_min": rnd(in_bed),
        "stages_min": {
            "deep": rnd(day.get("sleep_deep_min")),
            "rem": rnd(day.get("sleep_rem_min")),
            "light": rnd(day.get("sleep_light_min")),
            "awake": rnd(day.get("sleep_awake_min")),
        },
        "nap_min": rnd(day.get("nap_minutes")),
        "score": {"kind": kind, "label": SLEEP_KIND_LABELS[kind], **selected},
        "scores": kinds,
        "need_for_next_night_min": rnd(scores.get("sleep_need_minutes")),
        "regularity_sri": rnd(scores.get("sleep_regularity"), 1),
        "hrv_ms": _hrv(day),
    }
    if detail:
        main, naps = split_timeline(day)
        result["timeline"] = [[local_hm(s, tz), local_hm(e, tz), stage] for s, e, stage in main]
        result["naps"] = [
            {
                "from": local_hm(s, tz),
                "to": local_hm(e, tz),
                "minutes": round((e - s).total_seconds() / 60),
            }
            for s, e in naps
        ]
    return result


def _hrv(day: Day) -> dict[str, Any] | None:
    value = num(day.get("hrv_ms"))
    if value is None:
        return None
    return {
        "value": rnd(value, 1),
        "kind": day.get("hrv_kind"),
        "source": _source(day.get("hrv_ms_source")),
    }


def local_hm(moment: datetime, tz: ZoneInfo) -> str:
    return moment.astimezone(tz).strftime("%H:%M")


EDGE = timedelta(minutes=2)
NAP_GAP = timedelta(minutes=30)


def split_timeline(
    day: Day,
) -> tuple[list[tuple[datetime, datetime, str]], list[tuple[datetime, datetime]]]:
    """Stages inside the main sleep, and the stretches outside it grouped into naps."""
    start, end = parse_utc(day.get("sleep_start")), parse_utc(day.get("sleep_end"))
    main: list[tuple[datetime, datetime, str]] = []
    rest: list[tuple[datetime, datetime]] = []
    for item in day.get("sleep_timeline") or []:
        s, e = parse_utc(item.get("start")), parse_utc(item.get("end"))
        if s is None or e is None:
            continue
        if start and end and s >= start - EDGE and e <= end + EDGE:
            main.append((s, e, str(item.get("stage"))))
        else:
            rest.append((s, e))
    naps: list[tuple[datetime, datetime]] = []
    for s, e in sorted(rest):
        if naps and s - naps[-1][1] <= NAP_GAP:
            naps[-1] = (naps[-1][0], max(naps[-1][1], e))
        else:
            naps.append((s, e))
    return sorted(main), naps


def last_night(days: Sequence[Day], date_: str) -> Day | None:
    """The newest day up to `date_` with a recorded main sleep (the night that ended then)."""
    for day in sorted(days, key=lambda d: str(d.get("day")), reverse=True):
        if str(day.get("day")) <= date_ and (
            num(day.get("sleep_minutes")) is not None or day.get("sleep_start")
        ):
            return day
    return None


# ---------------------------------------------------------------------------------------
# workouts


def workout_view(workout: Mapping[str, Any], tz: ZoneInfo) -> dict[str, Any]:
    kind = str(workout.get("type") or "").strip().lower()
    duration = num(workout.get("duration_s"))
    distance = num(workout.get("distance_m"))
    kcal = num(workout.get("kcal_est"))
    return {
        "day": workout.get("day"),
        "type": workout.get("type"),
        "label": WORKOUT_LABELS.get(kind, kind.replace("_", " ").capitalize() or "Tréning"),
        "start": local_time(workout.get("start"), tz),
        "end": local_time(workout.get("end"), tz),
        "duration_min": None if duration is None else round(duration / 60),
        "distance_km": None if distance is None else round(distance / 1000, 2),
        "hr_avg": rnd(workout.get("hr_avg")),
        "hr_max": rnd(workout.get("hr_max")),
        "hr_min": rnd(workout.get("hr_min")),
        "kcal": rnd(kcal),
        "kcal_approx": True if kcal is not None else None,  # estimated from heart rate
        "strain": rnd(workout.get("strain"), 1),
        "zones_min": {
            "light": rnd(workout.get("zone_light_min")),
            "moderate": rnd(workout.get("zone_moderate_min")),
            "vigorous": rnd(workout.get("zone_vigorous_min")),
        },
        "source": workout.get("source"),
    }


def workouts_of(days: Sequence[Day], tz: ZoneInfo) -> list[dict[str, Any]]:
    """Every workout, newest first."""
    found = [w for day in days for w in day.get("workouts") or []]
    found.sort(key=lambda w: (str(w.get("start")), str(w.get("id"))), reverse=True)
    return [workout_view(w, tz) for w in found]


def workout_totals(views: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    by_type: dict[str, dict[str, Any]] = {}
    for view in views:
        entry = by_type.setdefault(
            str(view.get("label")), {"type": view.get("label"), "count": 0, "minutes": 0}
        )
        entry["count"] += 1
        entry["minutes"] += view.get("duration_min") or 0
    distance = [v["distance_km"] for v in views if v.get("distance_km") is not None]
    kcal = [v["kcal"] for v in views if v.get("kcal") is not None]
    return {
        "count": len(views),
        "minutes": sum(v.get("duration_min") or 0 for v in views),
        "distance_km": round(sum(distance), 2) if distance else None,
        "kcal": sum(kcal) if kcal else None,
        "kcal_approx": True if kcal else None,
        "by_type": sorted(by_type.values(), key=lambda e: (-e["count"], str(e["type"]))),
    }


# ---------------------------------------------------------------------------------------
# a whole day


def day_view(day: Day, kind: str, tz: ZoneInfo, *, detail: bool = False) -> dict[str, Any]:
    """Everything the web shows for one day."""
    scores = day.get("scores") or {}
    distance, distance_source = day_value(day, "distance")
    active, active_source = day_value(day, "active_kcal")
    total, total_source = day_value(day, "total_kcal")
    resting, resting_source = day_value(day, "resting_hr")
    cardio = scores.get("cardio_load") or {}
    signal = scores.get("night_signal") or {}
    steps_source = day.get("steps_source")
    active_min = num(day.get("active_minutes_est"))
    view = {
        "date": day.get("day"),
        "complete": day.get("complete"),
        "sleep": sleep_of(day, kind, tz, detail=detail),
        "energy": energy_of(day),
        "readiness": readiness_of(day),
        "activity_score": score_view(scores.get("activity"), "activity", parts=detail),
        "day_score": {
            "value": rnd(scores.get("day_score")),
            "band": band("day_score", scores.get("day_score")),
        }
        if num(scores.get("day_score")) is not None
        else None,
        "strain": {
            "value": rnd(scores.get("strain"), 1),
            "band": band("strain", scores.get("strain")),
        }
        if num(scores.get("strain")) is not None
        else None,
        "steps": None
        if num(day.get("steps")) is None
        else {
            "value": rnd(day.get("steps")),
            "source": steps_source,
            "source_label": STEPS_SOURCE_LABELS.get(str(steps_source)),
        },
        "distance_km": _with_source(
            None if distance is None else distance / 1000, distance_source, 2
        ),
        "active_kcal": _with_source(active, active_source),
        "total_kcal": _with_source(total, total_source),
        "basal_kcal": rnd(day.get("basal_kcal")),
        "active_min": None if active_min is None else {"value": round(active_min), "approx": True},
        "heart": {
            "resting_hr": _with_source(resting, resting_source),
            "hr_avg": rnd(day.get("hr_avg")),
            "hr_max": rnd(day.get("hr_max")),
            "hr_min": rnd(day.get("hr_min")),
            "hrv": _hrv(day),
            "zones_min": {
                "light": rnd(day.get("zone_light_min")),
                "moderate": rnd(day.get("zone_moderate_min")),
                "vigorous": rnd(day.get("zone_vigorous_min")),
            },
        },
        "load": {
            "cardio_status": CARDIO_LABELS.get(str(cardio.get("status"))),
            "strain_7d": rnd(cardio.get("strain_7d")),
            "tolerance_28d": rnd(cardio.get("tolerance_28d")),
            "night_signal": NIGHT_SIGNAL_LABELS.get(str(signal.get("level"))),
        },
        "long_term": {
            "vo2max": rnd(scores.get("vo2max"), 1),
            "whoop_age": rnd(score_value(scores.get("whoop_age")), 1),
        },
        "workouts": [
            workout_view(w, tz)
            for w in sorted(day.get("workouts") or [], key=lambda w: str(w.get("start")))
        ],
        "samsung_entry": _entry(day.get("samsung")),
    }
    if not detail:
        view["load"] = clean(view["load"])
    return view


def _entry(entry: Any) -> dict[str, Any] | None:
    """The numbers the user copied from Samsung Health by hand."""
    if not isinstance(entry, Mapping) or entry.get("saved_at") is None:
        return None
    return {k: v for k, v in entry.items() if k not in ("day", "saved_at")}


# ---------------------------------------------------------------------------------------
# metrics for rows, trends and the energy comparison


@dataclass(frozen=True)
class Metric:
    name: str
    unit: str
    description: str
    get: Callable[[Day, str], tuple[float | None, bool]]  # (value, approx)
    cumulative: bool = False  # a partial (running) day is left out of averages


def _score_getter(path: str) -> Callable[[Day, str], tuple[float | None, bool]]:
    def get(day: Day, _kind: str) -> tuple[float | None, bool]:
        score = (day.get("scores") or {}).get(path)
        return score_value(score), is_estimate(score)

    return get


def _plain(field: str, scale: float = 1.0) -> Callable[[Day, str], tuple[float | None, bool]]:
    def get(day: Day, _kind: str) -> tuple[float | None, bool]:
        value = num(day.get(field))
        return (None if value is None else value * scale), False

    return get


def _scores_plain(field: str) -> Callable[[Day, str], tuple[float | None, bool]]:
    def get(day: Day, _kind: str) -> tuple[float | None, bool]:
        return num((day.get("scores") or {}).get(field)), False

    return get


def _valued(metric: str, scale: float = 1.0) -> Callable[[Day, str], tuple[float | None, bool]]:
    def get(day: Day, _kind: str) -> tuple[float | None, bool]:
        value, source = day_value(day, metric)
        return (None if value is None else value * scale), source == "estimated"

    return get


def _chosen_sleep(day: Day, kind: str) -> tuple[float | None, bool]:
    view = night_score(day, kind)
    return num(view.get("value")), bool(view.get("approx"))


def _samsung_sleep(day: Day, _kind: str) -> tuple[float | None, bool]:
    view = night_score(day, "samsung")
    return num(view.get("value")), bool(view.get("approx"))


def _energy(day: Day, _kind: str) -> tuple[float | None, bool]:
    view = energy_of(day)
    return num(view.get("value")), bool(view.get("approx"))


def _in_bed(day: Day, _kind: str) -> tuple[float | None, bool]:
    start, end = parse_utc(day.get("sleep_start")), parse_utc(day.get("sleep_end"))
    return ((end - start).total_seconds() / 60 if start and end else None), False


def _workout_count(day: Day, _kind: str) -> tuple[float | None, bool]:
    return float(len(day.get("workouts") or [])), False


def _workout_minutes(day: Day, _kind: str) -> tuple[float | None, bool]:
    return sum((num(w.get("duration_s")) or 0) for w in day.get("workouts") or []) / 60, False


def _hrv_value(day: Day, _kind: str) -> tuple[float | None, bool]:
    return num(day.get("hrv_ms")), False


def _active_min(day: Day, _kind: str) -> tuple[float | None, bool]:
    value = num(day.get("active_minutes_est"))
    return value, value is not None


METRICS: dict[str, Metric] = {
    m.name: m
    for m in (
        Metric(
            "sleep_minutes",
            "min",
            "Čas spánku (bez bdenia), noc, ktorá skončila v tento deň.",
            _plain("sleep_minutes"),
        ),
        Metric("in_bed_minutes", "min", "Čas v posteli od zaspatia po vstanie.", _in_bed),
        Metric("deep_minutes", "min", "Hlboký spánok.", _plain("sleep_deep_min")),
        Metric("rem_minutes", "min", "REM spánok.", _plain("sleep_rem_min")),
        Metric("light_minutes", "min", "Ľahký spánok.", _plain("sleep_light_min")),
        Metric("awake_minutes", "min", "Bdenie po zaspaní.", _plain("sleep_awake_min")),
        Metric("nap_minutes", "min", "Zdriemnutia počas dňa.", _plain("nap_minutes")),
        Metric(
            "sleep_score",
            "0-100",
            "Skóre spánku podľa nastavenia používateľa (Sleep Performance, Apple alebo Samsung).",
            _chosen_sleep,
        ),
        Metric(
            "sleep_performance",
            "0-100",
            "Sleep Performance (WHOOP-štýl): koľko z potrebného spánku si naspal.",
            _score_getter("sleep_performance"),
        ),
        Metric(
            "sleep_apple",
            "0-100",
            "Sleep Score v štýle Apple (odhad owi).",
            _score_getter("apple_sleep"),
        ),
        Metric(
            "sleep_samsung",
            "0-100",
            "Samsung Sleep Score: vlastné číslo Samsungu, inak odhad owi.",
            _samsung_sleep,
        ),
        Metric(
            "sleep_need_minutes",
            "min",
            "Potreba spánku na nasledujúcu noc.",
            _scores_plain("sleep_need_minutes"),
        ),
        Metric(
            "sleep_regularity",
            "-100..100",
            "Sleep Regularity Index za 14 dní.",
            _scores_plain("sleep_regularity"),
        ),
        Metric(
            "energy_score",
            "0-100",
            "Samsung Energy Score: vlastné číslo Samsungu, inak odhad owi (approx).",
            _energy,
        ),
        Metric(
            "readiness",
            "0-100",
            "Pripravenosť (Readiness, Oura-štýl, približná).",
            _score_getter("readiness"),
        ),
        Metric("activity_score", "0-100", "Aktivita (Oura-štýl).", _score_getter("activity")),
        Metric(
            "day_score",
            "0-100",
            "Skóre dňa: priemer pripravenosti, výkonu spánku a aktivity.",
            _scores_plain("day_score"),
        ),
        Metric("strain", "0-21", "Záťaž dňa (WHOOP-štýl).", _scores_plain("strain"), True),
        Metric("steps", "kroky", "Kroky za deň.", _plain("steps"), True),
        Metric(
            "distance_km",
            "km",
            "Vzdialenosť za deň (zariadenie, inak odhad).",
            _valued("distance", 0.001),
            True,
        ),
        Metric(
            "active_kcal",
            "kcal",
            "Aktívne kalórie (zariadenie, inak odhad).",
            _valued("active_kcal"),
            True,
        ),
        Metric(
            "total_kcal",
            "kcal",
            "Celkové kalórie (zariadenie, inak odhad).",
            _valued("total_kcal"),
            True,
        ),
        Metric("active_minutes", "min", "Aktívne minúty (odhad z tepu).", _active_min, True),
        Metric("resting_hr", "bpm", "Pokojový tep.", _valued("resting_hr")),
        Metric(
            "hrv_ms", "ms", "HRV z hlavného spánku (RMSSD alebo SDNN, pozri get_day).", _hrv_value
        ),
        Metric("hr_avg", "bpm", "Priemerný tep dňa.", _plain("hr_avg")),
        Metric("hr_max", "bpm", "Najvyšší tep dňa.", _plain("hr_max")),
        Metric("vo2max", "ml/kg/min", "VO2max (odhad hodiniek).", _scores_plain("vo2max")),
        Metric("workout_count", "počet", "Počet tréningov v deň.", _workout_count),
        Metric("workout_minutes", "min", "Súčet minút tréningov v deň.", _workout_minutes),
    )
}
DEFAULT_ROW_METRICS = (
    "sleep_minutes",
    "sleep_score",
    "energy_score",
    "readiness",
    "steps",
    "resting_hr",
    "strain",
    "workout_count",
)


def metric_value(day: Day | None, name: str, kind: str) -> tuple[float | None, bool]:
    if day is None:
        return None, False
    value, approximate = METRICS[name].get(day, kind)
    return value, approximate and value is not None


def _fmt(value: float | None) -> int | float | None:
    if value is None:
        return None
    return (
        round(value)
        if abs(value) >= 100
        else round(value, 1)
        if value != round(value)
        else int(value)
    )


def rows_of(
    days: Sequence[Day], first: date, last: date, names: Sequence[str], kind: str
) -> list[dict[str, Any]]:
    """One compact row per calendar day with data; `approx` lists the estimated columns."""
    by_day = {str(d.get("day")): d for d in days}
    rows = []
    for offset in range((last - first).days + 1):
        key = (first + timedelta(days=offset)).isoformat()
        day = by_day.get(key)
        if day is None:
            continue
        row: dict[str, Any] = {"date": key}
        approximate = []
        for name in names:
            value, approx_ = metric_value(day, name, kind)
            if value is not None:
                row[name] = _fmt(value)
                if approx_:
                    approximate.append(name)
        if day.get("complete") is False:
            row["partial"] = True
        if approximate:
            row["approx"] = approximate
        rows.append(row)
    return rows


# ---------------------------------------------------------------------------------------
# trends and comparison


def pearson(xs: Sequence[float], ys: Sequence[float]) -> float | None:
    n = min(len(xs), len(ys))
    if n < 2:
        return None
    mean_x, mean_y = sum(xs[:n]) / n, sum(ys[:n]) / n
    cov = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys, strict=False))
    var_x = sum((x - mean_x) ** 2 for x in xs[:n])
    var_y = sum((y - mean_y) ** 2 for y in ys[:n])
    if var_x == 0 or var_y == 0:
        return None
    return max(-1.0, min(1.0, cov / math.sqrt(var_x * var_y)))


def _mean(values: Sequence[float]) -> float | None:
    return sum(values) / len(values) if values else None


def series_of(
    days: Sequence[Day], first: date, last: date, name: str, kind: str
) -> list[tuple[str, float | None, bool]]:
    """(day, value, approx) for each calendar day; running days leave out cumulative metrics."""
    by_day = {str(d.get("day")): d for d in days}
    out = []
    for offset in range((last - first).days + 1):
        key = (first + timedelta(days=offset)).isoformat()
        day = by_day.get(key)
        value, approximate = metric_value(day, name, kind)
        if day is not None and METRICS[name].cumulative and day.get("complete") is False:
            value, approximate = None, False
        out.append((key, value, approximate))
    return out


def trend_view(days: Sequence[Day], name: str, end: date, length: int, kind: str) -> dict[str, Any]:
    """Average, extremes and direction over `length` days ending at `end`, against the
    `length` days before (the web's period summary)."""
    first = end - timedelta(days=length - 1)
    current = series_of(days, first, end, name, kind)
    previous = series_of(
        days, first - timedelta(days=length), first - timedelta(days=1), name, kind
    )
    values = [(d, v) for d, v, _ in current if v is not None]
    previous_values = [v for _, v, _ in previous if v is not None]
    average = _mean([v for _, v in values])
    previous_average = _mean(previous_values)
    change = (
        (average - previous_average) / previous_average
        if average is not None and previous_average not in (None, 0)
        else None
    )
    direction = None
    if change is not None:
        direction = "flat" if abs(change) < FLAT_CHANGE else "up" if change > 0 else "down"
    low = min(values, key=lambda item: item[1]) if values else None
    high = max(values, key=lambda item: item[1]) if values else None
    return {
        "metric": name,
        "unit": METRICS[name].unit,
        "from": first.isoformat(),
        "to": end.isoformat(),
        "days_with_data": len(values),
        "average": _fmt(average),
        "min": None if low is None else {"value": _fmt(low[1]), "date": low[0]},
        "max": None if high is None else {"value": _fmt(high[1]), "date": high[0]},
        "previous_average": _fmt(previous_average),
        "change_pct": None if change is None else round(change * 100, 1),
        "trend": direction,
        "approx": True if any(a for _, v, a in current if v is not None) else None,
    }


def energy_points(days: Sequence[Day], first: date, last: date) -> list[dict[str, Any]]:
    by_day = {str(d.get("day")): d for d in days}
    points = []
    for offset in range((last - first).days + 1):
        key = (first + timedelta(days=offset)).isoformat()
        day = by_day.get(key)
        if day is None:
            continue
        energy = energy_of(day)
        readiness = score_value((day.get("scores") or {}).get("readiness"))
        points.append(
            {
                "date": key,
                "samsung_energy": energy.get("value"),
                "source": energy.get("source"),
                "approx": energy.get("approx"),
                "readiness": rnd(readiness),
            }
        )
    return points


def compare(points: Sequence[Mapping[str, Any]], only_sent: bool = True) -> dict[str, Any]:
    """Samsung against Readiness on days with both; with `only_sent` only days Samsung sent its
    own number (two different methods, not owi's two estimates)."""
    both = [
        (float(p["readiness"]), float(p["samsung_energy"]))
        for p in points
        if p.get("readiness") is not None
        and p.get("samsung_energy") is not None
        and (not only_sent or p.get("source") == "samsung")
    ]
    if not both:
        return {"days": 0}
    diffs = [s - r for r, s in both]
    correlation = (
        pearson([r for r, _ in both], [s for _, s in both])
        if len(both) >= MIN_CORRELATION_DAYS
        else None
    )
    return {
        "days": len(both),
        "mean_difference": rnd(_mean(diffs), 1),  # Samsung minus Readiness
        "mae": rnd(_mean([abs(d) for d in diffs]), 1),
        "correlation": None if correlation is None else round(correlation, 2),
    }
