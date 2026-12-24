"""Offline regression suite. Run from backend with python -m unittest."""

import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from mongomock_motor import AsyncMongoMockClient

with patch.dict(os.environ, MONGO_URL="mongodb://localhost", DB_NAME="test"):
    import server

import casualty_sources as adapters
from snapshots import build, publish, read_snapshot, counter_payload, statistics


def ukraine(n):
    return {"Ukraine": {"source": "ACLED", "total": n}}


class Casualties(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.db = AsyncMongoMockClient().watchtower
        self.now = datetime.now(timezone.utc)
        self.ts = self.now.isoformat()

    def test_civilian_evidence_is_not_added_to_estimated_military(self):
        snapshot = build({}, ukraine(465000), 20000, self.ts)
        row = snapshot["records"][0]
        self.assertEqual((row["total_deaths"], row["civilian_deaths"]), (465000, 20000))
        self.assertIsNone(row["military_deaths"])
        self.assertIsNone(row["children_deaths"])
        self.assertIsNone(statistics(snapshot)["civilian_deaths"])

    def test_incompatible_civilian_count_is_flagged(self):
        row = build({}, ukraine(10), 11, self.ts)["records"][0]
        self.assertIsNone(row["civilian_deaths"])
        self.assertTrue(row["provenance"]["civilian"]["exceeds_total"])

    def test_downward_revision_and_independent_child_anchor(self):
        old = build({}, ukraine(500000), None, self.ts)
        new = build(old, ukraine(310000), None, self.ts)
        a, b = [counter_payload(s)["conflicts"][0] for s in (old, new)]
        self.assertEqual(b["reference"]["value"], 310000)
        for key in ("snap_date", "base_cumulative", "child_deaths"):
            self.assertEqual(a[key], b[key])

    def test_static_fallback_is_not_a_new_observation(self):
        s = build({}, {}, None, self.ts)
        self.assertIsNone(s["fetched_at"])
        self.assertTrue(all(r["last_updated"] is None for r in s["records"]))
        self.assertTrue(
            all(c["reference"] is None for c in counter_payload(s)["conflicts"])
        )

    async def test_stale_after_failed_or_partial_refresh(self):
        first = await publish(self.db, self.now, ukraine(123), 20)
        second = await publish(self.db, self.now + timedelta(seconds=1), {}, None)
        self.assertEqual(first["fetched_at"], second["fetched_at"])
        self.assertEqual(second["sources"], [])
        third = await publish(self.db, self.now + timedelta(seconds=2), {}, 30)
        ref = counter_payload(third)["conflicts"][0]
        self.assertEqual(ref["reference"]["value"], 123)
        self.assertTrue(ref["reference"]["stale"])
        self.assertFalse(ref["civilian_reference"]["stale"])
        self.assertEqual(ref["reference"]["retrieved_at"], first["fetched_at"])

    async def test_slow_writer_cannot_overwrite_newer_snapshot(self):
        await publish(self.db, self.now, ukraine(80), None)
        await publish(self.db, self.now - timedelta(minutes=1), ukraine(90), None)
        self.assertEqual(
            (await read_snapshot(self.db))["records"][0]["total_deaths"], 80
        )

    async def test_failed_write_preserves_previous_snapshot(self):
        await publish(self.db, self.now, ukraine(80), None)
        with patch.object(
            type(self.db.system_metadata), "replace_one", AsyncMock(side_effect=OSError)
        ):
            with self.assertRaises(OSError):
                await publish(
                    self.db, self.now + timedelta(seconds=1), ukraine(90), None
                )
        self.assertEqual(
            (await read_snapshot(self.db))["records"][0]["total_deaths"], 80
        )

    async def test_age_marks_stale_even_if_scheduler_stops(self):
        await publish(self.db, self.now, ukraine(80), None)
        with patch("snapshots.datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now + timedelta(hours=3)
            doc = await read_snapshot(self.db)
        self.assertTrue(doc["records"][0]["provenance"]["total"]["stale"])

    async def test_api_consistency(self):
        chart = {
            "Ukraine": {
                "source": "UCDP",
                "total": 300000,
                "low": 290000,
                "high": 310000,
            },
            "Sudan": {"source": "ACLED", "total": 100},
        }
        await publish(self.db, self.now, ukraine(310000), 20000, chart)
        transport = httpx.ASGITransport(app=server.app)
        with patch.object(server, "db", self.db):
            async with httpx.AsyncClient(
                transport=transport, base_url="http://test"
            ) as client:

                async def get(path):
                    response = await client.get("/api/" + path)
                    response.raise_for_status()
                    return response.json()

                self.assertIn("ACLED", (await get("stats"))["sources"])
                self.assertEqual((await get("conflicts"))[0]["total_deaths"], 310000)
                chart_stats = await get("chart-stats")
                self.assertNotIn("ACLED", chart_stats["sources"])
                self.assertEqual(chart_stats["total_deaths"], 300000)
                chart_rows = await get("chart-conflicts")
                self.assertEqual(len(chart_rows), 1)
                self.assertEqual(chart_rows[0]["deaths_low"], 290000)
                self.assertNotIn("ACLED", str(chart_rows))
                counter = await get("counter-conflicts")
                self.assertEqual(len(counter["conflicts"]), 14)
                self.assertEqual(
                    counter["fetched_at"], (await get("last-update"))["fetched_at"]
                )
                self.assertEqual(counter["conflicts"][0]["reference"]["value"], 310000)

    async def test_second_page_error_discards_first_page(self):
        session = MagicMock()
        first, second = MagicMock(), MagicMock()
        first.status, second.status = 200, 503
        first.json = AsyncMock(return_value={"Result": [{"best": 5}], "TotalPages": 2})
        session.get.return_value.__aenter__.side_effect = [first, second]
        self.assertIsNone(await adapters.fetch_ucdp_deaths_for_country("369", session))
        self.assertEqual(session.get.call_count, 2)

    def test_truncated_last_page(self):
        pages = adapters.Pages()
        pages.read({"Result": [{"best": 1}], "totalpages": 2, "totalcount": 3}, 1)
        with self.assertRaises(ValueError):
            pages.read({"Result": [{"best": 2}]}, 2)

    async def test_source_priority_does_not_mix_uncertainty_bands(self):
        with patch.multiple(
            adapters,
            get_acled_credentials=lambda: ("test", "test"),
            fetch_acled_data=AsyncMock(return_value={"Ukraine": 10}),
            fetch_ucdp_data=AsyncMock(
                return_value={"Ukraine": {"total": 50, "low": 45, "high": 55}}
            ),
            scrape_ohchr_ukraine_civilian_deaths=AsyncMock(return_value=None),
            scrape_ocha_gaza_deaths=AsyncMock(return_value=20),
        ):
            totals, _, chart = await adapters.collect()
        self.assertEqual(chart["Ukraine"]["source"], "UCDP")
        self.assertEqual(totals["Ukraine"], {"source": "ACLED", "total": 10})
        self.assertNotIn("Iran", totals)
        self.assertEqual(chart["Gaza/Palestine"]["source"], "OCHA")
