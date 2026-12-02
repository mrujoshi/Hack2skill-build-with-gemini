import { useId, useState, type FormEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { TranscriptMessage } from "../types/ops";

interface VoiceCopilotPanelProps {
  connected: boolean;
  connecting: boolean;
  muted: boolean;
  micLevel: number;
  noiseLevel: number;
  transcript: TranscriptMessage[];
  errorMessage: string | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onNoiseLevelChange: (val: number) => void;
  onSendText: (text: string) => void;
}

const DEMO_PROMPTS = [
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

export function VoiceCopilotPanel({
  connected,
  connecting,
  muted,
  micLevel,
  noiseLevel,
  transcript,
  errorMessage,
  onConnect,
  onDisconnect,
  onToggleMute,
  onInterrupt,
  onNoiseLevelChange,
  onSendText,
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

  return (
    <section
      aria-labelledby="voice-copilot-heading"
      className="surface-card flex h-full flex-col rounded-2xl p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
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
              Warehouse Ambient Noise Test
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

      {/* Collapsible Live Dialogue Transcript */}
      <div className="mt-3 flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="m-0 flex-1">
            <button
              type="button"
              aria-expanded={transcriptOpen}
              aria-controls={transcriptRegionId}
              onClick={() => setTranscriptOpen((prev) => !prev)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-bold uppercase tracking-wider text-slate-500 transition hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {transcriptOpen ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Live Tri-Lingual Transcript</span>
            </button>
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {transcript.length} messages
          </span>
        </div>

        <div
          id={transcriptRegionId}
          hidden={!transcriptOpen}
          aria-live="polite"
          className="scroller surface-elevated min-h-[240px] flex-1 space-y-2.5 overflow-y-auto rounded-xl p-3"
        >
          {transcript.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Click <strong>Start Live Voice</strong> and ask about Order <code>#88412</code>,{" "}
              <code>#88419</code>, or <code>#88425</code> in Hindi, Marathi, English, or mixed!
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
      </div>

      {/* Quick Demo Prompts & Text Fallback */}
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {DEMO_PROMPTS.map((p) => (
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
    </section>
  );
}
