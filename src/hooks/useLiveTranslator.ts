import { useCallback, useEffect, useRef, useState } from "react";
import { LiveAudioEngine } from "../lib/audioEngine";
import { getLanguageByCode } from "../data/languages";
import { GlossaryTerm, SavedSession, SessionStatus, TranscriptSegment } from "../types";

interface ServerWsMessage {
  type: "ready" | "inputTranscript" | "outputTranscript" | "audio" | "interrupted" | "turnComplete" | "error" | "closed";
  text?: string;
  finished?: boolean;
  data?: string;
  message?: string;
  reason?: string;
}

interface StartOptions {
  targetLanguageCode: string;
  echoTargetLanguage: boolean;
  voiceName: string | null;
  voiceLabel: string;
  glossary: GlossaryTerm[];
}

function appendTranscriptChunk(existing: string, chunk: string): string {
  if (!chunk) return existing;
  if (!existing) return chunk.trimStart();
  // Preserve natural spacing for Latin/spaced scripts while avoiding doubled spaces
  const needsSpace =
    !/\s$/.test(existing) &&
    !/^\s/.test(chunk) &&
    !/^[.,!?;:'")\]}،。！？、；：]/.test(chunk) &&
    !/[\u3000-\u9fff\uac00-\ud7af\u0e00-\u0e7f]$/.test(existing) &&
    !/^[\u3000-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/.test(chunk);
  return needsSpace ? `${existing} ${chunk}` : `${existing}${chunk}`;
}

function formatClockTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function useLiveTranslator(onSessionSaved: (session: SavedSession) => void) {
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [speakerVolume, setSpeakerVolumeState] = useState(0.95);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [draftOriginal, setDraftOriginal] = useState("");
  const [draftTranslated, setDraftTranslated] = useState("");
  const [isTranslatorSpeaking, setIsTranslatorSpeaking] = useState(false);

  const engineRef = useRef<LiveAudioEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const statusRef = useRef<SessionStatus>("idle");
  const micMutedRef = useRef(false);
  const readyRef = useRef(false);

  const draftOriginalRef = useRef("");
  const draftTranslatedRef = useRef("");
  const segmentsRef = useRef<TranscriptSegment[]>([]);
  const sessionMetaRef = useRef<{
    startedAt: string;
    startedMs: number;
    targetLanguageCode: string;
    voiceLabel: string;
  } | null>(null);
  const onSessionSavedRef = useRef(onSessionSaved);
  onSessionSavedRef.current = onSessionSaved;

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  const commitDraftSegment = useCallback(() => {
    const orig = draftOriginalRef.current.trim();
    const trans = draftTranslatedRef.current.trim();
    if (!orig && !trans) return;

    const newSeg: TranscriptSegment = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: formatClockTime(new Date()),
      original: orig,
      translated: trans,
    };

    const next = [...segmentsRef.current, newSeg];
    segmentsRef.current = next;
    setSegments(next);

    draftOriginalRef.current = "";
    draftTranslatedRef.current = "";
    setDraftOriginal("");
    setDraftTranslated("");
  }, []);

  const persistActiveSessionIfNeeded = useCallback(() => {
    commitDraftSegment();
    const meta = sessionMetaRef.current;
    const finalSegments = segmentsRef.current;
    if (meta && finalSegments.length > 0) {
      const lang = getLanguageByCode(meta.targetLanguageCode);
      const durationSeconds = Math.max(1, Math.round((Date.now() - meta.startedMs) / 1000));
      onSessionSavedRef.current({
        id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        startedAt: meta.startedAt,
        durationSeconds,
        targetLanguageCode: meta.targetLanguageCode,
        targetLanguageName: lang.name,
        voiceLabel: meta.voiceLabel,
        segments: [...finalSegments],
      });
    }
    sessionMetaRef.current = null;
  }, [commitDraftSegment]);

  const teardownResources = useCallback(() => {
    readyRef.current = false;
    setIsTranslatorSpeaking(false);

    if (engineRef.current) {
      engineRef.current.stop();
      engineRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "stop" }));
        }
        ws.close();
      } catch {
        // Ignore close errors
      }
    }
  }, []);

  const stopSession = useCallback(() => {
    persistActiveSessionIfNeeded();
    teardownResources();
    setStatus("idle");
    setElapsedSeconds(0);
  }, [persistActiveSessionIfNeeded, teardownResources]);

  const startSession = useCallback(
    async (options: StartOptions) => {
      // Clean up any existing session first
      if (statusRef.current === "live" || statusRef.current === "connecting") {
        persistActiveSessionIfNeeded();
        teardownResources();
      }

      setErrorMessage(null);
      setStatus("connecting");
      setElapsedSeconds(0);
      setMicMuted(false);
      micMutedRef.current = false;
      readyRef.current = false;

      // Reset current transcript view for new live session
      segmentsRef.current = [];
      setSegments([]);
      draftOriginalRef.current = "";
      draftTranslatedRef.current = "";
      setDraftOriginal("");
      setDraftTranslated("");

      const engine = new LiveAudioEngine();
      engine.setSpeakerVolume(speakerVolume);
      engine.setSpeakerMuted(speakerMuted);
      engineRef.current = engine;

      try {
        await engine.start((base64Pcm16k) => {
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN || !readyRef.current || micMutedRef.current) {
            return;
          }
          ws.send(JSON.stringify({ type: "audio", data: base64Pcm16k }));
        });
      } catch (err) {
        engine.stop();
        engineRef.current = null;
        const msg =
          err instanceof Error
            ? err.name === "NotAllowedError"
              ? "Microphone permission was denied. Please allow microphone access in your browser to translate live speech."
              : err.message
            : "Unable to access your microphone.";
        setErrorMessage(msg);
        setStatus("error");
        return;
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/translate`);
      wsRef.current = ws;

      const enabledGlossary = options.glossary
        .filter((g) => g.enabled && g.term.trim().length > 0)
        .map((g) => ({
          term: g.term.trim(),
          preferred: g.preferred.trim() || undefined,
          note: g.note.trim() || undefined,
        }));

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            targetLanguageCode: options.targetLanguageCode,
            echoTargetLanguage: options.echoTargetLanguage,
            voiceName: options.voiceName,
            glossary: enabledGlossary,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerWsMessage;
        } catch {
          return;
        }

        if (msg.type === "ready") {
          readyRef.current = true;
          sessionMetaRef.current = {
            startedAt: new Date().toISOString(),
            startedMs: Date.now(),
            targetLanguageCode: options.targetLanguageCode,
            voiceLabel: options.voiceLabel,
          };
          setStatus("live");
          return;
        }

        if (msg.type === "inputTranscript" && msg.text) {
          draftOriginalRef.current = appendTranscriptChunk(draftOriginalRef.current, msg.text);
          setDraftOriginal(draftOriginalRef.current);
          return;
        }

        if (msg.type === "outputTranscript" && msg.text) {
          draftTranslatedRef.current = appendTranscriptChunk(draftTranslatedRef.current, msg.text);
          setDraftTranslated(draftTranslatedRef.current);
          return;
        }

        if (msg.type === "audio" && msg.data) {
          engineRef.current?.playChunk(msg.data);
          return;
        }

        if (msg.type === "interrupted") {
          engineRef.current?.clearPlaybackQueue();
          commitDraftSegment();
          return;
        }

        if (msg.type === "turnComplete") {
          commitDraftSegment();
          return;
        }

        if (msg.type === "error") {
          setErrorMessage(msg.message || "Live translation encountered an error.");
          persistActiveSessionIfNeeded();
          teardownResources();
          setStatus("error");
          return;
        }

        if (msg.type === "closed") {
          if (statusRef.current === "live" || statusRef.current === "connecting") {
            if (msg.reason) {
              setErrorMessage(msg.reason);
              persistActiveSessionIfNeeded();
              teardownResources();
              setStatus("error");
            } else {
              persistActiveSessionIfNeeded();
              teardownResources();
              setStatus("idle");
            }
          }
        }
      };

      ws.onerror = () => {
        if (wsRef.current === ws) {
          setErrorMessage("Could not connect to the live translation bridge.");
          persistActiveSessionIfNeeded();
          teardownResources();
          setStatus("error");
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws && (statusRef.current === "live" || statusRef.current === "connecting")) {
          persistActiveSessionIfNeeded();
          teardownResources();
          setStatus("idle");
        }
      };
    },
    [commitDraftSegment, persistActiveSessionIfNeeded, speakerMuted, speakerVolume, teardownResources]
  );

  // Elapsed timer and output activity monitor while session is live
  useEffect(() => {
    if (status !== "live") return;
    const id = window.setInterval(() => {
      if (sessionMetaRef.current) {
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - sessionMetaRef.current.startedMs) / 1000)));
      }
      setIsTranslatorSpeaking(Boolean(engineRef.current?.isOutputPlaying()));
    }, 250);
    return () => window.clearInterval(id);
  }, [status]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      teardownResources();
    };
  }, [teardownResources]);

  const toggleMicMute = useCallback(() => {
    setMicMuted((prev) => !prev);
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setSpeakerMuted((prev) => {
      const next = !prev;
      engineRef.current?.setSpeakerMuted(next);
      return next;
    });
  }, []);

  const setSpeakerVolume = useCallback((vol: number) => {
    setSpeakerVolumeState(vol);
    engineRef.current?.setSpeakerVolume(vol);
  }, []);

  const clearTranscript = useCallback(() => {
    segmentsRef.current = [];
    setSegments([]);
    draftOriginalRef.current = "";
    draftTranslatedRef.current = "";
    setDraftOriginal("");
    setDraftTranslated("");
  }, []);

  const getAudioLevels = useCallback((barCount = 24) => {
    const engine = engineRef.current;
    if (!engine) {
      return {
        input: new Array<number>(barCount).fill(0),
        output: new Array<number>(barCount).fill(0),
      };
    }
    return {
      input: micMutedRef.current ? new Array<number>(barCount).fill(0) : engine.getInputLevels(barCount),
      output: engine.getOutputLevels(barCount),
    };
  }, []);

  return {
    status,
    errorMessage,
    clearError: () => setErrorMessage(null),
    micMuted,
    toggleMicMute,
    speakerMuted,
    toggleSpeakerMute,
    speakerVolume,
    setSpeakerVolume,
    elapsedSeconds,
    segments,
    draftOriginal,
    draftTranslated,
    isTranslatorSpeaking,
    startSession,
    stopSession,
    clearTranscript,
    getAudioLevels,
  };
}
