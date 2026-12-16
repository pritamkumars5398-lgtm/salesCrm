"use client";
import { friendlyErrorLine } from "@/lib/friendly-error";
import { useState, type CSSProperties } from "react";
import { IconArrowRight, IconCheck } from "@tabler/icons-react";
import { darkCss as dark } from "@/lib/dark-css";

const BRAND = "#1f7a3a";
const INK = "#122016";

/** Chip label shown to the visitor -> subject string saved with the message. */
const SUBJECTS: { label: string; value: string }[] = [
  { label: "General", value: "General" },
  { label: "Demo", value: "Demo request" },
  { label: "Pricing", value: "Pricing" },
  { label: "Partnership", value: "Partnership" },
];

const DETAILS: { label: string; value: string }[] = [
  { label: "Write to us", value: "Use the form. It lands in our team inbox, not a bot." },
  { label: "Book a demo", value: "20 min call with a live AI voice walkthrough" },
  { label: "Reply time", value: "Within 1 business day" },
];

const EMPTY = { name: "", email: "", phone: "", company: "", subject: "General", message: "" };

function reveal(index: number) {
  return { "data-reveal": "", style: { "--reveal-index": index } as CSSProperties };
}

export default function ContactSection({ onLogin }: { onLogin: () => void }) {
  const [contact, setContact] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState("");

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setContact({ ...contact, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contact),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't send, try again");
      setSentTo(contact.name.trim().split(/\s+/)[0] || "there");
      setContact(EMPTY);
    } catch (err) {
      setError(err instanceof Error ? friendlyErrorLine(err.message) : "Couldn't send, try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="contact" className="sct">
      <div className="sct-grid">
        <div className="sct-intro" {...reveal(0)}>
          <p className="sct-eyebrow">Contact</p>
          <h2 className="sct-title">Let’s grow your pipeline together.</h2>
          <p className="sct-lede">
            Questions about plans, setup, demos or a partnership? Send a note. A person on our team reads it and writes back.
          </p>

          <dl className="sct-details">
            {DETAILS.map((d) => (
              <div key={d.label} className="sct-detail">
                <dt>{d.label}</dt>
                <dd>{d.value}</dd>
              </div>
            ))}
          </dl>

          <div className="sct-people">
            <span className="sct-avatars" aria-hidden>
              <span style={{ background: BRAND }}>R</span>
              <span style={{ background: "#f5d547", color: INK }}>S</span>
              <span className="sct-avatar-more">+</span>
            </span>
            <span>
              Talk to Rajesh and the SalesOS team.
              <br />
              <span className="sct-muted">Built in India, for sales teams that pick up the phone.</span>
            </span>
          </div>
        </div>

        <div {...reveal(1)}>
          {sentTo ? (
            <div className="sct-panel sct-done" role="status">
              <span className="sct-done-icon">
                <IconCheck size={22} stroke={2.4} />
              </span>
              <h3 className="sct-done-title">Thanks, {sentTo}. Message received.</h3>
              <p className="sct-muted">
                It’s in our inbox now. Expect a reply within one business day. Already have access? Log in and keep building.
              </p>
              <div className="sct-actions">
                <button type="button" className="sct-btn" onClick={onLogin}>
                  Log in
                </button>
                <button type="button" className="sct-btn sct-btn-ghost" onClick={() => setSentTo(null)}>
                  Send another
                </button>
              </div>
            </div>
          ) : (
            <form className="sct-panel" onSubmit={submit}>
              <div className="sct-row">
                <label className="sct-field">
                  <span>Name *</span>
                  <input required value={contact.name} onChange={set("name")} placeholder="Your name" autoComplete="name" />
                </label>
                <label className="sct-field">
                  <span>Email *</span>
                  <input
                    required
                    type="email"
                    value={contact.email}
                    onChange={set("email")}
                    placeholder="you@company.com"
                    autoComplete="email"
                  />
                </label>
              </div>
              <div className="sct-row">
                <label className="sct-field">
                  <span>Phone</span>
                  <input value={contact.phone} onChange={set("phone")} placeholder="+91" autoComplete="tel" />
                </label>
                <label className="sct-field">
                  <span>Company</span>
                  <input value={contact.company} onChange={set("company")} placeholder="Business name" autoComplete="organization" />
                </label>
              </div>

              <div className="sct-field" role="radiogroup" aria-label="Subject">
                <span>What’s it about?</span>
                <div className="sct-chips">
                  {SUBJECTS.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      role="radio"
                      aria-checked={contact.subject === s.value}
                      className="sct-chip"
                      onClick={() => setContact({ ...contact, subject: s.value })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="sct-field">
                <span>Message *</span>
                <textarea required rows={5} value={contact.message} onChange={set("message")} placeholder="How can we help?" />
              </label>

              {error && <p className="sct-error">{error}</p>}

              <div className="sct-submit">
                <button type="submit" className="sct-btn" disabled={busy}>
                  {busy ? "Sending…" : "Send message"}
                  {!busy && <IconArrowRight size={16} stroke={2.2} />}
                </button>
                <span className="sct-muted">No spam. We only use this to reply.</span>
              </div>
            </form>
          )}
        </div>
      </div>

      <style>{CSS}</style>
    </section>
  );
}

const CSS = `
/* Light values first; dark mode (chosen in the app, or "system" + OS dark) swaps them. */
.sct {
  --c-bg: #f7f6f1;
  --c-ink: ${INK};
  --c-body: #4b5563;
  --c-muted: #6b7280;
  --c-rule: rgba(18,32,22,0.14);
  --c-rule-soft: rgba(18,32,22,0.08);
  --c-panel: #fff;
  --c-label: #374151;
  --c-field-bg: #fff;
  --c-field-border: #d4d9d5;
  --c-field-hover: #b6beb8;
  --c-placeholder: #a0a7a2;
  --c-brand: ${BRAND};
  --c-ring: rgba(31,122,58,0.16);
  --c-ring-strong: rgba(31,122,58,0.28);
  --c-chip-hover: #9aa59d;
  --c-chip-on-bg: ${INK};
  --c-chip-on-text: #fff;
  --c-btn-hover: #176530;
  --c-ghost-hover: rgba(31,122,58,0.06);
  --c-done-icon-bg: rgba(31,122,58,0.1);
  --c-error: #b91c1c;
  --c-avatar-more: ${INK};
}
${dark(".sct", `
  --c-bg: #0d1410;
  --c-ink: #f2f7f3;
  --c-body: #b9c7bd;
  --c-muted: #8fa395;
  --c-rule: rgba(255,255,255,0.12);
  --c-rule-soft: rgba(255,255,255,0.06);
  --c-panel: #16201a;
  --c-label: #d5e0d8;
  --c-field-bg: #0f1612;
  --c-field-border: rgba(255,255,255,0.16);
  --c-field-hover: rgba(255,255,255,0.3);
  --c-placeholder: #6f8576;
  --c-brand: #4cc46a;
  --c-ring: rgba(61,184,90,0.28);
  --c-ring-strong: rgba(61,184,90,0.4);
  --c-chip-hover: rgba(255,255,255,0.35);
  --c-chip-on-bg: #f2f7f3;
  --c-chip-on-text: #0b120e;
  --c-btn-hover: #248a42;
  --c-ghost-hover: rgba(61,184,90,0.1);
  --c-done-icon-bg: rgba(61,184,90,0.15);
  --c-error: #f87171;
  --c-avatar-more: #2a3a2e;
`)}
.sct {
  background: var(--c-bg);
  color: var(--c-ink);
  padding: 112px 24px 136px;
  border-top: 1px solid var(--c-rule-soft);
}
.sct-grid {
  max-width: 1120px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 72px;
  align-items: start;
}
.sct-eyebrow {
  margin: 0 0 20px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--c-brand);
}
.sct-eyebrow::before { content: ""; width: 24px; height: 1px; background: currentColor; }
.sct-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(40px, 5.4vw, 68px);
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -0.045em;
  color: var(--c-ink);
}
.sct-lede {
  margin: 24px 0 0;
  max-width: 420px;
  font-size: 16.5px;
  line-height: 1.65;
  color: var(--c-body);
}
.sct-details { margin: 40px 0 0; padding: 0; border-top: 1px solid var(--c-rule); }
.sct-detail {
  display: grid;
  grid-template-columns: 130px 1fr;
  gap: 16px;
  padding: 16px 0;
  border-bottom: 1px solid var(--c-rule);
  font-size: 14.5px;
}
.sct-detail dt { margin: 0; color: var(--c-muted); }
.sct-detail dd { margin: 0; color: var(--c-ink); font-weight: 500; }
.sct-people {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 32px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}
.sct-avatars { display: inline-flex; }
.sct-avatars span {
  width: 36px; height: 36px;
  border-radius: 50%;
  border: 2px solid var(--c-bg);
  color: #fff;
  display: inline-flex; align-items: center; justify-content: center;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 14px;
}
.sct-avatars span + span { margin-left: -10px; }
.sct-avatars .sct-avatar-more { background: var(--c-avatar-more); }
.sct-muted { font-size: 13.5px; font-weight: 400; color: var(--c-muted); }

.sct-panel {
  background: var(--c-panel);
  border: none;
  border-radius: 18px;
  padding: 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.sct-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sct-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.sct-field > span { font-size: 13px; font-weight: 600; color: var(--c-label); }
.sct-field input, .sct-field textarea {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  font-size: 15px;
  color: var(--c-ink);
  background: var(--c-field-bg);
  border: 1px solid var(--c-field-border);
  border-radius: 10px;
  padding: 11px 13px;
  outline: none;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.sct-field textarea { resize: vertical; min-height: 128px; line-height: 1.55; }
.sct-field input::placeholder, .sct-field textarea::placeholder { color: var(--c-placeholder); }
.sct-field input:hover, .sct-field textarea:hover { border-color: var(--c-field-hover); }
.sct-field input:focus, .sct-field textarea:focus {
  border-color: var(--c-brand);
  box-shadow: 0 0 0 3px var(--c-ring);
}
.sct-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.sct-chip {
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--c-label);
  background: var(--c-field-bg);
  border: 1px solid var(--c-field-border);
  border-radius: 999px;
  padding: 7px 14px;
  cursor: pointer;
  transition: border-color .15s ease, background .15s ease, color .15s ease;
}
.sct-chip:hover { border-color: var(--c-chip-hover); }
.sct-chip[aria-checked="true"] { background: var(--c-chip-on-bg); border-color: var(--c-chip-on-bg); color: var(--c-chip-on-text); }
.sct-chip:focus-visible, .sct-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--c-ring-strong);
}
.sct-error { margin: 0; font-size: 13.5px; color: var(--c-error); }
.sct-submit { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.sct-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  background: ${BRAND};
  border: 1px solid ${BRAND};
  border-radius: 10px;
  padding: 12px 20px;
  cursor: pointer;
  transition: background .15s ease;
}
.sct-btn:hover { background: var(--c-btn-hover); }
.sct-btn:disabled { opacity: .7; cursor: wait; }
.sct-btn-ghost { background: transparent; color: var(--c-brand); border-color: var(--c-brand); }
.sct-btn-ghost:hover { background: var(--c-ghost-hover); }
.sct-done { align-items: flex-start; gap: 12px; padding: 40px 32px; }
.sct-done-icon {
  width: 44px; height: 44px;
  border-radius: 50%;
  background: var(--c-done-icon-bg);
  color: var(--c-brand);
  display: inline-flex; align-items: center; justify-content: center;
}
.sct-done-title {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--c-ink);
}
.sct-done .sct-muted { margin: 0; font-size: 14.5px; line-height: 1.6; max-width: 420px; }
.sct-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 8px; }

@media (max-width: 900px) {
  .sct { padding: 80px 20px 104px; }
  .sct-grid { grid-template-columns: 1fr; gap: 48px; }
}
@media (max-width: 520px) {
  .sct-row { grid-template-columns: 1fr; }
  .sct-panel { padding: 22px 18px; }
  .sct-detail { grid-template-columns: 1fr; gap: 2px; }
}
`;
