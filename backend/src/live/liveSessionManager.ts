import { Modality, type LiveServerMessage, type Session } from "@google/genai";
import type { WebSocket } from "ws";
import { config, createGenAiClient, hasAiCredentials } from "../config.js";
import { OPSVOICE_SYSTEM_PROMPT } from "./prompt.js";
import { executeLiveTool, liveToolDeclarations } from "./tools.js";
import { recordAuditEvent } from "../services/auditService.js";
import type { AuthSessionContext } from "../services/authService.js";
import {
  appendConversationMessage,
  createConversationSession,
  endConversationSession,
} from "../services/conversationService.js";
import { ensureMissingEmbeddings } from "../services/knowledgeService.js";

type ClientIncomingMessage =
  | { type: "audio"; data: string }
  | { type: "audio_end" }
  | { type: "text"; text: string }
  | { type: "ping" };

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export async function attachLiveWebSocketSession(
  clientWs: WebSocket,
  sessionId: string,
  auth: AuthSessionContext
): Promise<void> {
  if (!hasAiCredentials()) {
    sendJson(clientWs, {
      type: "error",
      code: "MISSING_API_KEY",
      message:
        "GEMINI_API_KEY is not set in .env (or USE_VERTEXAI=true is missing project config). Add your key in .env and restart the backend.",
    });
    clientWs.close();
    return;
  }

  await createConversationSession({
    id: sessionId,
    authSessionToken: auth.token,
    userId: auth.user.id,
    title: `${auth.user.displayName} · Returns QC Live Session`,
  });

  // Ensure any seeded knowledge rows without embeddings get embedded cleanly
  ensureMissingEmbeddings().catch((err) =>
    console.warn("[LiveSession] Background embedding backfill warning:", err)
  );

  const ai = createGenAiClient();
  let liveSession: Session | null = null;
  let isSetupComplete = false;
  let pendingToolCalls = 0;
  const bufferedAudioChunks: string[] = [];
  let lastUserSpeechTs: number | null = null;
  let awaitingFirstResponse = false;
  let activeTurnRole: "user" | "agent" | null = null;
  let activeTurnBuffer = "";

  const flushTurnTranscript = () => {
    if (activeTurnRole && activeTurnBuffer.trim()) {
      const roleToSave = activeTurnRole;
      const contentToSave = activeTurnBuffer.trim();
      activeTurnBuffer = "";
      activeTurnRole = null;
      appendConversationMessage({
        conversationId: sessionId,
        role: roleToSave,
        content: contentToSave,
      }).catch(() => {});
    }
  };

  const bufferTurnText = (role: "user" | "agent", text: string) => {
    if (activeTurnRole && activeTurnRole !== role) {
      flushTurnTranscript();
    }
    activeTurnRole = role;
    activeTurnBuffer += text;
  };

  const flushBufferedAudio = () => {
    if (!liveSession || !isSetupComplete || pendingToolCalls > 0) return;
    while (bufferedAudioChunks.length > 0) {
      const chunk = bufferedAudioChunks.shift();
      if (chunk) {
        liveSession.sendRealtimeInput({
          audio: { data: chunk, mimeType: "audio/pcm;rate=16000" },
        });
      }
    }
  };

  try {
    liveSession = await ai.live.connect({
      model: config.liveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: {
          parts: [{ text: OPSVOICE_SYSTEM_PROMPT }],
        },
        tools: [{ functionDeclarations: liveToolDeclarations }],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Aoede" },
          },
        },
      },
      callbacks: {
        onopen: () => {},
        onmessage: async (message: LiveServerMessage) => {
          if (message.setupComplete && !isSetupComplete) {
            isSetupComplete = true;
            sendJson(clientWs, {
              type: "session_ready",
              sessionId,
              model: config.liveModel,
              provider: config.useVertexAi ? "Vertex AI" : "Google AI Studio",
            });
            flushBufferedAudio();
          }
          // Handle interruption (barge-in) immediately
          if (message.serverContent?.interrupted) {
            flushTurnTranscript();
            awaitingFirstResponse = false;
            sendJson(clientWs, { type: "interrupted" });
          }

          // Input speech transcription
          const inputText = message.serverContent?.inputTranscription?.text;
          if (inputText) {
            lastUserSpeechTs = Date.now();
            awaitingFirstResponse = true;
            bufferTurnText("user", inputText);
            sendJson(clientWs, {
              type: "transcript",
              role: "user",
              text: inputText,
            });
          }

          // Output speech transcription
          const outputText = message.serverContent?.outputTranscription?.text;
          if (outputText) {
            if (awaitingFirstResponse && lastUserSpeechTs) {
              const latencyMs = Date.now() - lastUserSpeechTs;
              awaitingFirstResponse = false;
              sendJson(clientWs, { type: "latency", latencyMs });
              recordAuditEvent({
                sessionId,
                eventType: "VOICE_TURN",
                summary: "Voice response turn completed",
                latencyMs,
              }).catch(() => {});
            }
            bufferTurnText("agent", outputText);
            sendJson(clientWs, {
              type: "transcript",
              role: "agent",
              text: outputText,
            });
          }

          // Model audio / text turn chunks
          const parts = message.serverContent?.modelTurn?.parts;
          if (parts && parts.length > 0) {
            for (const part of parts) {
              if (
                part.inlineData?.data &&
                part.inlineData.mimeType?.startsWith("audio/")
              ) {
                if (awaitingFirstResponse && lastUserSpeechTs) {
                  const latencyMs = Date.now() - lastUserSpeechTs;
                  awaitingFirstResponse = false;
                  sendJson(clientWs, { type: "latency", latencyMs });
                  recordAuditEvent({
                    sessionId,
                    eventType: "VOICE_TURN",
                    summary: "First audio byte delivered",
                    latencyMs,
                  }).catch(() => {});
                }
                sendJson(clientWs, {
                  type: "audio",
                  mimeType: part.inlineData.mimeType,
                  data: part.inlineData.data,
                });
              }
            }
          }

          if (message.serverContent?.turnComplete) {
            flushTurnTranscript();
            awaitingFirstResponse = false;
            sendJson(clientWs, { type: "turn_complete" });
          }

          // Handle function calls safely (pause realtime audio input until sendToolResponse completes)
          if (message.toolCall?.functionCalls?.length) {
            flushTurnTranscript();
            const batchSize = message.toolCall.functionCalls.length;
            pendingToolCalls += batchSize;
            const functionResponses = [];

            try {
              for (const call of message.toolCall.functionCalls) {
                const toolName = call.name || "unknown";
                const toolArgs = (call.args || {}) as Record<string, unknown>;
                sendJson(clientWs, {
                  type: "tool_call",
                  id: call.id,
                  name: toolName,
                  args: toolArgs,
                  status: "running",
                });

                try {
                  const outcome = await executeLiveTool(sessionId, toolName, toolArgs);
                  appendConversationMessage({
                    conversationId: sessionId,
                    role: "tool",
                    content:
                      outcome.actionSummary ||
                      `${toolName}(${JSON.stringify(toolArgs)})`,
                  }).catch(() => {});
                  sendJson(clientWs, {
                    type: "tool_result",
                    id: call.id,
                    name: toolName,
                    result: outcome.result,
                    citations: outcome.citations || [],
                    mutatedSystems: outcome.mutatedSystems,
                    actionSummary: outcome.actionSummary,
                  });
                  if (outcome.mutatedSystems) {
                    sendJson(clientWs, { type: "systems_updated" });
                  }
                  functionResponses.push({
                    id: call.id,
                    name: toolName,
                    response: outcome.result,
                  });
                } catch (err) {
                  const errMsg =
                    err instanceof Error ? err.message : "Tool execution failed";
                  sendJson(clientWs, {
                    type: "tool_result",
                    id: call.id,
                    name: toolName,
                    error: errMsg,
                    mutatedSystems: false,
                  });
                  functionResponses.push({
                    id: call.id,
                    name: toolName,
                    response: { error: errMsg },
                  });
                }
              }

              if (liveSession && functionResponses.length > 0) {
                liveSession.sendToolResponse({ functionResponses });
              }
            } finally {
              pendingToolCalls = Math.max(0, pendingToolCalls - batchSize);
              flushBufferedAudio();
            }
          }
        },
        onerror: (err) => {
          console.error("[Gemini Live Error]", err);
          sendJson(clientWs, {
            type: "error",
            code: "LIVE_API_ERROR",
            message: err.message || "Gemini Live WebSocket error",
          });
        },
        onclose: (event) => {
          if (event.code && event.code !== 1000 && event.code !== 1005) {
            sendJson(clientWs, {
              type: "error",
              code: `LIVE_CLOSED_${event.code}`,
              message:
                event.reason ||
                `Gemini Live session closed unexpectedly (code ${event.code}).`,
            });
          }
          sendJson(clientWs, {
            type: "session_closed",
            code: event.code,
            reason: event.reason,
          });
        },
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to connect to Gemini Live";
    sendJson(clientWs, {
      type: "error",
      code: "CONNECT_FAILED",
      message: msg,
    });
    clientWs.close();
    return;
  }

  clientWs.on("message", (raw) => {
    if (!liveSession) return;
    try {
      const msg = JSON.parse(raw.toString()) as ClientIncomingMessage;
      if (msg.type === "audio") {
        if (!awaitingFirstResponse && !lastUserSpeechTs) {
          lastUserSpeechTs = Date.now();
        }
        if (!isSetupComplete || pendingToolCalls > 0) {
          // Buffer until setupComplete and avoid Live API 1008 while tool call is pending
          if (bufferedAudioChunks.length < 40) {
            bufferedAudioChunks.push(msg.data);
          }
          return;
        }
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
        });
      } else if (msg.type === "audio_end") {
        if (!isSetupComplete) return;
        lastUserSpeechTs = Date.now();
        awaitingFirstResponse = true;
        liveSession.sendRealtimeInput({ audioStreamEnd: true });
      } else if (msg.type === "text" && msg.text.trim()) {
        if (!isSetupComplete) return;
        lastUserSpeechTs = Date.now();
        awaitingFirstResponse = true;
        bufferTurnText("user", msg.text.trim());
        flushTurnTranscript();
        sendJson(clientWs, {
          type: "transcript",
          role: "user",
          text: msg.text.trim(),
        });
        liveSession.sendRealtimeInput({
          text: msg.text.trim(),
        });
      } else if (msg.type === "ping") {
        sendJson(clientWs, { type: "pong" });
      }
    } catch (err) {
      console.warn("[ClientWS Message Error]", err);
    }
  });

  clientWs.on("close", () => {
    flushTurnTranscript();
    endConversationSession(sessionId).catch(() => {});
    try {
      liveSession?.close();
    } catch {
      // ignore close errors
    }
  });
}
