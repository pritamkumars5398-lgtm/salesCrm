"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  IconArrowRight,
  IconCheck,
} from "@tabler/icons-react";
import RubberField from "@/components/ui/RubberField";
import HeroSection from "@/components/landing/HeroSection";
import CallDemoCards from "@/components/landing/CallDemoCards";
import FeaturesSection from "@/components/landing/FeaturesSection";
import IntegrationsSection from "@/components/landing/IntegrationsSection";
import StoriesSection from "@/components/landing/StoriesSection";
import ChannelsSection from "@/components/landing/ChannelsSection";
import SiteFooter from "@/components/landing/SiteFooter";
import ContactSection from "@/components/landing/ContactSection";
import { PLANS, type PlanId } from "@/lib/plans";
import CreditCalculator, { type ResolvedPricingPayload } from "@/components/billing/CreditCalculator";
import {
  clearPreferredCurrency,
  CURRENCY_CHANGED_EVENT,
  fetchPricingConfigSmart,
  formatMoney,
  getSavedCurrency,
  setPreferredCurrency,
} from "@/lib/i18n/currency";

const BRAND = "#1f7a3a";
const BRAND_DEEP = "#176530";
const YELLOW = "#f5d547";
const INK = "#122016";

const STEPS = [
  {
    n: "01",
    title: "Configure your agent",
    desc: "Choose a model, connect Email, WhatsApp, and Voice, and describe your offer.",
  },
  {
    n: "02",
    title: "Define the sequence",
    desc: "Day 1 email, day 2 WhatsApp, day 4 call. Set timing, tone, and stop rules.",
  },
  {
    n: "03",
    title: "Import leads and launch",
    desc: "Paste a list, scrape LinkedIn or Maps, or sync your CRM. The agent runs the rest.",
  },
];

function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  if (typeof history !== "undefined") {
    history.replaceState(null, "", `#${id}`);
  }
}

const PLAN_ORDER: PlanId[] = ["free", "starter", "growth", "pro"];

function revealProps(index: number): {
  "data-reveal": string;
  style: CSSProperties;
} {
  return {
    "data-reveal": "",
    style: { "--reveal-index": index } as CSSProperties,
  };
}

