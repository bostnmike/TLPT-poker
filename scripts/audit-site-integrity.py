#!/usr/bin/env python3

"""Independent, source-to-page integrity audit for the TLPT static site.

This deliberately recomputes the important outputs from parsed event rows
instead of trusting the generated site-data file. It is intended to catch
stale generated files, incomplete pipeline runs, arithmetic regressions,
broken card ledgers, knockout drift, and missing page assets/links.
"""

from __future__ import annotations

import json
import math
import re
import subprocess
import importlib.util
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from audit_optional_bounties import audit_optional_event


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
RAW_DIR = DATA / "raw" / "events"
PARSED_DIR = DATA / "parsed" / "events"
SITE_DATA_PATH = DATA / "generated" / "site-data.json"
REPORT_PATH = DATA / "generated" / "integrity-report.json"
EVENT_FINANCIALS_PATH = DATA / "event-financials.json"

CORE_KEYS = (
    "entries", "buyIns", "rebuys", "hits", "timesPlaced", "bubbles",
    "profit", "totalCost", "totalWinnings", "settlementAdjustment"
)
BOUNTY_KEYS = (
    "bountiesWon",
    "bountyPaid",
    "bountyCollected",
    "bountyRetained",
    "bountyWinnings",
    "bountyNet",
)
MONEY_KEYS = {'profit', 'totalCost', 'totalWinnings', 'settlementAdjustment', *BOUNTY_KEYS} - {'bountiesWon'}
NORMALIZED_KEYS = ("roi", "luckIndex", "clutchRaw", "aggressionRaw", "survivorRaw")
CARD_MILESTONES = (10, 25, 50, 75, 100)
CREW_ELIGIBLE_MIN = 3
PROVISIONAL_MIN = CREW_ELIGIBLE_MIN
ESTABLISHED_MIN = 5
CARD_OVERALL_MIN_RATING = 40
CARD_OVERALL_MAX_RATING = 97
CARD_OVERALL_BASELINE_POWER = 160.0
CARD_OVERALL_BASELINE_RATING = 70.0
CARD_OVERALL_POWER_PER_RATING = 4.5
CARD_OVERALL_CONFIDENCE_APPEARANCES = 5.0
POWER_INDEX_MODEL_VERSION = 3
CAREER_POWER_BENCHMARKS = {
    "roi": (-1.0, 6.0),
    "luckIndex": (-112.8, 1042.5),
    "clutchRaw": (0.0, 1.0),
    "aggressionRaw": (0.0, 6.0),
    "survivorRaw": (0.24333333333333337, 2.0),
}
FORM_POWER_BENCHMARKS = {
    "roi": (-1.0, 6.0),
    "luckIndex": (-133.4, 187.1),
    "clutchRaw": (0.0, 1.0),
    "aggressionRaw": (0.0, 6.0),
    "survivorRaw": (0.15, 2.0),
}
CAREER_LUCK_PROXY_BASELINE = 0.7136533687409953
FORM_LUCK_PROXY_BASELINE = 0.6785963274198568
HALL_PERCENTAGE = 0.25
HALL_MIN_EVENTS = 10
CARD_FIXED_ORDER = {
    "rookie": (0, 99),
    "hall-tax-collector": (4, 0),
    "hall-direct-deposit": (4, 1),
    "hall-billing-department": (4, 2),
    "infamy-boy-in-the-bubble": (4, 3),
    "leader-profit": (3, 10),
    "leader-knockouts": (3, 11),
    "leader-roi": (3, 12),
    "leader-cash-rate": (3, 13),
    "leader-bounties": (3, 14),
}


def hall_minimum_appearances(event_count):
    """Mirror the published dynamic Hall threshold independently."""
    return max(math.ceil(event_count * HALL_PERCENTAGE), HALL_MIN_EVENTS)


def card_prestige_key(card):
    card_id = str(card.get("id", ""))
    if card_id in CARD_FIXED_ORDER:
        priority, order = CARD_FIXED_ORDER[card_id]
    elif re.fullmatch(r"heater-\d+", card_id):
        priority, order = 2, 20
    elif re.fullmatch(r"milestone-(10|25|50|75|100)", card_id):
        priority, order = 1, 100 - int(card_id.split("-")[-1])
    else:
        return None
    return (-priority, order, str(card.get("earnedDate", "")), card_id)


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def deep_equal(left, right, tolerance=1e-6):
    if isinstance(left, bool) or isinstance(right, bool):
        return left is right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return abs(float(left) - float(right)) <= tolerance
    if type(left) is not type(right):
        return False
    if isinstance(left, dict):
        return set(left) == set(right) and all(
            deep_equal(left[key], right[key], tolerance) for key in left
        )
    if isinstance(left, list):
        return len(left) == len(right) and all(
            deep_equal(a, b, tolerance) for a, b in zip(left, right)
        )
    return left == right


class Audit:
    def __init__(self):
        self.checks = Counter()
        self.errors = []
        self.warnings = []

    def check(self, condition, section, message):
        self.checks[section] += 1
        if not condition:
            self.errors.append({"section": section, "message": message})
        return bool(condition)

    def warn(self, section, message):
        self.warnings.append({"section": section, "message": message})


def money_number(value):
    return int(value) if value == int(value) else float(value)


def tournament_breakdown(record):
    # Recompute the prize-only ledger from combined totals independently.
    cost = Decimal(str(record.get('totalCost', 0))) - Decimal(str(record.get('bountyPaid', 0)))
    winnings = (Decimal(str(record.get('totalWinnings', 0))) - Decimal(str(record.get('bountyWinnings', 0)))
                - Decimal(str(record.get('settlementAdjustment', 0))))
    return {"tournamentCost": money_number(cost), "tournamentWinnings": money_number(winnings),
            "tournamentProfit": money_number(winnings - cost)}


def empty_player(meta):
    return {
        "name": meta["name"],
        "slug": meta["slug"],
        "image": meta["image"],
        "notes": meta.get("notes", ""),
        **{key: 0 for key in CORE_KEYS},
        **{key: 0 for key in BOUNTY_KEYS},
        **tournament_breakdown({}),
        "roi": 0.0,
        "cashRate": 0.0,
        "bubbleRate": 0.0,
        "hitRate": 0.0,
        "expectedProfit": 0.0,
        "luckIndex": 0.0,
        "clutchIndex": 0.0,
        "aggressionIndex": 0.0,
        "survivorIndex": 0.0,
        "tiltIndex": 0.0,
        "trueSkillScore": 0.0,
    }


def normalize(records, key, bounds):
    low, high = bounds
    if high <= low:
        raise ValueError(f"Invalid fixed benchmark for {key}: {bounds}")
    for record in records:
        normalized = 100 * (float(record.get(key, 0)) - low) / (high - low)
        record[f"{key}_norm"] = max(0.0, min(100.0, normalized))


def finalize_metrics(
    records,
    benchmarks=CAREER_POWER_BENCHMARKS,
    luck_proxy_baseline=CAREER_LUCK_PROXY_BASELINE,
):
    """Independent implementation of the published career/window formula."""
    for player in records:
        cost = float(player["totalCost"])
        buy_ins = float(player["buyIns"])
        entries = float(player["entries"])
        player["roi"] = player["profit"] / cost if cost else 0.0
        player["cashRate"] = player["timesPlaced"] / buy_ins if buy_ins else 0.0
        player["bubbleRate"] = player["bubbles"] / buy_ins if buy_ins else 0.0
        player["hitRate"] = player["hits"] / entries if entries else 0.0
        player["luckProxy"] = (
            0.40 * player["cashRate"]
            + 0.20 * player["hitRate"]
            + 0.40 * (1 - player["bubbleRate"])
        )

    for player in records:
        proxy_delta = player["luckProxy"] - luck_proxy_baseline
        expected_roi = max(-0.75, min(1.50, proxy_delta * 2.5))
        player["expectedProfit"] = round(player["totalCost"] * expected_roi, 1)
        player["luckIndex"] = round(player["profit"] - player["expectedProfit"], 1)

        buy_ins = max(player["buyIns"], 1)
        rebuy_rate = player["rebuys"] / buy_ins
        player["clutchRaw"] = player["timesPlaced"] / buy_ins
        player["aggressionRaw"] = player["hits"] / max(player["entries"], 1)
        player["survivorRaw"] = (
            0.55 * player["cashRate"]
            + 0.25 * (1 - player["bubbleRate"])
            + 0.20 * player["hitRate"]
        )
        base_composure = 100 * (
            1 - (0.70 * rebuy_rate + 0.30 * player["bubbleRate"])
        )
        sample_factor = min(player["buyIns"], 8) / 8.0
        direct = 50 + (base_composure - 50) * sample_factor
        player["tiltScoreDirect"] = max(0.0, min(100.0, direct))
        player["tiltIndex"] = round(player["tiltScoreDirect"], 1)

    for key in NORMALIZED_KEYS:
        normalize(records, key, benchmarks[key])

    for player in records:
        player["clutchIndex"] = player["clutchRaw_norm"]
        player["aggressionIndex"] = player["aggressionRaw_norm"]
        player["survivorIndex"] = player["survivorRaw_norm"]
        player["trueSkillScore"] = (
            player["roi_norm"] * 1.4
            + player["clutchIndex"] * 1.2
            + player["aggressionIndex"]
            + player["survivorIndex"]
            + player["luckIndex_norm"] * 0.5
            + player["tiltIndex"] * 0.8
            + min(10, player["buyIns"])
        )
        player.pop("luckProxy", None)
    return records


