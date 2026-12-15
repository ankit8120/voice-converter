import { useCallback, useEffect, useState } from "react";
import { Mic, Square } from "lucide-react";
import { InterpreterStage } from "./components/InterpreterStage";
import { TranscriptsView } from "./components/TranscriptsView";
import { GlossaryView } from "./components/GlossaryView";
import { LanguagesView } from "./components/LanguagesView";
import { BrandLogo } from "./components/BrandLogo";
import { useLiveTranslator } from "./hooks/useLiveTranslator";
import { GlossaryTerm, SavedSession, VoiceOption, WorkspaceView } from "./types";

const STORAGE_SESSIONS_KEY = "parley_saved_sessions_v1";
const STORAGE_GLOSSARY_KEY = "parley_glossary_v1";
const STORAGE_PREFS_KEY = "parley_prefs_v1";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState<WorkspaceView>("interpreter");

  const initialPrefs = loadJson<{
    targetLanguageCode: string;
    voiceMode: "mirror" | "preset";
    selectedVoiceId: string;
    echoTargetLanguage: boolean;
  }>(STORAGE_PREFS_KEY, {
    targetLanguageCode: "es",
    voiceMode: "mirror",
    selectedVoiceId: "Kore",
    echoTargetLanguage: false,
  });

  const [targetLanguageCode, setTargetLanguageCode] = useState(initialPrefs.targetLanguageCode);
  const [voiceMode, setVoiceMode] = useState<"mirror" | "preset">(initialPrefs.voiceMode);
  const [selectedVoiceId, setSelectedVoiceId] = useState(initialPrefs.selectedVoiceId);
  const [echoTargetLanguage, setEchoTargetLanguage] = useState(initialPrefs.echoTargetLanguage);

  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voicesLoading, setVoicesLoading] = useState(true);

  const [savedSessions, setSavedSessions] = useState<SavedSession[]>(() =>
    loadJson<SavedSession[]>(STORAGE_SESSIONS_KEY, [])
  );
  const [glossary, setGlossary] = useState<GlossaryTerm[]>(() =>
    loadJson<GlossaryTerm[]>(STORAGE_GLOSSARY_KEY, [])
  );

  // Persist local preferences, transcripts, and glossary
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({ targetLanguageCode, voiceMode, selectedVoiceId, echoTargetLanguage })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [targetLanguageCode, voiceMode, selectedVoiceId, echoTargetLanguage]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(savedSessions));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedSessions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_GLOSSARY_KEY, JSON.stringify(glossary));
    } catch {
      // Ignore storage quota errors
    }
  }, [glossary]);

  // Fetch preset voices from server (/api/voices -> liveAi.voices.list)
  useEffect(() => {
    let active = true;
    setVoicesLoading(true);
    fetch("/api/voices")
      .then((res) => res.json())
      .then((data: { voices?: VoiceOption[] }) => {
        if (!active) return;
        if (Array.isArray(data.voices) && data.voices.length > 0) {
          const loaded = data.voices;
          setVoices(loaded);
          setSelectedVoiceId((current) => {
            const exact = loaded.find((v) => v.id === current);
            if (exact) return exact.id;
            const ci = loaded.find((v) => v.id.toLowerCase() === current.toLowerCase());
            return ci ? ci.id : loaded[0].id;
          });
        }
      })
      .catch(() => {
        // Handled cleanly; curated fallback list comes from server when available
      })
      .finally(() => {
        if (active) setVoicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSessionSaved = useCallback((session: SavedSession) => {
    setSavedSessions((prev) => [session, ...prev].slice(0, 50));
  }, []);

  const translator = useLiveTranslator(handleSessionSaved);

  const launchSession = useCallback(
    (overrides?: {
      targetLanguageCode?: string;
      voiceMode?: "mirror" | "preset";
      selectedVoiceId?: string;
      echoTargetLanguage?: boolean;
    }) => {
      const nextLang = overrides?.targetLanguageCode ?? targetLanguageCode;
      const nextVoiceMode = overrides?.voiceMode ?? voiceMode;
      const nextVoiceId = overrides?.selectedVoiceId ?? selectedVoiceId;
      const nextEcho = overrides?.echoTargetLanguage ?? echoTargetLanguage;

      const voiceName = nextVoiceMode === "preset" ? nextVoiceId : null;
      const voiceLabel =
        nextVoiceMode === "mirror"
          ? "Mirror speaker"
          : voices.find((v) => v.id === nextVoiceId)?.displayName || nextVoiceId;

      setView("interpreter");
      void translator.startSession({
        targetLanguageCode: nextLang,
        echoTargetLanguage: nextEcho,
        voiceName,
        voiceLabel,
        glossary,
      });
    },
    [echoTargetLanguage, glossary, selectedVoiceId, targetLanguageCode, translator, voiceMode, voices]
  );

  const handleSelectTargetLanguage = useCallback(
    (code: string) => {
      setTargetLanguageCode(code);
      if (translator.status === "live") {
        launchSession({ targetLanguageCode: code });
      }
    },
    [launchSession, translator.status]
  );

  const handleVoiceModeChange = useCallback(
    (mode: "mirror" | "preset") => {
      setVoiceMode(mode);
      if (translator.status === "live") {
        launchSession({ voiceMode: mode });
      }
    },
    [launchSession, translator.status]
  );

  const handleSelectVoiceId = useCallback(
    (id: string) => {
      setSelectedVoiceId(id);
      if (translator.status === "live" && voiceMode === "preset") {
        launchSession({ selectedVoiceId: id });
      }
    },
    [launchSession, translator.status, voiceMode]
  );

  const handleEchoChange = useCallback(
    (val: boolean) => {
      setEchoTargetLanguage(val);
      if (translator.status === "live") {
        launchSession({ echoTargetLanguage: val });
      }
    },
    [launchSession, translator.status]
  );

  const handleStartFromStage = useCallback(
    (overrideLangCode?: string) => {
      if (overrideLangCode) {
        setTargetLanguageCode(overrideLangCode);
        launchSession({ targetLanguageCode: overrideLangCode });
      } else {
        launchSession();
      }
    },
    [launchSession]
  );

  const handleAddGlossaryTerm = useCallback((entry: Omit<GlossaryTerm, "id">) => {
    setGlossary((prev) => [
      { ...entry, id: `term-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
      ...prev,
    ]);
  }, []);

  const handleToggleGlossaryTerm = useCallback((id: string) => {
    setGlossary((prev) => prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)));
  }, []);

  const handleDeleteGlossaryTerm = useCallback((id: string) => {
    setGlossary((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleDeleteSession = useCallback((id: string) => {
    setSavedSessions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const isSessionActive = translator.status === "live" || translator.status === "connecting";

  const navItems: Array<{ id: WorkspaceView; label: string }> = [
    { id: "interpreter", label: "Interpreter" },
    { id: "transcripts", label: "Transcripts" },
    { id: "glossary", label: "Glossary" },
    { id: "languages", label: "Languages" },
  ];

  return (
    <div className="h-screen flex flex-col bg-[#F7F8FA] text-[#111827] overflow-hidden">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="h-14 shrink-0 bg-white border-b border-[#E5E7EB] px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setView("interpreter")}
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandLogo size="sm" />
          <span>Parley</span>
        </button>

        {/* Zone 2: Clean Single-Line Text Navigation */}
        <nav aria-label="Primary" className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? "text-[#111827]" : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2563EB]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          {isSessionActive ? (
            <button
              type="button"
              onClick={translator.stopSession}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              End session
            </button>
          ) : (
            <button
              type="button"
              onClick={() => launchSession()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Start live session
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Viewport */}
      <main className="flex-1 flex flex-col min-h-0">
        {view === "interpreter" && (
          <InterpreterStage
            status={translator.status}
            errorMessage={translator.errorMessage}
            onClearError={translator.clearError}
            targetLanguageCode={targetLanguageCode}
            onSelectTargetLanguage={handleSelectTargetLanguage}
            voiceMode={voiceMode}
            onVoiceModeChange={handleVoiceModeChange}
            selectedVoiceId={selectedVoiceId}
            onSelectVoiceId={handleSelectVoiceId}
            voices={voices}
            voicesLoading={voicesLoading}
            echoTargetLanguage={echoTargetLanguage}
            onEchoTargetLanguageChange={handleEchoChange}
            glossary={glossary}
            onOpenGlossary={() => setView("glossary")}
            micMuted={translator.micMuted}
            onToggleMicMute={translator.toggleMicMute}
            speakerMuted={translator.speakerMuted}
            onToggleSpeakerMute={translator.toggleSpeakerMute}
            speakerVolume={translator.speakerVolume}
            onSpeakerVolumeChange={translator.setSpeakerVolume}
            elapsedSeconds={translator.elapsedSeconds}
            segments={translator.segments}
            draftOriginal={translator.draftOriginal}
            draftTranslated={translator.draftTranslated}
            isTranslatorSpeaking={translator.isTranslatorSpeaking}
            onStartSession={handleStartFromStage}
            onStopSession={translator.stopSession}
            onClearTranscript={translator.clearTranscript}
            getAudioLevels={translator.getAudioLevels}
          />
        )}

        {view === "transcripts" && (
          <TranscriptsView
            sessions={savedSessions}
            onDeleteSession={handleDeleteSession}
            onOpenInterpreter={() => setView("interpreter")}
          />
        )}

        {view === "glossary" && (
          <GlossaryView
            terms={glossary}
            onAddTerm={handleAddGlossaryTerm}
            onToggleTerm={handleToggleGlossaryTerm}
            onDeleteTerm={handleDeleteGlossaryTerm}
          />
        )}

        {view === "languages" && (
          <LanguagesView
            currentTargetCode={targetLanguageCode}
            onSelectAndOpen={(code) => {
              handleSelectTargetLanguage(code);
              setView("interpreter");
            }}
          />
        )}
      </main>
    </div>
  );
}