export default function Landing({
  onAuth: _onAuth,
}: {
  onAuth: (name: string, email: string) => void;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [currency, setCurrency] = useState<string>(() => getSavedCurrency() || "");
  const [resolvedPricing, setResolvedPricing] = useState<ResolvedPricingPayload | null>(null);

  useEffect(() => {
    const onCurrencyChange = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      setCurrency(typeof next === "string" ? next : "");
    };
    window.addEventListener(CURRENCY_CHANGED_EVENT, onCurrencyChange);
    return () => window.removeEventListener(CURRENCY_CHANGED_EVENT, onCurrencyChange);
  }, []);

  useEffect(() => {
    let active = true;
    fetchPricingConfigSmart(currency || null)
      .then((d) => {
        if (active && d?.resolved) setResolvedPricing(d.resolved);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currency]);

  const openSignup = () => router.push("/request-access?step=1");
  const openLogin = () => router.push("/login");

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
    if (!hash) return;
    const t = window.setTimeout(() => scrollToSection(hash), 120);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setProgress(max > 0 ? Math.min(1, y / max) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div
      style={{
        fontFamily: "var(--font-display), var(--font-sans)",
        background: "var(--sos-landing-bg)",
        color: "var(--sos-landing-ink)",
        overflowX: "hidden",
      }}
    >
      <RubberField />
      <div
        aria-hidden
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          zIndex: 60,
          height: 2,
          width: `${progress * 100}%`,
          background: YELLOW,
          transition: "width 100ms linear",
        }}
      />

      <HeroSection onSignup={openSignup} onLogin={openLogin} />

      <ChannelsSection />

      <IntegrationsSection />

      <FeaturesSection />

      <section
        id="demos"
        style={{
          padding: "88px 24px",
          background: "var(--cd-section)",
        }}
      >
        <div style={{ maxWidth: 980, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--cd-brand)",
              marginBottom: 12,
            }}
          >
            Saved calls
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
              color: "var(--cd-ink)",
            }}
          >
            Real interested leads. Saved calls.
          </h2>
          <p
            {...revealProps(1)}
            style={{
              ...revealProps(1).style,
              fontSize: 15,
              color: "var(--cd-text2)",
              maxWidth: 540,
              lineHeight: 1.7,
              marginBottom: 24,
            }}
          >
            Hear real calls our AI agent made to Indian SMBs, from your own voice inbox.
          </p>
          <div {...revealProps(1)} style={revealProps(1).style}>
            <CallDemoCards />
          </div>
        </div>
      </section>

      <StoriesSection />

      <section id="how-it-works" className="sos-hiw" style={{ padding: "80px 24px", background: "var(--hiw-bg)" }}>
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--lp-brand)",
              marginBottom: 12,
            }}
          >
            How it works
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 44,
              color: "var(--lp-ink)",
            }}
          >
            Live in minutes, not months
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 16 }}>
            {STEPS.map((s, i) => (
              <div
                key={s.n}
                {...revealProps(i)}
                style={{
                  ...revealProps(i).style,
                  padding: 24,
                  borderRadius: 20,
                  background: "var(--hiw-card)",
                  border: "none",
                }}
              >
                <p
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--lp-brand)",
                    marginBottom: 14,
                  }}
                >
                  {s.n}
                </p>
                <h3
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                    marginBottom: 10,
                    color: "var(--lp-ink)",
                  }}
                >
                  {s.title}
                </h3>
                <p
                  style={{
                    fontSize: 14,
                    color: "var(--lp-muted)",
                    lineHeight: 1.7,
                    margin: 0,
                  }}
                >
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="pricing"
        className="sos-pricing"
        style={{ padding: "80px 24px", background: "var(--pr-bg)" }}
      >
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--lp-brand)",
              marginBottom: 12,
              textAlign: "center",
            }}
          >
            Pricing
          </p>
          <h2
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 10,
              color: "var(--lp-ink)",
              textAlign: "center",
            }}
          >
            Credit-based subscriptions
          </h2>
          <p
            {...revealProps(0)}
            style={{
              ...revealProps(0).style,
              fontSize: 15,
              color: "var(--lp-body)",
              lineHeight: 1.65,
              maxWidth: 560,
              margin: "0 auto 40px",
              textAlign: "center",
            }}
          >
            One credit wallet for everything: AI calls (20 credits/min), WhatsApp (1/msg),
            email (1/msg). Start free, buy packs or upgrade anytime.
          </p>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              marginBottom: 24,
              flexWrap: "wrap",
            }}
          >
            <label
              htmlFor="landing-currency-select"
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: "var(--lp-muted)",
              }}
            >
              Currency
            </label>
            <select
              id="landing-currency-select"
              value={currency ? (resolvedPricing?.displayCurrency || currency) : "AUTO"}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "AUTO") {
                  setCurrency("");
                  clearPreferredCurrency();
                } else {
                  setCurrency(val);
                  setPreferredCurrency(val);
                }
              }}
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                padding: "6px 12px",
                borderRadius: 999,
                border: "1px solid var(--lp-border)",
                background: "#fff",
                color: "var(--lp-ink)",
                cursor: "pointer",
              }}
            >
              <option value="AUTO">
                Auto ({resolvedPricing?.displayCurrency || "USD"})
              </option>
              {(resolvedPricing?.availableCurrencies?.length
                ? resolvedPricing.availableCurrencies
                : ["USD", "INR", "EUR", "GBP", "AED", "SGD"]
              ).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            {resolvedPricing && resolvedPricing.displayCurrency !== "USD" && (
              <span style={{ fontSize: 11.5, color: "var(--lp-muted)" }}>
                {resolvedPricing.source === "override"
                  ? "Regional pricing"
                  : `Converted from USD`}
              </span>
            )}
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            style={{ gap: 16, alignItems: "stretch" }}
          >
            {PLAN_ORDER.map((id, i) => {
              const plan = PLANS[id];
              const resolvedPlan = resolvedPricing?.plans?.[id];
              const displayPrice = resolvedPlan ? resolvedPlan.price : plan.priceINR;
              const displayCur = resolvedPlan ? resolvedPlan.currency : "INR";
              const popular = id === "growth";
              return (
                <div
                  key={id}
                  className="sos-plan"
                  data-plan={id}
                  {...revealProps(i)}
                  style={{
                    ...revealProps(i).style,
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    padding: "24px 22px 22px",
                    borderRadius: 22,
                    background: popular ? "var(--pr-popular-bg)" : "var(--pr-card)",
                    border: "none",
                    boxShadow: popular ? "var(--pr-popular-shadow)" : "var(--pr-card-shadow)",
                    transform: popular ? "translateY(-4px)" : undefined,
                  }}
                >
                  {plan.badge && (
                    <span
                      style={{
                        position: "absolute",
                        top: -11,
                        left: "50%",
                        transform: "translateX(-50%)",
                        background: "var(--acc)",
                        color: "var(--acc-on)",
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: "0.04em",
                        textTransform: "uppercase",
                        padding: "4px 12px",
                        borderRadius: 999,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {plan.badge}
                    </span>
                  )}
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "var(--acc)",
                      margin: "0 0 8px",
                      letterSpacing: "0.02em",
                    }}
                  >
                    {plan.name}
                  </p>
                  <p
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: plan.priceINR === 0 ? 28 : 34,
                      fontWeight: 800,
                      letterSpacing: "-0.03em",
                      color: "var(--lp-ink)",
                      margin: "0 0 4px",
                      lineHeight: 1.1,
                    }}
                  >
                    {displayPrice === 0
                      ? "Free"
                      : formatMoney(displayPrice, displayCur)}
                    {displayPrice > 0 && (
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "var(--lp-muted)",
                          marginLeft: 4,
                        }}
                      >
                        /mo
                      </span>
                    )}
                  </p>
                  <p
                    style={{
                      fontSize: 12.5,
                      color: "var(--lp-muted)",
                      margin: "0 0 18px",
                    }}
                  >
                    {displayPrice === 0 ? "Forever free to try" : "Billed monthly"}
                  </p>
                  <ul
                    style={{
                      listStyle: "none",
                      padding: 0,
                      margin: "0 0 22px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      flex: 1,
                    }}
                  >
                    {plan.features.map((f) => (
                      <li
                        key={f}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          fontSize: 13,
                          color: "var(--lp-body)",
                          lineHeight: 1.45,
                        }}
                      >
                        <IconCheck
                          size={15}
                          style={{ color: "var(--acc)", flexShrink: 0, marginTop: 2 }}
                        />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={openSignup}
                    style={{
                      width: "100%",
                      border: popular ? "none" : "1.5px solid var(--acc)",
                      borderRadius: 999,
                      padding: "12px 16px",
                      fontSize: 13.5,
                      fontWeight: 700,
                      fontFamily: "var(--font-display)",
                      cursor: "pointer",
                      background: popular ? "var(--acc)" : "transparent",
                      color: popular ? "var(--acc-on)" : "var(--acc)",
                    }}
                  >
                    {plan.priceINR === 0 ? "Start free" : `Choose ${plan.name}`}
                  </button>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 32 }}>
            <CreditCalculator resolved={resolvedPricing} />
          </div>
        </div>
      </section>

      <section style={{ padding: "40px 24px 96px" }}>
        <div
          {...revealProps(0)}
          style={{
            ...revealProps(0).style,
            maxWidth: 960,
            margin: "0 auto",
            borderRadius: 28,
            padding: "56px 28px",
            background: `linear-gradient(145deg, ${BRAND} 0%, ${BRAND_DEEP} 100%)`,
            color: "#fff",
            textAlign: "center",
            boxShadow: "0 24px 60px rgba(31,122,58,0.28)",
          }}
        >
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(28px, 3.8vw, 42px)",
              fontWeight: 800,
              letterSpacing: "-0.035em",
              marginBottom: 12,
            }}
          >
            Put outbound on autopilot
          </h2>
          <p
            style={{
              fontSize: 16,
              color: "rgba(255,255,255,0.8)",
              lineHeight: 1.7,
              marginBottom: 28,
              maxWidth: 460,
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            Request access, connect a channel, and launch your first sequence in minutes.
          </p>
          <button
            onClick={openSignup}
            style={{
              background: YELLOW,
              color: INK,
              border: "none",
              borderRadius: 999,
              padding: "14px 28px",
              fontSize: 15,
              fontWeight: 700,
              fontFamily: "var(--font-display)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            Get started now
            <IconArrowRight size={16} />
          </button>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 18,
              marginTop: 22,
              flexWrap: "wrap",
            }}
          >
            {["No credit card", "Setup in 5 min", "Cancel anytime"].map((t) => (
              <span
                key={t}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12.5,
                  color: "rgba(255,255,255,0.75)",
                }}
              >
                <IconCheck size={13} />
                {t}
              </span>
            ))}
          </div>
        </div>
      </section>

      <ContactSection onLogin={openLogin} />

      <SiteFooter onAnchor={scrollToSection} />
    </div>
  );
}
