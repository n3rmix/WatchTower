"""Network adapters. A partial UCDP download is never a valid observation."""

import asyncio
import logging
import os
import re
import ssl
from typing import Dict, Optional

import aiohttp
import certifi
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)
_SCRAPE_SSL = ssl.create_default_context(cafile=certifi.where())
_SCRAPE_SSL.minimum_version = ssl.TLSVersion.TLSv1_2
UCDP_API_BASE = "https://ucdpapi.pcr.uu.se/api"
UCDP_VERSION = "25.1"
# Country IDs for the UCDP API Country= parameter (Gleditsch-Ward codes).
# The parameter accepts comma-separated IDs, which is used where a conflict
# spans both an old and a current country code (e.g. Yemen pre/post unification).
UCDP_COUNTRY_MAP = {
    "Ukraine": "369",
    "Gaza/Palestine": "666",  # Gaza events coded under Israel (GW 666)
    "Sudan": "625",
    "Myanmar": "775",
    "Syria": "652",
    "Yemen": "678,679",  # North Yemen (678) + unified Yemen (679)
    "Ethiopia": "530",
    "DRC (Congo)": "490",
    # Iran excluded: protest crackdowns and shadow-war events fall outside
    # UCDP's battle-deaths methodology; baseline figure is used instead.
}

ACLED_COUNTRY_MAP = {
    "Ukraine": "Ukraine",
    "Gaza/Palestine": "Palestine",
    "Sudan": "Sudan",
    "Myanmar": "Myanmar",
    "Syria": "Syria",
    "Yemen": "Yemen",
    "Ethiopia": "Ethiopia",
    "DRC (Congo)": "Democratic Republic of Congo",
    "Iran": "Iran",
}


def get_acled_credentials():
    """Return ACLED email and API key from environment variables."""
    email = os.environ.get("ACLED_EMAIL") or None
    key = os.environ.get("ACLED_KEY") or None
    return email, key


def get_ucdp_api_key() -> Optional[str]:
    """Return the UCDP access token from the UCDP_API_KEY environment variable."""
    return os.environ.get("UCDP_API_KEY") or None


class Pages:
    """Validate available page and record counts, including lowercase API keys."""

    def __init__(self):
        self.count = 0
        self.expected = None
        self.pages = None

    def read(self, payload, page):
        meta = {key.lower(): value for key, value in payload.items()}
        rows = meta["result"]
        if not isinstance(rows, list) or int(meta.get("page", page)) != page:
            raise ValueError("Invalid UCDP page")
        for name, field in (("totalcount", "expected"), ("totalpages", "pages")):
            if meta.get(name) is not None:
                value = int(meta[name])
                if getattr(self, field) not in (None, value):
                    raise ValueError("UCDP dataset changed during retrieval")
                setattr(self, field, value)
        self.count += len(rows)
        if self.pages is not None:
            more = page < self.pages
        elif self.expected is not None:
            more = self.count < self.expected
        elif "nextpageurl" in meta:
            more = bool(meta["nextpageurl"])
        else:
            more = len(rows) == 1000
        if (more and not rows) or (
            not more and self.expected not in (None, self.count)
        ):
            raise ValueError("Incomplete UCDP dataset")
        return rows, more


async def fetch_ucdp_deaths_for_country(
    country_id: str,
    session: aiohttp.ClientSession,
    api_key: Optional[str] = None,
) -> Optional[Dict]:
    """Fetch cumulative deaths and actor names from the UCDP GED API for a country.

    Returns a dict with keys:
      total       – sum of best-estimate deaths across all events
      low         – sum of low-estimate deaths
      high        – sum of high-estimate deaths
      event_count – total number of GED events
      parties     – sorted list of unique side_a / side_b actor names

    country_id is a comma-separated string of Gleditsch-Ward country codes,
    e.g. '369' for Ukraine or '678,679' for Yemen (spans two GW codes).
    Sends x-ucdp-access-token when an API key is configured (required since Feb 2026).
    Paginates through all result pages.
    """
    try:
        url = f"{UCDP_API_BASE}/gedevents/{UCDP_VERSION}"
        headers: Dict[str, str] = {}
        if api_key:
            headers["x-ucdp-access-token"] = api_key
        page_size = 1000
        page = 1
        total = low = high = event_count = 0
        parties: set = set()
        pages = Pages()
        has_bounds = True
        while True:
            params = {"pagesize": page_size, "page": page, "Country": country_id}
            async with session.get(
                url,
                params=params,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=30),
            ) as resp:
                if resp.status != 200:
                    logger.warning(
                        f"UCDP returned HTTP {resp.status} for country_id={country_id}"
                    )
                    return None
                data = await resp.json()
                results, more = pages.read(data, page)
                event_count += len(results)
                for event in results:
                    total += int(event["best"])
                    if event.get("low") is None or event.get("high") is None:
                        has_bounds = False
                    low += int(event.get("low", 0) or 0)
                    high += int(event.get("high", 0) or 0)
                    for side in ("side_a", "side_b"):
                        name = (event.get(side) or "").strip()
                        if name:
                            parties.add(name)
                if not more:
                    break
                page += 1
        if not event_count:
            return None
        if not has_bounds:
            low = high = None
        logger.info(
            f"UCDP: country_id={country_id} → {total} deaths "
            f"(low={low}, high={high}, {event_count} events, {len(parties)} actors, {page} page(s))"
        )
        return {
            "total": total,
            "low": low,
            "high": high,
            "event_count": event_count,
            "parties": sorted(parties),
        }
    except Exception as e:
        logger.warning(f"UCDP fetch error for country_id={country_id}: {e}")
    return None


