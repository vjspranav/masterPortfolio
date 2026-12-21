import React, { useCallback, useEffect, useRef, useState } from "react";
import Message from "./Message";
import { askBot } from "./api";
import "./chat.css";

const STORAGE_KEY = "vjs-chat-v2";
const AVATAR = `${process.env.PUBLIC_URL}/icons/apple-touch-icon.png`;

const WELCOME = {
  id: "welcome",
  from: "bot",
  welcome: true,
  text:
    "Hi, I'm VJS, a software engineer at Apple. Ask me about my work, my past projects like StagOS, or how to get in touch.",
  suggestions: [
    "What do you do at Apple?",
    "Show me your journey so far",
    "Tell me about StagOS",
  ],
};

const ERROR_TEXT =
  "That reply didn't come through. Check your connection and send it again.";

let nextId = 1;
const newId = () => `${Date.now()}-${nextId++}`;

function loadMessages() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved) && saved.length)
      return saved.map((m) => ({ ...m, animate: false }));
  } catch (e) {
    /* storage unavailable */
  }
  return [WELCOME];
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // keeps the panel in the DOM during the close animation
  const [messages, setMessages] = useState(loadMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);

  // Persist the conversation for this browser tab.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch (e) {
      /* ignore */
    }
  }, [messages]);

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(scrollToBottom, [messages, busy, scrollToBottom]);

  // After 8s, say so: free-tier models are occasionally slow.
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return undefined;
    }
    const id = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(id);
  }, [busy]);

  const openChat = () => {
    setMounted(true);
    // Two frames: let the closed state paint first, so the transition always runs
    // instead of occasionally jumping straight to open.
    requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
  };
  const closeChat = useCallback(() => {
    setOpen(false);
    if (launcherRef.current) launcherRef.current.focus();
  }, []);

  useEffect(() => {
    if (open && inputRef.current)
      inputRef.current.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") closeChat();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeChat]);

  const send = useCallback(
    async (text, base) => {
      const clean = text.trim();
      if (!clean || busy) return;
      const history = (base || messages).filter((m) => !m.error);
      const withUser = history.concat({
        id: newId(),
        from: "user",
        text: clean,
      });
      setMessages(withUser);
      setInput("");
      setBusy(true);
      try {
        const reply = await askBot(withUser);
        setMessages((prev) =>
          prev.concat({ id: newId(), from: "bot", text: reply, animate: true })
        );
      } catch (e) {
        setMessages((prev) =>
          prev.concat({
            id: newId(),
            from: "bot",
            text: ERROR_TEXT,
            error: true,
            retryText: clean,
          })
        );
      } finally {
        setBusy(false);
        if (inputRef.current) inputRef.current.focus({ preventScroll: true });
      }
    },
    [busy, messages]
  );

  const onSuggestion = (s) => {
    const last = messages[messages.length - 1];
    if (last && last.error && s === "Send again") {
      // drop the failed exchange and resend
      send(last.retryText, messages.slice(0, -2));
    } else {
      send(s);
    }
  };

  const restart = () => {
    setMessages([WELCOME]);
    setInput("");
  };

  const onSubmit = (e) => {
    e.preventDefault();
    send(input);
  };

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        className={`vjs-launcher${open ? " is-open" : ""}`}
        onClick={open ? closeChat : openChat}
        aria-expanded={open}
        aria-controls="vjs-chat-panel"
        aria-label={open ? "Close chat" : "Chat with VJS"}
      >
        <img className="vjs-launcher-icon" src={AVATAR} alt="" />
        <span className="vjs-launcher-label">Talk to Me</span>
      </button>

      {mounted && (
        <section
          id="vjs-chat-panel"
          className={`vjs-panel${open ? " is-open" : ""}`}
          role="dialog"
          aria-label="Chat with VJS"
          onTransitionEnd={(e) => {
            if (e.target === e.currentTarget && !open) setMounted(false);
          }}
        >
          <header className="vjs-header">
            <span className="vjs-header-avatar">
              <img src={AVATAR} alt="" />
              <span className="vjs-online" aria-hidden="true" />
            </span>
            <span className="vjs-header-text">
              <span className="vjs-header-name">VJS Pranavasri</span>
              <span className="vjs-header-sub">
                {busy
                  ? slow
                    ? "Taking a little longer than usual…"
                    : "Writing a reply…"
                  : "AI assistant trained on my work"}
              </span>
            </span>
            <button
              type="button"
              className="vjs-icon-btn"
              onClick={restart}
              aria-label="Start a new chat"
              title="Start a new chat"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M4 10a6 6 0 1 0 1.8-4.3M4 4v3.5h3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="vjs-icon-btn"
              onClick={closeChat}
              aria-label="Close chat"
              title="Close"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M5 5l10 10M15 5L5 15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>

          <div className="vjs-list" ref={listRef} aria-live="polite">
            {messages.map((m, i) => (
              <Message
                key={m.id}
                message={m.error ? { ...m, suggestions: ["Send again"] } : m}
                isLatest={i === messages.length - 1 && !busy}
                onSuggestion={onSuggestion}
                onGrow={scrollToBottom}
              />
            ))}
            {busy && (
              <div className="vjs-row vjs-row-bot">
                <div
                  className="vjs-bubble vjs-bubble-bot vjs-typing"
                  aria-label="VJS is typing"
                >
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>

          <form className="vjs-input" onSubmit={onSubmit}>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about my work or projects"
              aria-label="Your message"
              maxLength={1000}
              autoComplete="off"
            />
            <button
              type="submit"
              className="vjs-send"
              disabled={!input.trim() || busy}
              aria-label="Send"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M3.5 10h12M10.5 5l5 5-5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </form>
        </section>
      )}
    </>
  );
}
