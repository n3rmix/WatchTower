import { Globe, RefreshCw, Database, AlertTriangle } from "lucide-react";
import { Button } from "./ui/button";
import React, { useState, useEffect } from "react";
const PHOSPHORS = ["orange", "amber", "green"];

/** Format an ISO string or Date as "DD MMM YYYY HH:MM UTC" */
function formatTimestamp(ts) {
  if (!ts) return "—";
  const d = ts instanceof Date ? ts : new Date(ts);
  if (isNaN(d.getTime())) return "—";
  return d.toUTCString().replace(/:\d{2} GMT$/, " UTC");
}

/** Format seconds as MM:SS */
function fmtCountdown(secs) {
  if (secs <= 0) return "now";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

const Header = ({ snapshot, now, onRefresh, busy }) => {
  const resolvedFetch = snapshot?.fetched_at;
  const resolvedSources = snapshot?.sources || [];
  const resolvedCountdown = snapshot?.attempted_at
    ? Math.max(0, Math.ceil((Date.parse(snapshot.attempted_at) + 3600000 - now) / 1000)) : null;
  const stale = !resolvedSources.length || now - Date.parse(resolvedFetch) > 7200000;
  const [phosphor, setPhosphor] = useState(() => {
    if (typeof document === "undefined") return "orange";
    return document.documentElement.getAttribute("data-phosphor") || "orange";
  });

  // Paint the tube: cycles orange -> amber -> green
  useEffect(() => {
    document.documentElement.setAttribute("data-phosphor", phosphor);
  }, [phosphor]);

  const cyclePhosphor = () => {
    setPhosphor((prev) => PHOSPHORS[(PHOSPHORS.indexOf(prev) + 1) % PHOSPHORS.length]);
  };

  return (
    <header className="border-b-2 border-ph px-4 py-3 sm:px-6" data-testid="dashboard-header">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {/* Left: logo + title */}
        <div className="flex items-start gap-3 min-w-0">
          <Globe className="mt-1 h-7 w-7 shrink-0 text-ph" strokeWidth={1.5} />
          <div className="min-w-0">
            <p className="text-micro uppercase tracking-[0.18em] text-ph-dim">
              [↗ Watchtower / in communication]
            </p>
            <h1
              className="text-title uppercase leading-none phosphor"
              data-testid="app-title"
            >
              Project Watchtower
            </h1>
            <p className="text-micro uppercase tracking-[0.18em] text-ph-dim">
              Global conflict monitoring
            </p>
            <p className="text-micro leading-tight text-ph-dim">
              Data courtesy of{" "}
              <a
                href="https://ucdp.uu.se"
                target="_blank"
                rel="noopener noreferrer"
                className="term-link"
              >
                UCDP
              </a>
              {" "}— thank you for freely providing access.
            </p>
            <p className="text-micro leading-tight text-ph-dim">
              Built by{" "}
              <a
                href="https://www.cybrain.tech/"
                target="_blank"
                rel="noopener noreferrer"
                className="term-link"
              >
                cybrain.tech
              </a>
            </p>
          </div>
        </div>

        {/* Right: timestamps + keys */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <span className="text-micro uppercase tracking-[0.18em] text-ph-dim">Color</span>
            <button
              type="button"
              className="keycap"
              onClick={cyclePhosphor}
              title={`Phosphor: ${phosphor} — click to cycle`}
              aria-label={`Phosphor colour ${phosphor}, click to cycle`}
            >
              [C] {phosphor}
            </button>
            <Button
              onClick={onRefresh}
              disabled={busy}
              variant="secondary"
              size="sm"
              className="keycap border-2 border-ph bg-transparent text-ph hover:bg-ph hover:text-[var(--ph-ink)] rounded-chip"
              data-testid="refresh-btn"
              aria-label="Refresh data"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="text-micro">[R]</span>
            </Button>
          </div>

          {/* Timestamp block */}
          <div
            className="hidden min-w-[240px] border-2 border-ph-faint px-3 py-2 sm:block"
            data-testid="source-last-update"
          >
            <div className="flex items-baseline gap-2 text-micro uppercase tracking-[0.08em] text-ph-dim">
              <Database className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Last successful retrieval</span>
              <span className="leader-dots" />
            </div>
            <p
              className="text-body leading-none text-ph"
              data-testid="source-update-time"
            >
              {formatTimestamp(resolvedFetch)}
            </p>
            {resolvedSources.length > 0 && (
              <p className="text-micro uppercase tracking-[0.08em] text-ph-dim">
                {resolvedSources.join(" · ")}
              </p>
            )}
            {resolvedCountdown != null && (
              <p className="text-micro uppercase tracking-[0.08em] text-ph-dim">
                Next check in {fmtCountdown(resolvedCountdown)}
                <span className="blink">▊</span>
              </p>
            )}

            {resolvedFetch && stale && (
              <p
                className="mt-1 flex items-center gap-1 border border-ph px-1 text-micro uppercase tracking-[0.08em]"
                data-testid="stale-warning"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
                Data may be stale
              </p>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
