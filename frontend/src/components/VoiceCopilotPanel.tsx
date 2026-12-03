import { useId, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  Maximize2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  OpsMode,
  PendingConfirmationAction,
  TranscriptMessage,
} from "../types/ops";

interface VoiceCopilotPanelProps {
  mode: OpsMode;
  connected: boolean;
  connecting: boolean;
  muted: boolean;
  micLevel: number;
  noiseLevel: number;
  transcript: TranscriptMessage[];
  pendingConfirmations: PendingConfirmationAction[];
  errorMessage: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onNoiseLevelChange: (val: number) => void;
  onSendText: (text: string) => void;
  onConfirmPendingActions: () => void;
  onRejectPendingActions: () => void;
}

const RETURNS_QC_PROMPTS = [
  {
    label: "Hinglish + Marathi (Order #88412)",
    text: "Arre bhai, haa order 88412 cha Sony earbuds box seal tutlela aahe, pan product theek lag raha hai—refund approve karoon ka hold?",
  },
  {
    label: "Mid-Turn Interruption Follow-up",
    text: "Ruko, box aani inner earbud serial number match nahi hot aahe! Serial mismatch hai—kya karoon?",
  },
  {
    label: "Marathi Cold-Chain (#88419)",
    text: "Order 88419 cha Amul dairy pack leak hot aahe aani vaas yetoy—refund deu ka aani batch quarantine karaycha ka?",
  },
  {
    label: "Bonus Shift Note Capture",
    text: "Ek shift note save kar: Rack A2 pe PixelMart ke Sony boxes ka tape glue weak aa raha hai, har return ka inner serial check karna zaroori hai.",
  },
];

const LAST_MILE_PROMPTS = [
  {
    label: "Marathi Open-Box Refusal (DLV-4091)",
    text: "Bhai, customer ne DLV-4091 Soundbar cha open-box delivery nakaarla aahe, OTP deu ka parcel hold karoon?",
  },
  {
    label: "Hinglish COD-to-UPI Dispute (DLV-4098)",
    text: "Sir, DLV-4098 ka customer cash nahi de raha, bolta hai mere personal GPay pe bhejega—kya karoon?",
  },
  {
    label: "Marathi Transit Damage (DLV-4105)",
    text: "DLV-4105 Borosil dinner set box tutlela aahe, customer replacement maagtoy—pickup book karoon ka?",
  },
  {
    label: "Bonus Rider Route Note",
    text: "Ek shift note save kar: Baner zone madhe customers fake UPI screenshots dakhavtat, official link shivay parcel deu naka.",
  },
];

const SELLER_CATALOG_PROMPTS = [
  {
    label: "Marathi HSN Fix (CAT-701)",
    text: "Tai, Kolhapur chya seller cha CAT-701 leather chappal listing block jhala aahe HSN mismatch mule—HSN 6403 update karun fast-track karoon ka?",
  },
  {
    label: "Hinglish Hazmat & BIS (CAT-702)",
    text: "Bhai, Nashik seller ka CAT-702 10000mAh powerbank block hai—BIS number abhi nahi hai, fast-track kar sakte hain kya?",
  },
  {
    label: "Marathi FSSAI Compliance (CAT-703)",
    text: "CAT-703 Mulshi honey pack madhe FSSAI number missing aahe—seller la kay sangaycha aani status kay thevaycha?",
  },
  {
    label: "Bonus Field Onboarding Note",
    text: "Ek shift note save kar: Yeola weavers che silk listings madhe HSN 5007 valid aahe, fakt white background photo upload karava lagto.",
  },
];

