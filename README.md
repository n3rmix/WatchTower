# WatchTower

<div align="center">

**Global Conflict Death Projections**

A dashboard for comparing conflict death projections with separately retrieved country references.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Data classifications](#data-classifications) • [Features](#features) • [Tech Stack](#tech-stack) • [Installation](#installation) • [Data Sources](#data-sources) • [API](#api-documentation)

</div>

---

## Overview

WatchTower projects deaths across 14 tracked conflicts using fixed daily rates. These are scenarios, not verified death counts or documented minimums. The model does not estimate a statistical confidence interval.

Each total is the sum of individual baselines plus elapsed days times the configured rate, rounded down per conflict. Child projections use their own baselines and rates. Year-to-date projections start on January 1 UTC or the conflict start date, whichever is later. A zero daily rate contributes nothing to the year-to-date model, even if deaths occurred earlier this year.

Country references can cover different events, periods and definitions. They never reset the model. The original baselines, links and rates in [baselines.py](backend/baselines.py) have not been independently verified. Review them before publication.

## Data classifications

Read each figure by asking two questions: **How was it produced?** and **When did WatchTower last retrieve it?** The counter shows a projection. The reference figures on each card show what external sources reported or what WatchTower calculated from their records.

| Label | What it means | Example |
|---|---|---|
| **Reported** | WatchTower extracts a figure published by a source. The label does not imply independent verification. | A civilian death count from OHCHR or a Gaza total from OCHA. |
| **Derived** | WatchTower adds up individual event records from one provider. The total depends on that provider’s coverage and definitions. | The sum of UCDP event estimates or ACLED fatalities for a country. |
| **Projected** | WatchTower applies a fixed daily rate to a dated starting value. The number can rise without a new report. | The main counter and the separate child death projection. |
| **Baseline** | A stored starting value for the model. The main country API also uses a separate static fallback when it has never retrieved a total. | A conflict card’s dated starting count, or a fallback country record with no retrieval time. |

**Stale** describes freshness, not how a figure was produced. If a refresh fails for a figure or its last retrieval was more than two hours ago, WatchTower keeps the previous value and marks it stale. Static country fallbacks are always stale. Check each reference separately: a successful update for one country does not make another country’s figures current.

**Example with fictional numbers:** A baseline of 1,000 deaths and a rate of 5 per day produce a projection of 1,050 after 10 days. If a provider’s event records add up to 980, the card shows 980 as the derived reference alongside the 1,050 projection. If the next retrieval fails, 980 stays visible as stale while the projection continues. The difference of 70 is not evidence of unreported deaths.

### Reading the API

In [country records](backend/snapshots.py), `provenance.total.kind` is `reported`, `derived` or `baseline`. The separate `stale` flag records freshness. The [frontend calculates projections](frontend/src/lib/projections.js), so `projected` is not an API reference kind.

`retrieved_at` tells you when WatchTower obtained a figure, not when the deaths occurred. An unknown observation date appears as `observed_at: null`. A missing reference or breakdown is also `null`, never an implied zero.

## Features

### Projection counter

- **Real-time hero counter** — total estimated deaths across all tracked conflicts, animated to the second using per-conflict daily death rates
- **Children counter** — running estimate of child deaths across all conflicts, sourced from UNICEF, Save the Children, and conflict-specific monitors
- **Stat pills** — Projected deaths this year (UTC), active conflicts, global deaths per day
- **Rate indicators** — deaths per hour and deaths per minute

### GDELT Alert Ticker

- Breaking geopolitical headlines pulled from GDELT DOC 2.0
- Auto-scrolling feed of media-detected conflict escalation signals

### Children Breakdown

- Per-conflict child death estimates with horizontal bar chart scaled to the highest-casualty conflict
- Child daily rate applied to the dated child baseline

### Conflict Grid

- One card per tracked conflict: flag, region, estimated total deaths, progress bar relative to highest-toll conflict, daily rate, start date, methodology note, and source link
- Sorted by death toll descending

### Source Transparency

- Header shows the last successful retrieval (UTC), latest sources and an approximate countdown
- Individual references are marked stale after a missed refresh or two hours without retrieval
- Cards link to the configured baseline references

### Hourly Live Data Refresh

- Casualty figures pulled from primary sources every hour via APScheduler
- New references may revise earlier values down as well as up
- Manual refresh available via the header button

---

## Tracked Conflicts

| Conflict | Region | Status |
|----------|--------|--------|
| Ukraine–Russia War | Europe | Active |
| Sudan Civil War | Africa | Active |
| Gaza — Palestine | Middle East | Active |
| Myanmar Civil War | Asia | Active |
| Nigeria — Multi-Conflict | Africa | Active |
| Syria | Middle East | Active |
| Somalia — al-Shabaab | Africa | Active |
| Haiti — Gang Violence | Americas | Active |
| Ethiopia (Tigray & Amhara) | Africa | Active |
| Mexico — Cartel Wars | Americas | Active |
| Lebanon — Israel War | Middle East | Active |
| Iran War (US–Israel) | Middle East | Active |
| Twelve-Day War (Iran–Israel) | Middle East | Ended |
| Iran — Protest Crackdown | Middle East | Ended |

*Baselines anchored April 1, 2026. Totals projected forward using per-conflict daily death rates.*

---

## Data Sources

### Primary Live Sources (queried every hour)

| Source | Coverage | Authentication |
|--------|----------|----------------|
| **UCDP GED** — Uppsala Conflict Data Program | Mapped countries: georeferenced event deaths | `UCDP_API_KEY` env var (required since Feb 2026) |
| **OHCHR** — UN Office of the High Commissioner for Human Rights | Ukraine civilian casualties (scraped) | None |
| **OCHA oPt** — UN Office for Coordination of Humanitarian Affairs | Gaza total deaths (scraped) | None |
| **ACLED** — Armed Conflict Location & Event Data | Mapped countries (optional) | `ACLED_EMAIL` + `ACLED_KEY` env vars |
| **GDELT DOC 2.0** — Global Database of Events, Language and Tone | Breaking conflict headlines | None (public API) |

For the main country view ACLED takes priority over UCDP where available. OCHA takes precedence for Gaza. OHCHR civilian figures are independent and never added to a military estimate. The restricted chart view accepts UCDP and OCHA totals only, with OHCHR civilian context. It omits countries without an eligible reference. GDELT is never a casualty source. Fixed March 2026 articles and annual execution counts are not used to refresh Iran war fatalities.

If a retrieval fails, the prior value and retrieval time are retained and marked stale. On a cold start the main country view can contain static fallback records with no retrieval timestamp. Retrieval time does not imply an observation date. Scraped values require manual verification.

### Baseline Attribution (per-conflict)

- UNICEF, Save the Children, AAPP (children figures)
- Lebanese Health Ministry, WHO EMRO, UNIFIL (Lebanon)
- Gaza Health Ministry, WHO (Gaza)
- HRANA, Iran Human Rights (Iran)
- INEGI, ACLED (Mexico)
- BINUH, ACLED (Haiti)
- PMC/NIH Tigray Study, HRW (Ethiopia)

---

## Tech Stack

### Backend
- **FastAPI** — Python web framework
- **Motor** — Async MongoDB driver
- **MongoDB** — Document database for conflict/news data
- **APScheduler** — Hourly background data refresh
- **Feedparser** — RSS feed parsing
- **BeautifulSoup4** — Web scraping (OHCHR, OCHA)
- **Aiohttp** — Async HTTP client for UCDP / ACLED / GDELT DOC 2.0

### Frontend
- **React 19** — UI library
- **Tailwind CSS** — Utility-first styling
- **React Fast Marquee** — GDELT alert ticker
- **Lucide React** — Icon system
- **Axios** — HTTP client

### Design System
- **Typography:** Barlow Condensed (headings), Manrope (body), JetBrains Mono (data)
- **Theme:** Dark mode tactical/situation room aesthetic
- **Color Palette:** Red (`#dc2626`) primary, zinc grays
- **Layout:** Sharp edges, no rounded corners, maximum data density

---

## Installation

For the complete step-by-step guide including MongoDB setup and troubleshooting, see **[LOCAL_DEPLOYMENT.md](LOCAL_DEPLOYMENT.md)**.

### Prerequisites
- Node.js 18+ and Yarn
- Python 3.11+
- MongoDB (local or cloud)
- UCDP API access token ([request free at ucdp.uu.se](https://ucdp.uu.se))

### Quick Setup

**1. Backend**
```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt

# Create .env — see LOCAL_DEPLOYMENT.md for all options
cat > .env << 'EOF'
MONGO_URL=mongodb://localhost:27017
DB_NAME=conflict_tracker
CORS_ORIGINS=*
UCDP_API_KEY=your-ucdp-access-token
EOF
```

**2. Frontend**
```bash
cd frontend
yarn install
echo "REACT_APP_BACKEND_URL=http://localhost:8001" > .env
```

**3. Run**
```bash
# Background daemons (from repo root)
./start.sh      # start backend + frontend
./stop.sh       # stop both

# Or manually
cd backend && source venv/bin/activate
export OPENSSL_CONF="$(pwd)/openssl_atlas.cnf"
python -m uvicorn server:app --reload --host 0.0.0.0 --port 8001

cd frontend && yarn start

# Logs
tail -f logs/backend.log
tail -f logs/frontend.log
```

- Frontend → http://localhost:3000
- Backend API → http://localhost:8001
- API docs → http://localhost:8001/docs

---

## API Documentation

### `GET /api/counter-conflicts`
Returns the model inputs, not an automatically reconciled death toll. Each card can have a separate `reference` (country total) and `civilian_reference`. A missing reference is null. Source-specific uncertainty bounds are attached only to their own estimates.

### `GET /api/conflicts` and `GET /api/stats`
Country records include per-field provenance: kind, source, retrieval and observation timestamps, and stale status. Civilian, military and child counts are nullable. An incompatible civilian value remains in provenance with `exceeds_total` set. Aggregates with incomplete breakdowns return null rather than a misleading partial sum. The country dataset is not the 14-conflict projection.

### `GET /api/chart-conflicts` and `GET /api/chart-stats`
Restricted coverage as described above. An empty dataset returns null totals, not zero casualties.

### `GET /api/last-update`
`attempted_at` records the latest completed collection attempt; `fetched_at` records the last successful retrieval of any main source. `sources` and `chart_sources` list successful inputs for the latest attempt. Consult individual records for freshness.

### `GET /api/news`
Aggregated news articles from RSS feeds (~60 articles, 12+ sources).

### `POST /api/refresh`
Immediately triggers a full data refresh from all primary sources.

---

## Refresh and upgrade notes

The hourly scheduler and manual refresh call [casualty_sources.py](backend/casualty_sources.py). [snapshots.py](backend/snapshots.py) atomically replaces one MongoDB document in `system_metadata` with ID `casualties-v1`. A slower older refresh cannot replace a newer one. The frontend polls every minute and recalculates projections from wall time each second.

Deploy the backend and frontend together. Existing `conflicts` and `chart_conflicts` collections are not deleted or migrated: their timestamps cannot establish field-level provenance. The first refresh starts a new snapshot. Check coverage and timestamps before switching traffic. Rollback uses the old application and its untouched collections. Consumers must handle nullable counts and country-name identifiers rather than random UUIDs.

## Offline regression tests

From the repository root with the backend dependencies installed:

```sh
(cd backend && python -m pip install mongomock-motor==0.0.36 && python -m unittest -v)
(cd frontend && npm ci --legacy-peer-deps && CI=true npm test -- --watchAll=false --runInBand && npm run build)
```

Tests use an in-memory MongoDB substitute and stubbed network responses. They do not verify real provider availability or baseline accuracy.

## Design Philosophy

WatchTower follows a **situation room aesthetic** inspired by military command centers:

- **Dark Mode First** — Reduces eye strain for extended monitoring sessions
- **Data Density** — Maximum information in minimal space
- **Sharp Edges** — No rounded corners; tactical and precise
- **Monospace Typography** — Clear, unambiguous data display
- **Red Accent** — Urgency and attention to critical information

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## Disclaimer

1. **Data Accuracy:** Casualty figures are estimates based on available data from multiple sources. Actual numbers may vary due to reporting challenges in conflict zones.
2. **Verification:** This platform aggregates data from third-party sources. Cross-reference with primary sources for critical decisions.
3. **Neutrality:** This dashboard aims to present data objectively without political bias. Inclusion of parties/groups does not imply endorsement or condemnation.
4. **Humanitarian Focus:** The primary goal is awareness and transparency to support humanitarian efforts and informed decision-making.
5. **Sensitivity:** Content includes discussion of violence and casualties. Viewer discretion advised.

---

<div align="center">

**Made with purpose to increase transparency and awareness of global conflicts**

</div>
