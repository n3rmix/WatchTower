"""One bounded document per dashboard, so standalone MongoDB needs no transactions."""

from datetime import datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from baselines import BASELINE_CONFLICTS, COUNTER_CONFLICTS_METADATA
from intensity import compute_intensity_tier

KEY = "casualties-v1"
MAX_AGE = timedelta(hours=2)


def valid(n):
    return type(n) is int and n >= 0


def observation(source, timestamp, kind):
    # Neither country API supplies an as-of date for this aggregate.
    return dict(
        source=source, retrieved_at=timestamp, observed_at=None, kind=kind, stale=False
    )


def build(previous, totals, civilians, timestamp):
    prior = {r["country"]: r for r in previous.get("records", [])}
    rows = []
    sources = set()
    for base in BASELINE_CONFLICTS:
        country = base["country"]
        entry = totals.get(country, {})
        old = prior.get(country)
        if valid(entry.get("total")):
            source = entry["source"]
            sources.add(source)
            kind = "derived" if source in ("ACLED", "UCDP") else "reported"
            info = observation(source, timestamp, kind)
            info["version"] = entry.get("version")
            row = dict(
                base,
                total_deaths=entry["total"],
                last_updated=timestamp,
                data_sources=[source],
                provenance={"total": info},
                civilian_deaths=None,
                military_deaths=None,
                children_deaths=None,
                description="",
                parties_involved=entry.get("parties", []),
            )
            if source == "UCDP":
                lo, hi = entry.get("low"), entry.get("high")
                if valid(lo) and valid(hi) and lo <= entry["total"] <= hi:
                    row.update(deaths_low=lo, deaths_high=hi)
        elif old:
            row = dict(
                old, provenance={"total": dict(old["provenance"]["total"], stale=True)}
            )
        else:
            info = observation("Static baseline", None, "baseline")
            info["stale"] = True
            row = dict(
                base,
                last_updated=None,
                provenance={"total": info},
                civilian_deaths=None,
                military_deaths=None,
                children_deaths=None,
            )

        row["id"] = country
        # An independent civilian report is not an additive military breakdown.
        # Retain incompatible evidence for inspection, never inflate the total.
        if country == "Ukraine":
            prior_civ = old and old["provenance"].get("civilian")
            if valid(civilians):
                sources.add("OHCHR")
                civ = dict(observation("OHCHR", timestamp, "reported"), value=civilians)
            elif prior_civ:
                civ = dict(prior_civ, stale=True)
            else:
                civ = None
            if civ:
                civ["exceeds_total"] = civ["value"] > row["total_deaths"]
                row["provenance"]["civilian"] = civ
                row["civilian_deaths"] = None if civ["exceeds_total"] else civ["value"]

        if not old or valid(entry.get("total")):
            row["intensity_tier"] = compute_intensity_tier(
                entry.get("event_count", 0), row["total_deaths"]
            )
        rows.append(row)
    return dict(
        records=rows,
        attempted_at=timestamp,
        sources=sorted(sources),
        fetched_at=timestamp if sources else previous.get("fetched_at"),
    )


def chart_view(snapshot):
    """No country baselines or ACLED substitutions in the restricted chart view."""
    chart = snapshot.get("chart", {})
    rows = [
        r
        for r in chart.get("records", [])
        if r["provenance"]["total"]["source"] in ("UCDP", "OCHA")
    ]
    return dict(
        records=rows,
        sources=chart.get("sources", []),
        fetched_at=chart.get("fetched_at"),
    )


async def read_snapshot(db):
    doc = await db.system_metadata.find_one({"_id": KEY}, {"_id": 0})
    if not doc:
        return build({}, {}, None, None)
    cutoff = datetime.now(timezone.utc) - MAX_AGE
    for row in doc["records"] + doc["chart"]["records"]:
        for field in row["provenance"].values():
            if (
                not field["retrieved_at"]
                or datetime.fromisoformat(field["retrieved_at"]) < cutoff
            ):
                field["stale"] = True
    return doc


async def publish(db, started, totals, civilians, chart_totals=None):
    stamp = datetime.now(timezone.utc).isoformat()
    # Compare and swap: a slow refresh must not overwrite a newer one.
    while True:
        old = await read_snapshot(db)
        if old.get("started_at", "") >= started.isoformat():
            return old
        doc = build(old, totals, civilians, stamp)
        restricted = {
            k: v
            for k, v in (chart_totals or {}).items()
            if v["source"] in ("UCDP", "OCHA")
        }
        doc["chart"] = build(old.get("chart", {}), restricted, civilians, stamp)
        doc["chart_sources"] = doc["chart"]["sources"]
        doc["started_at"] = started.isoformat()
        try:
            result = await db.system_metadata.replace_one(
                {"_id": KEY, "started_at": old.get("started_at")},
                dict(doc, _id=KEY),
                upsert=not old.get("started_at"),
            )
        except DuplicateKeyError:
            continue
        if result.matched_count or result.upserted_id is not None:
            return doc


def counter_payload(snapshot):
    by_country = {r["country"]: r for r in snapshot["records"]}
    cards = []
    for model in COUNTER_CONFLICTS_METADATA:
        row = by_country.get(model["country"])
        reference = None
        if row and row["last_updated"]:
            reference = dict(
                row["provenance"]["total"],
                value=row["total_deaths"],
                low=row.get("deaths_low"),
                high=row.get("deaths_high"),
            )
        cards.append(
            dict(
                model,
                reference=reference,
                civilian_reference=row["provenance"].get("civilian") if row else None,
            )
        )
    return {
        **{k: snapshot[k] for k in ("fetched_at", "attempted_at", "sources")},
        "conflicts": cards,
    }


def statistics(snapshot):
    rows = snapshot["records"]
    result = dict(
        total_conflicts=len(rows),
        active_conflicts=sum(r["status"] == "active" for r in rows),
        last_fetch_at=snapshot["fetched_at"],
        sources=snapshot["sources"],
        stale_countries=[
            r["country"] for r in rows if r["provenance"]["total"]["stale"]
        ],
    )
    for key in (
        "total_deaths",
        "civilian_deaths",
        "military_deaths",
        "children_deaths",
    ):
        values = [r[key] for r in rows]
        result[key] = None if not values or None in values else sum(values)
    return result
