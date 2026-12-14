export type WorkspaceView = "interpreter" | "transcripts" | "glossary" | "languages";

export type SessionStatus = "idle" | "connecting" | "live" | "error";

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  region: string;
  featured?: boolean;
}

export interface VoiceOption {
  id: string;
  displayName: string;
  description: string;
  gender: string;
  languageCode: string;
  accent: string;
}

export interface TranscriptSegment {
  id: string;
  timestamp: string;
  original: string;
  translated: string;
}

export interface SavedSession {
  id: string;
  startedAt: string;
  durationSeconds: number;
  targetLanguageCode: string;
  targetLanguageName: string;
  voiceLabel: string;
  segments: TranscriptSegment[];
}

export interface GlossaryTerm {
  id: string;
  term: string;
  preferred: string;
  note: string;
  enabled: boolean;
}
