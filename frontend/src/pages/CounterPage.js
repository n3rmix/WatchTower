import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import axios from 'axios';
import { ComposableMap, Geographies, Geography } from 'react-simple-maps';
import Header from '../components/Header';
import GdeltAlertTicker from '../components/GdeltAlertTicker';

import { project } from '../lib/projections';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || '';

function Reference({ item, label }) {
  if (!item) return null;
  return (
    <p className="mt-2 text-micro leading-tight text-ph">
      {label} · {item.kind} · {item.source} {item.version} · {fmt(item.value)}
      {item.low != null && item.high != null && <> (range {fmt(item.low)} to {fmt(item.high)})</>}
      <br />
      {item.stale && <strong>STALE · </strong>}
      Retrieved {new Date(item.retrieved_at).toUTCString()} · observation date unknown
      {item.exceeds_total && <strong> · incompatible with country total</strong>}
    </p>
  );
}

// ─── UTILITIES ────────────────────────────────────────────────────────────────
function fmt(n) {
  return new Intl.NumberFormat('en-US').format(Math.round(n));
}

function fmtShort(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M';
  if (n >= 1_000) return Math.round(n / 1_000) + 'K';
  return fmt(n);
}

// ─── CONFLICT CARD ────────────────────────────────────────────────────────────
function ConflictCard({ conflict, maxDeaths }) {
  const pct = Math.min((conflict.currentDeaths / Math.max(maxDeaths, 1)) * 100, 100);

  return (
    <article className="panel row-in flex flex-col gap-3 p-3">
      {/* Top row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-baseline gap-1.5">
            <span className="text-micro text-ph-dim">&gt;</span>
            {conflict.flag && <span className="text-micro leading-none">{conflict.flag}</span>}
            <span className="truncate text-body uppercase leading-none tracking-[0.06em] text-ph">
              {conflict.name}
            </span>
          </div>
          <span className="mt-1 text-micro uppercase tracking-[0.18em] text-ph-dim">
            {conflict.region}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <div className="text-lead leading-none tabular-nums text-ph phosphor">
            {fmt(conflict.currentDeaths)}
          </div>
          <div className="text-micro uppercase tracking-[0.18em] text-ph-dim">est. deaths</div>
        </div>
      </div>

      {/* Progress bar */}
      <div className="bar">
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>

      {/* Meta row */}
      <div className="leader text-micro uppercase tracking-[0.08em] text-ph-dim">
        <span>Since {conflict.startDateFormatted}</span>
        <span className="leader-dots" />
        {conflict.dailyRate > 0 && <span>~{conflict.dailyRate}/day</span>}
        {conflict.dailyRate === 0 && <span>ended</span>}
      </div>

      {/* Note */}
      <p className="border-t-2 border-ph-faint pt-2 text-micro leading-tight text-ph-dim">
        Model baseline: {fmt(conflict.baseCumulative)} on {conflict.snapDate.slice(0, 10)} UTC.
        {' '}{conflict.note}
      </p>
      <Reference item={conflict.reference} label="Country reference" />
      <Reference item={conflict.civilianReference} label="Civilian reference" />
      <p className="text-micro leading-tight text-ph-dim">
        {!conflict.reference && 'No country reference available. '}
        Child projection: {fmt(conflict.currentChildDeaths)} from {fmt(conflict.childDeaths)}
        {' '}+ {conflict.childDailyRate}/day · <a className="underline" href={conflict.childSourceUrl}>{conflict.childSource}</a>
      </p>

      {/* Source link */}
      <a
        href={conflict.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-auto flex w-fit items-center gap-1.5 text-micro uppercase tracking-[0.08em] text-ph-dim transition-colors hover:text-ph"
      >
        <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
        </svg>
        {conflict.source}
      </a>
    </article>
  );
}

// ─── CHILDREN SECTION ────────────────────────────────────────────────────────
function ChildrenBreakdown({ conflicts }) {
  const relevant = [...conflicts]
    .filter(c => c.currentChildDeaths > 0)
    .sort((a, b) => b.currentChildDeaths - a.currentChildDeaths);
  const maxVal = relevant[0]?.currentChildDeaths || 1;

  return (
    <div className="flex flex-col gap-2">
      {relevant.map(c => {
        const pct = (c.currentChildDeaths / maxVal) * 100;
        return (
          <div key={c.id} className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 items-center gap-1.5">
              <span className="text-micro leading-none">{c.flag}</span>
              <span className="truncate text-micro uppercase tracking-[0.08em] text-ph-dim">
                {c.name.replace(/ —.*/, '').replace(/–.*/, '').replace(/ \(.*/, '')}
              </span>
            </div>
            <div className="bar flex-1">
              <div className="bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-16 text-right text-micro tabular-nums text-ph">
              {fmt(c.currentChildDeaths)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── BREAKDOWN MAP ───────────────────────────────────────────────────────────

const GEO_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// ISO 3166-1 numeric ID → conflict name keyword
// geo.id from world-atlas TopoJSON is the numeric ISO code as a string
const CONFLICT_GEO_IDS = {
  4:   'afghanistan',
  104: 'myanmar',
  120: 'cameroon',
  180: ['drc', 'congo'],
  231: 'ethiopia',
  275: ['gaza', 'palestine'],
  332: 'haiti',
  364: 'iran',
  368: 'iraq',
  376: 'israel',
  422: 'lebanon',
  434: 'libya',
  466: 'mali',
  508: 'mozambique',
  566: 'nigeria',
  643: 'russia',
  706: 'somalia',
  729: 'sudan',
  760: 'syria',
  804: 'ukraine',
  887: 'yemen',
};

function BreakdownMap({ conflicts }) {
  const [panel, setPanel] = useState(null);
  const containerRef = useRef(null);

  // numeric geo ID (as string) → conflict object
  const conflictByGeoId = useMemo(() => {
    const result = {};
    for (const [numId, keywords] of Object.entries(CONFLICT_GEO_IDS)) {
      const kws = Array.isArray(keywords) ? keywords : [keywords];
      const conflict = conflicts.find(c =>
        kws.some(k => c.name.toLowerCase().includes(k))
      );
      if (conflict) result[String(numId)] = conflict;
    }
    return result;
  }, [conflicts]);

  const handleGeoClick = (geo, evt) => {
    const conflict = conflictByGeoId[String(geo.id)];
    if (!conflict) { setPanel(null); return; }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    setPanel(prev =>
      prev?.name === conflict.name ? null : {
        x:         evt.clientX - rect.left,
        y:         evt.clientY - rect.top,
        name:      conflict.name,
        region:    conflict.region,
        id:        conflict.id,
        dailyRate: conflict.dailyRate,
        flag:      conflict.flag,
      }
    );
  };

  const shortName = n => n.replace(/ —.*/, '').replace(/\s*–.*/, '').replace(/ \(.*/, '');
  const nf = new Intl.NumberFormat('en-US');

  return (
    <div className="flex flex-col">
      <div
        ref={containerRef}
        className="panel-flat relative w-full overflow-hidden"
        onClick={e => {
          if (e.target.tagName === 'svg' || e.target === containerRef.current) setPanel(null);
        }}
      >
        <ComposableMap
          projection="geoNaturalEarth1"
          projectionConfig={{ scale: 153, center: [15, 10] }}
          style={{ width: '100%', height: 'auto' }}
        >
          <Geographies geography={GEO_URL}>
            {({ geographies }) =>
              geographies.map(geo => {
                const conflict  = conflictByGeoId[String(geo.id)];
                const isConflict = !!conflict;
                const isSelected = panel?.name === conflict?.name;

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    onClick={isConflict ? e => handleGeoClick(geo, e) : undefined}
                    style={{
                      default: {
                        fill:        isSelected ? 'var(--ph)' : isConflict ? 'var(--ph-glow)' : 'rgba(255,255,255,0.05)',
                        stroke:      isConflict ? 'var(--ph-faint)' : 'rgba(255,255,255,0.06)',
                        strokeWidth: isConflict ? 0.6 : 0.4,
                        outline:     'none',
                        cursor:      isConflict ? 'pointer' : 'default',
                        pointerEvents: isConflict ? 'auto' : 'none',
                      },
                      hover: {
                        fill:    isConflict ? 'var(--ph-dim)' : 'rgba(255,255,255,0.05)',
                        outline: 'none',
                        cursor:  isConflict ? 'pointer' : 'default',
                      },
                      pressed: { outline: 'none' },
                    }}
                  />
                );
              })
            }
          </Geographies>
        </ComposableMap>

        {/* Click panel — anchored at click position */}
        {panel && (
          <div
            className="pointer-events-none absolute z-10"
            style={{ left: panel.x, top: panel.y, transform: 'translate(-50%, -115%)' }}
          >
            <div
              className="panel pointer-events-auto w-56 bg-black/80"
              style={{ boxShadow: '0 0 20px var(--ph-glow), 0 4px 16px rgba(0,0,0,0.8)' }}
            >
              <div className="flex items-center justify-between gap-2 border-b-2 border-ph-faint px-2 py-1">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  {panel.flag && <span className="shrink-0 text-micro leading-none">{panel.flag}</span>}
                  <p className="truncate text-micro uppercase tracking-[0.06em] text-ph phosphor">
                    {shortName(panel.name)}
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 text-micro text-ph-dim transition-colors hover:text-ph"
                  onClick={e => { e.stopPropagation(); setPanel(null); }}
                  aria-label="Close details"
                >
                  [x]
                </button>
              </div>
              <div className="space-y-1 px-2 py-2">
                {panel.region && (
                  <div className="leader text-micro uppercase tracking-[0.08em]">
                    <span className="text-ph-dim">Region</span>
                    <span className="leader-dots" />
                    <span className="text-ph">{panel.region}</span>
                  </div>
                )}
                <div className="leader text-micro uppercase tracking-[0.08em]">
                  <span className="text-ph-dim">Est. deaths</span>
                  <span className="leader-dots" />
                  <span className="tabular-nums text-ph phosphor">
                    {nf.format(conflicts.find(c => c.id === panel.id)?.currentDeaths ?? 0)}
                  </span>
                </div>
                {panel.dailyRate > 0 && (
                  <div className="leader text-micro uppercase tracking-[0.08em]">
                    <span className="text-ph-dim">Per day</span>
                    <span className="leader-dots" />
                    <span className="tabular-nums text-ph">~{panel.dailyRate.toFixed(1)}</span>
                  </div>
                )}
                {panel.dailyRate === 0 && (
                  <div className="leader text-micro uppercase tracking-[0.08em]">
                    <span className="text-ph-dim">Status</span>
                    <span className="leader-dots" />
                    <span className="text-ph-dim">Ended</span>
                  </div>
                )}
              </div>
            </div>
            <div
              className="rotate-45 border-b-2 border-r-2 border-ph bg-black"
              style={{ width: 8, height: 8, marginLeft: 'calc(50% - 4px)', marginTop: -5 }}
            />
          </div>
        )}
      </div>
      <p className="mt-2 text-center text-micro uppercase tracking-[0.18em] text-ph-dim">
        [ Click a lit country for details ]
      </p>
    </div>
  );
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export default function CounterPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [status, setStatus] = useState('loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  const snapshotAttempt = useRef(null);

  const refresh = useCallback(async (manual = false) => {
    if (pending.current) return;
    pending.current = true;
    try {
      if (manual) {
        setStatus('loading');
        const result = await axios.post(`${BACKEND_URL}/api/refresh`, null, { timeout: 180000 });
        setRefreshFailed(result.data.status !== 'success');
      }
      const response = await axios.get(`${BACKEND_URL}/api/counter-conflicts`, { timeout: 20000 });
      setSnapshot(response.data);
      if (response.data.attempted_at !== snapshotAttempt.current) {
        snapshotAttempt.current = response.data.attempted_at;
        setRefreshFailed(!response.data.sources?.length);
      }
      setStatus('live');
    } catch {
      setStatus('offline');
    } finally {
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 60000);
    // Use wall time, not accumulated ticks: background tabs must not drift.
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [refresh]);

  const data = useMemo(() => snapshot && project(snapshot, now), [snapshot, now]);
  const sourcesUpdatedAt = snapshot?.fetched_at ? new Date(snapshot.fetched_at) : null;

  // ── Derived values ─────────────────────────────────────────────────────────
  const conflicts = data?.conflicts ?? [];
  const maxDeaths = Math.max(...conflicts.map(c => c.currentDeaths), 1);
  const totalDailyRate = conflicts.reduce((s, c) => s + c.dailyRate, 0);
  const sortedConflicts = [...conflicts].sort((a, b) => b.currentDeaths - a.currentDeaths);

  const statusLabel =
    status === 'live' ? 'LINK STABLE' : status === 'loading' ? 'SYNCING…' : 'NO CARRIER';

  return (
    <div className="min-h-screen w-full bg-black px-2 py-2 font-mono text-ph sm:px-6 sm:py-6">
      <div className="tube power-on mx-auto w-full max-w-[1180px]">
        <div className="tube-layer tube-scanlines" aria-hidden="true" />
        <div className="tube-layer tube-vignette" aria-hidden="true" />
        <div className="tube-layer tube-band" aria-hidden="true" />

        <div className="tube-content flex min-h-[calc(100svh_-_1rem)] flex-col sm:min-h-[calc(100svh_-_3rem)]">
          <Header snapshot={snapshot} now={now} busy={status === 'loading'}
            onRefresh={() => refresh(true)} />

          {/* Status strip */}
          <div className="border-b-2 border-ph-faint px-4 py-2 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <h2 className="text-lead uppercase leading-none tracking-[0.08em] text-ph phosphor">
                  &gt; Conflict death projections
                </h2>
                <p className="mt-1 text-micro uppercase tracking-[0.08em] text-ph-dim">
                  {conflicts.length} tracked conflicts · fixed daily rates, not live reports
                </p>
              </div>
              {/* Status indicator */}
              <div className="flex items-center gap-2">
                <span className={`status-dot ${status === 'live' ? 'status-dot-live' : ''}`} />
                <span className="text-micro uppercase tracking-[0.18em] text-ph-dim">
                  {statusLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1">
            <div className="mx-auto max-w-[1000px] space-y-8 px-4 py-7 sm:px-6">

              {status === 'offline' && snapshot && <p role="alert">Connection failed. Showing cached references and model projections.</p>}
              {status === 'live' && refreshFailed && <p role="alert">No new reference data. Model projections continue independently.</p>}
              {/* ── Hero counter ── */}
              <section className="text-center">
                <p className="text-micro uppercase tracking-[0.2em] text-ph-dim">
                  [ Projected deaths across tracked conflicts ]
                </p>
                <div
                  className="mt-1 text-[clamp(52px,13vw,112px)] leading-[0.95] tabular-nums text-ph phosphor"
                >
                  {data ? fmt(data.totalDeaths) : '—'}
                </div>
                <div className="mx-auto mt-2 h-[2px] w-2/3 bg-[var(--ph-glow-soft)]" />
                <p className="mt-2 text-micro uppercase tracking-[0.08em] text-ph-dim">
                  {sourcesUpdatedAt ? (
                    <>
                      <span>Last successful retrieval </span>
                      <span className="text-ph">
                        {sourcesUpdatedAt.toLocaleString('en-GB', {
                          day: 'numeric', month: 'short', year: 'numeric',
                          hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
                        })}
                      </span>
                      {data.staleCount > 0 && <strong> · {data.staleCount} stale references</strong>}
                      {!snapshot.sources?.length && <strong> · latest refresh unavailable</strong>}
                    </>
                  ) : status === 'loading' ? (
                    <>
                      Loading<span className="blink">▊</span>
                    </>
                  ) : (
                    'Baselines from Apr 2026 · awaiting live update'
                  )}
                </p>
              </section>

              {/* ── Stat pills ── */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {[
                  {
                    label: `Projected in ${data?.year ?? new Date(now).getUTCFullYear()}`,
                    value: data ? fmtShort(data.ytdDeaths) : '—',
                    sub: 'year-to-date · UTC',
                  },
                  {
                    label: 'Tracked Conflicts',
                    value: conflicts.length || '—',
                    sub: 'active + recent',
                  },
                  {
                    label: 'Deaths / Day',
                    value: data ? fmtShort(totalDailyRate) : '—',
                    sub: 'global estimate',
                  },
                ].map(({ label, value, sub }) => (
                  <div key={label} className="panel px-2 py-3 text-center sm:px-4">
                    <p className="text-micro uppercase tracking-[0.18em] text-ph-dim">{label}</p>
                    <p className="text-title leading-none tabular-nums text-ph phosphor">{value}</p>
                    <p className="text-micro uppercase tracking-[0.08em] text-ph-dim">{sub}</p>
                  </div>
                ))}
              </div>

              {/* ── Global rate stats ── */}
              {data && (
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="panel flex items-baseline gap-2 px-3 py-2 text-micro uppercase tracking-[0.08em]">
                    <span className="text-ph-dim">Deaths / hour</span>
                    <span className="leader-dots" />
                    <span className="text-lead leading-none tabular-nums text-ph">
                      {fmt(Math.round(totalDailyRate / 24))}
                    </span>
                  </div>
                  <div className="panel flex items-baseline gap-2 px-3 py-2 text-micro uppercase tracking-[0.08em]">
                    <span className="text-ph-dim">Deaths / minute</span>
                    <span className="leader-dots" />
                    <span className="text-lead leading-none tabular-nums text-ph">
                      {(totalDailyRate / 1440).toFixed(1)}
                    </span>
                  </div>
                </div>
              )}

              {/* ── GDELT alert ticker ── */}
              <GdeltAlertTicker />

              {/* ── Children section ── */}
              {data && (
                <section className="panel p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3 border-b-2 border-ph-faint pb-3">
                    <div>
                      <h3 className="text-body uppercase leading-none tracking-[0.08em] text-ph phosphor">
                        &gt; Children killed
                      </h3>
                      <p className="mt-1 text-micro uppercase tracking-[0.18em] text-ph-dim">
                        Projected from separate child baselines
                      </p>
                    </div>
                    <div className="text-right">
                      <div
                        className="text-title leading-none tabular-nums text-ph phosphor"
                      >
                        {fmt(data.totalChildDeaths)}
                      </div>
                      <div className="text-micro uppercase tracking-[0.18em] text-ph-dim">
                        {((data.totalChildDeaths / Math.max(data.totalDeaths, 1)) * 100).toFixed(1)}% of total
                      </div>
                    </div>
                  </div>

                  {/* Rate stats */}
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-micro uppercase tracking-[0.08em]">
                    <div className="leader gap-2">
                      <span className="text-ph-dim">Per day</span>
                      <span className="tabular-nums text-ph">{data.childDailyRateTotal.toFixed(1)}</span>
                    </div>
                    <div className="leader gap-2">
                      <span className="text-ph-dim">Per hour</span>
                      <span className="tabular-nums text-ph">{(data.childDailyRateTotal / 24).toFixed(1)}</span>
                    </div>
                  </div>

                  {/* Per-conflict bars */}
                  <div className="mt-4">
                    <ChildrenBreakdown conflicts={data.conflicts} />
                  </div>
                </section>
              )}

              {/* ── Conflict grid ── */}
              {data ? (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-ph-faint pb-1">
                    <h3 className="text-body uppercase leading-none tracking-[0.08em] text-ph phosphor">
                      &gt; Conflict breakdown
                    </h3>
                    <span className="text-micro uppercase tracking-[0.18em] text-ph-dim">
                      sorted by projection
                    </span>
                  </div>
                  <BreakdownMap conflicts={sortedConflicts} />
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3 lg:grid-cols-3">
                    {sortedConflicts.map(conflict => (
                      <ConflictCard key={conflict.id} conflict={conflict} maxDeaths={maxDeaths} />
                    ))}
                  </div>
                </section>
              ) : status === 'offline' ? (
                <div className="flex items-center justify-center py-20">
                  <div className="panel px-6 py-5 text-center">
                    <p className="text-lead uppercase tracking-[0.08em] text-ph phosphor">
                      ! Backend offline
                    </p>
                    <p className="mt-2 text-micro uppercase tracking-[0.08em] text-ph-dim">
                      Could not reach {BACKEND_URL} — start the backend and refresh.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center py-20">
                  <p className="text-body uppercase tracking-[0.18em] text-ph-dim">
                    Loading conflict data<span className="blink">▊</span>
                  </p>
                </div>
              )}

              {/* ── Footer / attribution ── */}
              <footer className="border-t-2 border-ph-faint pb-6 pt-5">
                <p className="max-w-2xl text-micro leading-tight text-ph-dim">
                  Each projection adds a fixed daily rate to a dated baseline. Year-to-date figures
                  use that rate from January 1 UTC or the conflict start, whichever is later.
                  These are model estimates, not documented minimums. No statistical confidence
                  interval is available for this model. Country references may cover other periods
                  or events and never reset the projections. Missing breakdowns are unknown, not zero.
                  A stale reference means the last retrieval failed or is over two hours old.
                </p>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                  {[
                    { label: 'ACLED', url: 'https://acleddata.com' },
                    { label: 'UCDP', url: 'https://ucdp.uu.se' },
                    { label: 'UN OCHA', url: 'https://www.unocha.org' },
                    { label: 'OHCHR', url: 'https://www.ohchr.org' },
                    { label: 'UNICEF', url: 'https://www.unicef.org' },
                    { label: 'GitHub', url: 'https://github.com/n3rmix/WatchTower' },
                  ].map(({ label, url }) => (
                    <a
                      key={label}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-micro uppercase tracking-[0.18em] text-ph-dim transition-colors hover:text-ph"
                    >
                      [{label}]
                    </a>
                  ))}
                </div>
                <p className="mt-4 text-micro uppercase tracking-[0.18em] text-ph-dim">
                  ↳ WatchTower / situation terminal · v1.0
                </p>
              </footer>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