def finalize_career_metrics(records):
    for record in records:
        record.update(tournament_breakdown(record))
    # Independent career calculation excluding metadata-only zero-game players.
    active = [
        player for player in records
        if int(player.get("buyIns", 0) or 0) > 0
    ]
    inactive = [
        player for player in records
        if int(player.get("buyIns", 0) or 0) <= 0
    ]

    for player in inactive:
        for key in (
            "roi", "cashRate", "bubbleRate", "hitRate",
            "expectedProfit", "luckIndex",
            "clutchRaw", "aggressionRaw", "survivorRaw",
            "tiltScoreDirect", "tiltIndex", "trueSkillScore",
            "roi_norm", "luckIndex_norm", "clutchRaw_norm",
            "aggressionRaw_norm", "survivorRaw_norm",
            "clutchIndex", "aggressionIndex", "survivorIndex",
        ):
            player[key] = 0.0
        player["tier"] = "C"

    if not active:
        return records

    for player in active:
        cost = float(player["totalCost"])
        buy_in = float(player["buyIns"])
        entries = float(player["entries"])
        player["roi"] = player["profit"] / cost if cost else 0.0
        player["cashRate"] = player["timesPlaced"] / buy_in if buy_in else 0.0
        player["bubbleRate"] = player["bubbles"] / buy_in if buy_in else 0.0
        player["hitRate"] = player["hits"] / entries if entries else 0.0
        player["luckProxy"] = (
            0.40 * player["cashRate"]
            + 0.20 * player["hitRate"]
            + 0.40 * (1 - player["bubbleRate"])
        )

    for player in active:
        proxy_delta = player["luckProxy"] - CAREER_LUCK_PROXY_BASELINE
        expected_roi = max(-0.75, min(1.50, proxy_delta * 2.5))
        player["expectedProfit"] = round(player["totalCost"] * expected_roi, 1)
        player["luckIndex"] = round(player["profit"] - player["expectedProfit"], 1)

        buy_in = max(player["buyIns"], 1)
        rebuy_rate = player["rebuys"] / buy_in
        player["clutchRaw"] = player["timesPlaced"] / buy_in
        player["aggressionRaw"] = player["hits"] / max(player["entries"], 1)
        player["survivorRaw"] = (
            0.55 * player["cashRate"]
            + 0.25 * (1 - player["bubbleRate"])
            + 0.20 * player["hitRate"]
        )
        base_composure = 100 * (
            1 - (0.70 * rebuy_rate + 0.30 * player["bubbleRate"])
        )
        sample_factor = min(player["buyIns"], 8) / 8.0
        direct = 50 + (base_composure - 50) * sample_factor
        player["tiltScoreDirect"] = max(0.0, min(100.0, direct))
        player["tiltIndex"] = round(player["tiltScoreDirect"], 1)

    for key in NORMALIZED_KEYS:
        normalize(active, key, CAREER_POWER_BENCHMARKS[key])

    for player in active:
        player["clutchIndex"] = player["clutchRaw_norm"]
        player["aggressionIndex"] = player["aggressionRaw_norm"]
        player["survivorIndex"] = player["survivorRaw_norm"]
        player["trueSkillScore"] = (
            player["roi_norm"] * 1.4
            + player["clutchIndex"] * 1.2
            + player["aggressionIndex"]
            + player["survivorIndex"]
            + player["luckIndex_norm"] * 0.5
            + player["tiltIndex"] * 0.8
            + min(10, player["buyIns"])
        )
        player.pop("luckProxy", None)

    ranked = sorted(active, key=lambda player: -player["trueSkillScore"])
    for index, player in enumerate(ranked):
        percentile = index / max(len(ranked) - 1, 1)
        player["tier"] = (
            "S" if percentile <= 0.15
            else "A" if percentile <= 0.35
            else "B" if percentile <= 0.65
            else "C"
        )

    return records


def tier_score(player):
    buy_ins = float(player.get("buyIns", 0))
    if buy_ins >= 20:
        sample = 3.0
    elif buy_ins >= 15:
        sample = 2.0
    elif buy_ins >= 10:
        sample = 1.0
    elif buy_ins >= ESTABLISHED_MIN:
        sample = 0.25
    elif buy_ins >= PROVISIONAL_MIN:
        sample = 0.0
    else:
        sample = -2.0
    return (
        float(player.get("trueSkillScore", 0)) * 1.5
        + float(player.get("clutchIndex", 0)) * 1.1
        + float(player.get("aggressionIndex", 0)) * 0.65
        + float(player.get("survivorIndex", 0))
        + float(player.get("tiltIndex", 0)) * 1.25
        + sample
        - float(player.get("rebuys", 0)) * 0.6
    )


def tier_meta(player, players):
    appearances = int(player.get("buyIns", 0))
    established = [p for p in players if int(p.get("buyIns", 0)) >= ESTABLISHED_MIN]
    established.sort(key=lambda p: -tier_score(p))
    if appearances < PROVISIONAL_MIN:
        return "RKI", "rookie", "Rookie", None, len(established)
    if appearances < ESTABLISHED_MIN:
        return "PRO", "provisional", "Provisional", None, len(established)
    rank = next(i + 1 for i, p in enumerate(established) if p["slug"] == player["slug"])
    percentile = rank / max(len(established), 1)
    if percentile <= 0.15:
        code, class_name = "S", "s"
    elif percentile <= 0.35:
        code, class_name = "A", "a"
    elif percentile <= 0.60:
        code, class_name = "B", "b"
    elif percentile <= 0.80:
        code, class_name = "C", "c"
    else:
        code, class_name = "D", "d"
    return code, class_name, "Established", rank, len(established)


def js_round(value):
    return int(math.floor(float(value) + 0.5))


def metric_rating(player, players, key, low=40, high=96):
    pool = [p for p in players if int(p.get("buyIns", 0)) >= ESTABLISHED_MIN]
    if len(pool) < 2:
        pool = [p for p in players if int(p.get("buyIns", 0)) >= PROVISIONAL_MIN]
    if len(pool) < 2:
        pool = players
    values = [float(p.get(key, 0)) for p in pool]
    if not values:
        return 68
    minimum, maximum = min(values), max(values)
    value = float(player.get(key, 0))
    scaled = 0.5 if maximum == minimum else (value - minimum) / (maximum - minimum)
    scaled = max(0.0, min(1.0, scaled))
    return max(1, min(99, js_round(low + scaled * (high - low))))


def overall_rating(player):
    appearances = max(0.0, float(player.get("buyIns", 0)))
    power_index = float(player.get("trueSkillScore", 0))
    confidence = appearances / (
        appearances + CARD_OVERALL_CONFIDENCE_APPEARANCES
    )
    adjusted_power = CARD_OVERALL_BASELINE_POWER + (
        confidence * (power_index - CARD_OVERALL_BASELINE_POWER)
    )
    rating = CARD_OVERALL_BASELINE_RATING + (
        (adjusted_power - CARD_OVERALL_BASELINE_POWER)
        / CARD_OVERALL_POWER_PER_RATING
    )
    return max(
        CARD_OVERALL_MIN_RATING,
        min(CARD_OVERALL_MAX_RATING, js_round(rating))
    )


def card_snapshot(player, players):
    code, class_name, status, rank, total = tier_meta(player, players)
    ret = js_round(
        metric_rating(player, players, "roi") * 0.65
        + metric_rating(player, players, "profit") * 0.35
    )
    attrs = [
        {"code": "RET", "label": "Return", "value": ret},
        {"code": "CLT", "label": "Clutch", "value": metric_rating(player, players, "clutchIndex")},
        {"code": "ITM", "label": "In the Money", "value": metric_rating(player, players, "cashRate")},
        {"code": "AGR", "label": "Aggression", "value": metric_rating(player, players, "aggressionIndex")},
        {"code": "HIT", "label": "Hit Rate", "value": metric_rating(player, players, "hitRate")},
        {"code": "SUR", "label": "Survival", "value": metric_rating(player, players, "survivorIndex")},
    ]
    return {
        "overall": overall_rating(player),
        "tierCode": code,
        "tierClassName": class_name,
        "tierStatus": status,
        "powerRank": rank,
        "totalRanked": total,
        "appearances": int(player.get("buyIns", 0)),
        "attributes": attrs,
        "metrics": {
            "profit": player.get("profit", 0),
            "roi": round(float(player.get("roi", 0)), 6),
            "cashRate": round(float(player.get("cashRate", 0)), 6),
            "hitRate": round(float(player.get("hitRate", 0)), 6),
            "trueSkillScore": round(float(player.get("trueSkillScore", 0)), 3),
        },
    }


