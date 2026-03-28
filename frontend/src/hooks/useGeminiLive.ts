import { useRef, useCallback } from "react";
import { GoogleGenAI, Modality } from "@google/genai";
import { toast } from "sonner";
import { useStore } from "@/stores";
import { apiUrl } from "@/config";

/** PCM audio helpers */
function float32ToInt16(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return int16;
}

function int16ToFloat32(int16: Int16Array): Float32Array {
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / (int16[i] < 0 ? 0x8000 : 0x7fff);
  }
  return float32;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

const GEMINI_OUTPUT_SAMPLE_RATE = 24000;
const MIC_SAMPLE_RATE = 16000;

interface SessionRefs {
  session: any; // LiveSession from @google/genai
  captureCtx: AudioContext;
  processorNode: ScriptProcessorNode;
  playbackCtx: AudioContext;
  nextPlayTime: number;
  gameId: string;
  playerId: number;
}

export function useGeminiLive() {
  const setGeminiConnected = useStore((s) => s.setGeminiConnected);
  const refs = useRef<SessionRefs | null>(null);

  const connect = useCallback(
    async (gameId: string, playerId: number) => {
      // Don't double-connect
      if (refs.current) return;

      console.log("[GeminiLive] connect requested", { gameId, playerId });

      // 1. Fetch ephemeral token from backend
      let token: string;
      let model: string;
      let systemPrompt: string;
      let tools: any[];
      try {
        const res = await fetch(apiUrl("/api/gemini-token"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ game_id: gameId, player_id: playerId }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ detail: res.statusText }));
          throw new Error(err.detail || res.statusText);
        }
        const data = await res.json();
        token = data.token;
        model = data.model;
        systemPrompt = data.system_prompt;
        
        // Ensure the tools array is correctly formatted for the frontend SDK
        // The backend sends a list of tool dicts, we need to wrap them in { functionDeclarations: [...] }
        tools = [{ functionDeclarations: data.tools }];
        
        console.log("[GeminiLive] ephemeral token received", { model, tools });
      } catch (e: any) {
        console.error("[GeminiLive] token fetch failed:", e);
        toast.error(`Failed to get Gemini token: ${e.message}`);
        return;
      }

      // 2. Create Gemini client with ephemeral token (v1alpha required for ephemeral tokens)
      const ai = new GoogleGenAI({
        apiKey: token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      // 3. Set up playback AudioContext (resume immediately — user just clicked a button)
      const playbackCtx = new AudioContext({ sampleRate: GEMINI_OUTPUT_SAMPLE_RATE });
      if (playbackCtx.state === "suspended") {
        await playbackCtx.resume();
      }
      console.log("[GeminiLive] playback AudioContext state:", playbackCtx.state, "sampleRate:", playbackCtx.sampleRate);
      let nextPlayTime = 0;

      // 4. Connect to Live API
      let session: any;
      let toolCallDone = false;
      try {
        console.log("[GeminiLive] connecting with config:", {
          model,
          systemPrompt: systemPrompt?.substring(0, 50),
          tools: JSON.stringify(tools),
        });
        session = await ai.live.connect({
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: systemPrompt,
            tools: tools,
          },
          callbacks: {
            onopen: () => {
              console.log("[GeminiLive] session opened");
              setGeminiConnected(true);
            },
            onmessage: (msg: any) => {
              // Deep-log to find where audio data lives
              const content = msg.serverContent;
              if (content) {
                const keys = Object.keys(content);
                console.log("[GeminiLive] serverContent keys:", keys);
                // Log all properties to find audio
                for (const key of keys) {
                  const val = content[key];
                  if (val && typeof val === "object") {
                    console.log(`[GeminiLive] serverContent.${key}:`, JSON.stringify(val).substring(0, 200));
                  }
                }
              }
              // Check top-level msg properties
              try {
                const d = msg.data;
                if (d) {
                  console.log("[GeminiLive] msg.data:", typeof d, d instanceof ArrayBuffer ? `ArrayBuffer(${d.byteLength})` : String(d).substring(0, 100));
                }
              } catch { /* ignore */ }
              if (content?.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    const rawData = part.inlineData.data;
                    const mimeType = part.inlineData.mimeType || "unknown";
                    console.log("[GeminiLive] audio chunk:", { size: rawData.length, mimeType, ctxState: playbackCtx.state });

                    try {
                      const buf = base64ToArrayBuffer(rawData);
                      const int16 = new Int16Array(buf);
                      const float32 = int16ToFloat32(int16);

                      const audioBuffer = playbackCtx.createBuffer(
                        1,
                        float32.length,
                        GEMINI_OUTPUT_SAMPLE_RATE,
                      );
                      audioBuffer.getChannelData(0).set(float32);

                      const source = playbackCtx.createBufferSource();
                      source.buffer = audioBuffer;
                      source.connect(playbackCtx.destination);

                      const now = playbackCtx.currentTime;
                      if (nextPlayTime < now) nextPlayTime = now;
                      source.start(nextPlayTime);
                      console.log("[GeminiLive] scheduled audio:", { duration: audioBuffer.duration.toFixed(3), startAt: nextPlayTime.toFixed(3), samples: float32.length });
                      nextPlayTime += audioBuffer.duration;

                      // Update ref
                      if (refs.current) refs.current.nextPlayTime = nextPlayTime;
                    } catch (err) {
                      console.error("[GeminiLive] audio playback error:", err);
                    }
                  }
                }
              }

              // Handle tool calls
              if (msg.toolCall?.functionCalls) {
                for (const fc of msg.toolCall.functionCalls) {
                  if (fc.name === "declare_jutsu" && fc.args) {
                    console.log("[GeminiLive] declare_jutsu tool call:", fc.args);
                    // Send tool response back to Gemini
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          name: fc.name,
                          id: fc.id,
                          response: { accepted: true },
                        },
                      ],
                    });

                    toolCallDone = true;

                    // Forward jutsu to backend
                    fetch(apiUrl("/api/start-turn"), {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        game_id: gameId,
                        player_id: playerId,
                        jutsu_name: fc.args.jutsu_name,
                        hand_signs: fc.args.hand_signs,
                        creativity_score: fc.args.creativity_score,
                        description: fc.args.description,
                        animation: fc.args.animation,
                      }),
                    })
                      .then(async (res) => {
                        if (!res.ok) {
                          const err = await res
                            .json()
                            .catch(() => ({ detail: res.statusText }));
                          toast.error(`Start turn failed: ${err.detail}`);
                        }
                        console.log("[GeminiLive] start-turn done, waiting for audio");
                      })
                      .catch((e) => {
                        toast.error(`Start turn error: ${e.message}`);
                      });
                  } else if (fc.name === "chakra_recovery") {
                    console.log("[GeminiLive] chakra_recovery tool call");
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          name: fc.name,
                          id: fc.id,
                          response: { accepted: true },
                        },
                      ],
                    });

                    toolCallDone = true;

                    fetch(apiUrl("/api/chakra-recovery"), {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        game_id: gameId,
                        player_id: playerId,
                      }),
                    })
                      .then(async (res) => {
                        if (!res.ok) {
                          const err = await res
                            .json()
                            .catch(() => ({ detail: res.statusText }));
                          toast.error(`Chakra recovery failed: ${err.detail}`);
                        } else {
                          toast.success("Recovered 20 Chakra!");
                        }
                      })
                      .catch((e) => {
                        toast.error(`Chakra recovery error: ${e.message}`);
                      });
                  }
                }
              }

              // Auto-close after tool call + audio is done (turnComplete)
              if (toolCallDone && content?.turnComplete) {
                console.log("[GeminiLive] turnComplete after tool call, closing session");
                setTimeout(() => {
                  try { session.close(); } catch { /* ignore */ }
                }, 500);
              }
            },
            onerror: (e: any) => {
              console.error("[GeminiLive] error:", e);
              toast.error("Gemini Live connection error");
            },
            onclose: (e: any) => {
              console.log("[GeminiLive] session closed", e);
              // Clean up mic capture but keep playback alive for remaining audio
              const r = refs.current;
              if (r) {
                refs.current = null;
                try { r.processorNode.disconnect(); } catch { /* ignore */ }
                try { r.captureCtx.close(); } catch { /* ignore */ }
                // Close playback after a delay to let queued audio finish
                const delay = Math.max(0, (r.nextPlayTime - r.playbackCtx.currentTime) * 1000) + 500;
                setTimeout(() => {
                  try { r.playbackCtx.close(); } catch { /* ignore */ }
                }, delay);
              }
              setGeminiConnected(false);
            },
          },
        });
      } catch (e: any) {
        console.error("[GeminiLive] connect failed:", e);
        toast.error(`Gemini Live connect failed: ${e.message}`);
        playbackCtx.close();
        return;
      }

      // 5. Set up mic audio capture from existing localStream
      const localStream = useStore.getState().localStream;
      if (!localStream) {
        toast.error("No microphone stream available");
        session.close();
        playbackCtx.close();
        return;
      }

      const audioTrack = localStream.getAudioTracks()[0];
      if (!audioTrack) {
        toast.error("No audio track found");
        session.close();
        playbackCtx.close();
        return;
      }

      const captureCtx = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
      const micStream = new MediaStream([audioTrack]);
      const source = captureCtx.createMediaStreamSource(micStream);

      // ScriptProcessorNode captures PCM at the captureCtx sample rate (16kHz)
      const processorNode = captureCtx.createScriptProcessor(4096, 1, 1);
      processorNode.onaudioprocess = (ev: AudioProcessingEvent) => {
        const float32 = ev.inputBuffer.getChannelData(0);
        const int16 = float32ToInt16(float32);
        const b64 = btoa(
          String.fromCharCode(...new Uint8Array(int16.buffer)),
        );
        try {
          session.sendRealtimeInput({
            audio: {
              data: b64,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // session may have closed
        }
      };

      source.connect(processorNode);
      processorNode.connect(captureCtx.destination);
      console.log("[GeminiLive] mic capture started at", MIC_SAMPLE_RATE, "Hz");

      // Store refs for cleanup
      refs.current = {
        session,
        captureCtx,
        processorNode,
        playbackCtx,
        nextPlayTime,
        gameId,
        playerId,
      };
    },
    [setGeminiConnected],
  );

  const disconnect = useCallback(() => {
    const r = refs.current;
    if (!r) return;
    console.log("[GeminiLive] disconnecting");
    refs.current = null;

    try {
      r.processorNode.disconnect();
    } catch { /* ignore */ }
    try {
      r.captureCtx.close();
    } catch { /* ignore */ }
    try {
      r.session.close();
    } catch { /* ignore */ }
    // Close playback after remaining audio finishes
    const delay = Math.max(0, (r.nextPlayTime - r.playbackCtx.currentTime) * 1000) + 500;
    setTimeout(() => {
      try { r.playbackCtx.close(); } catch { /* ignore */ }
    }, delay);

    setGeminiConnected(false);
  }, [setGeminiConnected]);

  const isConnected = useStore((s) => s.geminiConnected);

  return { connect, disconnect, isConnected };
}
