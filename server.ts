import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality, type Session } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd =
  process.env.NODE_ENV === "production" || process.env.npm_lifecycle_event === "start";

// Dedicated module-scope v1beta client required for Live API (BidiGenerateContent) and /voices.
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface VoiceItem {
  id: string;
  displayName: string;
  description: string;
  gender: string;
  languageCode: string;
  accent: string;
}

interface GlossaryEntryPayload {
  term: string;
  preferred?: string;
  note?: string;
}

interface StartMessage {
  type: "start";
  targetLanguageCode: string;
  echoTargetLanguage?: boolean;
  voiceName?: string | null;
  glossary?: GlossaryEntryPayload[];
}

interface AudioMessage {
  type: "audio";
  data: string;
}

interface StopMessage {
  type: "stop";
}

type ClientMessage = StartMessage | AudioMessage | StopMessage;

const CURATED_PRESET_VOICES: VoiceItem[] = [
  { id: "Kore", displayName: "Kore", description: "Clear, balanced, and articulate", gender: "female", languageCode: "en-US", accent: "Neutral" },
  { id: "Puck", displayName: "Puck", description: "Upbeat, warm, and conversational", gender: "male", languageCode: "en-US", accent: "Neutral" },
  { id: "Zephyr", displayName: "Zephyr", description: "Bright, crisp studio clarity", gender: "female", languageCode: "en-US", accent: "Neutral" },
  { id: "Charon", displayName: "Charon", description: "Measured, calm, and informative", gender: "male", languageCode: "en-US", accent: "Neutral" },
  { id: "Fenrir", displayName: "Fenrir", description: "Resonant, expressive, and confident", gender: "male", languageCode: "en-US", accent: "Neutral" },
  { id: "Aoede", displayName: "Aoede", description: "Smooth, natural editorial cadence", gender: "female", languageCode: "en-US", accent: "Neutral" },
  { id: "Leda", displayName: "Leda", description: "Friendly, poised, and accessible", gender: "female", languageCode: "en-US", accent: "Neutral" },
  { id: "Orus", displayName: "Orus", description: "Firm, direct broadcast delivery", gender: "male", languageCode: "en-US", accent: "Neutral" },
];

let cachedVoices: { items: VoiceItem[]; fetchedAt: number } | null = null;
const VOICE_CACHE_TTL_MS = 10 * 60 * 1000;

function formatApiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return "API key error: please check your Gemini API key in Settings > Secrets.";
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return "Rate limit reached. Please wait a moment or check your API quota in Settings > Secrets.";
  }
  if (raw.includes("404") || raw.includes("NOT_FOUND")) {
    return "Live translation model endpoint was not found. Please verify API access and try again.";
  }
  return raw || "An unexpected translation error occurred.";
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildGlossaryInstruction(glossary?: GlossaryEntryPayload[]): string | undefined {
  if (!Array.isArray(glossary) || glossary.length === 0) return undefined;
  const cleaned = glossary
    .filter((entry) => entry && typeof entry.term === "string" && entry.term.trim().length > 0)
    .slice(0, 30)
    .map((entry) => {
      const term = entry.term.trim().slice(0, 80);
      const preferred = entry.preferred?.trim().slice(0, 80);
      const note = entry.note?.trim().slice(0, 100);
      if (preferred && note) return `${term} => ${preferred} (${note})`;
      if (preferred) return `${term} => ${preferred}`;
      if (note) return `${term} (${note})`;
      return term;
    });

  if (cleaned.length === 0) return undefined;
  return `Follow these glossary terms when translating: ${cleaned.join("; ")}.`;
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  // Preset voices endpoint backed by liveAi.voices.list (v1beta)
  app.get("/api/voices", async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured. Add it in Settings > Secrets.",
        voices: CURATED_PRESET_VOICES,
      });
      return;
    }

    if (cachedVoices && Date.now() - cachedVoices.fetchedAt < VOICE_CACHE_TTL_MS) {
      res.json({ voices: cachedVoices.items, source: "live-api" });
      return;
    }

    try {
      const response = await liveAi.voices.list({
        type: ["prebuilt"],
        page_size: 100,
      });

      const rawVoices = Array.isArray(response?.voices) ? response.voices : [];
      const mapped: VoiceItem[] = rawVoices
        .filter((v) => typeof v.id === "string" && v.id.length > 0 && !v.id.startsWith("voice_") && !v.id.startsWith("voicekey_"))
        .map((v) => ({
          id: v.id ?? "",
          displayName: v.display_name || v.id || "",
          description: v.description || "",
          gender: (v.gender || "").toLowerCase(),
          languageCode: v.language_code || "",
          accent: v.accent || "",
        }));

      // Deduplicate and put curated familiar voices first if present
      const seen = new Set<string>();
      const ordered: VoiceItem[] = [];
      for (const preset of CURATED_PRESET_VOICES) {
        const match = mapped.find((v) => v.id.toLowerCase() === preset.id.toLowerCase());
        if (match) {
          ordered.push(match);
          seen.add(match.id.toLowerCase());
        }
      }
      for (const item of mapped) {
        const key = item.id.toLowerCase();
        if (!seen.has(key)) {
          ordered.push(item);
          seen.add(key);
        }
      }

      const finalVoices = ordered.length > 0 ? ordered : CURATED_PRESET_VOICES;
      cachedVoices = { items: finalVoices, fetchedAt: Date.now() };
      res.json({ voices: finalVoices, source: "live-api" });
    } catch (err) {
      console.error("Failed to list voices from Live API:", err);
      res.json({
        voices: CURATED_PRESET_VOICES,
        source: "curated",
        warning: formatApiError(err),
      });
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      if (url.pathname === "/ws/translate") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", (clientWs) => {
    let sessionPromise: Promise<Session> | null = null;
    let activeSession: Session | null = null;
    let isClosing = false;

    const closeGeminiSession = () => {
      isClosing = true;
      const current = activeSession;
      activeSession = null;
      sessionPromise = null;
      if (current) {
        try {
          current.close();
        } catch {
          // Ignore close errors on already-closed sessions
        }
      }
    };

    clientWs.on("message", async (rawData) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        safeSend(clientWs, { type: "error", message: "Malformed client message." });
        return;
      }

      if (msg.type === "start") {
        if (!process.env.GEMINI_API_KEY) {
          safeSend(clientWs, {
            type: "error",
            message: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
          });
          return;
        }

        // Validate BCP-47 target language code
        const targetLanguageCode = typeof msg.targetLanguageCode === "string" ? msg.targetLanguageCode.trim() : "";
        if (!/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(targetLanguageCode)) {
          safeSend(clientWs, { type: "error", message: "Invalid target language code." });
          return;
        }

        // Close any previous active session before opening a new one
        closeGeminiSession();
        isClosing = false;

        const voiceName =
          typeof msg.voiceName === "string" &&
          msg.voiceName.trim().length > 0 &&
          msg.voiceName !== "mirror" &&
          !msg.voiceName.startsWith("voice_") &&
          !msg.voiceName.startsWith("voicekey_")
            ? msg.voiceName.trim()
            : undefined;

        const glossaryInstruction = buildGlossaryInstruction(msg.glossary);

        const connectConfig: {
          responseModalities: Modality[];
          inputAudioTranscription: Record<string, never>;
          outputAudioTranscription: Record<string, never>;
          translationConfig: {
            targetLanguageCode: string;
            echoTargetLanguage: boolean;
          };
          speechConfig?: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: string;
              };
            };
          };
          systemInstruction?: string;
        } = {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: Boolean(msg.echoTargetLanguage),
          },
        };

        if (voiceName) {
          connectConfig.speechConfig = {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          };
        }

        if (glossaryInstruction) {
          connectConfig.systemInstruction = glossaryInstruction;
        }

        try {
          sessionPromise = liveAi.live.connect({
            model: "gemini-4-live-translate",
            config: connectConfig,
            callbacks: {
              onopen: () => {
                if (!isClosing) {
                  safeSend(clientWs, { type: "ready" });
                }
              },
              onmessage: (message: LiveServerMessage) => {
                if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;

                const content = message.serverContent;
                if (!content) return;

                if (content.inputTranscription?.text) {
                  safeSend(clientWs, {
                    type: "inputTranscript",
                    text: content.inputTranscription.text,
                    finished: Boolean(content.inputTranscription.finished),
                  });
                }

                if (content.outputTranscription?.text) {
                  safeSend(clientWs, {
                    type: "outputTranscript",
                    text: content.outputTranscription.text,
                    finished: Boolean(content.outputTranscription.finished),
                  });
                }

                if (content.interrupted) {
                  safeSend(clientWs, { type: "interrupted" });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, {
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content.turnComplete) {
                  safeSend(clientWs, { type: "turnComplete" });
                }
              },
              onerror: (err: ErrorEvent) => {
                console.error("Gemini Live Translate error:", err);
                const message = err?.message || "Connection to live translation service encountered an error.";
                safeSend(clientWs, { type: "error", message: formatApiError(message) });
              },
              onclose: (event: CloseEvent) => {
                if (!isClosing) {
                  const reason = event?.reason || (event?.code && event.code !== 1000 ? `Session closed (code ${event.code})` : undefined);
                  safeSend(clientWs, { type: "closed", reason });
                }
                activeSession = null;
                sessionPromise = null;
              },
            },
          });

          activeSession = await sessionPromise;
        } catch (err) {
          console.error("Failed to open Gemini Live Translate session:", err);
          sessionPromise = null;
          activeSession = null;
          safeSend(clientWs, { type: "error", message: formatApiError(err) });
        }
        return;
      }

      if (msg.type === "audio") {
        if (!sessionPromise || isClosing) return;
        if (typeof msg.data !== "string" || msg.data.length === 0 || msg.data.length > 512_000) return;

        const currentPromise = sessionPromise;
        currentPromise
          .then((session) => {
            if (!isClosing && activeSession === session) {
              session.sendRealtimeInput({
                audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
              });
            }
          })
          .catch(() => {
            // Session failed to open; error already propagated in start handler
          });
        return;
      }

      if (msg.type === "stop") {
        closeGeminiSession();
        safeSend(clientWs, { type: "closed" });
      }
    });

    clientWs.on("close", () => {
      closeGeminiSession();
    });

    clientWs.on("error", () => {
      closeGeminiSession();
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Parley server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    for (const client of wss.clients) {
      client.close(1001, "Server shutting down");
    }
    httpServer.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