def make_streak(meta, kind, played, start, end, active=False):
    if start is None or end is None or start > end:
        return None
    window = played[start:end + 1]
    if not window:
        return None
    return {
        "player": meta["name"], "slug": meta["slug"], "image": meta["image"],
        "type": kind, "length": len(window),
        "startDate": window[0]["date"], "endDate": window[-1]["date"],
        "startTitle": window[0]["title"], "endTitle": window[-1]["title"],
        "active": active,
        "events": [dict(item) for item in window],
    }


def best_run(played, target):
    best = None
    start = None
    for index, event in enumerate(played):
        match = event["cashed"] == target
        if match and start is None:
            start = index
        elif not match and start is not None:
            candidate = (start, index - 1)
            if best is None or candidate[1] - candidate[0] > best[1] - best[0]:
                best = candidate
            start = None
    if start is not None:
        candidate = (start, len(played) - 1)
        if best is None or candidate[1] - candidate[0] > best[1] - best[0]:
            best = candidate
    return best


def current_run(played, target):
    end = len(played) - 1
    if end < 0 or played[end]["cashed"] != target:
        return None
    start = end
    while start > 0 and played[start - 1]["cashed"] == target:
        start -= 1
    return start, end


def expected_streaks(metadata, events):
    played_by_slug = {meta["slug"]: [] for meta in metadata}
    for event in events:
        for row in event["players"]:
            if int(row.get("entries", 0)) <= 0 or row["slug"] not in played_by_slug:
                continue
            played_by_slug[row["slug"]].append({
                "date": event["date"], "title": event["title"],
                "cashed": int(row.get("timesPlaced", 0)) > 0,
            })

    players_payload = {}
    cash, drought, active_cash, active_drought, eligible = [], [], [], [], []
    for meta in metadata:
        played = played_by_slug[meta["slug"]]
        is_eligible = len(played) >= 2
        best_cash_range = best_run(played, True)
        best_drought_range = best_run(played, False)
        current_cash_range = current_run(played, True)
        current_drought_range = current_run(played, False)
        best_cash = make_streak(meta, "cash", played, *(best_cash_range or (None, None)))
        best_drought = make_streak(meta, "drought", played, *(best_drought_range or (None, None)))
        current_cash = make_streak(meta, "cash", played, *(current_cash_range or (None, None)), active=True)
        current_drought = make_streak(meta, "drought", played, *(current_drought_range or (None, None)), active=True)
        if best_cash and best_cash["length"] < 2: best_cash = None
        if best_drought and best_drought["length"] < 2: best_drought = None
        if current_cash and current_cash["length"] < 2: current_cash = None
        if current_drought and current_drought["length"] < 2: current_drought = None
        players_payload[meta["slug"]] = {
            "playedEvents": len(played), "eligible": is_eligible,
            "bestCashStreak": best_cash, "currentCashStreak": current_cash,
            "bestDroughtStreak": best_drought, "currentDroughtStreak": current_drought,
        }
        if is_eligible:
            eligible.append({**{key: meta[key] for key in ("name", "slug", "image")}, "playedEvents": len(played)})
            if best_cash: cash.append(best_cash)
            if best_drought: drought.append(best_drought)
            if current_cash: active_cash.append(current_cash)
            if current_drought: active_drought.append(current_drought)

    streak_sort = lambda item: (-item["length"], item["player"].lower(), item["endDate"])
    return {
        "definitions": {
            "cashStreak": "Consecutive played events that ended in a cash.",
            "droughtStreak": "Consecutive played events without a cash.",
            "minimumEligibleEvents": 2, "minimumTrackedStreak": 2,
            "note": "Skipped events do not break or extend streaks.",
        },
        "cashLeaders": sorted(cash, key=streak_sort),
        "droughtLeaders": sorted(drought, key=streak_sort),
        "activeCashLeaders": sorted(active_cash, key=streak_sort),
        "activeDroughtLeaders": sorted(active_drought, key=streak_sort),
        "eligiblePlayers": sorted(eligible, key=lambda item: item["name"].lower()),
        "players": players_payload,
    }


def event_date_from_raw_name(path):
    match = re.search(r"\d{4}-\d{2}-\d{2}", path.stem)
    return match.group(0) if match else None


def raw_table_count(html, table_title, label):
    table = re.search(
        rf'<td class="infotitle"[^>]*>\s*{re.escape(table_title)}\s*</td>(.*?)</table>',
        html, flags=re.IGNORECASE | re.DOTALL,
    )
    if not table:
        return None
    row = re.search(
        rf'<td class="fieldname">\s*{re.escape(label)}\s*</td>\s*'
        rf'<td class="fieldvalue">.*?</td>\s*'
        rf'<td class="fieldvalue">\s*\((\d+)\)\s*</td>',
        table.group(1), flags=re.IGNORECASE | re.DOTALL,
    )
    return int(row.group(1)) if row else None


def raw_table_money(html, table_title, label):
    table = re.search(
        rf'<td class="infotitle"[^>]*>\s*{re.escape(table_title)}\s*</td>(.*?)</table>',
        html, flags=re.IGNORECASE | re.DOTALL,
    )
    if not table:
        return None
    row = re.search(
        rf'<td class="fieldname">\s*{re.escape(label)}\s*</td>\s*'
        rf'<td class="fieldvalue">\s*\$([0-9,]+(?:\.\d{{2}})?)\s*</td>',
        table.group(1), flags=re.IGNORECASE | re.DOTALL,
    )
    return Decimal(row.group(1).replace(",", "")) if row else None


def raw_table_money_count(html, table_title, label):
    table = re.search(
        rf'<td class="infotitle"[^>]*>\s*{re.escape(table_title)}\s*</td>(.*?)</table>',
        html, flags=re.IGNORECASE | re.DOTALL,
    )
    if not table:
        return {"amount": Decimal("0"), "count": 0}
    row = re.search(
        rf'<td class="fieldname">\s*{re.escape(label)}\s*</td>\s*'
        rf'<td class="fieldvalue">\s*\$([0-9,]+(?:\.\d{{2}})?)\s*</td>\s*'
        rf'<td class="fieldvalue">\s*\((\d+)\)\s*</td>',
        table.group(1), flags=re.IGNORECASE | re.DOTALL,
    )
    if not row:
        return {"amount": Decimal("0"), "count": 0}
    return {
        "amount": Decimal(row.group(1).replace(",", "")),
        "count": int(row.group(2)),
    }


def production_raw_files():
    return sorted(
        path for path in RAW_DIR.glob("*.html")
        if not path.name.lower().startswith("sample ")
    )


def financial_rule_for_event(event_id, config, event_financials):
    overrides = event_financials.get("events", {})
    override = overrides.get(event_id, {})
    bounty = override.get("bounty") or {}
    return {
        "entryAmount": Decimal(str(override.get("entryAmount", config.get("buy_in_amount", 30)))),
        "bountyAmount": Decimal(str(bounty.get("amount", 0))),
        "tournamentPayouts": {
            int(rank): Decimal(str(amount))
            for rank, amount in (override.get("tournamentPayouts") or {}).items()
        },
        "firstEntryOnly": bounty.get("firstEntryOnly") is True,
        "tournamentPayoutsByPlayer": {
            slug: Decimal(str(amount))
            for slug, amount in (override.get("tournamentPayoutsByPlayer") or {}).items()
        },
        "retainIfUnbusted": bounty.get("retainIfUnbusted") is True,
        "isOverride": bool(override),
    }


