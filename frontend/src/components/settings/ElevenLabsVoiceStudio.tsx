"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { IconBrain, IconLoader2, IconPlayerPlay, IconPlayerStop, IconVolume } from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import VoicePicker, { type VoiceOption } from "./VoicePicker";

interface Setup {
  llm: string;
  temperature: number;
  voiceId: string;
  voiceName: string;
  voicePreviewUrl: string | null;
  ttsModel: string;
  speed: number;
  stability: number;
  similarity: number;
  naturalVoice?: boolean;
  language: string;
}

export interface ElevenLabsVoiceStudioHandle {
  save: () => Promise<boolean>;
  isDirty: boolean;
}

interface Props {
  agentId: string;
  /** the workspace's call greeting, played back in the chosen voice */
  greeting: string;
  /** notified when voice/brain settings are saved on the ElevenLabs agent */
  onSaved?: (voiceId: string) => void;
  /** hide the voice picker when a parent panel (CustomerSetupPanel) already manages voices above */
  hideVoicePicker?: boolean;
  /** override the preview voiceId when controlled from above */
  voiceIdOverride?: string;
  /** hide the inner Save button when a parent drawer provides a single unified Save button */
  hideSaveButton?: boolean;
  /** imperative handle for parent drawer Save button */
  studioRef?: Ref<ElevenLabsVoiceStudioHandle>;
}

const RECOMMENDED = new Set(["gemini-3.5-flash", "gpt-5.4-mini", "claude-haiku-5-5", "gpt-4o-mini"]);

function providerOf(id: string) {
  if (id.startsWith("gemini")) return "Google Gemini";
  if (id.startsWith("gpt")) return "OpenAI GPT";
  if (id.startsWith("claude")) return "Anthropic Claude";
  return "Other";
}

function Slider({ label, hint, value, min, max, step, disabled = false, onChange }: { label: string; hint: string; value: number; min: number; max: number; step: number; disabled?: boolean; onChange: (v: number) => void }) {
  const nudge = (dir: -1 | 1) => {
    if (disabled) return;
    const next = Math.min(max, Math.max(min, Math.round((value + dir * step) * 100) / 100));
    onChange(next);
  };
  return (
    <div className={`flex flex-col gap-1 transition-opacity ${disabled ? "opacity-45 pointer-events-none" : ""}`}>
      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-text2">
        <span>{label}</span>
        <span className="inline-flex items-center gap-1 font-mono text-text3">
          <button
            type="button"
            onClick={() => nudge(-1)}
            disabled={disabled || value <= min}
            aria-label={`Decrease ${label}`}
            className="flex h-5 w-5 items-center justify-center rounded border border-bg4 bg-bg3 text-[12px] leading-none text-text2 disabled:opacity-40 cursor-pointer"
          >−</button>
          <span className="min-w-[36px] text-center">{value.toFixed(2)}</span>
          <button
            type="button"
            onClick={() => nudge(1)}
            disabled={disabled || value >= max}
            aria-label={`Increase ${label}`}
            className="flex h-5 w-5 items-center justify-center rounded border border-bg4 bg-bg3 text-[12px] leading-none text-text2 disabled:opacity-40 cursor-pointer"
          >+</button>
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="text-[11px] text-text3">{hint}</span>
    </div>
  );
}

