import { Modality, type LiveServerMessage, type Session } from "@google/genai";
import type { WebSocket } from "ws";
import { config, createGenAiClient, hasAiCredentials } from "../config.js";
import { OPSVOICE_SYSTEM_PROMPT } from "./prompt.js";
import {
  executeLiveTool,
  formatMutationReadBackSummary,
  isMutatingTool,
  liveToolDeclarations,
} from "./tools.js";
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
  | { type: "confirm_pending_actions"; actionIds?: string[] }
  | { type: "reject_pending_actions"; actionIds?: string[]; reason?: string }
  | { type: "ping" };

interface PendingMutation {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
  proposedAtUserTurn: number;
  proposedAt: number;
}

const EXPLICIT_COMMAND_REJECT_RE =
  /\b(cancel|abort|reject|disapprove|do not update|don't update|do not create|don't create|do not send|don't send|mat karo|nako|band kar|stop everything)\b/i;

const CONTEXTUAL_DISAPPROVAL_RE =
  /\b(no|nope|don't|dont|do not|cancel|stop|wait|hold on|abort|reject|decline|disapprove|nahi|nahin|nako|mat|ruko|thamba|galat|wrong)\b/i;

const APPROVAL_RE =
  /\b(yes|yeah|yep|yup|sure|ok|okay|confirm|confirmed|approve|approved|proceed|go ahead|do it|haan|han|ha|ho|kara|kar do|kardo|karo|theek|thik|chale|bhej|pathva|save|barobar|done|ahead)\b/i;

const AGENT_READBACK_PROMPT_RE =
  /(\?|confirm|shall i|should i|would you like|want me to|ready to|proceed|approval|read[- ]?back|karoon|karu|karaycha|bhejun|pathvu|deu ka)/i;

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
  let userTurnSeq = 0;
  let currentUserTurnBuffer = "";
  let lastCompletedAgentTurnBuffer = "";
  let currentAgentTurnBuffer = "";
  let pendingMutations: PendingMutation[] = [];

  const flushTurnTranscript = () => {
    if (activeTurnRole === "agent" && currentAgentTurnBuffer.trim()) {
      lastCompletedAgentTurnBuffer = currentAgentTurnBuffer.trim();
      currentAgentTurnBuffer = "";
    }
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
    if (role === "user" && activeTurnRole !== "user") {
      if (currentAgentTurnBuffer.trim()) {
        lastCompletedAgentTurnBuffer = currentAgentTurnBuffer.trim();
        currentAgentTurnBuffer = "";
      }
      userTurnSeq += 1;
      currentUserTurnBuffer = "";
    }
    activeTurnRole = role;
    activeTurnBuffer += text;
    if (role === "user") {
      currentUserTurnBuffer += text;
    } else {
      currentAgentTurnBuffer += text;
    }
  };

  const emitPendingMutations = () => {
    sendJson(clientWs, {
      type: "confirmation_required",
      actions: pendingMutations.map((p) => ({
        id: p.id,
        toolName: p.toolName,
        args: p.args,
        summary: p.summary,
        proposedAt: p.proposedAt,
      })),
    });
  };

  const evaluateReadBackGate = (
    toolName: string
  ): "approved" | "rejected" | "needs_confirmation" => {
    const hasProposalOrReadBack =
      pendingMutations.length > 0 ||
      AGENT_READBACK_PROMPT_RE.test(lastCompletedAgentTurnBuffer);

    const explicitReject = EXPLICIT_COMMAND_REJECT_RE.test(currentUserTurnBuffer);
    const contextualReject =
      hasProposalOrReadBack &&
      CONTEXTUAL_DISAPPROVAL_RE.test(currentUserTurnBuffer);

    if (explicitReject || contextualReject) {
      return "rejected";
    }

    const matchingPending = pendingMutations.some(
      (p) => p.toolName === toolName && p.proposedAtUserTurn < userTurnSeq
    );
    const agentAskedInPriorTurn = AGENT_READBACK_PROMPT_RE.test(
      lastCompletedAgentTurnBuffer
    );
    const userApproved = APPROVAL_RE.test(currentUserTurnBuffer);

    if ((matchingPending || agentAskedInPriorTurn) && userApproved) {
      return "approved";
    }

    return "needs_confirmation";
  };

  const enqueuePendingMutation = (
    toolName: string,
    args: Record<string, unknown>
  ): PendingMutation => {
    const summary = formatMutationReadBackSummary(toolName, args);
    const existing = pendingMutations.find(
      (p) => p.toolName === toolName && p.summary === summary
    );
    if (existing) {
      existing.args = args;
      existing.proposedAtUserTurn = userTurnSeq;
      return existing;
    }
    const created: PendingMutation = {
      id: `gate-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      toolName,
      args,
      summary,
      proposedAtUserTurn: userTurnSeq,
      proposedAt: Date.now(),
    };
    pendingMutations.push(created);
    return created;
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
          const usageMeta = message.usageMetadata;
          const turnCostInr =
            usageMeta && (usageMeta.promptTokenCount || usageMeta.responseTokenCount)
              ? Number(
                  (
                    ((usageMeta.promptTokenCount || 0) * 0.000003 +
                      (usageMeta.responseTokenCount || 0) * 0.000012) *
                    85
                  ).toFixed(4)
                )
              : undefined;

          if (outputText) {
            if (awaitingFirstResponse && lastUserSpeechTs) {
              const latencyMs = Date.now() - lastUserSpeechTs;
              awaitingFirstResponse = false;
              sendJson(clientWs, { type: "latency", latencyMs });
              recordAuditEvent({
                sessionId,
                userId: auth.user.id,
                authSessionToken: auth.token,
                eventType: "VOICE_TURN",
                summary: "Voice response turn completed",
                latencyMs,
                metadata: turnCostInr !== undefined ? { costInr: turnCostInr } : {},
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
                    userId: auth.user.id,
                    authSessionToken: auth.token,
                    eventType: "VOICE_TURN",
                    summary: "First audio byte delivered",
                    latencyMs,
                    metadata: turnCostInr !== undefined ? { costInr: turnCostInr } : {},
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
              let executedAnyApprovedMutation = false;
              let rejectedAnyMutation = false;

              for (const call of message.toolCall.functionCalls) {
                const toolName = call.name || "unknown";
                const toolArgs = (call.args || {}) as Record<string, unknown>;
                const callId = call.id || `tool-${Date.now()}`;
                sendJson(clientWs, {
                  type: "tool_call",
                  id: callId,
                  name: toolName,
                  args: toolArgs,
                  status: "running",
                });

                try {
                  // Hard server-side Read-Back Confirmation Gate for mutating tools
                  if (isMutatingTool(toolName)) {
                    const gateDecision = evaluateReadBackGate(toolName);
                    if (gateDecision === "rejected") {
                      const rejectSummary = formatMutationReadBackSummary(toolName, toolArgs);
                      pendingMutations = [];
                      rejectedAnyMutation = true;
                      await recordAuditEvent({
                        sessionId,
                        userId: auth.user.id,
                        authSessionToken: auth.token,
                        eventType: "CONFIRMATION_REJECTED",
                        summary: `Blocked by Read-Back Gate (operator disapproved): ${rejectSummary}`,
                        metadata: {
                          tool: toolName,
                          args: toolArgs,
                          userUtterance: currentUserTurnBuffer.trim(),
                        },
                      }).catch(() => {});

                      sendJson(clientWs, {
                        type: "tool_result",
                        id: callId,
                        name: toolName,
                        error: `Blocked: Operator disapproved (${rejectSummary})`,
                        mutatedSystems: false,
                      });
                      sendJson(clientWs, {
                        type: "confirmation_resolved",
                        approved: false,
                        reason: "Operator disapproved via voice",
                      });
                      functionResponses.push({
                        id: callId,
                        name: toolName,
                        response: {
                          blocked: true,
                          status: "REJECTED_BY_OPERATOR",
                          error:
                            "Operator explicitly disapproved or cancelled this mutation. Do NOT write changes and do NOT retry unless the operator initiates a new request and confirms.",
                        },
                      });
                      continue;
                    }

                    if (gateDecision === "needs_confirmation") {
                      const queued = enqueuePendingMutation(toolName, toolArgs);
                      await recordAuditEvent({
                        sessionId,
                        userId: auth.user.id,
                        authSessionToken: auth.token,
                        eventType: "CONFIRMATION_REQUIRED",
                        summary: `Held by Read-Back Gate awaiting confirmation: ${queued.summary}`,
                        metadata: { tool: toolName, args: toolArgs },
                      }).catch(() => {});

                      sendJson(clientWs, {
                        type: "tool_result",
                        id: callId,
                        name: toolName,
                        error: `Held for operator confirmation: ${queued.summary}`,
                        mutatedSystems: false,
                      });
                      emitPendingMutations();
                      functionResponses.push({
                        id: callId,
                        name: toolName,
                        response: {
                          blocked: true,
                          status: "CONFIRMATION_REQUIRED",
                          pending_action_id: queued.id,
                          pending_action_summary: queued.summary,
                          instruction:
                            "Server Read-Back Gate blocked DB/Jira/Slack mutation because operator spoken confirmation has not been captured yet. Speak the read-back clearly and wait for the operator to say Yes/Confirm/Haan/Ho (or click Confirm in UI) before calling again.",
                        },
                      });
                      continue;
                    }

                    // gateDecision === "approved"
                    executedAnyApprovedMutation = true;
                    pendingMutations = pendingMutations.filter(
                      (p) => p.toolName !== toolName
                    );
                  }

                  const outcome = await executeLiveTool(sessionId, toolName, toolArgs, {
                    userId: auth.user.id,
                    authSessionToken: auth.token,
                    confirmedByVoice: isMutatingTool(toolName),
                    confirmationMethod: isMutatingTool(toolName)
                      ? "voice_readback"
                      : undefined,
                  });
                  appendConversationMessage({
                    conversationId: sessionId,
                    role: "tool",
                    content:
                      outcome.actionSummary ||
                      `${toolName}(${JSON.stringify(toolArgs)})`,
                  }).catch(() => {});
                  sendJson(clientWs, {
                    type: "tool_result",
                    id: callId,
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
                    id: callId,
                    name: toolName,
                    response: outcome.result,
                  });
                } catch (err) {
                  const errMsg =
                    err instanceof Error ? err.message : "Tool execution failed";
                  sendJson(clientWs, {
                    type: "tool_result",
                    id: callId,
                    name: toolName,
                    error: errMsg,
                    mutatedSystems: false,
                  });
                  functionResponses.push({
                    id: callId,
                    name: toolName,
                    response: { error: errMsg },
                  });
                }
              }

              if (executedAnyApprovedMutation) {
                lastCompletedAgentTurnBuffer = "";
                sendJson(clientWs, {
                  type: "confirmation_resolved",
                  approved: true,
                  remainingActions: pendingMutations.map((p) => ({
                    id: p.id,
                    toolName: p.toolName,
                    args: p.args,
                    summary: p.summary,
                    proposedAt: p.proposedAt,
                  })),
                });
              } else if (rejectedAnyMutation) {
                lastCompletedAgentTurnBuffer = "";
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

  clientWs.on("message", async (raw) => {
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
      } else if (msg.type === "confirm_pending_actions") {
        const targetIds = msg.actionIds ? new Set(msg.actionIds) : null;
        const toExecute = pendingMutations.filter(
          (p) => !targetIds || targetIds.has(p.id)
        );
        pendingMutations = pendingMutations.filter(
          (p) => targetIds && !targetIds.has(p.id)
        );
        if (toExecute.length === 0) {
          sendJson(clientWs, {
            type: "confirmation_resolved",
            approved: true,
            remainingActions: [],
          });
          return;
        }

        const executedSummaries: string[] = [];
        for (const item of toExecute) {
          const uiCallId = `ui-confirm-${item.id}`;
          sendJson(clientWs, {
            type: "tool_call",
            id: uiCallId,
            name: item.toolName,
            args: item.args,
            status: "running",
          });
          try {
            const outcome = await executeLiveTool(
              sessionId,
              item.toolName,
              item.args,
              {
                userId: auth.user.id,
                authSessionToken: auth.token,
                confirmedByVoice: false,
                confirmationMethod: "ui_confirm",
              }
            );
            executedSummaries.push(outcome.actionSummary || item.summary);
            appendConversationMessage({
              conversationId: sessionId,
              role: "tool",
              content: outcome.actionSummary || item.summary,
            }).catch(() => {});
            sendJson(clientWs, {
              type: "tool_result",
              id: uiCallId,
              name: item.toolName,
              result: outcome.result,
              citations: outcome.citations || [],
              mutatedSystems: outcome.mutatedSystems,
              actionSummary: outcome.actionSummary,
            });
            if (outcome.mutatedSystems) {
              sendJson(clientWs, { type: "systems_updated" });
            }
          } catch (err) {
            const errMsg =
              err instanceof Error ? err.message : "Confirmed execution failed";
            sendJson(clientWs, {
              type: "tool_result",
              id: uiCallId,
              name: item.toolName,
              error: errMsg,
              mutatedSystems: false,
            });
          }
        }

        sendJson(clientWs, {
          type: "confirmation_resolved",
          approved: true,
          remainingActions: pendingMutations.map((p) => ({
            id: p.id,
            toolName: p.toolName,
            args: p.args,
            summary: p.summary,
            proposedAt: p.proposedAt,
          })),
        });
        lastCompletedAgentTurnBuffer = "";
        if (executedSummaries.length > 0 && isSetupComplete) {
          liveSession.sendRealtimeInput({
            text: `[SYSTEM NOTIFICATION: Operator explicitly clicked CONFIRM in the UI. Executed: ${executedSummaries.join(
              "; "
            )}. Briefly confirm completion to the operator in 1 short sentence without calling those tools again.]`,
          });
        }
      } else if (msg.type === "reject_pending_actions") {
        const targetIds = msg.actionIds ? new Set(msg.actionIds) : null;
        const rejected = pendingMutations.filter(
          (p) => !targetIds || targetIds.has(p.id)
        );
        pendingMutations = pendingMutations.filter(
          (p) => targetIds && !targetIds.has(p.id)
        );
        const reason = msg.reason || "Operator clicked Cancel in Read-Back Safety Gate";
        for (const item of rejected) {
          recordAuditEvent({
            sessionId,
            userId: auth.user.id,
            authSessionToken: auth.token,
            eventType: "CONFIRMATION_REJECTED",
            summary: `Cancelled via UI Safety Gate: ${item.summary}`,
            metadata: { tool: item.toolName, args: item.args, reason },
          }).catch(() => {});
        }
        appendConversationMessage({
          conversationId: sessionId,
          role: "system",
          content: `Cancelled pending action(s): ${rejected.map((r) => r.summary).join("; ") || reason}`,
        }).catch(() => {});
        sendJson(clientWs, {
          type: "confirmation_resolved",
          approved: false,
          reason,
          remainingActions: pendingMutations.map((p) => ({
            id: p.id,
            toolName: p.toolName,
            args: p.args,
            summary: p.summary,
            proposedAt: p.proposedAt,
          })),
        });
        lastCompletedAgentTurnBuffer = "";
        if (isSetupComplete && rejected.length > 0) {
          liveSession.sendRealtimeInput({
            text: `[SYSTEM NOTIFICATION: Operator explicitly clicked CANCEL/REJECT for: ${rejected
              .map((r) => r.summary)
              .join("; ")}. Acknowledge cancellation briefly and do NOT execute those tools.]`,
          });
        }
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