def audit_event_financial_config(audit, event_financials, schedule):
    section = "eventFinancials"
    audit.check(event_financials.get("version") == 1, section, "Event financial configuration version must be 1")
    overrides = event_financials.get("events")
    audit.check(isinstance(overrides, dict), section, "Event financial configuration must contain an events object")
    if not isinstance(overrides, dict):
        return

    for event_id, rule in overrides.items():
        audit.check(bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", event_id)), section, f"{event_id}: invalid event date key")
        audit.check(Decimal(str(rule.get("entryAmount", 0))) > 0, section, f"{event_id}: entryAmount must be positive")
        bounty = rule.get("bounty") or {}
        amount = Decimal(str(bounty.get("amount", 0)))
        audit.check(amount >= 0, section, f"{event_id}: bounty amount cannot be negative")
        if amount:
            if bounty.get("mode") == "optional-rebuy":
                audit.check(bounty.get('winnerOnlyRollover') is True and bounty.get('retainIfUnbusted') is True
                            and bounty.get('firstEntryOnly') is not True, section, f'{event_id}: invalid optional bounty policy')
                audit.check(bool(rule.get('regularPayoutsByPlayer')) != bool(rule.get('regularPayoutPercentages')),
                            section, f'{event_id}: explicit regular prizes required')
                audit.check(bool(rule.get('detailedHistoryFile')), section, f'{event_id}: paired history required')
                continue
            audit.check(bounty.get("firstEntryOnly") is True, section, f"{event_id}: bounty must be first-entry only")
            audit.check(bounty.get("retainIfUnbusted") is True, section, f"{event_id}: unbusted bounty must be retained")
            payouts = rule.get("tournamentPayoutsByPlayer") or rule.get("tournamentPayouts") or {}
            audit.check(not (rule.get("tournamentPayoutsByPlayer") and rule.get("tournamentPayouts")), section, f"{event_id}: ambiguous payout configuration")
            audit.check(bool(payouts), section, f"{event_id}: bounty event must define tournamentPayouts")
            audit.check(all(Decimal(str(value)) > 0 for value in payouts.values()), section, f"{event_id}: tournament payouts must be positive")

    mtt = next((event for event in schedule.get("events", []) if event.get("slot") == "mtt"), None)
    if mtt:
        date_text = str(mtt.get("date") or "").strip()
        # A reusable schedule placeholder is not a dated financial event.
        # Historical configurations above remain validated even in this state.
        if date_text.casefold() in ("tbd", "date tbd"):
            return
        try:
            mtt_date = datetime.strptime(date_text, "%A, %B %d, %Y").date().isoformat()
        except ValueError:
            audit.check(False, section, 'MTT date must be a complete date (e.g. Saturday, October 24, 2026) or "Date TBD"')
            return
        mtt_rule = overrides.get(mtt_date, {})
        audit.check(bool(mtt_rule), section, "Scheduled MTT is missing an event-financial rule")
        if not mtt_rule:
            return
        audit.check(Decimal(str(mtt_rule.get("entryAmount", 0))) == Decimal("40"), section, "Scheduled MTT entry must remain $40")
        audit.check(Decimal(str((mtt_rule.get("bounty") or {}).get("amount", 0))) == Decimal("10"), section, "Scheduled MTT bounty must remain $10")
        completed_chop = (PARSED_DIR / f"{mtt_date}.json").is_file() and bool(mtt_rule.get("chopFinalists"))
        audit.check(
            (completed_chop and bool(mtt_rule.get("regularPayoutsByPlayer")) or
            mtt_rule.get("regularPayoutFixed") == {"6": 40}
            and mtt_rule.get("regularPayoutPercentages") == {"1": 38, "2": 24, "3": 16, "4": 12, "5": 10}
            ) and (mtt_rule.get("bounty") or {}).get("mode") == "optional-rebuy",
            section,
            "MTT needs the approved planned schedule or a completed, source-audited exact chop",
        )


def audit_sources(audit, metadata, config, events, site_data):
    raw_files = production_raw_files()
    parsed_files = sorted(path for path in PARSED_DIR.glob("*.json") if path.name != "index.json")
    raw_dates = [event_date_from_raw_name(path) for path in raw_files]
    parsed_dates = [path.stem for path in parsed_files]
    index = load_json(PARSED_DIR / "index.json")
    audit.check(raw_dates == parsed_dates, "sources", "Raw and parsed event date sets differ")
    audit.check(index == [path.name for path in parsed_files], "sources", "Parsed index does not exactly match parsed event files")
    audit.check(site_data.get("sourceMode") == "event_reports", "sources", "site-data sourceMode is not event_reports")
    audit.check(site_data.get("events") == events.get("events"), "sources", "Published schedule differs from data/events.json")
    ledger = site_data.get("cardLedger") or {}
    audit.check(ledger.get("version") == POWER_INDEX_MODEL_VERSION, "sources", "Card ledger rating-model version is stale")
    audit.check(ledger.get("eventCount") == len(parsed_files), "sources", "Card ledger event count is stale")
    audit.check(ledger.get("replayedThrough") == parsed_dates[-1], "sources", "Card ledger replay date is stale")
    return parsed_files


def audit_events(audit, parsed_files, metadata, config, event_financials):
    metadata_slugs = {meta["slug"] for meta in metadata}
    events = []
    for path in parsed_files:
        event = load_json(path)
        events.append(event)
        section = "eventMath"
        event_id = path.stem
        audit.check(event.get("eventId") == event_id and event.get("date") == event_id, section, f"{event_id}: date/id mismatch")
        raw_path = RAW_DIR / str(event.get("sourceFile", ""))
        audit.check(raw_path.exists(), section, f"{event_id}: source HTML is missing")
        raw_rule = (event_financials.get('events') or {}).get(event_id, {})
        if (raw_rule.get('bounty') or {}).get('mode') == 'optional-rebuy':
            spec = importlib.util.spec_from_file_location('optional_source_decoder', ROOT / 'scripts/parse-event-reports.py')
            decoder = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(decoder)
            audit_optional_event(audit, event, raw_path, raw_rule, metadata, decoder)
            continue
        summary = event.get("summary") or {}
        financial_rule = financial_rule_for_event(event_id, config, event_financials)
        entry_amount = financial_rule["entryAmount"]
        bounty_amount = financial_rule["bountyAmount"]
        rows = event.get("players") or []
        actions = event.get("actions") or []
        winners = event.get("winners") or []
        row_slugs = [row.get("slug") for row in rows]
        audit.check(set(row_slugs) == metadata_slugs and len(row_slugs) == len(set(row_slugs)), section, f"{event_id}: player rows do not match metadata exactly")
        audit.check(not any(action.get("type") == "unparsed" for action in actions), section, f"{event_id}: unparsed action remains")

        money_keys = {"profit", "totalCost", "totalWinnings"}
        sums = {
            key: sum(
                Decimal(str(row.get(key, 0) or 0)) if key in money_keys
                else int(row.get(key, 0) or 0)
                for row in rows
            )
            for key in CORE_KEYS
        }
        total_pot = Decimal(str(summary.get("totalPot", 0)))
        audit.check(sums["buyIns"] == int(summary.get("buyIns", 0)), section, f"{event_id}: buy-in total mismatch")
        audit.check(sums["rebuys"] == int(summary.get("rebuys", 0)), section, f"{event_id}: rebuy total mismatch")
        audit.check(sums["entries"] == int(summary.get("entries", 0)), section, f"{event_id}: entry total mismatch")
        audit.check(sums["entries"] == sums["buyIns"] + sums["rebuys"], section, f"{event_id}: entries != buy-ins + rebuys")
        bounty_pool = bounty_amount * sums["buyIns"]
        audit.check(sums["totalCost"] == sums["entries"] * entry_amount + bounty_pool, section, f"{event_id}: cost does not equal tournament entries + bounty purchases")
        audit.check(sums["totalWinnings"] == total_pot + bounty_pool, section, f"{event_id}: take-home does not equal prize + bounty pools")
        audit.check(sums["profit"] == 0, section, f"{event_id}: event is not zero-sum")
        audit.check(sums["hits"] == sum(action.get("type") == "bustout" and bool(action.get("bySlug")) for action in actions), section, f"{event_id}: credited hits differ from bustout actions")
        audit.check(sums["timesPlaced"] == len(winners), section, f"{event_id}: cash count differs from payouts")
        audit.check(sum(Decimal(str(winner.get("payout", 0))) for winner in winners) == total_pot, section, f"{event_id}: payout total differs from pot")
        audit.check(int(summary.get("paidSpots", 0)) == len(winners), section, f"{event_id}: paidSpots differs from payout rows")
        if bounty_amount:
            by_player = financial_rule["tournamentPayoutsByPlayer"]
            audit.check(
                {(winner.get("slug") if by_player else int(winner.get("rank", 0))): Decimal(str(winner.get("payout", 0))) for winner in winners}
                == (by_player or financial_rule["tournamentPayouts"]),
                section,
                f"{event_id}: tournament-only payouts differ from the configured schedule",
            )
        audit.check(sums["bubbles"] in (0, 1), section, f"{event_id}: more than one bubble recorded")

        for row in rows:
            slug = row.get("slug", "unknown")
            audit.check(int(row.get("entries", 0)) == int(row.get("buyIns", 0)) + int(row.get("rebuys", 0)), section, f"{event_id}/{slug}: entries mismatch")
            expected_cost = int(row.get("entries", 0)) * entry_amount + (bounty_amount if int(row.get("buyIns", 0)) > 0 else Decimal(0))
            audit.check(Decimal(str(row.get("totalCost", 0))) == expected_cost, section, f"{event_id}/{slug}: cost mismatch")
            audit.check(Decimal(str(row.get("profit", 0))) == Decimal(str(row.get("totalWinnings", 0))) - Decimal(str(row.get("totalCost", 0))), section, f"{event_id}/{slug}: profit mismatch")

        bounty_summary = summary.get("bounty") or {}
        expected_bounty = {
            slug: {
                "bountiesWon": 0,
                "bountyPaid": bounty_amount if int(row.get("buyIns", 0)) > 0 else Decimal("0"),
                "bountyCollected": Decimal("0"),
                "bountyRetained": Decimal("0"),
                "bountyWinnings": Decimal("0"),
                "bountyNet": Decimal("0"),
            }
            for slug, row in ((row.get("slug"), row) for row in rows)
        }
        if bounty_amount:
            payout_by_rank = financial_rule["tournamentPayouts"]
            payout_by_player = financial_rule["tournamentPayoutsByPlayer"]
            reported_payouts = sorted(
                (action for action in actions if action.get("type") == "payout"),
                key=lambda action: int(action.get("rank", 0)),
            )
            bounty_returns = {}
            for payout in reported_payouts:
                tournament_amount = (payout_by_player.get(payout.get("slug"), Decimal("0")) if payout_by_player
                                     else payout_by_rank.get(int(payout.get("rank", 0)), Decimal("0")))
                gross = Decimal(str(payout.get("payout", 0))) - tournament_amount
                audit.check(gross >= 0 and gross % bounty_amount == 0, section, f"{event_id}/{payout.get('slug')}: combined receipt cannot be split cleanly")
                if gross > 0:
                    bounty_returns[payout.get("slug")] = gross

            retained_count = int(bounty_summary.get("bountiesRetained", 0))
            retained_slugs = []
            if payout_by_player:
                retained_slugs = [row['slug'] for row in rows if row.get('buyIns', 0) > 0
                                  and not any(a.get('slug') == row['slug'] and a.get('type') in {'bustout', 'bustout_uncredited'} for a in actions)]
                audit.check(all(bounty_returns.get(slug, Decimal(0)) >= bounty_amount for slug in retained_slugs), section, f"{event_id}: retained bounty missing from unbusted player's receipt")
            else:
                for payout in reported_payouts:
                    if len(retained_slugs) >= retained_count:
                        break
                    if bounty_returns.get(payout.get("slug"), Decimal("0")) >= bounty_amount:
                        retained_slugs.append(payout.get("slug"))

            audit.check(len(retained_slugs) == retained_count, section, f"{event_id}: retained bounties cannot be assigned")
            retained_set = set(retained_slugs)
            for slug, gross in bounty_returns.items():
                retained = bounty_amount if slug in retained_set else Decimal("0")
                collected = gross - retained
                expected_bounty[slug]["bountyCollected"] = collected
                expected_bounty[slug]["bountyRetained"] = retained
                expected_bounty[slug]["bountyWinnings"] = gross
                expected_bounty[slug]["bountiesWon"] = int(collected / bounty_amount)

            for values in expected_bounty.values():
                values["bountyNet"] = values["bountyWinnings"] - values["bountyPaid"]

        for row in rows:
            slug = row.get("slug")
            for key in BOUNTY_KEYS:
                actual = Decimal(str(row.get(key, 0) or 0))
                expected = Decimal(str(expected_bounty[slug][key]))
                audit.check(actual == expected, section, f"{event_id}/{slug}: {key} differs from the bounty ledger")

            prize = sum(Decimal(str(w["payout"])) for w in winners if w["slug"] == slug)
            cost = int(row.get("entries", 0)) * entry_amount
            audit.check(Decimal(str(row.get("totalWinnings", 0))) == prize + expected_bounty[slug]["bountyWinnings"], section, f"{event_id}/{slug}: take-home differs from prize + bounty returns")
            if bounty_amount:
                for key, expected in {"tournamentCost": cost, "tournamentWinnings": prize, "tournamentProfit": prize - cost}.items():
                    audit.check(Decimal(str(row.get(key, 0))) == expected, section, f"{event_id}/{slug}: {key} mismatch")

        bounty_sums = {
            key: sum(Decimal(str(row.get(key, 0) or 0)) for row in rows)
            for key in BOUNTY_KEYS
        }
        if bounty_amount:
            expected_pool = bounty_amount * sums["buyIns"]
            audit.check(Decimal(str(bounty_summary.get("amount", 0))) == bounty_amount, section, f"{event_id}: bounty amount mismatch")
            audit.check(Decimal(str(bounty_summary.get("pool", 0))) == expected_pool, section, f"{event_id}: bounty pool mismatch")
            audit.check(Decimal(str(bounty_summary.get("collected", 0))) == bounty_sums["bountyCollected"], section, f"{event_id}: collected bounty summary mismatch")
            audit.check(Decimal(str(bounty_summary.get("retained", 0))) == bounty_sums["bountyRetained"], section, f"{event_id}: retained bounty summary mismatch")
            audit.check(int(bounty_summary.get("bountiesBought", 0)) == sums["buyIns"], section, f"{event_id}: bounty purchase count mismatch")
            audit.check(int(bounty_summary.get("bountiesWon", 0)) == int(bounty_sums["bountiesWon"]), section, f"{event_id}: bounty win count mismatch")
            audit.check(int(bounty_summary.get("bountiesRetained", 0)) * bounty_amount == bounty_sums["bountyRetained"], section, f"{event_id}: retained bounty count mismatch")
            audit.check(bounty_sums["bountyPaid"] == expected_pool, section, f"{event_id}: bounty charges do not equal bounty pool")
            audit.check(bounty_sums["bountyWinnings"] == expected_pool, section, f"{event_id}: bounty returns do not equal bounty pool")
            audit.check(bounty_sums["bountyNet"] == 0, section, f"{event_id}: bounty ledger is not zero-sum")
        else:
            audit.check(not bounty_summary, section, f"{event_id}: non-bounty event has bounty summary data")
            audit.check(all(value == 0 for value in bounty_sums.values()), section, f"{event_id}: non-bounty event has bounty player values")

        if raw_path.exists():
            html = raw_path.read_text(encoding="utf-8", errors="ignore")
            raw_buyins = raw_table_count(html, "Take-in", "Buy-ins:")
            raw_rebuys = raw_table_count(html, "Take-in", "Rebuys:")
            raw_buyin_total = raw_table_money(html, "Take-in", "Buy-ins:")
            raw_rebuy_total = raw_table_money(html, "Take-in", "Rebuys:")
            raw_bounty_bought = raw_table_money_count(html, "Bounties", "Bought:")
            raw_bounty_won = raw_table_money_count(html, "Bounties", "Won:")
            raw_bounty_kept = raw_table_money_count(html, "Bounties", "Kept:")
            raw_paid = raw_table_count(html, "Prizes", "Total:")
            audit.check(not raw_bounty_bought["count"] or bounty_amount > 0, section, f"{event_id}: raw bounties missing financial configuration")
            raw_pot = re.search(r"Total pot:\s*\$([0-9,]+(?:\.\d{2})?)", html, re.IGNORECASE)
            raw_pot_value = Decimal(raw_pot.group(1).replace(",", "")) if raw_pot else None
            audit.check(raw_buyins == summary.get("buyIns"), section, f"{event_id}: parsed buy-ins differ from raw report")
            audit.check(raw_rebuys == summary.get("rebuys"), section, f"{event_id}: parsed rebuys differ from raw report")
            audit.check(raw_buyin_total == entry_amount * raw_buyins, section, f"{event_id}: raw buy-in amount differs from event financial rule")
            audit.check(raw_rebuy_total == entry_amount * raw_rebuys, section, f"{event_id}: raw rebuy amount differs from event financial rule")
            if bounty_amount:
                audit.check(raw_bounty_bought["amount"] == Decimal(str(bounty_summary.get("pool", 0))), section, f"{event_id}: raw bounty pool differs from parsed summary")
                audit.check(raw_bounty_bought["count"] == int(bounty_summary.get("bountiesBought", 0)), section, f"{event_id}: raw bounty purchase count differs from parsed summary")
                audit.check(raw_bounty_won["amount"] == Decimal(str(bounty_summary.get("collected", 0))), section, f"{event_id}: raw bounty winnings differ from parsed summary")
                audit.check(raw_bounty_won["count"] == int(bounty_summary.get("bountiesWon", 0)), section, f"{event_id}: raw bounty win count differs from parsed summary")
                audit.check(raw_bounty_kept["amount"] == Decimal(str(bounty_summary.get("retained", 0))), section, f"{event_id}: raw retained bounty dollars differ from parsed summary")
                audit.check(raw_bounty_kept["count"] == int(bounty_summary.get("bountiesRetained", 0)), section, f"{event_id}: raw retained bounty count differs from parsed summary")
            audit.check(raw_paid == summary.get("paidSpots"), section, f"{event_id}: parsed paid spots differ from raw report")
            audit.check(raw_pot_value == total_pot, section, f"{event_id}: parsed pot differs from raw report")
    return events


def aggregate_players(metadata, events):
    totals = {meta["slug"]: empty_player(meta) for meta in metadata}
    for event in events:
        for row in event["players"]:
            slug = row["slug"]
            if slug not in totals:
                continue
            for key in (*CORE_KEYS, *BOUNTY_KEYS):
                value = row.get(key, 0) or 0
                totals[slug][key] = (money_number(Decimal(str(totals[slug][key])) + Decimal(str(value)))
                                     if key in MONEY_KEYS else totals[slug][key] + value)
    records = list(totals.values())
    finalize_career_metrics(records)
    return records


def ranking_label(player):
    # Independently honor the immutable tie-break label for renamed players.
    names = getattr(ranking_label, "_names", None)
    if names is None:
        names = {p["slug"]: p["rankingName"] for p in load_json(DATA / "player-metadata.json")["players"] if p.get("rankingName")}
        ranking_label._names = names
    original = names.get(player["slug"])
    return (original or player["name"]).lower()


def audit_players(audit, expected_players, site_data, config):
    actual = site_data.get("players") or []
    expected_by_slug = {player["slug"]: player for player in expected_players}
    actual_by_slug = {player.get("slug"): player for player in actual}
    audit.check(list(actual_by_slug) == sorted(actual_by_slug, key=lambda slug: actual_by_slug[slug]["name"].lower()), "playerAggregates", "Published players are not alphabetically ordered")
    audit.check(set(actual_by_slug) == set(expected_by_slug), "playerAggregates", "Published player set differs from source metadata")
    numeric_keys = (*CORE_KEYS, *BOUNTY_KEYS, "tournamentCost", "tournamentWinnings", "tournamentProfit", "roi", "cashRate", "bubbleRate", "hitRate", "expectedProfit", "luckIndex", "clutchRaw", "aggressionRaw", "survivorRaw", "tiltScoreDirect", "tiltIndex", "trueSkillScore", "roi_norm", "luckIndex_norm", "clutchRaw_norm", "aggressionRaw_norm", "survivorRaw_norm", "clutchIndex", "aggressionIndex", "survivorIndex")
    zero_game_derived_keys = (
        "roi", "cashRate", "bubbleRate", "hitRate",
        "expectedProfit", "luckIndex",
        "clutchRaw", "aggressionRaw", "survivorRaw",
        "tiltScoreDirect", "tiltIndex", "trueSkillScore",
        "roi_norm", "luckIndex_norm", "clutchRaw_norm",
        "aggressionRaw_norm", "survivorRaw_norm",
        "clutchIndex", "aggressionIndex", "survivorIndex",
    )
    for slug, expected in expected_by_slug.items():
        actual_player = actual_by_slug.get(slug, {})
        for key in numeric_keys:
            audit.check(deep_equal(actual_player.get(key), expected.get(key)), "playerAggregates", f"{slug}: {key} differs from independent recomputation")
        audit.check(actual_player.get("tier") == expected.get("tier"), "playerAggregates", f"{slug}: published tier differs from formula")
        if int(expected.get("buyIns", 0) or 0) == 0:
            for key in zero_game_derived_keys:
                audit.check(
                    deep_equal(actual_player.get(key), 0.0),
                    "zeroGamePlayers",
                    f"{slug}: zero-game player has nonzero {key}",
                )

    qualified = [player for player in expected_players if player["entries"] >= config["qualification_thresholds"]["leaders_min_entries"]]
    def leader(pool, key, direction):
        return sorted(pool, key=(lambda p: (float(p.get(key, 0)), ranking_label(p))) if direction == "asc" else (lambda p: (-float(p.get(key, 0)), ranking_label(p))))[0]
    expected_honors = [{"type": rule["type"], "name": leader(qualified, rule["key"], rule["direction"])["name"], "note": rule.get("note", "")} for rule in config["honors"]]
    record_pool = [
        player for player in expected_players
        if int(player.get("buyIns", 0) or 0) > 0
    ]
    expected_records = [{"label": rule["label"], "name": leader(record_pool, rule["key"], rule["direction"])["name"], "value": str(round(leader(record_pool, rule["key"], rule["direction"])[rule["key"]], 2))} for rule in config["records"]]
    audit.check(site_data.get("honors") == expected_honors, "leaderboards", "Honors do not match qualification and sorting rules")
    audit.check(site_data.get("records") == expected_records, "leaderboards", "Records do not match sorting rules")


def audit_card_form(audit, metadata, events, site_data):
    actual_by_slug = {player["slug"]: player for player in site_data["players"]}
    windows = {"recent": [], "previous": []}
    expected = {}
    for meta in metadata:
        played = []
        for event in events:
            row = next((item for item in event["players"] if item["slug"] == meta["slug"]), None)
            if row and int(row.get("entries", 0)) > 0:
                played.append((event, row))
        expected[meta["slug"]] = {}
        for key, subset in (("recent", played[-5:]), ("previous", played[-10:-5])):
            metrics = empty_player(meta)
            for _, row in subset:
                for core in (*CORE_KEYS, *BOUNTY_KEYS):
                    metrics[core] += row.get(core, 0) or 0
            metrics.update(tournament_breakdown(metrics))
            window = {
                "eventCount": len(subset),
                "startDate": subset[0][0]["date"] if subset else None,
                "endDate": subset[-1][0]["date"] if subset else None,
                "metrics": metrics,
                "events": [{"date": event["date"], "title": event["title"], **tournament_breakdown(row), **{core: row.get(core, 0) or 0 for core in ("entries", "rebuys", "hits", "timesPlaced", "bubbles", "profit", "totalCost", "totalWinnings", "settlementAdjustment", *BOUNTY_KEYS)}} for event, row in subset],
            }
            expected[meta["slug"]][key] = window
            windows[key].append(window)

    for key in ("recent", "previous"):
        active = [window["metrics"] for window in windows[key] if window["eventCount"] > 0]
        if active:
            finalize_metrics(
                active,
                benchmarks=FORM_POWER_BENCHMARKS,
                luck_proxy_baseline=FORM_LUCK_PROXY_BASELINE,
            )
            # Card-form windows publish tiltIndex directly; tiltScoreDirect is
            # an internal career-build helper and is intentionally omitted.
            for metrics in active:
                metrics.pop("tiltScoreDirect", None)

    for slug, pair in expected.items():
        actual_pair = actual_by_slug[slug].get("cardForm") or {}
        for key, expected_window in pair.items():
            audit.check(deep_equal(actual_pair.get(key), expected_window), "cardForm", f"{slug}: {key} card-form window differs from last-five event replay")


def audit_streaks(audit, metadata, events, site_data):
    expected = expected_streaks(metadata, events)
    audit.check(deep_equal(site_data.get("streaks"), expected), "streaks", "Published streak payload differs from played-event replay")


def build_checkpoints(metadata, events):
    cumulative = {meta["slug"]: empty_player(meta) for meta in metadata}
    checkpoints = {}
    for event in events:
        for row in event["players"]:
            if int(row.get("entries", 0)) <= 0:
                continue
            player = cumulative[row["slug"]]
            for key in (*CORE_KEYS, *BOUNTY_KEYS):
                value = row.get(key, 0) or 0
                player[key] = (money_number(Decimal(str(player[key])) + Decimal(str(value)))
                               if key in MONEY_KEYS else player[key] + value)
        # Independently enforce the historical replay contract: metadata-only
        # players cannot influence snapshots earned before their first game.
        metrics = finalize_metrics([
            {**cumulative[meta["slug"]]}
            for meta in metadata
            if int(cumulative[meta["slug"]].get("buyIns", 0) or 0) > 0
        ])
        checkpoints[event["date"]] = metrics
    return checkpoints


def audit_cards(audit, metadata, events, site_data):
    checkpoints = build_checkpoints(metadata, events)
    actual_by_slug = {player["slug"]: player for player in site_data["players"]}
    actual_cards = {}
    for slug, player in actual_by_slug.items():
        seen = set()
        collection = player.get("cardCollection") or []
        for record in collection:
            card_id = record.get("id")
            audit.check(bool(card_id) and card_id not in seen, "cards", f"{slug}: duplicate or blank card id")
            seen.add(card_id)
            actual_cards[(slug, card_id)] = record
            prestige_key = card_prestige_key(record)
            audit.check(prestige_key is not None, "cards", f"{slug}/{card_id}: unrecognized card edition")
            if prestige_key is not None:
                audit.check(record.get("priority") == -prestige_key[0], "cards", f"{slug}/{card_id}: card priority is incorrect")
            activity_date = record.get("upgradedDate") or record.get("earnedDate")
            checkpoint = checkpoints.get(activity_date)
            audit.check(checkpoint is not None, "cards", f"{slug}/{card_id}: card date is not an event date")
            if checkpoint:
                expected_player = next(player for player in checkpoint if player["slug"] == slug)
                score = player.get("cardTierScores", {}).get(card_id)
                expected_score = tier_score(expected_player) if expected_player["buyIns"] >= ESTABLISHED_MIN else None
                audit.check(deep_equal(score, expected_score), "cards", f"{slug}/{card_id}: historic Crew Ranking differs from the award checkpoint")
                audit.check(deep_equal(record.get("snapshot"), card_snapshot(expected_player, checkpoint)), "cards", f"{slug}/{card_id}: frozen snapshot differs from its issuance checkpoint")
        if all(card_prestige_key(record) is not None for record in collection):
            expected_ids = [record["id"] for record in sorted(collection, key=card_prestige_key)]
            actual_ids = [record["id"] for record in collection]
            audit.check(actual_ids == expected_ids, "cards", f"{slug}: cardCollection is not in permanent prestige order")

    expected_cards = {}
    first_heater_date = {}
    best_streak = Counter()
    current_streak = Counter()
    final_heater_date = {}
    fixed_specs = (
        ("leader-profit", "profit", "desc", "leader"),
        ("leader-knockouts", "hits", "desc", "leader"),
        ("leader-roi", "roi", "desc", "leader"),
        ("leader-cash-rate", "cashRate", "desc", "leader"),
        ("leader-bounties", "bountiesWon", "desc", "leader"),
        ("hall-tax-collector", "profit", "desc", "hall"),
        ("hall-direct-deposit", "cashRate", "desc", "hall"),
        ("hall-billing-department", "knockoutRate", "desc", "hall"),
        ("infamy-boy-in-the-bubble", "bubbles", "desc", "hall"),
    )
    for event_index, event in enumerate(events, 1):
        checkpoint = checkpoints[event["date"]]
        by_slug = {player["slug"]: player for player in checkpoint}
        active_slugs = {row["slug"] for row in event["players"] if int(row.get("entries", 0)) > 0}
        cash_slugs = {row["slug"] for row in event["players"] if int(row.get("entries", 0)) > 0 and int(row.get("timesPlaced", 0)) > 0}
        for slug in active_slugs:
            expected_cards.setdefault((slug, "rookie"), event["date"])
            for milestone in CARD_MILESTONES:
                key = (slug, f"milestone-{milestone}")
                if int(by_slug[slug]["buyIns"]) >= milestone and key not in expected_cards:
                    expected_cards[key] = event["date"]
            if slug in cash_slugs:
                current_streak[slug] += 1
                if current_streak[slug] >= 2 and current_streak[slug] > best_streak[slug]:
                    if slug not in first_heater_date:
                        first_heater_date[slug] = event["date"]
                    best_streak[slug] = current_streak[slug]
                    final_heater_date[slug] = event["date"]
            else:
                current_streak[slug] = 0

        established = [player for player in checkpoint if int(player["buyIns"]) >= ESTABLISHED_MIN]
        hall_minimum = hall_minimum_appearances(event_index)
        hall = []
        for player in checkpoint:
            if int(player["buyIns"]) < hall_minimum:
                continue
            copy = dict(player)
            copy["knockoutRate"] = copy["hits"] / copy["entries"] if copy["entries"] else 0.0
            hall.append(copy)
        for edition_id, key, direction, pool_name in fixed_specs:
            pool = established if pool_name == "leader" else hall
            if not pool:
                continue
            ordering = (lambda p: (float(p.get(key, 0)), ranking_label(p))) if direction == "asc" else (lambda p: (-float(p.get(key, 0)), ranking_label(p)))
            owner = sorted(pool, key=ordering)[0]
            if key == "bountiesWon" and int(owner.get(key, 0) or 0) < 1:
                continue
            expected_cards.setdefault((owner["slug"], edition_id), event["date"])

    for slug, length in best_streak.items():
        if length >= 2:
            expected_cards[(slug, f"heater-{length}")] = first_heater_date[slug]

    audit.check(set(actual_cards) == set(expected_cards), "cards", "Permanent card collection set differs from historical achievement replay")
    for key, earned_date in expected_cards.items():
        record = actual_cards.get(key, {})
        audit.check(record.get("earnedDate") == earned_date, "cards", f"{key[0]}/{key[1]}: earned date is not the first qualifying event")
        if key[1].startswith("heater-"):
            final_date = final_heater_date[key[0]]
            expected_upgrade = final_date if final_date != earned_date else None
            audit.check(record.get("upgradedDate") == expected_upgrade, "cards", f"{key[0]}/{key[1]}: heater upgrade date is incorrect")

    featured_policy = load_json(DATA / "featured-cards.json")
    audit.check(featured_policy.get("mode") == "automatic", "cards", "Crew-skin policy is not automatic")
    audit.check("featuredCards" not in featured_policy, "cards", "Manual featured-card overrides must not be present")
    for slug, player in actual_by_slug.items():
        ids = [record["id"] for record in player.get("cardCollection") or [] if record["id"] != "rookie"]
        expected = ids[0] if ids else "base"
        audit.check(player.get("featuredCardEdition") == expected and player.get("featuredCardMode") == "automatic", "cards", f"{slug}: automatic Crew skin resolution is incorrect")
    featured_summary = site_data.get("featuredCardConfig") or {}
    audit.check(featured_summary.get("mode") == "automatic", "cards", "Generated Crew-skin policy is not automatic")
    audit.check(featured_summary.get("overrideCount") == 0, "cards", "Featured-card override count must remain zero")


def audit_knockouts(audit, events, site_data):
    archive = {}
    by_victim, by_killer = {}, {}
    for event in events:
        rows = []
        for action in event["actions"]:
            if action.get("type") != "bustout" or not action.get("slug") or not action.get("bySlug"):
                continue
            row = {
                "victim": action["slug"], "killer": action["bySlug"],
                "sourceVictim": action.get("sourceVictim") or action.get("player") or action["slug"],
                "sourceKiller": action.get("sourceKiller") or action.get("by") or action["bySlug"],
            }
            rows.append(row)
            by_victim.setdefault(row["victim"], Counter())[row["killer"]] += 1
            by_killer.setdefault(row["killer"], Counter())[row["victim"]] += 1
        archive[event["eventId"]] = rows

    actual_archive = load_json(ROOT / "knockout-events-full.json")
    stripped_archive = {
        event_id: [
            {
                "victim": row.get("victim"),
                "killer": row.get("killer"),
                "sourceVictim": row.get("sourceVictim"),
                "sourceKiller": row.get("sourceKiller"),
            }
            for row in rows
        ]
        for event_id, rows in actual_archive.items()
    }
    audit.check(deep_equal(stripped_archive, archive), "knockouts", "Knockout archive differs from parsed bustouts")

    bounty_claims = []
    bounty_events = set()
    event_by_id = {event["eventId"]: event for event in events}
    for event_id, rows in actual_archive.items():
        event = event_by_id.get(event_id) or {}
        bounty_summary = (event.get("summary") or {}).get("bounty") or {}
        event_claims = []
        for row in rows:
            if not row.get("bountyAmount"):
                continue
            claim = {
                "eventId": event_id,
                "killer": row.get("killer"),
                "victim": row.get("victim"),
                "amount": row.get("bountyAmount"),
                **{key: row[key] for key in ('victimEntry', 'killerEntry') if key in row},
            }
            event_claims.append(claim)
            bounty_claims.append(claim)

        if event_claims:
            bounty_events.add(event_id)

        if not bounty_summary:
            audit.check(not event_claims, "knockouts", f"{event_id}: non-bounty event has bounty claim annotations")
            continue

        expected_amount = Decimal(str(bounty_summary.get("amount", 0)))
        expected_by_killer = {
            row.get("slug"): int(row.get("bountiesWon", 0) or 0)
            for row in event.get("players", [])
            if int(row.get("bountiesWon", 0) or 0) > 0
        }
        actual_by_killer = Counter(claim["killer"] for claim in event_claims)
        victims = [(claim["victim"], claim.get('victimEntry')) for claim in event_claims]
        if bounty_summary.get('mode') == 'optional-rebuy':
            expected_claims = [dict(eventId=event_id, killer=a['bySlug'], victim=a['slug'], amount=a['bountyAmount'],
                                   victimEntry=a['victimEntry'], killerEntry=a['killerEntry'])
                               for a in event['actions'] if a.get('bountyDisposition') == 'collected']
            audit.check(event_claims == expected_claims, 'knockouts', f'{event_id}: entry-qualified claims differ from verified actions')
        audit.check(
            dict(actual_by_killer) == expected_by_killer,
            "knockouts",
            f"{event_id}: verified bounty claims differ from reported player bounty totals",
        )
        audit.check(
            len(event_claims) == int(bounty_summary.get("bountiesWon", 0) or 0),
            "knockouts",
            f"{event_id}: verified bounty claim count differs from event summary",
        )
        audit.check(
            len(victims) == len(set(victims)),
            "knockouts",
            f"{event_id}: first-entry bounty victim is assigned more than once",
        )
        audit.check(
            all(Decimal(str(claim["amount"])) == expected_amount for claim in event_claims),
            "knockouts",
            f"{event_id}: bounty claim amount differs from event configuration",
        )

    runtime = {
        "byVictim": {slug: dict(sorted(counts.items())) for slug, counts in sorted(by_victim.items())},
        "byKiller": {slug: dict(sorted(counts.items())) for slug, counts in sorted(by_killer.items())},
        "eventsProcessed": sorted(archive),
        "bounties": {
            "claims": bounty_claims,
            "eventsProcessed": sorted(bounty_events),
        },
    }
    for path in (ROOT / "knockouts.json", DATA / "generated" / "knockouts.json", DATA / "generated" / "knockouts-generated.json"):
        audit.check(deep_equal(load_json(path), runtime), "knockouts", f"{path.relative_to(ROOT)} differs from parsed bustouts")
    players = {player["slug"]: player for player in site_data["players"]}
    career_bounty_counts = Counter(claim["killer"] for claim in bounty_claims)
    career_bounty_money = Counter()
    for claim in bounty_claims:
        career_bounty_money[claim["killer"]] += Decimal(str(claim["amount"]))
    for slug, player in players.items():
        expected_hits = sum(runtime["byKiller"].get(slug, {}).values())
        audit.check(int(player.get("hits", 0)) == expected_hits, "knockouts", f"{slug}: career hits differ from knockout ledger")
        audit.check(int(player.get("bountiesWon", 0) or 0) == career_bounty_counts[slug], "knockouts", f"{slug}: career bounties differ from verified claims")
        audit.check(Decimal(str(player.get("bountyCollected", 0) or 0)) == career_bounty_money[slug], "knockouts", f"{slug}: collected bounty money differs from verified claims")


def audit_pages(audit, metadata):
    # Lily is validated separately; hygiene validates the unlisted cashier redirect.
    html_files = sorted(path for path in ROOT.glob("*.html") if path.name not in {"lily.html", "cashier.html"})
    audit.check(len(html_files) == 25, "pages", f"Expected 25 public HTML pages; found {len(html_files)}")
    local_ref_pattern = re.compile(r'(?:href|src)=["\']([^"\']+)["\']', re.IGNORECASE)
    for path in html_files:
        text = path.read_text(encoding="utf-8")
        ids = re.findall(r'\bid=["\']([^"\']+)["\']', text, flags=re.IGNORECASE)
        audit.check(len(ids) == len(set(ids)), "pages", f"{path.name}: duplicate HTML id")
        menus = re.findall(r'<div class="nav-dropdown-menu"[^>]*>(.*?)</div>', text, flags=re.IGNORECASE | re.DOTALL)
        members = next((menu for menu in menus if "players.html" in menu), "")
        links = re.findall(r'href=["\']([^"\']+)', members, flags=re.IGNORECASE)
        if path.name != "marchand.html":
            rules = next((menu for menu in menus if "structures.html" in menu), "")
            destinations = re.findall(r'href="/?([^"]+)"', rules)
            audit.check(destinations == ["rules.html", "structures.html", "heads-up.html"], "pages", f"{path.name}: Rules navigation order differs")
            audit.check(len(links) >= 3 and links[2].split("?")[0].lstrip("/") == "trophy-room.html", "pages", f"{path.name}: Trophy Room is not the third Members item")
        for reference in local_ref_pattern.findall(text):
            clean = reference.split("#", 1)[0].split("?", 1)[0]
            if not clean or clean.startswith(("http://", "https://", "mailto:", "tel:", "javascript:", "data:")):
                continue
            target = ROOT / clean.lstrip("/")
            audit.check(target.exists(), "assets", f"{path.name}: missing local reference {clean}")

    for meta in metadata:
        audit.check((ROOT / meta["image"]).exists(), "assets", f"{meta['slug']}: player image is missing")

    gallery_dir = ROOT / "images" / "fw"
    manifest = load_json(gallery_dir / "gallery-manifest.json")
    actual_posters = sorted(
        path.name
        for path in gallery_dir.iterdir()
        if path.is_file() and path.name != "gallery-manifest.json"
    )
    manifest_posters = manifest.get("files") or []
    audit.check(manifest.get("folder") == "images/fw", "assets", "Gallery manifest folder must be images/fw")
    audit.check(
        all(re.fullmatch(r"fw\d{2}-\d{2}-\d{2}\.(?:jpg|png)", name, flags=re.IGNORECASE) for name in manifest_posters),
        "assets",
        "Gallery manifest contains a poster outside the fwYY-MM-DD.jpg/.png naming contract",
    )
    audit.check(len(manifest_posters) == len(set(manifest_posters)), "assets", "Gallery manifest contains duplicate posters")
    audit.check(set(actual_posters) == set(manifest_posters), "assets", "Gallery manifest and poster files differ")
    audit.check(manifest_posters == sorted(actual_posters, reverse=True), "assets", "Gallery manifest is not newest-first")
    audit.check(all((ROOT / "images" / "fw" / name).exists() for name in manifest_posters), "assets", "Gallery manifest references a missing poster")

    movement = (ROOT / "player-movement.js").read_text(encoding="utf-8")
    audit.check(
        "DEFAULT_EVENT_FILES" not in movement,
        "pages",
        "Heater Meter must not use a partial static event fallback",
    )
    audit.check(
        "data/generated/event-history.json" in movement
        and "Event history bundle is empty or incomplete" in movement,
        "pages",
        "Heater Meter must require the consolidated event-history bundle",
    )
    audit.check(
        "data/parsed/events/" not in movement
        and movement.count("fetch(") == 2,
        "pages",
        "Heater Meter must not fetch individual parsed event files",
    )

    for path in sorted(ROOT.glob("*.js")):
        result = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        audit.check(result.returncode == 0, "javascript", f"{path.name}: JavaScript syntax error: {result.stderr.strip()}")

    page_audit = subprocess.run(
        ["node", str(ROOT / "scripts" / "audit-page-calculations.mjs")],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    try:
        page_report = json.loads(page_audit.stdout)
    except json.JSONDecodeError:
        page_report = {
            "checks": 1,
            "errors": [
                "Page-calculation audit did not return JSON: "
                + (page_audit.stderr.strip() or page_audit.stdout.strip())
            ],
        }
    audit.checks["pageCalculations"] += int(page_report.get("checks", 0))
    for message in page_report.get("errors", []):
        audit.errors.append({"section": "pageCalculations", "message": message})
    for message in page_report.get("warnings", []):
        audit.warnings.append({"section": "pageCalculations", "message": message})
    if page_audit.returncode != 0 and not page_report.get("errors"):
        audit.errors.append({
            "section": "pageCalculations",
            "message": page_audit.stderr.strip() or "Page-calculation audit failed",
        })


def main():
    audit = Audit()
    metadata_payload = load_json(DATA / "player-metadata.json")
    metadata = metadata_payload["players"]
    config = load_json(DATA / "league-config.json")
    schedule = load_json(DATA / "events.json")
    event_financials = load_json(EVENT_FINANCIALS_PATH)
    site_data = load_json(SITE_DATA_PATH)

    audit_event_financial_config(audit, event_financials, schedule)
    parsed_files = audit_sources(audit, metadata, config, schedule, site_data)
    events = audit_events(audit, parsed_files, metadata, config, event_financials)
    expected_players = aggregate_players(metadata, events)
    audit_players(audit, expected_players, site_data, config)
    audit_card_form(audit, metadata, events, site_data)
    audit_streaks(audit, metadata, events, site_data)
    audit_cards(audit, metadata, events, site_data)
    audit_knockouts(audit, events, site_data)
    audit_pages(audit, metadata)

    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "status": "FAIL" if audit.errors else "PASS",
        "scope": {
            "rawEvents": len(production_raw_files()),
            "parsedEvents": len(parsed_files),
            "players": len(metadata),
            "publicPages": len(list(ROOT.glob("*.html"))),
            "collectibleCards": sum(len(player.get("cardCollection") or []) for player in site_data.get("players") or []),
        },
        "checksRun": sum(audit.checks.values()),
        "checksBySection": dict(sorted(audit.checks.items())),
        "errorCount": len(audit.errors),
        "warningCount": len(audit.warnings),
        "errors": audit.errors,
        "warnings": audit.warnings,
    }
    from stable_generated import preserve_timestamp
    preserve_timestamp(REPORT_PATH, report)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with REPORT_PATH.open("w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    print(f"✔ Wrote {REPORT_PATH}")
    print(f"✔ Checks run: {report['checksRun']}")
    print(f"✔ Errors found: {report['errorCount']}")
    print(f"✔ Status: {report['status']}")
    if audit.errors:
        for error in audit.errors:
            print(f"✘ [{error['section']}] {error['message']}")
        raise SystemExit(2)


if __name__ == "__main__":
    main()