/** Settings → Voice Calls: pick the agent's brain (LLM) and voice, hear samples, tune and save. */
export default function ElevenLabsVoiceStudio({ agentId, greeting, onSaved, hideVoicePicker = false, voiceIdOverride, hideSaveButton = false, studioRef }: Props) {
  const showToast = useAppStore((s) => s.showToast);
  const askConfirm = useAppStore((s) => s.askConfirm);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [draft, setDraft] = useState<Setup | null>(null);
  const [voice, setVoice] = useState<VoiceOption | null>(null);
  const [llms, setLlms] = useState<string[]>([]);
  const [ttsModels, setTtsModels] = useState<{ id: string; label: string }[]>([]);
  const [accountVoices, setAccountVoices] = useState<VoiceOption[]>([]);
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [needsSync, setNeedsSync] = useState(false);
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await crmFetch(`/api/voice/elevenlabs/setup?agentId=${agentId}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Couldn't load the agent");
        if (cancelled) return;
        setSetup(data.setup);
        setDraft(data.setup);
        setNeedsSync(Boolean(data.needsSync));
        setLlms(data.llms);
        setTtsModels(data.ttsModels);
        setAccountVoices(data.voices);
        setSharedWith(data.sharedWith);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load the agent");
      }
    })();
    return () => { cancelled = true; player.current?.pause(); };
  }, [agentId]);

  const dirty = !!voice || draft?.llm !== setup?.llm || draft?.ttsModel !== setup?.ttsModel || draft?.speed !== setup?.speed
    || draft?.stability !== setup?.stability || draft?.similarity !== setup?.similarity || draft?.temperature !== setup?.temperature
    || Boolean(draft?.naturalVoice) !== Boolean(setup?.naturalVoice);

  async function save(): Promise<boolean> {
    if (!setup || !draft) return true;
    if (sharedWith.length && !(await askConfirm({
      title: "Save - this agent is shared?",
      message: `This ElevenLabs agent is also used by: ${sharedWith.join(", ")}.\nThe new voice and brain apply to their calls too.`,
      confirmLabel: "Save anyway",
    }))) return false;
    setSaving(true);
    try {
      const res = await crmFetch("/api/voice/elevenlabs/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId, llm: draft.llm, temperature: draft.temperature, ttsModel: draft.ttsModel,
          speed: draft.speed, stability: draft.stability, similarity: draft.similarity,
          naturalVoice: Boolean(draft.naturalVoice),
          ...(voice
            ? { voiceId: voice.voiceId, voiceName: voice.name, publicOwnerId: voice.source === "library" ? voice.publicOwnerId : undefined }
            : voiceIdOverride && voiceIdOverride !== setup.voiceId
              ? { voiceId: voiceIdOverride }
              : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't save");
      setSetup(data.setup);
      setDraft(data.setup);
      setNeedsSync(false);
      setVoice(null);
      if (data.setup?.voiceId) onSaved?.(data.setup.voiceId);
      if (!hideSaveButton) {
        showToast("Saved in DB and synced to the ElevenLabs agent - the next call uses it.", "success");
      }
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't save", "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  useImperativeHandle(studioRef, () => ({
    save,
    isDirty: Boolean(dirty || needsSync),
  }));

  if (error) return <p className="text-[12px] text-red-500">{error}</p>;
  if (!setup || !draft) return <p className="text-[12px] text-text3">Loading the agent&apos;s voice & brain…</p>;

  const voiceId = voice?.voiceId ?? (voiceIdOverride || draft.voiceId);
  const voiceName = voice?.name ?? draft.voiceName;
  const sampleText = (greeting || "नमस्ते जी! मैं प्रिया बात कर रही हूँ। क्या आपके पास दो मिनट हैं?")
    .replace(/\{\{\s*company(Name)?\s*\}\}/gi, "Sea View Hotel")
    .replace(/\{\{\s*leadName\s*\}\}/gi, "Ravi ji")
    .replace(/\{\{[^}]+\}\}/g, "");

  async function hearGreeting() {
    if (speaking) {
      player.current?.pause();
      setSpeaking(false);
      return;
    }
    // A library voice can only be spoken after it's added to the account - play its sample instead.
    if (voice?.source === "library") {
      if (!voice.previewUrl) return;
      player.current = new Audio(voice.previewUrl);
      player.current.onended = () => setSpeaking(false);
      setSpeaking(true);
      player.current.play().catch(() => setSpeaking(false));
      showToast("Playing this voice's sample - save it to hear your own greeting in it.");
      return;
    }
    setSpeaking(true);
    try {
      const res = await crmFetch("/api/voice/elevenlabs/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId, voiceId, text: sampleText, ttsModel: draft!.ttsModel,
          speed: draft!.speed, stability: draft!.stability, similarity: draft!.similarity,
          naturalVoice: Boolean(draft!.naturalVoice),
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't play the sample");
      const url = URL.createObjectURL(await res.blob());
      player.current = new Audio(url);
      player.current.onended = () => { URL.revokeObjectURL(url); setSpeaking(false); };
      await player.current.play();
    } catch (err) {
      setSpeaking(false);
      showToast(err instanceof Error ? err.message : "Couldn't play the sample", "error");
    }
  }

  async function handleSelectVoice(v: VoiceOption) {
    setVoice(v);
    setSaving(true);
    try {
      const res = await crmFetch("/api/voice/elevenlabs/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          llm: draft!.llm,
          temperature: draft!.temperature,
          ttsModel: draft!.ttsModel,
          speed: draft!.speed,
          stability: draft!.stability,
          similarity: draft!.similarity,
          naturalVoice: Boolean(draft!.naturalVoice),
          voiceId: v.voiceId,
          voiceName: v.name,
          publicOwnerId: v.source === "library" ? v.publicOwnerId : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn't save voice");
      setSetup(data.setup);
      setDraft(data.setup);
      setNeedsSync(false);
      setVoice(null);
      if (data.setup?.voiceId) onSaved?.(data.setup.voiceId);
      showToast(`Voice changed to "${v.name}" for this workspace - the next call uses it.`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't apply voice", "error");
    } finally {
      setSaving(false);
    }
  }

  const grouped = llms.reduce<Record<string, string[]>>((acc, id) => {
    const key = RECOMMENDED.has(id) ? "Recommended for Hindi/Hinglish calls" : providerOf(id);
    (acc[key] ||= []).push(id);
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-bg4 p-4">
      <div>
        <p className="text-[13.5px] font-bold text-text">Agent voice & brain</p>
        <p className="text-[11.5px] leading-relaxed text-text3">
          The voice is this workspace's own and goes with each call. Brain and speech settings are on the ElevenLabs agent{sharedWith.length ? `, shared with: ${sharedWith.join(", ")}` : ""}.
        </p>
        {needsSync && (
          <p className="mt-1 text-[11px] font-semibold" style={{ color: "#f59e0b" }}>
            This ElevenLabs agent has different live settings — click Save voice & brain to apply these defaults.
          </p>
        )}
      </div>

      <label className="flex flex-col gap-1">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-text2"><IconBrain size={14} /> Brain (the AI that decides what to say)</span>
        <select className="form-input" value={draft.llm} onChange={(e) => setDraft({ ...draft, llm: e.target.value })}>
          {!llms.includes(draft.llm) && draft.llm && <option value={draft.llm}>{draft.llm} (current)</option>}
          {Object.entries(grouped).map(([group, ids]) => (
            <optgroup key={group} label={group}>
              {ids.map((id) => <option key={id} value={id}>{id}{id === setup.llm ? " (current)" : ""}</option>)}
            </optgroup>
          ))}
        </select>
        <span className="text-[11px] text-text3">Faster models reply quicker on the phone. Gemini Flash and GPT mini models handle Hindi/Hinglish well.</span>
      </label>

      <Slider label="Creativity" hint="0 = sticks closely to the script, 0.5 = more natural variety" value={draft.temperature} min={0} max={1} step={0.05} onChange={(v) => setDraft({ ...draft, temperature: v })} />

      {!hideVoicePicker && (
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-text2">
            <IconVolume size={14} /> Voice - now: <span className="text-text font-bold">{voiceName}</span>
            {saving && <span className="text-emerald-500 animate-pulse text-[11px]">(applying...)</span>}
          </span>
          <VoicePicker agentId={agentId} accountVoices={accountVoices} selectedId={voiceId} onSelect={handleSelectVoice} />
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-[12px] font-semibold text-text2">Voice model</span>
        <select className="form-input" value={draft.ttsModel} onChange={(e) => setDraft({ ...draft, ttsModel: e.target.value })}>
          {!ttsModels.some((m) => m.id === draft.ttsModel) && <option value={draft.ttsModel}>{draft.ttsModel}</option>}
          {ttsModels.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>

      <div className="flex flex-col gap-2 rounded-lg border border-bg4 bg-bg2/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12px] font-semibold text-text">Use original voice (same audio as preview)</p>
            <p className="text-[11px] text-text3">
              {draft.naturalVoice
                ? "On — Speed, pitch/stability, and clarity overrides are disabled so the natural ElevenLabs voice plays on previews and calls."
                : "Off — Custom speed, pitch/stability, and clarity sliders below are active."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, naturalVoice: !draft.naturalVoice })}
            aria-pressed={Boolean(draft.naturalVoice)}
            className={`rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
              draft.naturalVoice
                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400"
                : "border-bg4 bg-bg3 text-text2 hover:text-text"
            }`}
          >
            {draft.naturalVoice ? "Original Voice: ON" : "Use Original Voice"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
          <Slider label="Speed" hint="0.7 slow - 1.2 fast" value={draft.speed} min={0.7} max={1.2} step={0.01} disabled={Boolean(draft.naturalVoice)} onChange={(v) => setDraft({ ...draft, speed: v })} />
          <Slider label="Stability (Tone/Pitch)" hint="Low = expressive pitch, high = steady" value={draft.stability} min={0} max={1} step={0.01} disabled={Boolean(draft.naturalVoice)} onChange={(v) => setDraft({ ...draft, stability: v })} />
          <Slider label="Clarity" hint="How closely it matches the voice" value={draft.similarity} min={0} max={1} step={0.01} disabled={Boolean(draft.naturalVoice)} onChange={(v) => setDraft({ ...draft, similarity: v })} />
        </div>
      </div>

      <div className="rounded-lg bg-bg3 px-3 py-2 text-[12px] text-text2">
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-text3">Sample line</p>
        {sampleText}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={hearGreeting} className="flex items-center gap-1.5 rounded-lg border border-bg4 px-3 py-2 text-[12.5px] font-semibold text-text2 cursor-pointer">
          {speaking ? <IconPlayerStop size={14} /> : <IconPlayerPlay size={14} />} {speaking ? "Stop" : "Hear the greeting"}
        </button>
        {!hideSaveButton && (
          <button type="button" onClick={save} disabled={(!dirty && !needsSync) || saving} className="flex items-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))" }}>
            {saving && <IconLoader2 size={14} className="animate-spin" />} Save voice & brain
          </button>
        )}
      </div>
    </div>
  );
}
