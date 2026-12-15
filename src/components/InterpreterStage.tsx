import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Download,
  Loader2,
  Mic,
  MicOff,
  Search,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { SUPPORTED_LANGUAGES, getLanguageByCode } from "../data/languages";
import { GlossaryTerm, SessionStatus, TranscriptSegment, VoiceOption } from "../types";
import { AudioMeterBar } from "./AudioMeterBar";
import { BrandLogo } from "./BrandLogo";

interface InterpreterStageProps {
  status: SessionStatus;
  errorMessage: string | null;
  onClearError: () => void;
  targetLanguageCode: string;
  onSelectTargetLanguage: (code: string) => void;
  voiceMode: "mirror" | "preset";
  onVoiceModeChange: (mode: "mirror" | "preset") => void;
  selectedVoiceId: string;
  onSelectVoiceId: (id: string) => void;
  voices: VoiceOption[];
  voicesLoading: boolean;
  echoTargetLanguage: boolean;
  onEchoTargetLanguageChange: (val: boolean) => void;
  glossary: GlossaryTerm[];
  onOpenGlossary: () => void;
  micMuted: boolean;
  onToggleMicMute: () => void;
  speakerMuted: boolean;
  onToggleSpeakerMute: () => void;
  speakerVolume: number;
  onSpeakerVolumeChange: (vol: number) => void;
  elapsedSeconds: number;
  segments: TranscriptSegment[];
  draftOriginal: string;
  draftTranslated: string;
  isTranslatorSpeaking: boolean;
  onStartSession: (overrideLangCode?: string) => void;
  onStopSession: () => void;
  onClearTranscript: () => void;
  getAudioLevels: (barCount?: number) => { input: number[]; output: number[] };
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function InterpreterStage({
  status,
  errorMessage,
  onClearError,
  targetLanguageCode,
  onSelectTargetLanguage,
  voiceMode,
  onVoiceModeChange,
  selectedVoiceId,
  onSelectVoiceId,
  voices,
  voicesLoading,
  echoTargetLanguage,
  onEchoTargetLanguageChange,
  glossary,
  onOpenGlossary,
  micMuted,
  onToggleMicMute,
  speakerMuted,
  onToggleSpeakerMute,
  speakerVolume,
  onSpeakerVolumeChange,
  elapsedSeconds,
  segments,
  draftOriginal,
  draftTranslated,
  isTranslatorSpeaking,
  onStartSession,
  onStopSession,
  onClearTranscript,
  getAudioLevels,
}: InterpreterStageProps) {
  const [langSearch, setLangSearch] = useState("");
  const [voiceSearch, setVoiceSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const targetLanguage = useMemo(() => getLanguageByCode(targetLanguageCode), [targetLanguageCode]);
  const activeGlossaryCount = useMemo(
    () => glossary.filter((g) => g.enabled && g.term.trim().length > 0).length,
    [glossary]
  );

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    if (!q) return voices.slice(0, 40);
    return voices
      .filter(
        (v) =>
          v.displayName.toLowerCase().includes(q) ||
          v.id.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          v.gender.toLowerCase().includes(q) ||
          v.accent.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [voiceSearch, voices]);

  // Auto-scroll transcript stream as new turns or fragments arrive
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [segments.length, draftOriginal, draftTranslated]);

  const isLive = status === "live";
  const isConnecting = status === "connecting";
  const hasTranscript = segments.length > 0 || draftOriginal.trim().length > 0 || draftTranslated.trim().length > 0;

  const handleCopySegment = async (seg: TranscriptSegment) => {
    const content = [seg.original, seg.translated].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(seg.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyAll = async () => {
    const lines = segments.map(
      (s) => `[${s.timestamp}]\nOriginal: ${s.original}\n${targetLanguage.name}: ${s.translated}`
    );
    if (draftOriginal.trim() || draftTranslated.trim()) {
      lines.push(`Original: ${draftOriginal.trim()}\n${targetLanguage.name}: ${draftTranslated.trim()}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n\n"));
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportTxt = () => {
    const header = `Parley Live Translation Transcript\nTarget Language: ${targetLanguage.name} (${targetLanguage.code})\nExported: ${new Date().toLocaleString()}\n${"─".repeat(52)}\n\n`;
    const body = segments
      .map((s) => `[${s.timestamp}]\nOriginal: ${s.original}\n${targetLanguage.name}: ${s.translated}`)
      .join("\n\n");
    const blob = new Blob([header + body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `parley-transcript-${targetLanguage.code}-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quickStartLanguages = ["es", "ja", "fr", "hi"];

  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 bg-[#F7F8FA]">
      {/* Left Studio Control Rail */}
      <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E5E7EB] flex flex-col overflow-y-auto">
        {/* Target Language Section */}
        <section className="p-5 border-b border-[#E5E7EB]">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#111827]">Target language</h2>
            <span className="text-xs font-mono text-[#6B7280] tabular-nums">{targetLanguage.code}</span>
          </div>

          <div className="relative mb-3">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              placeholder="Search 75 languages..."
              aria-label="Search target languages"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition-colors"
            />
          </div>

          <div className="max-h-[210px] overflow-y-auto divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-lg">
            {filteredLanguages.length === 0 ? (
              <div className="px-3 py-4 text-xs text-[#6B7280] text-center">No matching language</div>
            ) : (
              filteredLanguages.map((lang) => {
                const selected = lang.code === targetLanguageCode;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onSelectTargetLanguage(lang.code)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? "bg-[#EFF6FF] text-[#1D4ED8] font-medium"
                        : "bg-white text-[#111827] hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <span className="truncate pr-2">
                      {lang.name}
                      <span className={`ml-1.5 text-xs ${selected ? "text-[#3B82F6]" : "text-[#6B7280]"}`}>
                        {lang.nativeName}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-[#6B7280] shrink-0 tabular-nums">{lang.code}</span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Voice Synthesis Section */}
        <section className="p-5 border-b border-[#E5E7EB]">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#111827]">Translated voice</h2>
            <span className="text-xs text-[#6B7280]">
              {voiceMode === "mirror" ? "Voice cloning" : selectedVoiceId}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3F4F6] rounded-lg mb-3">
            <button
              type="button"
              onClick={() => onVoiceModeChange("mirror")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                voiceMode === "mirror"
                  ? "bg-white text-[#111827] shadow-xs"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Mirror speaker
            </button>
            <button
              type="button"
              onClick={() => onVoiceModeChange("preset")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                voiceMode === "preset"
                  ? "bg-white text-[#111827] shadow-xs"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Preset voice
            </button>
          </div>

          {voiceMode === "mirror" ? (
            <p className="text-xs leading-relaxed text-[#6B7280]">
              Preserves each speaker&apos;s natural timbre and cadence when speaking the translated audio.
            </p>
          ) : (
            <div>
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={voiceSearch}
                  onChange={(e) => setVoiceSearch(e.target.value)}
                  placeholder="Filter preset voices..."
                  aria-label="Filter preset voices"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                />
              </div>

              <div className="max-h-[156px] overflow-y-auto divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-lg">
                {voicesLoading ? (
                  <div className="p-3 space-y-2">
                    <div className="h-5 bg-[#F3F4F6] rounded animate-pulse" />
                    <div className="h-5 bg-[#F3F4F6] rounded animate-pulse" />
                    <div className="h-5 bg-[#F3F4F6] rounded animate-pulse" />
                  </div>
                ) : filteredVoices.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-[#6B7280] text-center">No matching voices</div>
                ) : (
                  filteredVoices.map((voice) => {
                    const selected = voice.id === selectedVoiceId;
                    const meta = [voice.gender, voice.accent || voice.languageCode].filter(Boolean).join(" · ");
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        onClick={() => onSelectVoiceId(voice.id)}
                        className={`w-full px-3 py-2 text-left transition-colors ${
                          selected ? "bg-[#EFF6FF]" : "bg-white hover:bg-[#F9FAFB]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-medium truncate ${selected ? "text-[#1D4ED8]" : "text-[#111827]"}`}>
                            {voice.displayName}
                          </span>
                          {meta && <span className="text-[11px] text-[#6B7280] shrink-0 capitalize">{meta}</span>}
                        </div>
                        {voice.description && (
                          <p className="text-[11px] text-[#6B7280] truncate mt-0.5">{voice.description}</p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>

        {/* Session Behavior & Output Controls */}
        <section className="p-5 space-y-5">
          {/* Echo target language toggle */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <label htmlFor="echo-target-toggle" className="text-sm font-medium text-[#111827] block cursor-pointer">
                Echo target language
              </label>
              <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                Leave off to stay silent when someone already speaks {targetLanguage.name}.
              </p>
            </div>
            <button
              id="echo-target-toggle"
              type="button"
              role="switch"
              aria-checked={echoTargetLanguage}
              onClick={() => onEchoTargetLanguageChange(!echoTargetLanguage)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
                echoTargetLanguage ? "bg-[#2563EB]" : "bg-[#D1D5DB]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  echoTargetLanguage ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Output Speaker Volume */}
          <div className="pt-4 border-t border-[#F3F4F6]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-[#111827]">Speaker output</span>
              <span className="text-xs font-mono text-[#6B7280] tabular-nums">
                {speakerMuted ? "Muted" : `${Math.round(speakerVolume * 100)}%`}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleSpeakerMute}
                aria-label={speakerMuted ? "Unmute speaker output" : "Mute speaker output"}
                className="p-2 rounded-lg border border-[#E5E7EB] text-[#374151] hover:bg-[#F9FAFB] transition-colors shrink-0"
              >
                {speakerMuted ? <VolumeX className="w-4 h-4 text-[#DC2626]" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={speakerMuted ? 0 : speakerVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (speakerMuted && val > 0) onToggleSpeakerMute();
                  onSpeakerVolumeChange(val);
                }}
                aria-label="Translated audio speaker volume"
                className="w-full accent-[#2563EB] cursor-pointer"
              />
            </div>
          </div>

          {/* Glossary shortcut */}
          <div className="pt-4 border-t border-[#F3F4F6] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#111827]">Glossary guidance</div>
              <div className="text-xs text-[#6B7280] mt-0.5">
                {activeGlossaryCount === 0
                  ? "No custom terms active"
                  : `${activeGlossaryCount} active ${activeGlossaryCount === 1 ? "term" : "terms"}`}
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenGlossary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Manage
            </button>
          </div>
        </section>
      </aside>

      {/* Main Live Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
        {/* Stage Header Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#E5E7EB] bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-medium text-[#4B5563] whitespace-nowrap">Auto-detect speech</span>
            <ArrowRight className="w-4 h-4 text-[#9CA3AF] shrink-0" />
            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="text-lg font-semibold text-[#111827] tracking-tight truncate">
                {targetLanguage.name}
              </h1>
              <span className="text-sm text-[#6B7280] truncate">{targetLanguage.nativeName}</span>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            {isLive && (
              <div className="flex items-center gap-2 text-xs font-medium text-[#16A34A]">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
                <span>Live</span>
              </div>
            )}
            {isConnecting && (
              <div className="flex items-center gap-2 text-xs font-medium text-[#2563EB]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Connecting</span>
              </div>
            )}
            <div className="text-xs font-mono text-[#6B7280] tabular-nums">
              {formatDuration(elapsedSeconds)}
            </div>
          </div>
        </div>

        {/* Real-time Dual-Channel Acoustic Meter */}
        <AudioMeterBar
          active={isLive}
          micMuted={micMuted}
          speakerMuted={speakerMuted}
          isTranslatorSpeaking={isTranslatorSpeaking}
          getAudioLevels={getAudioLevels}
        />

        {/* Error Notice */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-4 px-6 py-3.5 bg-[#FEF2F2] border-b border-[#FECACA] text-[#991B1B]"
          >
            <div className="flex items-start gap-2.5 text-sm">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={onClearError}
              className="text-xs font-medium text-[#991B1B] hover:underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Dual-Pane Transcript Stream */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {!hasTranscript && !isLive && !isConnecting ? (
            <div className="h-full flex flex-col items-center justify-center px-6 py-16 text-center max-w-2xl mx-auto">
              <BrandLogo size="lg" className="mb-6 shadow-xs" />
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#111827] tracking-tight text-balance">
                Real-time speech translation, ready when you speak
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#4B5563] max-w-lg leading-relaxed">
                Speak naturally in any language. Parley translates your voice aloud into {targetLanguage.name} and
                streams synchronized transcripts side by side.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onStartSession()}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                >
                  <Mic className="w-4 h-4" />
                  Start translating into {targetLanguage.name}
                </button>
              </div>

              <div className="mt-10 pt-8 border-t border-[#E5E7EB] w-full">
                <p className="text-xs text-[#6B7280] mb-3">Quick start with a popular target language</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {quickStartLanguages.map((code) => {
                    const lang = getLanguageByCode(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onStartSession(code)}
                        className="px-3.5 py-2 text-xs font-medium text-[#374151] bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {lang.name} · {lang.nativeName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="min-h-full flex flex-col">
              {/* Column Headers */}
              <div className="sticky top-0 z-10 grid grid-cols-1 md:grid-cols-2 border-b border-[#E5E7EB] bg-[#FAFAFB] text-xs font-medium text-[#6B7280]">
                <div className="px-6 py-2.5 md:border-r border-[#E5E7EB]">Original speech</div>
                <div className="px-6 py-2.5 hidden md:block">Translated ({targetLanguage.name})</div>
              </div>

              {/* Waiting for first spoken words while live */}
              {!hasTranscript && (isLive || isConnecting) && (
                <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
                  <p className="text-base font-medium text-[#111827]">
                    {isConnecting ? "Opening live interpreter channel..." : "Listening — speak naturally"}
                  </p>
                  <p className="mt-1.5 text-sm text-[#6B7280]">
                    {isConnecting
                      ? "Preparing 16 kHz microphone stream and 24 kHz translated audio playback."
                      : `Your speech will be translated into ${targetLanguage.name} in real time.`}
                  </p>
                </div>
              )}

              {/* Finalized Segments */}
              <div className="divide-y divide-[#E5E7EB]">
                {segments.map((seg) => (
                  <div
                    key={seg.id}
                    className="group grid grid-cols-1 md:grid-cols-2 hover:bg-[#FAFAFB] transition-colors"
                  >
                    <div className="px-6 py-4 md:border-r border-[#E5E7EB]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-mono text-[#9CA3AF] tabular-nums">{seg.timestamp}</span>
                        <span className="text-[11px] text-[#9CA3AF] md:hidden">Original</span>
                      </div>
                      <p className="text-[15px] leading-relaxed text-[#374151]">
                        {seg.original || <span className="text-[#9CA3AF] italic">Spoken audio</span>}
                      </p>
                    </div>

                    <div className="px-6 py-4 flex items-start justify-between gap-3 bg-[#FBFDFE] md:bg-transparent">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[#2563EB] mb-1 md:hidden">{targetLanguage.name}</div>
                        <p className="text-[15px] leading-relaxed font-medium text-[#111827]">
                          {seg.translated || <span className="text-[#9CA3AF] italic">Translating...</span>}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopySegment(seg)}
                        aria-label="Copy translation segment"
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition-all shrink-0"
                      >
                        {copiedId === seg.id ? (
                          <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}

                {/* Live Streaming In-Progress Utterance */}
                {(draftOriginal.trim() || draftTranslated.trim()) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 bg-[#F8FAFF]">
                    <div className="px-6 py-4 md:border-r border-[#E5E7EB]">
                      <div className="text-[11px] font-mono text-[#2563EB] mb-1">Live input</div>
                      <p className="text-[15px] leading-relaxed text-[#374151]">
                        {draftOriginal || <span className="text-[#9CA3AF]">Listening...</span>}
                      </p>
                    </div>
                    <div className="px-6 py-4">
                      <div className="text-[11px] font-mono text-[#2563EB] mb-1">Live translation</div>
                      <p className="text-[15px] leading-relaxed font-medium text-[#111827]">
                        {draftTranslated || <span className="text-[#9CA3AF]">Translating...</span>}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div ref={scrollEndRef} className="h-4 shrink-0" />
            </div>
          )}
        </div>

        {/* Bottom Studio Action Dock */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-t border-[#E5E7EB] bg-[#FAFAFB]">
          <div className="flex items-center gap-2.5">
            {isLive || isConnecting ? (
              <>
                <button
                  type="button"
                  onClick={onStopSession}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  End session
                </button>
                <button
                  type="button"
                  onClick={onToggleMicMute}
                  disabled={!isLive}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    micMuted
                      ? "bg-[#FEF2F2] text-[#DC2626] border-[#FECACA] hover:bg-[#FEE2E2]"
                      : "bg-white text-[#111827] border-[#E5E7EB] hover:bg-[#F3F4F6]"
                  }`}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {micMuted ? "Unmute mic" : "Mute mic"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStartSession()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                Start live session
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAll()}
              disabled={!hasTranscript}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {copiedAll ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedAll ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={handleExportTxt}
              disabled={segments.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export .txt
            </button>
            <button
              type="button"
              onClick={onClearTranscript}
              disabled={!hasTranscript}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