export function VoiceCopilotPanel({
  mode,
  connected,
  connecting,
  muted,
  micLevel,
  noiseLevel,
  transcript,
  pendingConfirmations,
  errorMessage,
  onConnect,
  onDisconnect,
  onToggleMute,
  onInterrupt,
  onNoiseLevelChange,
  onSendText,
  onConfirmPendingActions,
  onRejectPendingActions,
}: VoiceCopilotPanelProps) {
  const [textInput, setTextInput] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const noiseId = useId();
  const promptInputId = useId();
  const transcriptRegionId = useId();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || !connected) return;
    onSendText(textInput.trim());
    setTextInput("");
  };

  const levelPct = Math.min(100, Math.round(micLevel * 450));
  const activePrompts =
    mode === "last_mile"
      ? LAST_MILE_PROMPTS
      : mode === "seller_catalog"
        ? SELLER_CATALOG_PROMPTS
        : RETURNS_QC_PROMPTS;

  return (
    <section
      aria-labelledby="voice-copilot-heading"
      className={`surface-card flex flex-col rounded-xl p-3 shadow-sm ${
        transcriptOpen ? "h-full" : "self-start"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div>
          <h2 id="voice-copilot-heading" className="text-base font-bold">
            Live Voice Copilot
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Speak naturally in Hindi, Marathi, English, or mixed code-switching. Interrupt anytime.
          </p>
        </div>
        <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          16kHz PCM ↔ 24kHz
        </span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {/* Voice Controls & Live Mic Orb */}
      <div className="surface-elevated mt-3 rounded-xl p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-transform ${
                connected && !muted
                  ? "bg-sky-600 text-white shadow-md shadow-sky-600/30"
                  : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
              }`}
              style={{
                transform:
                  connected && !muted
                    ? `scale(${1 + Math.min(0.22, micLevel * 1.4)})`
                    : "scale(1)",
              }}
              aria-hidden="true"
            >
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                {connecting
                  ? "Connecting to Gemini Live…"
                  : connected
                    ? muted
                      ? "Microphone Muted"
                      : "Listening Hands-Free"
                    : "Session Disconnected"}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-300 dark:bg-slate-700">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-75"
                    style={{ width: `${connected && !muted ? levelPct : 0}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  {connected && !muted ? `${levelPct}%` : "0%"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!connected ? (
              <button
                type="button"
                onClick={onConnect}
                disabled={connecting}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                {connecting ? "Starting…" : "Start Live Voice"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={muted}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    muted
                      ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                      : "bg-slate-200 text-slate-800 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100"
                  }`}
                >
                  {muted ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button
                  type="button"
                  onClick={onInterrupt}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Interrupt Audio
                </button>
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
                >
                  <PhoneOff className="h-4 w-4" aria-hidden="true" />
                  End
                </button>
              </>
            )}
          </div>
        </div>

        {/* Warehouse Background Noise Simulator */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-300/60 pt-2.5 dark:border-slate-700/70">
          <div className="flex items-center gap-2 text-xs">
            {noiseLevel > 0 ? (
              <Volume2 className="h-4 w-4 text-amber-500" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
            <label htmlFor={noiseId} className="font-medium">
              {mode === "last_mile"
                ? "Street / Traffic Ambient Noise Test"
                : mode === "seller_catalog"
                  ? "Market / Godown Ambient Noise Test"
                  : "Warehouse Ambient Noise Test"}
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id={noiseId}
              type="range"
              min={0}
              max={0.45}
              step={0.05}
              value={noiseLevel}
              onChange={(e) => onNoiseLevelChange(Number(e.target.value))}
              className="w-28"
            />
            <span className="w-12 text-right font-mono text-[11px] font-semibold">
              {noiseLevel === 0 ? "Quiet" : `${Math.round((noiseLevel / 0.45) * 100)}%`}
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Live Dialogue Transcript, Suggestions & Text Input */}
      {pendingConfirmations.length > 0 && (
        <div
          role="alert"
          className="mt-2.5 rounded-xl border border-amber-500/50 bg-amber-500/10 p-2.5 text-xs dark:border-amber-400/40 dark:bg-amber-950/35"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Read-Back Safety Gate · Awaiting Approval</span>
            </div>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
              {pendingConfirmations.length} held
            </span>
          </div>
          <ul className="mt-1.5 space-y-1 text-[11px] text-slate-800 dark:text-slate-200">
            {pendingConfirmations.map((act) => (
              <li
                key={act.id}
                className="rounded-md border border-amber-500/25 bg-white/70 px-2 py-1 dark:bg-slate-900/60"
              >
                {act.summary}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-amber-800/90 dark:text-amber-300/90">
              Say &ldquo;Yes / Haan / Confirm&rdquo; or &ldquo;No / Cancel&rdquo;, or click:
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRejectPendingActions}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-600/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-600/20 dark:text-rose-300"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmPendingActions}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={`mt-3 flex flex-col ${transcriptOpen ? "min-h-0 flex-1" : ""}`}>
        <h3 className="m-0">
          <button
            type="button"
            aria-expanded={transcriptOpen}
            aria-controls={transcriptRegionId}
            onClick={() => setTranscriptOpen((prev) => !prev)}
            className="flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Tri-Lingual Transcript
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                {transcript.length} messages
              </span>
              {transcriptOpen ? (
                <ChevronDown
                  className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
              ) : (
                <Maximize2
                  className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400"
                  aria-hidden="true"
                />
              )}
            </span>
          </button>
        </h3>

        <div
          id={transcriptRegionId}
          hidden={!transcriptOpen}
          className={transcriptOpen ? "mt-2 flex min-h-0 flex-1 flex-col" : "hidden"}
        >
          <div
            aria-live="polite"
            className="scroller surface-elevated min-h-[240px] flex-1 space-y-2.5 overflow-y-auto rounded-xl p-3"
          >
            {transcript.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Click <strong>Start Live Voice</strong> and ask about{" "}
                {mode === "last_mile" ? (
                  <>
                    Delivery <code>DLV-4091</code>, <code>DLV-4098</code>, or{" "}
                    <code>DLV-4105</code>
                  </>
                ) : mode === "seller_catalog" ? (
                  <>
                    Catalog <code>CAT-701</code>, <code>CAT-702</code>, or{" "}
                    <code>CAT-703</code>
                  </>
                ) : (
                  <>
                    Order <code>#88412</code>, <code>#88419</code>, or{" "}
                    <code>#88425</code>
                  </>
                )}{" "}
                in Hindi, Marathi, English, or mixed!
              </p>
            ) : (
              transcript.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    item.role === "user"
                      ? "ml-6 bg-sky-600/15 text-slate-900 dark:bg-sky-500/20 dark:text-slate-100"
                      : item.role === "agent"
                        ? "mr-6 border border-slate-300/70 bg-white/80 dark:border-slate-700 dark:bg-slate-800/80"
                        : "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide opacity-75">
                    <span>
                      {item.role === "user"
                        ? "Operator (You)"
                        : item.role === "agent"
                          ? "OpsVoice Agent"
                          : "System Event"}
                    </span>
                    <span>{item.timestamp}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{item.text}</p>
                </div>
              ))
            )}
          </div>

          {/* Quick Demo Prompts & Text Fallback */}
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {activePrompts.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={!connected}
                  onClick={() => onSendText(p.text)}
                  className="min-h-8 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium transition hover:border-sky-500 hover:text-sky-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:hover:text-sky-400"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor={promptInputId} className="visually-hidden">
                Send a text message to OpsVoice while live session is active
              </label>
              <input
                id={promptInputId}
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                disabled={!connected}
                placeholder={
                  connected
                    ? "Type quick fallback or say it out loud…"
                    : "Start Live Voice first to send voice or text…"
                }
                className="min-h-10 flex-1 rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs disabled:opacity-50 dark:border-slate-700"
              />
              <button
                type="submit"
                disabled={!connected || !textInput.trim()}
                aria-label="Send message"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl bg-sky-600 px-3 text-white transition hover:bg-sky-700 disabled:opacity-45"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
