import { useMemo, useState } from "react";
import { Check, Copy, Download, Mic, Search, Trash2 } from "lucide-react";
import { SavedSession } from "../types";

interface TranscriptsViewProps {
  sessions: SavedSession[];
  onDeleteSession: (id: string) => void;
  onOpenInterpreter: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function TranscriptsView({ sessions, onDeleteSession, onOpenInterpreter }: TranscriptsViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.targetLanguageName.toLowerCase().includes(q) ||
        s.targetLanguageCode.toLowerCase().includes(q) ||
        s.segments.some(
          (seg) => seg.original.toLowerCase().includes(q) || seg.translated.toLowerCase().includes(q)
        )
    );
  }, [searchQuery, sessions]);

  const activeSession = useMemo(() => {
    if (filteredSessions.length === 0) return null;
    return filteredSessions.find((s) => s.id === selectedId) ?? filteredSessions[0];
  }, [filteredSessions, selectedId]);

  const handleCopySession = async (session: SavedSession) => {
    const text = session.segments
      .map((s) => `[${s.timestamp}]\nOriginal: ${s.original}\n${session.targetLanguageName}: ${s.translated}`)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(session.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportSession = (session: SavedSession) => {
    const header = `Parley Session Transcript\nDate: ${new Date(session.startedAt).toLocaleString()}\nTarget Language: ${session.targetLanguageName} (${session.targetLanguageCode})\nVoice: ${session.voiceLabel}\n${"─".repeat(52)}\n\n`;
    const body = session.segments
      .map((s) => `[${s.timestamp}]\nOriginal: ${s.original}\n${session.targetLanguageName}: ${s.translated}`)
      .join("\n\n");
    const blob = new Blob([header + body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `parley-${session.targetLanguageCode}-${session.startedAt.slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (sessions.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center bg-white">
        <h1 className="text-2xl font-semibold text-[#111827] tracking-tight">No saved transcripts yet</h1>
        <p className="mt-2.5 text-sm text-[#4B5563] max-w-md leading-relaxed">
          Completed live translation sessions are automatically saved here so you can search, review, copy, or export
          bilingual transcripts anytime.
        </p>
        <button
          type="button"
          onClick={onOpenInterpreter}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          Open live interpreter
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 bg-white">
      {/* Session List Sidebar */}
      <aside className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] flex flex-col min-h-0">
        <div className="p-4 border-b border-[#E5E7EB]">
          <div className="flex items-baseline justify-between mb-3">
            <h1 className="text-base font-semibold text-[#111827]">Saved sessions</h1>
            <span className="text-xs font-mono text-[#6B7280] tabular-nums">{filteredSessions.length}</span>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search transcripts..."
              aria-label="Search saved transcripts"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB]">
          {filteredSessions.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#6B7280]">No sessions match your search.</div>
          ) : (
            filteredSessions.map((session) => {
              const selected = activeSession?.id === session.id;
              const preview = session.segments[0]?.translated || session.segments[0]?.original || "";
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => setSelectedId(session.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected ? "bg-[#EFF6FF]" : "bg-white hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm font-medium truncate ${selected ? "text-[#1D4ED8]" : "text-[#111827]"}`}>
                      {session.targetLanguageName}
                    </span>
                    <span className="text-[11px] font-mono text-[#6B7280] shrink-0 tabular-nums">
                      {new Date(session.startedAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#6B7280] flex items-center gap-1.5 font-mono tabular-nums">
                    <span>{formatDuration(session.durationSeconds)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {session.segments.length} {session.segments.length === 1 ? "turn" : "turns"}
                    </span>
                  </div>
                  {preview && <p className="mt-1.5 text-xs text-[#4B5563] line-clamp-2">{preview}</p>}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Session Detail Pane */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {activeSession ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#E5E7EB]">
              <div>
                <h2 className="text-lg font-semibold text-[#111827]">
                  Translated to {activeSession.targetLanguageName}
                </h2>
                <div className="mt-1 text-xs text-[#6B7280] flex flex-wrap items-center gap-2 tabular-nums">
                  <span>{new Date(activeSession.startedAt).toLocaleString()}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(activeSession.durationSeconds)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Voice: {activeSession.voiceLabel}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopySession(activeSession)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6] transition-colors whitespace-nowrap"
                >
                  {copiedId === activeSession.id ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === activeSession.id ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSession(activeSession)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export .txt
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSession(activeSession.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DC2626] bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="sticky top-0 grid grid-cols-1 md:grid-cols-2 border-b border-[#E5E7EB] bg-[#FAFAFB] text-xs font-medium text-[#6B7280]">
                <div className="px-6 py-2.5 md:border-r border-[#E5E7EB]">Original speech</div>
                <div className="px-6 py-2.5 hidden md:block">Translated ({activeSession.targetLanguageName})</div>
              </div>
              <div className="divide-y divide-[#E5E7EB]">
                {activeSession.segments.map((seg) => (
                  <div key={seg.id} className="grid grid-cols-1 md:grid-cols-2">
                    <div className="px-6 py-4 md:border-r border-[#E5E7EB]">
                      <div className="text-[11px] font-mono text-[#9CA3AF] tabular-nums mb-1">{seg.timestamp}</div>
                      <p className="text-sm leading-relaxed text-[#374151]">{seg.original || "—"}</p>
                    </div>
                    <div className="px-6 py-4">
                      <p className="text-sm leading-relaxed font-medium text-[#111827]">{seg.translated || "—"}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
