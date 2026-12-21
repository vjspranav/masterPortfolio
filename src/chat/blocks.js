import React, { useEffect, useState } from "react";

// The bot can embed rich blocks in its Markdown as fenced code blocks:
//
//   ```vjs:timeline
//   {"items":[{"when":"2024 – now","title":"Apple","detail":"Software Engineer"}]}
//   ```
//
// Supported types: timeline, stats, bars, links, suggestions.
// Invalid JSON or unknown types are dropped silently.

// Also accepts ```json\nvjs:type\n{...}```, which models occasionally emit.
const BLOCK_RE = /```[ \t]*(?:json[ \t]*\n[ \t]*)?vjs:([a-z]+)[ \t]*\n([\s\S]*?)```/g;
const KNOWN = ["timeline", "stats", "bars", "links", "suggestions"];

// Drops a block fence that was opened but never closed (e.g. a cut-off reply).
export function stripOpenBlock(text) {
  const i = text.search(/```[ \t]*(json|vjs:)/);
  return i === -1 ? text : text.slice(0, i);
}

export function stripBlocks(text) {
  return text
    .replace(BLOCK_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Splits a reply into ordered segments: {kind:"md", text} | {kind:"block", type, data}.
// Suggestions are pulled out separately because they render under the bubble.
export function parseReply(text) {
  const segments = [];
  let suggestions = [];
  let last = 0;
  let m;
  BLOCK_RE.lastIndex = 0;
  while ((m = BLOCK_RE.exec(text))) {
    if (m.index > last)
      segments.push({ kind: "md", text: text.slice(last, m.index) });
    last = m.index + m[0].length;
    const type = m[1];
    if (KNOWN.indexOf(type) === -1) continue;
    let data;
    try {
      data = JSON.parse(m[2]);
    } catch (e) {
      continue;
    }
    const items = data && Array.isArray(data.items) ? data.items : null;
    if (!items || !items.length) continue;
    if (type === "suggestions") {
      suggestions = items
        .filter((s) => typeof s === "string" && s.trim())
        .slice(0, 3);
    } else {
      segments.push({ kind: "block", type, data });
    }
  }
  if (last < text.length)
    segments.push({ kind: "md", text: stripOpenBlock(text.slice(last)) });
  return {
    segments: segments.filter((s) => s.kind !== "md" || s.text.trim()),
    suggestions,
  };
}

const safeUrl = (u) =>
  typeof u === "string" && /^https?:\/\//i.test(u) ? u : null;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ─── Timeline ──────────────────────────────────────────────────────────────

function Timeline({ data }) {
  return (
    <ol className="vjs-timeline">
      {data.items.slice(0, 8).map((it, i) => (
        <li key={i} style={{ animationDelay: `${i * 70}ms` }}>
          <span className="vjs-timeline-when">{String(it.when || "")}</span>
          <span className="vjs-timeline-title">{String(it.title || "")}</span>
          {it.detail ? (
            <span className="vjs-timeline-detail">{String(it.detail)}</span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

// ─── Stats (count-up) ──────────────────────────────────────────────────────

function CountUp({ value }) {
  const str = String(value);
  const match = str.match(/^([^\d]*)([\d,.]+)(.*)$/);
  const target = match ? parseFloat(match[2].replace(/,/g, "")) : NaN;
  const decimals =
    match && match[2].includes(".") ? match[2].split(".")[1].length : 0;
  const [shown, setShown] = useState(
    isNaN(target) || prefersReducedMotion() ? target : 0
  );

  useEffect(() => {
    if (isNaN(target) || prefersReducedMotion()) return undefined;
    let raf;
    const start = performance.now();
    const dur = 900;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  if (isNaN(target)) return <>{str}</>;
  const useCommas = match[2].includes(",");
  const num = useCommas
    ? Math.round(shown).toLocaleString("en-US")
    : shown.toFixed(decimals);
  return (
    <>
      {match[1]}
      {num}
      {match[3]}
    </>
  );
}

function Stats({ data }) {
  return (
    <div className="vjs-stats">
      {data.items.slice(0, 4).map((it, i) => (
        <div className="vjs-stat" key={i}>
          <span className="vjs-stat-value">
            <CountUp value={it.value} />
          </span>
          <span className="vjs-stat-label">{String(it.label || "")}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Bars ──────────────────────────────────────────────────────────────────

function Bars({ data }) {
  const items = data.items
    .slice(0, 6)
    .filter((it) => typeof it.value === "number");
  const max = Math.max.apply(
    null,
    items.map((it) => it.value).concat([data.max || 0, 1])
  );
  const unit = data.unit ? String(data.unit) : "";
  const [grown, setGrown] = useState(prefersReducedMotion());
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <figure className="vjs-bars">
      {data.title ? <figcaption>{String(data.title)}</figcaption> : null}
      {items.map((it, i) => (
        <div className="vjs-bar-row" key={i}>
          <span className="vjs-bar-label">{String(it.label || "")}</span>
          <span className="vjs-bar-track">
            <span
              className="vjs-bar-fill"
              style={{
                width: grown ? `${Math.max(2, (it.value / max) * 100)}%` : "0%",
                transitionDelay: `${i * 90}ms`,
              }}
            />
          </span>
          <span className="vjs-bar-value">
            {it.value}
            {unit}
          </span>
        </div>
      ))}
    </figure>
  );
}

// ─── Link cards ────────────────────────────────────────────────────────────

function Links({ data }) {
  const items = data.items
    .map((it) => ({ ...it, url: safeUrl(it.url) }))
    .filter((it) => it.url)
    .slice(0, 4);
  return (
    <div className="vjs-links">
      {items.map((it, i) => {
        let host = "";
        try {
          host = new URL(it.url).hostname.replace(/^www\./, "");
        } catch (e) {
          host = it.url;
        }
        return (
          <a
            className="vjs-link-card"
            key={i}
            href={it.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="vjs-link-icon" aria-hidden="true">
              {host.charAt(0).toUpperCase()}
            </span>
            <span className="vjs-link-text">
              <span className="vjs-link-title">{String(it.title || host)}</span>
              <span className="vjs-link-note">
                {it.note ? String(it.note) : host}
              </span>
            </span>
            <svg
              className="vjs-link-ext"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path
                d="M6 3h7v7M13 3L5.5 10.5M11 9.5V13H3V5h3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        );
      })}
    </div>
  );
}

const COMPONENTS = {
  timeline: Timeline,
  stats: Stats,
  bars: Bars,
  links: Links,
};

export function Block({ type, data }) {
  const C = COMPONENTS[type];
  return C ? <C data={data} /> : null;
}
