// Speech to text, free and with no key: the browser's own speech recognition on the
// website (Chrome, Edge), and the phone's speech recognition in the Android app.
// The Windows app's web view has neither, so there the person uses the keyboard's mic.
import { isAndroidApp, isNativeApp } from "./platform";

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

/** Voice is switched off in the app for now. Set to true to bring the mics back. */
export const VOICE_ENABLED = false;

export function canListen(): boolean {
  if (!VOICE_ENABLED) return false;
  return isAndroidApp || ctor() !== null;
}

const LANG_KEY = "pitstop:voice-lang";
export type SpeechLang = "en-IN" | "ml-IN";

/** The language the person last chose to speak in, else the app's language. */
export function voiceLang(appLang: string): SpeechLang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en-IN" || v === "ml-IN") return v;
  } catch {
    /* storage unavailable */
  }
  return appLang === "ml" ? "ml-IN" : "en-IN";
}

export function setVoiceLang(l: SpeechLang) {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* storage unavailable */
  }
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
export function listen(opts: ListenOptions): () => void {
  return isAndroidApp ? listenAndroid(opts) : listenWeb(opts);
}

function listenWeb({ lang, onText, onEnd, onError }: ListenOptions): () => void {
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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The phone stops listening after each pause, so it is started again until the person
 * taps stop (or stays quiet twice in a row). Text from each part is joined.
 */
function listenAndroid({ lang, onText, onEnd, onError }: ListenOptions): () => void {
  let stopped = false;
  let heard = "";
  let current = "";
  let quiet = 0;
  const emit = () => onText([heard, current].filter(Boolean).join(" "));

  void (async () => {
    let plugin: typeof import("@capacitor-community/speech-recognition").SpeechRecognition | null = null;
    try {
      plugin = (await import("@capacitor-community/speech-recognition")).SpeechRecognition;
      if (!(await plugin.available()).available) throw new Error("unavailable");
      let perm = await plugin.checkPermissions();
      if (perm.speechRecognition !== "granted") perm = await plugin.requestPermissions();
      if (perm.speechRecognition !== "granted") {
        onError("blocked");
        return;
      }
      await plugin.removeAllListeners();
      await plugin.addListener("partialResults", (d) => {
        if (d.matches?.[0]) {
          current = d.matches[0];
          emit();
        }
      });
      while (!stopped) {
        current = "";
        await plugin.start({ language: lang, partialResults: true, popup: false, maxResults: 1 });
        await wait(500);
        while ((await plugin.isListening()).listening) await wait(300);
        // The final words arrive just after listening stops.
        await wait(800);
        if (current.trim()) {
          heard = [heard, current.trim()].filter(Boolean).join(" ");
          current = "";
          quiet = 0;
        } else if (++quiet >= 2) break;
      }
      if (!heard) onError("no-speech");
    } catch {
      onError("failed");
    } finally {
      await plugin?.removeAllListeners().catch(() => {});
      onEnd();
    }
  })();

  return () => {
    stopped = true;
    // stop() never answers on Android, so don't wait for it.
    void import("@capacitor-community/speech-recognition").then((m) => m.SpeechRecognition.stop()).catch(() => {});
  };
}