async def fetch_ucdp_data() -> Dict[str, Dict]:
    """Fetch UCDP GED data for all tracked conflicts.

    Returns {conflict_country: {"total": int, "low": int, "high": int, "parties": List[str]}}.
    """
    api_key = get_ucdp_api_key()
    results: Dict[str, Dict] = {}
    async with aiohttp.ClientSession(
        headers={"User-Agent": "WatchTower/1.0"}
    ) as session:
        tasks = []
        keys = []
        for conflict_country, ucdp_country in UCDP_COUNTRY_MAP.items():
            keys.append(conflict_country)
            tasks.append(fetch_ucdp_deaths_for_country(ucdp_country, session, api_key))
        raw = await asyncio.gather(*tasks, return_exceptions=True)
        for key, item in zip(keys, raw):
            if isinstance(item, dict):
                results[key] = item
    logger.info(
        f"UCDP fetch complete: {len(results)}/{len(UCDP_COUNTRY_MAP)} countries updated"
    )
    return results


async def fetch_acled_deaths_for_country(
    country_name: str, email: str, api_key: str, session: aiohttp.ClientSession
) -> Optional[int]:
    """Fetch total fatalities for a country from the ACLED API."""
    try:
        url = "https://api.acleddata.com/acled/read"
        params = {
            "key": api_key,
            "email": email,
            "country": country_name,
            "fields": "fatalities",
            "limit": 0,
        }
        async with session.get(
            url, params=params, timeout=aiohttp.ClientTimeout(total=30)
        ) as resp:
            if resp.status == 200:
                data = await resp.json()
                if not data.get("data") or int(
                    data.get("count", len(data["data"]))
                ) != len(data["data"]):
                    return None
                total = sum(int(e["fatalities"]) for e in data["data"])
                logger.info(f"ACLED: {country_name} → {total} fatalities")
                return total
    except Exception as e:
        logger.warning(f"ACLED fetch error for {country_name}: {e}")
    return None


async def fetch_acled_data(email: str, api_key: str) -> Dict[str, int]:
    """Fetch ACLED fatalities for all tracked conflicts."""
    results: Dict[str, int] = {}
    async with aiohttp.ClientSession(
        headers={"User-Agent": "WatchTower/1.0"}
    ) as session:
        tasks = []
        keys = []
        for conflict_country, acled_country in ACLED_COUNTRY_MAP.items():
            keys.append(conflict_country)
            tasks.append(
                fetch_acled_deaths_for_country(acled_country, email, api_key, session)
            )
        totals = await asyncio.gather(*tasks, return_exceptions=True)
        for key, total in zip(keys, totals):
            if isinstance(total, int) and total is not None:
                results[key] = total
    logger.info(
        f"ACLED fetch complete: {len(results)}/{len(ACLED_COUNTRY_MAP)} countries updated"
    )
    return results


