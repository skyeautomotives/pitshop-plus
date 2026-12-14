// Speech to text with the browser's own speech recognition (free, no key).
// Chrome and Edge on the website have it. The Windows and Android apps' web views
// don't, so there the person speaks with their keyboard's mic instead.
import { isNativeApp } from "./platform";

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (isNativeApp || typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function canListen(): boolean {
  return ctor() !== null;
}

export type ListenError = "blocked" | "no-speech" | "failed";

export interface ListenOptions {
  /** "ml-IN" or "en-IN". */
  lang: string;
  /** Everything heard so far in this session (final and still changing). */
  onText: (text: string) => void;
  onEnd: () => void;
  onError: (e: ListenError) => void;
}

/** Starts listening. Returns a function that stops it. */
export function listen({ lang, onText, onEnd, onError }: ListenOptions): () => void {
  const C = ctor();
  if (!C) {
    onError("failed");
    onEnd();
    return () => {};
  }
  const rec = new C();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    const parts: string[] = [];
    for (let i = 0; i < e.results.length; i++) parts.push(e.results[i][0].transcript.trim());
    onText(parts.filter(Boolean).join(" "));
  };
  rec.onerror = (e) => {
    if (e.error === "aborted") return;
    onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : e.error === "no-speech" ? "no-speech" : "failed");
  };
  rec.onend = onEnd;
  try {
    rec.start();
  } catch {
    onError("failed");
    onEnd();
  }
  return () => rec.stop();
}
