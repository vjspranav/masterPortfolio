import React, { useEffect, useMemo, useState } from "react";
import { Remarkable } from "remarkable";
import DOMPurify from "dompurify";
import { parseReply, Block } from "./blocks";

const md = new Remarkable({ html: false, linkify: true, breaks: true });

// Open every link in a new tab, safely.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

const COPY_ICONS =
  '<svg class="i-copy" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5v-.2A1.8 1.8 0 0 0 8.7 1.5H4.3A1.8 1.8 0 0 0 2.5 3.3v4.4a1.8 1.8 0 0 0 1.8 1.8h.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>' +
  '<svg class="i-done" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

// Turns every email address (plain text or mailto link) into a pill with
// "Email" and "Copy" actions. Runs on already-sanitized HTML, and the address
// is re-validated by EMAIL_RE, so nothing untrusted is injected.
function decorateEmails(html) {
  if (!/@/.test(html)) return html;
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const root = tpl.content;

  // Inline email link + a small copy icon (icon swaps to a check when copied).
  const pill = (email) => {
    const wrap = document.createElement("span");
    wrap.className = "vjs-email";
    const a = document.createElement("a");
    a.href = `mailto:${email}`;
    a.className = "vjs-email-addr";
    a.textContent = email;
    a.setAttribute("title", `Email ${email}`);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "vjs-email-copy";
    copy.setAttribute("data-copy", email);
    copy.setAttribute("aria-label", `Copy ${email}`);
    copy.setAttribute("title", "Copy email");
    copy.innerHTML = COPY_ICONS; // static markup, no user data
    wrap.appendChild(a);
    wrap.appendChild(copy);
    return wrap;
  };

  // mailto links → pill
  root.querySelectorAll('a[href^="mailto:"]').forEach((a) => {
    const m = (a.getAttribute("href").slice(7) || "").match(EMAIL_RE);
    if (m) a.replaceWith(pill(m[0]));
  });

  // bare addresses in text → pill
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (
      EMAIL_RE.test(n.nodeValue) &&
      !(n.parentElement && n.parentElement.closest(".vjs-email, a, code"))
    )
      texts.push(n);
    EMAIL_RE.lastIndex = 0;
  }
  texts.forEach((node) => {
    const frag = document.createDocumentFragment();
    let last = 0;
    node.nodeValue.replace(EMAIL_RE, (email, idx) => {
      if (idx > last)
        frag.appendChild(
          document.createTextNode(node.nodeValue.slice(last, idx))
        );
      frag.appendChild(pill(email));
      last = idx + email.length;
      return email;
    });
    if (last < node.nodeValue.length)
      frag.appendChild(document.createTextNode(node.nodeValue.slice(last)));
    node.replaceWith(frag);
  });

  const out = document.createElement("div");
  out.appendChild(root);
  return out.innerHTML;
}

const renderMd = (text) => ({
  __html: decorateEmails(
    DOMPurify.sanitize(md.render(text), { ADD_ATTR: ["target"] })
  ),
});

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    // Some browsers reject without permission; fall back instead of failing silently.
    return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  }
  return legacyCopy(text);
}

function legacyCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(ta);
  }
  return Promise.resolve();
}

// Event delegation for the copy buttons rendered inside Markdown HTML.
function onBubbleClick(e) {
  const btn = e.target.closest && e.target.closest(".vjs-email-copy");
  if (!btn) return;
  const email = btn.getAttribute("data-copy");
  copyText(email).then(() => {
    btn.classList.add("is-done");
    btn.setAttribute("aria-label", "Copied");
    btn.setAttribute("title", "Copied");
    clearTimeout(btn._vjsTimer);
    btn._vjsTimer = setTimeout(() => {
      btn.classList.remove("is-done");
      btn.setAttribute("aria-label", `Copy ${email}`);
      btn.setAttribute("title", "Copy email");
    }, 1600);
  });
}

const reducedMotion = () =>
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Reveals text progressively so replies feel like they're being written.
// Short replies finish in well under a second; long ones are capped at ~1.6s.
function useTypewriter(full, enabled, onTick) {
  const [count, setCount] = useState(
    enabled && !reducedMotion() ? 0 : full.length
  );
  useEffect(() => {
    if (!enabled || reducedMotion()) {
      setCount(full.length);
      return undefined;
    }
    const step = Math.max(2, Math.ceil(full.length / 100));
    let n = 0;
    const id = setInterval(() => {
      n = Math.min(full.length, n + step);
      setCount(n);
      if (onTick) onTick();
      if (n >= full.length) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, enabled]);
  return count;
}

export default function Message({ message, onSuggestion, onGrow, isLatest }) {
  const isBot = message.from === "bot";
  const parsed = useMemo(() => (isBot ? parseReply(message.text) : null), [
    isBot,
    message.text,
  ]);

  // Typewriter only runs over the Markdown parts; blocks appear when it's done.
  const mdText = isBot
    ? parsed.segments
        .filter((s) => s.kind === "md")
        .map((s) => s.text)
        .join("\n\n")
    : "";
  const shown = useTypewriter(mdText, isBot && message.animate, onGrow);
  const done = shown >= mdText.length;

  useEffect(() => {
    if (done && onGrow) onGrow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  if (!isBot) {
    return (
      <div className="vjs-row vjs-row-user">
        <div className="vjs-bubble vjs-bubble-user">{message.text}</div>
      </div>
    );
  }

  // While typing, render a prefix of the joined Markdown; afterwards, render
  // segments in order so blocks sit where the model placed them.
  let body;
  if (!done) {
    body = (
      <div
        className="vjs-md"
        dangerouslySetInnerHTML={renderMd(mdText.slice(0, shown))}
      />
    );
  } else {
    body = parsed.segments.map((s, i) =>
      s.kind === "md" ? (
        <div
          key={i}
          className="vjs-md"
          dangerouslySetInnerHTML={renderMd(s.text)}
        />
      ) : (
        <div key={i} className="vjs-block">
          <Block type={s.type} data={s.data} />
        </div>
      )
    );
  }

  const suggestions = (message.suggestions || []).concat(parsed.suggestions);

  return (
    <div className="vjs-row vjs-row-bot">
      <div
        className={`vjs-bubble vjs-bubble-bot${
          message.error ? " vjs-bubble-error" : ""
        }`}
        onClick={onBubbleClick}
      >
        {body}
      </div>
      {done && isLatest && suggestions.length > 0 && (
        <div
          className="vjs-chips"
          role="group"
          aria-label="Suggested questions"
        >
          {suggestions.map((s, i) => (
            <button
              key={s}
              type="button"
              className="vjs-chip"
              style={{ animationDelay: `${120 + i * 60}ms` }}
              onClick={() => onSuggestion(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
