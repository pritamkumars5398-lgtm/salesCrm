"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  IconMap, IconBrandLinkedin, IconSearch, IconCode, IconCheck,
  IconChevronDown, IconChevronUp, IconKey, IconPlayerPlay, IconCircleFilled, IconCopy,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import SettingsToggle from "@/components/settings/SettingsToggle";
import LeadFilterPanel from "@/components/settings/LeadFilterPanel";

// ─── Scraper Definitions ────────────────────────────────────────────────────

type ScraperType = "google-maps" | "linkedin" | "justdial" | "custom";

interface ScraperDef {
  type: ScraperType;
  label: string;
  description: string;
  Icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  defaultActorId: string;
  actorLink?: string;
  fields: { label: string; key: string; placeholder: string; hint?: string; type?: string; options?: string[]; syncType?: "location" | "keyword" | "keyword+location" }[];
}

const SCRAPERS: ScraperDef[] = [
  {
    type: "google-maps",
    label: "Google Maps Scraper",
    description: "Scrape local businesses - perfect for carpenters, plumbers, electricians and any service business by city.",
    Icon: IconMap,
    iconBg: "rgba(16,185,129,0.1)",
    iconColor: "#10b981",
    defaultActorId: "nwua9Gu5YrADL7ZDj",
    actorLink: "https://apify.com/compass/crawler-google-places",
    fields: [
      { label: "Search Keyword", key: "gmKeyword", placeholder: "e.g. Carpenter, Plumber, Electrician", hint: "Combined with location → search query", syncType: "keyword" },
      { label: "Extra Search Terms (optional)", key: "gmExtraKeywords", placeholder: "e.g. budget hotel, guest house, lodge, boutique hotel", hint: "Comma or newline separated. Searches extra terms to find real independent businesses" },
      { label: "Location", key: "gmLocation", placeholder: "e.g. Lucknow, Mumbai, Delhi NCR", syncType: "location" },
      { label: "Max Results", key: "gmMaxResults", placeholder: "25", hint: "Max businesses to scrape per search term (1-100)" },
      { label: "Actor ID", key: "gmActorId", placeholder: "nwua9Gu5YrADL7ZDj", hint: "Leave blank to use default stable actor" },
    ],
  },
  {
    type: "linkedin",
    label: "LinkedIn Scraper",
    description: "Scrape LinkedIn people profiles by keyword. No session cookie required. Great for B2B outreach targeting specific roles or industries.",
    Icon: IconBrandLinkedin,
    iconBg: "rgba(10,102,194,0.1)",
    iconColor: "#0a66c2",
    defaultActorId: "M2FMdjRVeF1HPGFcc",
    actorLink: "https://apify.com/harvestapi/linkedin-profile-search",
    fields: [
      { label: "Actor ID", key: "liActorId", placeholder: "M2FMdjRVeF1HPGFcc", hint: "Default: harvestapi/linkedin-profile-search (no cookie needed)" },
      { label: "Search Keywords", key: "liKeywords", placeholder: "e.g. interior designer Lucknow, CEO furniture manufacturer", hint: "People search query - role + location works best", syncType: "keyword+location" },
      { label: "Max Results", key: "liMaxResults", placeholder: "20", hint: "Max profiles to return" },
    ],
  },
  {
    type: "justdial",
    label: "JustDial Scraper",
    description: "Scrape JustDial India - excellent for local Indian businesses with phone numbers for WhatsApp outreach.",
    Icon: IconSearch,
    iconBg: "rgba(245,130,32,0.1)",
    iconColor: "#f58220",
    defaultActorId: "",
    actorLink: "https://apify.com/store?search=justdial",
    fields: [
      { label: "Category / Keyword", key: "jdCategory", placeholder: "e.g. Carpenters, Furniture Shops, Interior Designers", hint: "Combined with city → sent as search query", syncType: "keyword" },
      { label: "City", key: "jdCity", placeholder: "e.g. Lucknow, Kanpur, Agra", syncType: "location" },
      { label: "Max Results", key: "jdMaxResults", placeholder: "30", hint: "Min 10 - actor requirement" },
      { label: "Actor ID", key: "jdActorId", placeholder: "Paste Apify JustDial actor ID", hint: "codingfrontend/justdial-business-lead-extractor works - needs RESIDENTIAL proxy plan" },
    ],
  },
  {
    type: "custom",
    label: "Custom Actor",
    description: "Use any Apify actor with a custom JSON input. Full control - for power users and custom scrapers.",
    Icon: IconCode,
    iconBg: "rgba(31,122,58,0.1)",
    iconColor: "var(--color-primary)",
    defaultActorId: "",
    fields: [
      { label: "Actor ID", key: "customActorId", placeholder: "e.g. username~actor-name or alphanumeric ID" },
      { label: "Input JSON", key: "customActorInput", type: "textarea", placeholder: '{\n  "searchStringsArray": ["your search"],\n  "maxCrawledPlacesPerSearch": 25\n}', hint: "Raw JSON input sent to the actor" },
    ],
  },
];

