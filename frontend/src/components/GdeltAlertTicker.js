import React, { useEffect, useState, useRef } from "react";
import axios from "axios";
import Marquee from "react-fast-marquee";
import { AlertTriangle, Radio, ExternalLink } from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || '';
const REFRESH_MS = 15 * 60 * 1000; // 15 minutes — matches backend cache TTL

/**
 * GdeltAlertTicker — scrolling headline feed of the most-negative GDELT
 * articles from tracked conflict zones (tone ≤ -4).
 *
 * Complements the existing NewsTicker (RSS feeds) by surfacing crisis-signal
 * articles with quantified sentiment, refreshed every 15 minutes.
 *
 * Data source: /api/gdelt-alerts
 */

// Tone to phosphor weight — stronger signal renders brighter
function toneLit(tone) {
  return tone <= -8;
}

function TonePill({ tone }) {
  // tone is null when articles come from RSS (no sentiment signal)
  if (tone == null) return null;
  return (
    <span className={`tag ${toneLit(tone) ? "tag-lit" : ""}`}>
      {tone > 0 ? "+" : ""}{tone.toFixed(1)}
    </span>
  );
}

export default function GdeltAlertTicker() {
  const [articles, setArticles] = useState([]);
  const [fetchedAt, setFetchedAt] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/gdelt-alerts`);
      setArticles(res.data.articles || []);
      setFetchedAt(res.data.fetched_at);
    } catch (_) {
      // Silent degradation — ticker disappears if unavailable
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const iv = setInterval(load, REFRESH_MS);
    return () => clearInterval(iv);
  }, []);

  if (loading || articles.length === 0) return null;

  return (
    <div className="panel-flat">
      {/* Label bar */}
      <div className="flex flex-wrap items-center gap-2 border-b-2 border-ph-faint px-3 py-1">
        <AlertTriangle size={12} className="shrink-0 text-ph" strokeWidth={2} />
        <span className="text-micro uppercase tracking-[0.18em] text-ph phosphor shrink-0">
          Crisis signals
        </span>
        <span className="text-micro text-ph-dim shrink-0">/</span>
        <span className="text-micro uppercase tracking-[0.08em] text-ph-dim shrink-0">
          GDELT tone ≤ −4
        </span>
        <div className="flex-1" />
        {fetchedAt && (
          <span className="text-micro uppercase tracking-[0.08em] text-ph-dim shrink-0">
            Updated {new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>

      {/* Scrolling ticker */}
      <Marquee speed={38} gradient={false} pauseOnHover className="py-1.5">
        {articles.map((art, i) => (
          <span key={i} className="mx-6 flex items-center gap-2">
            <TonePill tone={art.tone} />
            <a
              href={art.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-micro whitespace-nowrap uppercase tracking-[0.08em] text-ph-dim transition-colors hover:text-ph"
            >
              {art.title}
            </a>
            {art.source && (
              <span className="text-micro whitespace-nowrap uppercase tracking-[0.08em] text-ph-dim">
                [{art.source}]
              </span>
            )}
            <span className="select-none text-ph-dim">·</span>
          </span>
        ))}
      </Marquee>
    </div>
  );
}