async def scrape_ohchr_ukraine_civilian_deaths() -> Optional[int]:
    """
    Scrape OHCHR Ukraine monitor page for the latest confirmed civilian death count.
    Returns the number if found, None otherwise.
    """
    urls_to_try = [
        "https://www.ohchr.org/en/news/latest/ukraine",
        "https://ukraine.un.org/en/sdgs",
    ]
    try:
        connector = aiohttp.TCPConnector(ssl=_SCRAPE_SSL)
        async with aiohttp.ClientSession(
            headers={"User-Agent": "Mozilla/5.0 (compatible; WatchTower/1.0)"},
            connector=connector,
        ) as session:
            for url in urls_to_try:
                try:
                    async with session.get(
                        url, timeout=aiohttp.ClientTimeout(total=20)
                    ) as resp:
                        if resp.status == 200:
                            html = await resp.text()
                            text = BeautifulSoup(html, "lxml").get_text(" ", strip=True)
                            patterns = [
                                r"(\d[\d,]+)\s+civilians?\s+(?:have been\s+)?(?:were\s+)?killed",
                                r"killed\s+(?:at least\s+)?(\d[\d,]+)\s+civilians?",
                                r"civilian\s+(?:deaths?|casualties?|fatalities?)\s*[:\-–]\s*(\d[\d,]+)",
                                r"(\d[\d,]+)\s+civilian\s+deaths?",
                            ]
                            for pattern in patterns:
                                match = re.search(pattern, text, re.IGNORECASE)
                                if match:
                                    num = int(match.group(1).replace(",", ""))
                                    if 1000 < num < 1_000_000:  # Sanity check
                                        logger.info(
                                            f"OHCHR Ukraine civilian deaths: {num}"
                                        )
                                        return num
                except Exception as e:
                    logger.warning(f"OHCHR scrape attempt failed for {url}: {e}")
    except Exception as e:
        logger.warning(f"OHCHR Ukraine scrape error: {e}")
    return None


async def scrape_ocha_gaza_deaths() -> Optional[int]:
    """
    Scrape OCHA oPt pages for the latest Gaza total death count.
    Returns the number if found, None otherwise.
    """
    urls_to_try = [
        "https://www.ochaopt.org/content/hostilities-gaza-strip-and-israel-flash-update",
        "https://www.ochaopt.org/",
    ]
    try:
        connector = aiohttp.TCPConnector(ssl=_SCRAPE_SSL)
        async with aiohttp.ClientSession(
            headers={"User-Agent": "Mozilla/5.0 (compatible; WatchTower/1.0)"},
            connector=connector,
        ) as session:
            for url in urls_to_try:
                try:
                    async with session.get(
                        url, timeout=aiohttp.ClientTimeout(total=20)
                    ) as resp:
                        if resp.status == 200:
                            html = await resp.text()
                            text = BeautifulSoup(html, "lxml").get_text(" ", strip=True)
                            patterns = [
                                r"(\d[\d,]+)\s+Palestinians?\s+(?:have been\s+)?(?:were\s+)?killed",
                                r"(\d[\d,]+)\s+people\s+(?:have been\s+)?killed\s+in\s+Gaza",
                                r"killed\s+(?:at least\s+)?(\d[\d,]+)\s+Palestinians?",
                                r"total\s+(?:deaths?|fatalities?|killed)\s*[:\-–]\s*(\d[\d,]+)",
                            ]
                            for pattern in patterns:
                                match = re.search(pattern, text, re.IGNORECASE)
                                if match:
                                    num = int(match.group(1).replace(",", ""))
                                    if 1000 < num < 500_000:  # Sanity check
                                        logger.info(f"OCHA Gaza total deaths: {num}")
                                        return num
                except Exception as e:
                    logger.warning(f"OCHA scrape attempt failed for {url}: {e}")
    except Exception as e:
        logger.warning(f"OCHA Gaza scrape error: {e}")
    return None


async def collect():
    """Return independent country totals and a separate civilian observation."""
    email, key = get_acled_credentials()
    jobs = [
        fetch_ucdp_data(),
        scrape_ohchr_ukraine_civilian_deaths(),
        scrape_ocha_gaza_deaths(),
    ]
    if email and key:
        jobs.append(fetch_acled_data(email, key))
    results = await asyncio.gather(*jobs, return_exceptions=True)
    for index, value in enumerate(results):
        if isinstance(value, BaseException):
            logger.warning(
                "Casualty adapter %d failed: %s", index, type(value).__name__
            )
            results[index] = None
    ucdp, civilians, gaza, *acled = results
    totals = {
        k: dict(v, source="UCDP", version=UCDP_VERSION) for k, v in (ucdp or {}).items()
    }
    chart_totals = totals.copy()
    if acled and acled[0]:
        totals.update({k: {"total": v, "source": "ACLED"} for k, v in acled[0].items()})
    if isinstance(gaza, int):
        totals["Gaza/Palestine"] = {"total": gaza, "source": "OCHA"}
        chart_totals["Gaza/Palestine"] = totals["Gaza/Palestine"]
    # Annual execution statistics and fixed-month articles are not live war totals.
    return totals, civilians, chart_totals
