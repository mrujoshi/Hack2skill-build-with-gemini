import { useCallback, useEffect, useRef, useState } from "react";
import { PcmAudioEngine } from "./audio/pcmAudioEngine";
import { AdminAuditView } from "./components/AdminAuditView";
import { AdminChatsView } from "./components/AdminChatsView";
import { AdminSidebar, type AdminView } from "./components/AdminSidebar";
import { EnterpriseSystemsPanel } from "./components/EnterpriseSystemsPanel";
import { GroundingPanel } from "./components/GroundingPanel";
import { HeaderTelemetry } from "./components/HeaderTelemetry";
import { LoginScreen } from "./components/LoginScreen";
import { VoiceCopilotPanel } from "./components/VoiceCopilotPanel";
import type {
  AuthUser,
  CitationItem,
  ConversationSummary,
  DashboardPayload,
  OpsMode,
  PendingConfirmationAction,
  ToolActivity,
  TranscriptMessage,
} from "./types/ops";

interface HealthResponse {
  ok: boolean;
  provider: string;
  model: string;
  aiConfigured: boolean;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [mode, setMode] = useState<OpsMode>("returns_qc");
  const [adminView, setAdminView] = useState<AdminView>("live");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [health, setHealth] = useState<HealthResponse>({
    ok: true,
    provider: "Google AI Studio",
    model: "gemini-3.1-flash-live-preview",
    aiConfigured: true,
  });
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [noiseLevel, setNoiseLevel] = useState(0);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [citations, setCitations] = useState<CitationItem[]>([]);
  const [toolActivities, setToolActivities] = useState<ToolActivity[]>([]);
  const [pendingConfirmations, setPendingConfirmations] = useState<
    PendingConfirmationAction[]
  >([]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<PcmAudioEngine | null>(null);
  const currentTurnRoleRef = useRef<"user" | "agent" | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { credentials: "include" });
      if (res.status === 401) {
        setUser(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as DashboardPayload;
        setDashboard(data);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as {
          conversations: ConversationSummary[];
        };
        setConversations(data.conversations || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/health");
      if (res.ok) {
        const data = (await res.json()) as HealthResponse;
        setHealth(data);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    fetch("/api/auth/me", { credentials: "include" })
      .then(async (res) => {
        if (res.ok) {
          const data = (await res.json()) as { user: AuthUser | null };
          setUser(data.user);
        } else {
          setUser(null);
        }
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));

    return () => {
      wsRef.current?.close();
      audioRef.current?.dispose().catch(() => {});
    };
  }, [fetchHealth]);

  useEffect(() => {
    if (!user) return;
    fetchDashboard();
    fetchConversations();
  }, [user, fetchDashboard, fetchConversations]);

  const appendTranscriptChunk = useCallback(
    (role: "user" | "agent" | "system", text: string) => {
      if (!text) return;
      setTranscript((prev) => {
        if (
          role !== "system" &&
          currentTurnRoleRef.current === role &&
          prev.length > 0 &&
          prev[prev.length - 1].role === role
        ) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            text: `${updated[updated.length - 1].text}${text}`,
            timestamp: nowTimeLabel(),
          };
          return updated;
        }
        currentTurnRoleRef.current = role === "system" ? null : role;
        return [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            role,
            text,
            timestamp: nowTimeLabel(),
          },
        ];
      });
    },
    []
  );

  const handleDisconnect = useCallback(async () => {
    wsRef.current?.close();
    wsRef.current = null;
    await audioRef.current?.stopCapture();
    audioRef.current?.interruptPlayback();
    setConnected(false);
    setConnecting(false);
    setMicLevel(0);
    setPendingConfirmations([]);
    currentTurnRoleRef.current = null;
    fetchConversations();
  }, [fetchConversations]);

  const handleConnect = useCallback(async () => {
    if (connected || connecting || !user) return;
    setErrorMessage(null);
    setConnecting(true);

    try {
      const engine = audioRef.current ?? new PcmAudioEngine();
      audioRef.current = engine;

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      ws.onopen = async () => {
        try {
          await engine.startCapture({
            noiseLevel,
            onLevel: (rms) => setMicLevel(rms),
            onPcmChunk: (base64Pcm16) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "audio", data: base64Pcm16 }));
              }
            },
          });
        } catch (micErr) {
          setErrorMessage(
            micErr instanceof Error
              ? `Microphone error: ${micErr.message}`
              : "Could not access microphone"
          );
          await handleDisconnect();
        }
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data) as {
          type: string;
          message?: string;
          role?: "user" | "agent";
          text?: string;
          data?: string;
          mimeType?: string;
          latencyMs?: number;
          id?: string;
          name?: string;
          args?: Record<string, unknown>;
          citations?: CitationItem[];
          actionSummary?: string;
          error?: string;
          actions?: PendingConfirmationAction[];
          remainingActions?: PendingConfirmationAction[];
          approved?: boolean;
          reason?: string;
        };

        switch (msg.type) {
          case "session_ready":
            setConnected(true);
            setConnecting(false);
            appendTranscriptChunk(
              "system",
              `Connected (${user.displayName} · ${user.role}). Speak in English, Hindi, Marathi, or mixed!`
            );
            fetchConversations();
            break;

          case "audio":
            if (msg.data) {
              engine.enqueuePlaybackPcm(msg.data, msg.mimeType);
            }
            break;

          case "interrupted":
            engine.interruptPlayback();
            currentTurnRoleRef.current = null;
            appendTranscriptChunk("system", "Barge-in detected — agent audio flushed.");
            break;

          case "transcript":
            if (msg.role && msg.text) {
              appendTranscriptChunk(msg.role, msg.text);
            }
            break;

          case "turn_complete":
            currentTurnRoleRef.current = null;
            fetchConversations();
            break;

          case "latency":
            if (typeof msg.latencyMs === "number") {
              setLastLatencyMs(msg.latencyMs);
              fetchDashboard();
            }
            break;

          case "tool_call":
            setToolActivities((prev) => [
              {
                id: msg.id || `${Date.now()}`,
                name: msg.name || "tool",
                status: "running",
                args: msg.args,
                timestamp: nowTimeLabel(),
              },
              ...prev,
            ]);
            break;

          case "tool_result":
            setToolActivities((prev) =>
              prev.map((item) =>
                item.id === msg.id
                  ? {
                      ...item,
                      status: msg.error ? "error" : "done",
                      summary: msg.error || msg.actionSummary || "Completed",
                    }
                  : item
              )
            );
            if (msg.citations && msg.citations.length > 0) {
              setCitations((prev) => {
                const map = new Map<string, CitationItem>();
                for (const c of [...msg.citations!, ...prev]) {
                  map.set(c.docId, c);
                }
                return Array.from(map.values()).slice(0, 8);
              });
            }
            break;

          case "systems_updated":
            fetchDashboard();
            break;

          case "confirmation_required":
            setPendingConfirmations(msg.actions || []);
            break;

          case "confirmation_resolved":
            setPendingConfirmations(msg.remainingActions || []);
            if (msg.approved === false) {
              appendTranscriptChunk(
                "system",
                `Read-Back Gate blocked action: ${msg.reason || "Cancelled by operator"}.`
              );
            }
            fetchDashboard();
            break;

          case "error":
            setErrorMessage(msg.message || "Gemini Live error");
            setConnecting(false);
            break;

          case "session_closed": {
            const closedMsg = msg as { code?: number; reason?: string };
            if (closedMsg.code && closedMsg.code !== 1000 && closedMsg.code !== 1005) {
              setErrorMessage(
                closedMsg.reason ||
                  `Live session closed (code ${closedMsg.code}).`
              );
            }
            handleDisconnect();
            break;
          }
        }
      };

      ws.onerror = () => {
        setErrorMessage("WebSocket connection failed. Ensure backend server is running.");
        handleDisconnect();
      };

      ws.onclose = () => {
        setConnected(false);
        setConnecting(false);
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Connection failed");
      setConnecting(false);
    }
  }, [
    appendTranscriptChunk,
    connected,
    connecting,
    fetchConversations,
    fetchDashboard,
    handleDisconnect,
    noiseLevel,
    user,
  ]);

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    audioRef.current?.setMuted(nextMuted);
    if (nextMuted && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "audio_end" }));
    }
  };

  const handleInterrupt = () => {
    audioRef.current?.interruptPlayback();
    appendTranscriptChunk("system", "Manual playback interrupt triggered.");
  };

  const handleNoiseLevelChange = (val: number) => {
    setNoiseLevel(val);
    audioRef.current?.setNoiseLevel(val);
  };

  const handleSendText = (text: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    currentTurnRoleRef.current = null;
    wsRef.current.send(JSON.stringify({ type: "text", text }));
  };

  const handleConfirmPendingActions = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: "confirm_pending_actions" }));
  };

  const handleRejectPendingActions = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "reject_pending_actions",
        reason: "Operator clicked Cancel in Read-Back Safety Gate",
      })
    );
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await fetch("/api/demo/reset", {
        method: "POST",
        credentials: "include",
      });
      await fetchDashboard();
      await fetchConversations();
      setCitations([]);
      setToolActivities([]);
      appendTranscriptChunk("system", "Warehouse database reset to initial baseline.");
    } finally {
      setResetting(false);
    }
  };

  const handleLogout = async () => {
    await handleDisconnect();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch {
      // ignore
    }
    setUser(null);
    setAdminView("live");
    setDashboard(null);
    setConversations([]);
    setTranscript([]);
    setCitations([]);
    setToolActivities([]);
    setPendingConfirmations([]);
    setErrorMessage(null);
    setLastLatencyMs(null);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading session…
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        onLoginSuccess={(loggedInUser) => {
          setTranscript([]);
          setCitations([]);
          setToolActivities([]);
          setErrorMessage(null);
          setAdminView("live");
          setUser(loggedInUser);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col gap-2.5 p-2.5 lg:h-screen lg:overflow-hidden">
      <a
        href="#main-workspace"
        className="skip-link visually-hidden rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white"
      >
        Skip to main workspace
      </a>

      <HeaderTelemetry
        user={user}
        mode={mode}
        onModeChange={setMode}
        connected={connected}
        providerLabel={health.provider}
        modelLabel={health.model}
        lastLatencyMs={lastLatencyMs}
        telemetry={dashboard?.telemetry ?? null}
        aiConfigured={health.aiConfigured}
        onResetDemo={handleResetDemo}
        onLogout={handleLogout}
        resetting={resetting}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:flex-row">
        {user.role === "admin" && (
          <AdminSidebar
            activeView={adminView}
            onSelectView={setAdminView}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            chatsCount={conversations.length}
            auditCount={dashboard?.telemetry?.recentEvents?.length ?? 0}
          />
        )}

        <main
          id="main-workspace"
          tabIndex={-1}
          className="min-h-0 flex-1"
        >
          {user.role === "admin" && adminView === "chats" ? (
            <AdminChatsView conversations={conversations} />
          ) : user.role === "admin" && adminView === "audit" ? (
            <AdminAuditView telemetry={dashboard?.telemetry ?? null} />
          ) : (
            <div className="grid h-full min-h-0 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]">
              <div className="min-h-0 lg:col-span-4">
                <VoiceCopilotPanel
                  mode={mode}
                  connected={connected}
                  connecting={connecting}
                  muted={muted}
                  micLevel={micLevel}
                  noiseLevel={noiseLevel}
                  transcript={transcript}
                  pendingConfirmations={pendingConfirmations}
                  errorMessage={errorMessage}
                  onConnect={handleConnect}
                  onDisconnect={handleDisconnect}
                  onToggleMute={handleToggleMute}
                  onInterrupt={handleInterrupt}
                  onNoiseLevelChange={handleNoiseLevelChange}
                  onSendText={handleSendText}
                  onConfirmPendingActions={handleConfirmPendingActions}
                  onRejectPendingActions={handleRejectPendingActions}
                />
              </div>

              <div className="min-h-0 lg:col-span-3">
                <GroundingPanel citations={citations} toolActivities={toolActivities} />
              </div>

              <div className="min-h-0 lg:col-span-5">
                <EnterpriseSystemsPanel mode={mode} dashboard={dashboard} />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