// ─── Field Component ─────────────────────────────────────────────────────────

function Field({
  def, value, onChange, onSync,
}: {
  def: ScraperDef["fields"][0];
  value: string;
  onChange: (v: string) => void;
  onSync?: () => void;
}) {
  const base: React.CSSProperties = {
    width: "100%",
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid var(--color-bg4)",
    background: "var(--color-bg)",
    color: "var(--color-text)",
    fontSize: 13,
    outline: "none",
    fontFamily: "inherit",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--color-text2)" }}>{def.label}</label>
        {def.syncType && onSync && (
          <button
            onClick={onSync}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--color-primary)",
              fontSize: 10.5,
              fontWeight: 600,
              cursor: "pointer",
              padding: 0,
            }}
          >
            Sync from Profile
          </button>
        )}
      </div>
      {def.options ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...base, appearance: "none" }}>
          <option value="">Select…</option>
          {def.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : def.type === "textarea" ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={def.placeholder}
          rows={5}
          style={{ ...base, resize: "vertical", lineHeight: 1.6, fontFamily: "monospace", fontSize: 12 }}
        />
      ) : def.type === "password" ? (
        <input
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={def.placeholder}
          style={base}
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={def.placeholder}
          style={base}
        />
      )}
      {def.hint && (
        <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>{def.hint}</p>
      )}
    </div>
  );
}

// ─── Scraper Card ────────────────────────────────────────────────────────────

