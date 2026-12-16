"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  IconArrowLeft,
  IconEye,
  IconEyeOff,
  IconCheck,
  IconX,
  IconMail,
  IconBrandWhatsapp,
  IconPhone,
} from "@tabler/icons-react";
import { authLogin, requestAccess } from "@/lib/auth";
import SalesOsLogo from "@/components/ui/SalesOsLogo";

const YELLOW = "#f5d547";
const INK = "#122016";
const GREEN = "#1f7a3a";

interface Props {
  mode: "login" | "signup";
  onClose: () => void;
  onAuth: (name: string, email: string) => void;
}

const fieldRadius = 14;

const fieldInput: React.CSSProperties = {
  width: "100%",
  borderRadius: fieldRadius,
  border: "1px solid rgba(15,23,42,0.1)",
  backgroundColor: "#ffffff",
  background: "#ffffff",
  padding: "14px 16px",
  fontSize: 14,
  color: INK,
  WebkitTextFillColor: INK,
  caretColor: INK,
  outline: "none",
  boxShadow: "0 4px 14px rgba(15,23,42,0.04)",
  fontFamily: "var(--font-sans)",
  boxSizing: "border-box",
  colorScheme: "light",
};

export default function AuthModal({ mode: initialMode, onClose, onAuth }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  // Prefill from the landing hero's email box (stored in sessionStorage, never in the URL).
  const [email, setEmail] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return sessionStorage.getItem("salesos:signup-email") ?? "";
    } catch {
      return "";
    }
  });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const stepParam = searchParams?.get("step");
  const parsedStep = stepParam ? parseInt(stepParam, 10) : 1;
  const initialStep = !isNaN(parsedStep) && parsedStep >= 1 && parsedStep <= 3 ? parsedStep : 1;

  const [signupStep, setSignupStep] = useState(initialStep);
  const [businessName, setBusinessName] = useState("");
  const [businessWebsite, setBusinessWebsite] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessServices, setBusinessServices] = useState("");
  const [docLink, setDocLink] = useState("");
  const [customPrompt, setCustomPrompt] = useState("");
  const [requestSubmitted, setRequestSubmitted] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (stepParam) {
      const s = parseInt(stepParam, 10);
      if (!isNaN(s) && s >= 1 && s <= 3) setSignupStep(s);
    }
  }, [stepParam]);

  const changeStep = (nextStep: number) => {
    const clamped = Math.max(1, Math.min(3, nextStep));
    setSignupStep(clamped);
    setError("");
    const targetBase = pathname?.includes("request") ? pathname : "/request-access";
    router.replace(`${targetBase}?step=${clamped}`, { scroll: false });
  };

  const handleSwitchToLogin = () => {
    setMode("login");
    setError("");
    router.push("/login");
  };

  const handleSwitchToRequestAccess = (step = 1) => {
    setMode("signup");
    setError("");
    setSignupStep(step);
    router.push(`/request-access?step=${step}`);
  };

  async function handleAction(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (mode === "login") {
      if (!email || !password) {
        setError("All fields are required.");
        return;
      }
      setLoading(true);
      try {
        const result = await authLogin(email, password);
        if (result.error) {
          setError(result.error);
          return;
        }
        onAuth(result.user!.name, result.user!.email);
      } catch {
        setError("Something went wrong. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (signupStep === 1) {
      if (!name || !email) {
        setError("Name and Email are required.");
        return;
      }
      changeStep(2);
    } else if (signupStep === 2) {
      if (!businessName) {
        setError("Please specify your Business Name.");
        return;
      }
      changeStep(3);
    } else if (signupStep === 3) {
      setLoading(true);
      try {
        const result = await requestAccess({
          name: name.trim(),
          email: email.trim(),
          phone: businessPhone.trim(),
          businessName: businessName.trim(),
          businessWebsite: businessWebsite.trim(),
          businessServices: businessServices.trim(),
          docLink: docLink.trim(),
          customPrompt: customPrompt.trim(),
        });
        if (result.error) {
          setError(result.error);
          return;
        }
        setRequestSubmitted(true);
      } catch {
        setError("Something went wrong. Please try again.");
      } finally {
        setLoading(false);
      }
    }
  }

  const title =
    mode === "login"
      ? "Log in to your account"
      : signupStep === 1
        ? "Create an account"
        : signupStep === 2
          ? "Tell us about your business"
          : "Personalize your AI assistant";

  const subtitle =
    mode === "login"
      ? "Welcome back. Enter your details to continue."
      : signupStep === 1
        ? "Request access and get your workspace set up."
        : signupStep === 2
          ? "We use this to configure your agent and channels."
          : "Share docs or custom rules for your assistant.";

  const submitLabel = loading
    ? mode === "login"
      ? "Logging in..."
      : "Submitting..."
    : mode === "login"
      ? "Submit"
      : signupStep === 1
        ? "Continue"
        : signupStep === 2
          ? "Continue"
          : "Submit request";

  return (
    <div
      data-open="overlay"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        background: "#e8ebe6",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "clamp(12px, 3vw, 28px)",
        fontFamily: "var(--font-sans)",
        overflowY: "auto",
      }}
    >
      <div
        data-open="panel"
        className="salesos-auth-shell"
        style={{
          width: "100%",
          maxWidth: 1080,
          minHeight: "min(640px, calc(100vh - 48px))",
          background: "#fff",
          borderRadius: 36,
          boxShadow: "0 24px 60px rgba(15,23,42,0.12)",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <style>{`
          @media (min-width: 860px) {
            .salesos-auth-shell {
              grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr) !important;
            }
            .salesos-auth-visual {
              display: block !important;
            }
          }
          .salesos-auth-input,
          .salesos-auth-input:focus,
          .salesos-auth-input:hover {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #122016 !important;
            -webkit-text-fill-color: #122016 !important;
            caret-color: #122016 !important;
          }
          .salesos-auth-input::placeholder {
            color: #8a9a8e !important;
            -webkit-text-fill-color: #8a9a8e !important;
            opacity: 1;
          }
          .salesos-auth-input::selection {
            background: #1f7a3a !important;
            color: #ffffff !important;
            -webkit-text-fill-color: #ffffff !important;
          }
          .salesos-auth-input::-moz-selection {
            background: #1f7a3a !important;
            color: #ffffff !important;
          }
          .salesos-auth-input:-webkit-autofill,
          .salesos-auth-input:-webkit-autofill:hover,
          .salesos-auth-input:-webkit-autofill:focus,
          .salesos-auth-input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 1000px #ffffff inset !important;
            box-shadow: 0 0 0 1000px #ffffff inset !important;
            -webkit-text-fill-color: #122016 !important;
            caret-color: #122016 !important;
            transition: background-color 99999s ease-in-out 0s;
          }
          .salesos-auth-input:-webkit-autofill::selection {
            background: #1f7a3a !important;
            color: #ffffff !important;
            -webkit-text-fill-color: #ffffff !important;
          }
        `}</style>

        {/* LEFT - form */}
        <div
          style={{
            background: "linear-gradient(180deg, #fbfaf6 0%, #f7f1df 100%)",
            padding: "clamp(24px, 4vw, 40px)",
            display: "flex",
            flexDirection: "column",
            minHeight: 520,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
            <button
              onClick={onClose}
              disabled={loading}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "#fff",
                border: "1px solid rgba(15,23,42,0.08)",
                borderRadius: 12,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 600,
                color: INK,
                cursor: loading ? "not-allowed" : "pointer",
                boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
              }}
            >
              <IconArrowLeft size={15} />
              Home
            </button>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "6px 12px",
                borderRadius: 12,
                border: "1px solid rgba(15,23,42,0.1)",
                background: "#fff",
              }}
            >
              <SalesOsLogo height={22} />
            </div>
          </div>

          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", maxWidth: 400 }}>
            {requestSubmitted ? (
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 18,
                    background: "rgba(31,122,58,0.12)",
                    display: "grid",
                    placeItems: "center",
                    margin: "0 auto 16px",
                  }}
                >
                  <IconCheck size={28} style={{ color: GREEN }} />
                </div>
                <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 10px", color: INK, letterSpacing: "-0.03em" }}>
                  Setup request received
                </h1>
                <p style={{ fontSize: 14, color: "#5f6f63", lineHeight: 1.6, marginBottom: 20 }}>
                  Thank you, <strong>{name || "there"}</strong>. Our team will contact you shortly with your credentials.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRequestSubmitted(false);
                    handleSwitchToLogin();
                  }}
                  style={{
                    width: "100%",
                    borderRadius: 14,
                    border: "none",
                    background: YELLOW,
                    color: INK,
                    padding: "14px 20px",
                    fontSize: 15,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Return to login
                </button>
              </div>
            ) : (
              <>
                <h1
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(26px, 3.5vw, 34px)",
                    fontWeight: 800,
                    letterSpacing: "-0.035em",
                    color: INK,
                    margin: "0 0 8px",
                  }}
                >
                  {title}
                </h1>
                <p style={{ fontSize: 14, color: "#5f6f63", margin: "0 0 24px", lineHeight: 1.5 }}>
                  {subtitle}
                </p>

                {mode === "signup" && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#5f6f63", letterSpacing: "0.06em" }}>
                      STEP {signupStep} OF 3
                    </span>
                    <div style={{ display: "flex", gap: 6, width: "55%" }}>
                      {[1, 2, 3].map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={loading}
                          onClick={() => s <= signupStep && changeStep(s)}
                          style={{
                            flex: 1,
                            height: 4,
                            borderRadius: 999,
                            border: "none",
                            padding: 0,
                            background: signupStep >= s ? GREEN : "rgba(18,32,22,0.12)",
                            cursor: s <= signupStep ? "pointer" : "default",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleAction} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {mode === "login" ? (
                    <>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Email</span>
                        <input
                          disabled={loading}
                          type="email"
                          placeholder="you@company.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="salesos-auth-input" style={fieldInput}
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Password</span>
                        <div style={{ position: "relative" }}>
                          <input
                            disabled={loading}
                            type={showPassword ? "text" : "password"}
                            placeholder="Enter password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="salesos-auth-input" style={{ ...fieldInput, paddingRight: 48 }}
                          />
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => setShowPassword((v) => !v)}
                            style={{
                              position: "absolute",
                              right: 14,
                              top: "50%",
                              transform: "translateY(-50%)",
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              color: "#5f6f63",
                              display: "grid",
                              placeItems: "center",
                              padding: 4,
                            }}
                          >
                            {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                          </button>
                        </div>
                      </label>
                    </>
                  ) : signupStep === 1 ? (
                    <>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Full name</span>
                        <input disabled={loading} placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Email</span>
                        <input disabled={loading} type="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Phone number</span>
                        <input disabled={loading} placeholder="+91 98765 43210" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                    </>
                  ) : signupStep === 2 ? (
                    <>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Business name</span>
                        <input disabled={loading} placeholder="e.g. Acme Inc" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Website (optional)</span>
                        <input disabled={loading} placeholder="https://acme.com" value={businessWebsite} onChange={(e) => setBusinessWebsite(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Business phone (optional)</span>
                        <input disabled={loading} placeholder="+91 98765 43210" value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                    </>
                  ) : (
                    <>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Services (optional)</span>
                        <textarea
                          disabled={loading}
                          placeholder="What do you offer?"
                          value={businessServices}
                          onChange={(e) => setBusinessServices(e.target.value)}
                          className="salesos-auth-input" style={{ ...fieldInput, borderRadius: 14, minHeight: 72, resize: "vertical" }}
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Doc link (optional)</span>
                        <input disabled={loading} placeholder="https://..." value={docLink} onChange={(e) => setDocLink(e.target.value)} className="salesos-auth-input" style={fieldInput} />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK }}>Custom AI instructions (optional)</span>
                        <textarea
                          disabled={loading}
                          placeholder="Tone, rules, sign-off..."
                          value={customPrompt}
                          onChange={(e) => setCustomPrompt(e.target.value)}
                          className="salesos-auth-input" style={{ ...fieldInput, borderRadius: 14, minHeight: 72, resize: "vertical" }}
                        />
                      </label>
                    </>
                  )}

                  {error && (
                    <p style={{ margin: 0, fontSize: 13, color: "#dc2626" }}>{error}</p>
                  )}

                  <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                    {mode === "signup" && signupStep > 1 && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => changeStep(signupStep - 1)}
                        style={{
                          flex: 1,
                          borderRadius: 14,
                          border: "1px solid rgba(15,23,42,0.12)",
                          background: "#fff",
                          color: INK,
                          padding: "14px 18px",
                          fontSize: 14,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Back
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={loading}
                      style={{
                        flex: 2,
                        borderRadius: 14,
                        border: "none",
                        background: YELLOW,
                        color: INK,
                        padding: "14px 20px",
                        fontSize: 15,
                        fontWeight: 700,
                        cursor: loading ? "wait" : "pointer",
                        boxShadow: "0 8px 20px rgba(245,213,71,0.35)",
                        opacity: loading ? 0.75 : 1,
                      }}
                    >
                      {submitLabel}
                    </button>
                  </div>
                </form>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 28,
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  {mode === "login" ? (
                    <p style={{ margin: 0, fontSize: 13, color: "#5f6f63" }}>
                      Need a workspace?{" "}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleSwitchToRequestAccess(1)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: GREEN,
                          fontWeight: 700,
                          cursor: "pointer",
                          fontSize: 13,
                        }}
                      >
                        Request access
                      </button>
                    </p>
                  ) : (
                    <p style={{ margin: 0, fontSize: 13, color: "#5f6f63" }}>
                      Have an account?{" "}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleSwitchToLogin}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: GREEN,
                          fontWeight: 700,
                          cursor: "pointer",
                          fontSize: 13,
                        }}
                      >
                        Sign in
                      </button>
                    </p>
                  )}
                  <a href="#" style={{ fontSize: 12, color: "#8a9a8e", textDecoration: "none" }}>
                    Terms & Conditions
                  </a>
                </div>
              </>
            )}
          </div>
        </div>

        {/* RIGHT - visual panel */}
        <div
          className="salesos-auth-visual"
          style={{
            display: "none",
            position: "relative",
            background: `linear-gradient(160deg, #2f9b4a 0%, ${GREEN} 45%, #176530 100%)`,
            minHeight: 520,
            overflow: "hidden",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              position: "absolute",
              top: 18,
              right: 18,
              zIndex: 5,
              width: 34,
              height: 34,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.35)",
              background: "rgba(255,255,255,0.15)",
              color: "#fff",
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
              backdropFilter: "blur(8px)",
            }}
          >
            <IconX size={16} />
          </button>

          <div
            style={{
              position: "absolute",
              top: 28,
              left: 28,
              background: YELLOW,
              color: INK,
              borderRadius: 14,
              padding: "10px 14px",
              fontSize: 13,
              fontWeight: 700,
              boxShadow: "0 10px 24px rgba(0,0,0,0.18)",
              zIndex: 3,
            }}
          >
            Live outreach review
          </div>

          <div
            style={{
              position: "absolute",
              top: "22%",
              left: "8%",
              right: "8%",
              display: "flex",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 16,
              background: "rgba(255,255,255,0.16)",
              border: "1px solid rgba(255,255,255,0.28)",
              backdropFilter: "blur(10px)",
              zIndex: 2,
            }}
          >
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => (
              <div
                key={d}
                style={{
                  flex: 1,
                  textAlign: "center",
                  color: "#fff",
                  opacity: i === 3 ? 1 : 0.7,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 600 }}>{d}</div>
                <div
                  style={{
                    marginTop: 6,
                    width: 28,
                    height: 28,
                    marginInline: "auto",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 12,
                    fontWeight: 700,
                    background: i === 3 ? YELLOW : "transparent",
                    color: i === 3 ? INK : "#fff",
                  }}
                >
                  {22 + i}
                </div>
              </div>
            ))}
          </div>

          {/* Rising bars */}
          <div
            style={{
              position: "absolute",
              left: "10%",
              right: "10%",
              bottom: 110,
              display: "flex",
              alignItems: "flex-end",
              gap: 14,
              height: 200,
              zIndex: 1,
            }}
          >
            {[72, 108, 148, 188].map((h, i) => (
              <div
                key={h}
                style={{
                  flex: 1,
                  height: h,
                  borderRadius: "14px 14px 8px 8px",
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.42), rgba(255,255,255,0.12))",
                  border: "1px solid rgba(255,255,255,0.28)",
                  boxShadow: "0 12px 24px rgba(0,0,0,0.15)",
                }}
              />
            ))}
          </div>

          <div
            style={{
              position: "absolute",
              left: 28,
              right: 28,
              bottom: 28,
              borderRadius: 18,
              background: "rgba(255,255,255,0.92)",
              padding: "14px 16px",
              boxShadow: "0 14px 30px rgba(0,0,0,0.18)",
              zIndex: 3,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: INK }}>
                Daily outreach sync
              </p>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#5f6f63" }}>
                10:00 AM · Email · WhatsApp · Voice
              </p>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {[IconMail, IconBrandWhatsapp, IconPhone].map((Icon, i) => (
                <span
                  key={i}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    background: i === 0 ? "rgba(31,122,58,0.12)" : "#fff",
                    border: "1px solid rgba(15,23,42,0.1)",
                    display: "grid",
                    placeItems: "center",
                    marginLeft: i === 0 ? 0 : -8,
                  }}
                >
                  <Icon size={14} style={{ color: GREEN }} />
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