function ScraperCard({
  def, values, setValues, isActive, isEnabled, onSetActive, onToggleEnabled, onSave, savedKey, onSyncField,
}: {
  def: ScraperDef;
  values: Record<string, string>;
  setValues: (patch: Record<string, string>) => void;
  isActive: boolean;
  isEnabled: boolean;
  onSetActive: () => void;
  onToggleEnabled: (v: boolean) => void;
  onSave: (fields: string[]) => void;
  savedKey: string | null;
  onSyncField: (syncType: string, key: string) => void;
}) {
  const [open, setOpen] = useState(isActive && isEnabled);
  const isSaved = savedKey === def.type;

  return (
    <div
      style={{
        border: `1px solid ${isActive && isEnabled ? "rgba(31,122,58,0.3)" : "var(--color-bg4)"}`,
        borderRadius: 14,
        overflow: "hidden",
        background: isEnabled ? "var(--color-bg2)" : "var(--color-bg)",
        boxShadow: isActive && isEnabled ? "0 0 0 3px rgba(31,122,58,0.07)" : "none",
        transition: "box-shadow 0.2s, border-color 0.2s, opacity 0.2s",
        opacity: isEnabled ? 1 : 0.55,
      }}
    >
      {/* Card header */}
      <div
        style={{
          display: "flex", alignItems: "center", gap: 14,
          padding: "14px 18px",
          cursor: "pointer",
        }}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          style={{
            width: 38, height: 38, borderRadius: 10,
            background: def.iconBg,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <def.Icon size={18} style={{ color: def.iconColor }} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--color-text)", margin: 0 }}>{def.label}</p>
            {isActive && isEnabled && (
              <span style={{
                display: "flex", alignItems: "center", gap: 4,
                fontSize: 10.5, fontWeight: 700,
                padding: "2px 8px", borderRadius: 99,
                background: "rgba(16,185,129,0.1)", color: "#10b981",
                border: "1px solid rgba(16,185,129,0.2)",
              }}>
                <IconCircleFilled size={6} /> Active
              </span>
            )}
            {!isEnabled && (
              <span style={{
                fontSize: 10.5, fontWeight: 700,
                padding: "2px 8px", borderRadius: 99,
                background: "rgba(239,68,68,0.08)", color: "#ef4444",
                border: "1px solid rgba(239,68,68,0.15)",
              }}>
                Disabled
              </span>
            )}
          </div>
          <p style={{ fontSize: 11.5, color: "var(--color-text3)", margin: "2px 0 0", lineHeight: 1.4 }}>{def.description}</p>
        </div>
        {/* Toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); onToggleEnabled(!isEnabled); }}
          style={{
            width: 38, height: 22, borderRadius: 11,
            background: isEnabled ? "var(--color-primary)" : "#cbd5e1",
            border: "none", cursor: "pointer", padding: 0,
            position: "relative", flexShrink: 0,
            transition: "background 0.2s",
          }}
        >
          <span style={{
            position: "absolute",
            top: 3, left: isEnabled ? 19 : 3,
            width: 16, height: 16, borderRadius: "50%",
            background: "var(--color-bg2)",
            boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
            transition: "left 0.2s ease",
            display: "block",
          }} />
        </button>
        <span style={{ color: "var(--color-text3)", flexShrink: 0 }}>
          {open ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
        </span>
      </div>

      {/* Expanded config */}
      {open && (
        <div style={{ borderTop: "1px solid var(--color-bg4)", padding: "18px 18px 20px" }}>
          {def.actorLink && (
            <a
              href={def.actorLink}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 11.5, color: "var(--color-primary)", display: "inline-block", marginBottom: 16, textDecoration: "none" }}
            >
              Find actor on Apify Store →
            </a>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {def.fields.map((f) => (
              <div key={f.key} style={f.type === "textarea" ? { gridColumn: "1 / -1" } : {}}>
                <Field
                  def={f}
                  value={values[f.key] ?? ""}
                  onChange={(v) => setValues({ [f.key]: v })}
                  onSync={f.syncType ? () => onSyncField(f.syncType!, f.key) : undefined}
                />
              </div>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 18 }}>
            {!isActive && (
              <button
                onClick={(e) => { e.stopPropagation(); onSetActive(); }}
                style={{
                  display: "flex", alignItems: "center", gap: 6,
                  padding: "8px 16px", borderRadius: 9,
                  background: "var(--color-bg3)", border: "1px solid var(--color-bg4)",
                  color: "var(--color-text2)", fontSize: 12.5, fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <IconPlayerPlay size={13} /> Set as Active
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onSave(def.fields.map((f) => f.key)); }}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "8px 18px", borderRadius: 9,
                background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))",
                border: "none", color: "#fff", fontSize: 12.5, fontWeight: 700,
                cursor: "pointer", boxShadow: "0 4px 12px rgba(31,122,58,0.28)",
              }}
            >
              {isSaved ? <><IconCheck size={13} /> Saved</> : "Save config"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function ApifySources({ agentId: propAgentId }: { agentId?: string } = {}) {
  const pathname = usePathname();
  const { activeAgent, agents, showToast, isSuperadmin } = useAppStore();
  const routeAgentId = pathname ? pathname.split("/")[2] : "";
  const agentId = propAgentId || activeAgent?._id || routeAgentId || (agents[0]?._id ?? "");
  const currentAgent = activeAgent || agents.find((a) => a._id === agentId) || agents[0];
  const isAdmin = isSuperadmin; // tokens and actors are set up by the platform admin
  const isMember = !isAdmin;
  const [values, setValues] = useState<Record<string, string>>({});
  const [agentSettings, setAgentSettings] = useState<Record<string, string>>({});
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [tokenSaved, setTokenSaved] = useState(false);
  const [copySourceAgentId, setCopySourceAgentId] = useState("");
  const [apifyScraperEnabled, setApifyScraperEnabled] = useState(true);

  const enabledKey = (type: ScraperType) => `${type}Enabled`;

  const allSettingKeys = [
    "apifyToken", "activeScraperType", "apifyScraperEnabled",
    ...SCRAPERS.map((s) => enabledKey(s.type)),
    ...SCRAPERS.flatMap((s) => s.fields.map((f) => f.key)),
  ];

  useEffect(() => {
    if (!agentId) return;
    crmFetch(`/api/settings?agentId=${agentId}`)
      .then((r) => r.json())
      .then((data) => {
        setAgentSettings(data);
        const filtered: Record<string, string> = {};
        allSettingKeys.forEach((k) => { if (data[k] !== undefined) filtered[k] = data[k]; });
        // Seed defaults
        if (!filtered.activeScraperType) filtered.activeScraperType = "google-maps";
        if (!filtered.gmActorId) filtered.gmActorId = "nwua9Gu5YrADL7ZDj";
        if (!filtered.gmKeyword && data.industry) filtered.gmKeyword = data.industry;
        if (!filtered.gmLocation && data.leadLocation) filtered.gmLocation = data.leadLocation;
        if (!filtered.gmMaxResults) filtered.gmMaxResults = "25";
        // Default all scrapers to enabled
        SCRAPERS.forEach((s) => {
          if (filtered[enabledKey(s.type)] === undefined) filtered[enabledKey(s.type)] = "true";
        });
        setValues(filtered);
        setApifyScraperEnabled(filtered.apifyScraperEnabled !== "false");
      });
  }, [agentId]);

  function patchValues(patch: Record<string, string>) {
    setValues((prev) => ({ ...prev, ...patch }));
  }

  function handleSyncField(syncType: string, key: string) {
    let locString = agentSettings.leadLocation || "";
    try {
      if (agentSettings.leadLocations) {
        const parsed = JSON.parse(agentSettings.leadLocations);
        if (Array.isArray(parsed)) {
          const activeLocs = parsed.filter((l: any) => l.active).map((l: any) => l.name);
          if (activeLocs.length > 0) {
            locString = activeLocs.join(", ");
          }
        }
      }
    } catch (e) {
      // fallback to leadLocation if parsing fails
    }

    let newValue = "";
    if (syncType === "location") {
      newValue = locString;
    } else if (syncType === "keyword") {
      newValue = agentSettings.industry || "";
    } else if (syncType === "keyword+location") {
      const parts = [];
      if (agentSettings.industry) parts.push(agentSettings.industry);
      if (locString) parts.push(locString);
      newValue = parts.join(" ");
    }

    if (newValue) {
      patchValues({ [key]: newValue });
      showToast("Synced from business profile");
    } else {
      showToast("No data in business profile to sync", "error");
    }
  }

  async function saveSettings(keys: string[]) {
    if (!activeAgent) return;
    const patch: Record<string, string> = {};
    keys.forEach((k) => { patch[k] = values[k] ?? ""; });
    await crmFetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: activeAgent._id, settings: patch }),
    });
  }

  async function handleTokenSave() {
    await saveSettings(["apifyToken"]);
    setTokenSaved(true);
    setTimeout(() => setTokenSaved(false), 2500);
    showToast("Apify token saved");
  }

  async function handleSetActive(type: ScraperType) {
    patchValues({ activeScraperType: type });
    await crmFetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: activeAgent?._id,
        settings: { activeScraperType: type },
      }),
    });
    showToast(`Active scraper set to ${SCRAPERS.find((s) => s.type === type)?.label}`);
  }

  async function handleSaveCard(type: ScraperType, keys: string[]) {
    await saveSettings(keys);
    setSavedKey(type);
    setTimeout(() => setSavedKey(null), 2500);
    showToast("Scraper config saved");
  }

  async function handleToggleEnabled(type: ScraperType, enabled: boolean) {
    const key = enabledKey(type);
    patchValues({ [key]: String(enabled) });
    await crmFetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: activeAgent?._id,
        settings: { [key]: String(enabled) },
      }),
    });
    showToast(`${SCRAPERS.find((s) => s.type === type)?.label} ${enabled ? "enabled" : "disabled"}`);
  }

  async function handleCopyApifySettings(mode: "token" | "all") {
    if (!activeAgent || !copySourceAgentId) return;
    const sourceAgent = agents.find((a) => a._id === copySourceAgentId);
    if (!sourceAgent) return;

    try {
      const res = await crmFetch(`/api/settings?agentId=${copySourceAgentId}`);
      if (!res.ok) throw new Error("Failed to fetch settings");
      const sourceData = await res.json() as Record<string, string>;

      if (mode === "token") {
        patchValues({ apifyToken: sourceData.apifyToken ?? "" });
        showToast(`Apify token loaded from ${sourceAgent.name}. Click Save to apply.`);
      } else {
        const keysToCopy = allSettingKeys;
        const patch: Record<string, string> = {};
        keysToCopy.forEach((k) => { if (k in sourceData) patch[k] = sourceData[k]; });
        patchValues(patch);
        showToast(`All Apify config loaded from ${sourceAgent.name}. Save each scraper to apply.`);
      }
    } catch {
      showToast("Error copying settings", "error");
    }
  }

  const activeType = (values.activeScraperType ?? "google-maps") as ScraperType;
  const isMasterEnabled = values.apifyScraperEnabled !== "false";

  async function handleMasterToggle(enabled: boolean) {
    patchValues({ apifyScraperEnabled: String(enabled) });
    await crmFetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: activeAgent?._id,
        settings: { apifyScraperEnabled: String(enabled) },
      }),
    });
    showToast(`Apify scraper ${enabled ? "enabled" : "disabled"}`);
  }

  return (
    <div style={{ maxWidth: 740, padding: "28px 28px 48px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: "var(--color-text)", margin: "0 0 6px" }}>
            Apify Lead Sources
          </h2>
          <p style={{ fontSize: 13, color: "var(--color-text3)", margin: 0, lineHeight: 1.6 }}>
            Configure scrapers to automatically pull leads from Google Maps, LinkedIn, JustDial, or any custom Apify actor.
            The <strong style={{ color: "var(--color-text2)" }}>active</strong> scraper runs when you click <em>Sync Sources</em> in the top bar.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: "var(--color-bg2)", padding: "8px 12px", borderRadius: 12, border: "1px solid var(--color-bg4)" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: isMasterEnabled ? "var(--color-text)" : "var(--color-text3)" }}>
            {isMasterEnabled ? "Enabled" : "Disabled"}
          </span>
          <SettingsToggle checked={isMasterEnabled} onChange={handleMasterToggle} />
        </div>
      </div>

      <div style={{ opacity: isMasterEnabled ? 1 : 0.4, pointerEvents: isMasterEnabled ? "auto" : "none", transition: "opacity 0.2s" }}>
      {isMember ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Status banner for Customer/Member */}
          <div style={{
            background: "rgba(16,185,129,0.06)",
            border: "1px solid rgba(16,185,129,0.25)",
            borderRadius: 16,
            padding: "20px 24px",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
              <span style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(16,185,129,0.15)", display: "flex", alignItems: "center", justifyContent: "center", color: "#10b981", flexShrink: 0, marginTop: 2 }}>
                <IconCheck size={22} />
              </span>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                    Lead Sources & Scraper Connected
                  </h3>
                  <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", padding: "3px 10px", borderRadius: 99, background: "rgba(16,185,129,0.15)", color: "#10b981", border: "1px solid rgba(16,185,129,0.3)" }}>
                    Setup Completed · Active
                  </span>
                </div>
                <p style={{ fontSize: 13, color: "var(--color-text2)", margin: "0 0 14px", lineHeight: 1.6 }}>
                  Your lead scraping engine, target queries, and negative quality filters are fully managed and configured by your administrator. Lead extraction and automatic CRM enrichment are active.
                </p>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 12,
                  padding: "14px 16px",
                  borderRadius: 12,
                  background: "var(--color-bg2)",
                  border: "1px solid var(--color-bg4)"
                }}>
                  <div>
                    <span style={{ fontSize: 11, color: "var(--color-text3)", display: "block", textTransform: "uppercase", fontWeight: 600 }}>Active Scraper</span>
                    <strong style={{ fontSize: 13, color: "var(--color-text)" }}>
                      {SCRAPERS.find((s) => s.type === activeType)?.label || "Google Maps Scraper"}
                    </strong>
                  </div>
                  <div>
                    <span style={{ fontSize: 11, color: "var(--color-text3)", display: "block", textTransform: "uppercase", fontWeight: 600 }}>Lead Quality Filter</span>
                    <strong style={{ fontSize: 13, color: "#10b981" }}>Active & Enforced</strong>
                  </div>
                  <div>
                    <span style={{ fontSize: 11, color: "var(--color-text3)", display: "block", textTransform: "uppercase", fontWeight: 600 }}>Data Pipeline</span>
                    <strong style={{ fontSize: 13, color: "var(--color-text)" }}>Synchronized</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* User Guide Card */}
          <div style={{
            background: "var(--color-bg2)",
            border: "1px solid var(--color-bg4)",
            borderRadius: 14,
            padding: "18px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, color: "var(--color-text)", margin: "0 0 4px" }}>
                How to fetch leads into your pipeline?
              </p>
              <p style={{ fontSize: 12, color: "var(--color-text3)", margin: 0, lineHeight: 1.5 }}>
                Click the red <strong>Sync Sources</strong> button in the top navigation bar at any time to pull verified business contacts into your CRM.
              </p>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text2)", background: "var(--color-bg3)", padding: "6px 14px", borderRadius: 8, border: "1px solid var(--color-bg4)" }}>
              Admin Configured
            </span>
          </div>

          {/*
          // COMMENTED: Complex LeadFilterPanel & Individual Scraper Configuration forms for regular members (managed by Admin)
          // {agentId ? <LeadFilterPanel agentId={agentId} filterString={agentSettings.leadFilter} ... /> : null}
          // <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{SCRAPERS.map(...)}</div>
          */}
        </div>
      ) : (
        /* ADMIN VIEW: Full setup, API Token, LeadFilterPanel, and Scraper Cards */
        <>
          <div
            style={{
              background: "var(--color-bg2)",
              border: "1px solid var(--color-bg4)",
              borderRadius: 14,
              padding: "18px 20px",
              marginBottom: 24,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <span style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(31,122,58,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <IconKey size={15} style={{ color: "var(--color-primary)" }} />
              </span>
              <div>
                <p style={{ fontSize: 13, fontWeight: 700, color: "var(--color-text)", margin: 0 }}>Apify API Token</p>
                <p style={{ fontSize: 11.5, color: "var(--color-text3)", margin: 0 }}>Shared across all scrapers - get it from apify.com/account/integrations</p>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <input
                type="password"
                value={values.apifyToken ?? ""}
                onChange={(e) => patchValues({ apifyToken: e.target.value })}
                placeholder="apify_api_..."
                style={{
                  flex: 1, padding: "9px 13px", borderRadius: 9,
                  border: "1px solid var(--color-bg4)", background: "var(--color-bg)",
                  color: "var(--color-text)", fontSize: 13, outline: "none", fontFamily: "inherit",
                }}
              />
              <button
                onClick={handleTokenSave}
                style={{
                  padding: "9px 18px", borderRadius: 9,
                  background: tokenSaved ? "rgba(16,185,129,0.15)" : "linear-gradient(135deg,var(--color-primary),var(--color-primary-light))",
                  border: tokenSaved ? "1px solid rgba(16,185,129,0.3)" : "none",
                  color: tokenSaved ? "#10b981" : "#fff",
                  fontSize: 13, fontWeight: 700, cursor: "pointer",
                  display: "flex", alignItems: "center", gap: 6,
                  transition: "all 0.2s",
                }}
              >
                {tokenSaved ? <><IconCheck size={13} /> Saved</> : "Save"}
              </button>
            </div>
          </div>

          {/* Ideal Customer Filter (Brand Exclusions & Quality) */}
          {agentId ? (
            <LeadFilterPanel
              agentId={agentId}
              filterString={agentSettings.leadFilter}
              industry={agentSettings.industry}
              businessName={agentSettings.brandName || currentAgent?.name}
              onSaved={(f) => {
                setAgentSettings((prev) => ({ ...prev, leadFilter: JSON.stringify(f) }));
              }}
              showToast={showToast}
            />
          ) : null}

          {/* Section label */}
          <p style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--color-text3)", marginBottom: 12 }}>
            Scrapers (Admin Configuration)
          </p>

          {/* Scraper cards */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {SCRAPERS.map((def) => (
              <ScraperCard
                key={def.type}
                def={def}
                values={values}
                setValues={patchValues}
                isActive={values.activeScraperType === def.type}
                isEnabled={values[enabledKey(def.type)] !== "false"}
                onSetActive={() => handleSetActive(def.type)}
                onToggleEnabled={(v) => handleToggleEnabled(def.type, v)}
                onSave={(keys) => handleSaveCard(def.type, keys)}
                savedKey={savedKey}
                onSyncField={handleSyncField}
              />
            ))}
          </div>
        </>
      )}
      </div>
    </div>
  );
}
