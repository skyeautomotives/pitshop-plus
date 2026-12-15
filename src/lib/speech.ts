// Speech to text. When OpenAI speech is turned on (the server has an OpenAI key), the app
// records what is said and the server turns it into text, on the website and both apps.
// Otherwise it uses the browser's own speech recognition on the website (Chrome, Edge) and
// the phone's speech recognition in the Android app; the Windows app then has the keyboard's mic.
import { isAndroidApp, isNativeApp } from "./platform";
import { supabase } from "./supabase";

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

function canRecord(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

// Whether OpenAI speech is on: asked once, then remembered for this run of the app.
let cloud: boolean | null = null;
let cloudCheck: Promise<boolean> | null = null;
const cloudListeners = new Set<() => void>();

/** Asks the server once whether OpenAI speech is on. */
export function checkCloudSpeech(): Promise<boolean> {
  if (!cloudCheck) {
    cloudCheck = (async () => {
      try {
        if (!canRecord()) return false;
        const { data, error } = await supabase.functions.invoke("transcribe", { body: { check: true } });
        return !error && (data as { enabled?: boolean } | null)?.enabled === true;
      } catch {
        return false;
      }
    })().then((on) => {
      cloud = on;
      cloudListeners.forEach((f) => f());
      // Ask again next time if it was off, in case it is turned on later.
      if (!on) cloudCheck = null;
      return on;
    });
  }
  return cloudCheck;
}

/** Calls `f` when the answer to "is OpenAI speech on" arrives. */
export function onCloudSpeech(f: () => void): () => void {
  cloudListeners.add(f);
  return () => cloudListeners.delete(f);
}

export function canListen(): boolean {
  return cloud === true || isAndroidApp || ctor() !== null;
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
  /** Called when the recording is done and is being turned into text. */
  onWorking?: () => void;
}

/** Starts listening. Returns a function that stops it. */
export function listen(opts: ListenOptions): () => void {
  if (cloud === true) return listenCloud(opts);
  return isAndroidApp ? listenAndroid(opts) : listenWeb(opts);
}

/** How long a quiet spell ends the recording, and the longest recording. */
const PAUSE_MS = 2500;
const NOTHING_MS = 8000;
const MAX_MS = 90_000;

/**
 * Records until the person stops speaking (or taps stop), then sends the recording to the
 * server, which turns it into text with OpenAI.
 */
function listenCloud({ lang, onText, onEnd, onError, onWorking }: ListenOptions): () => void {
  let stopped = false;
  let finish: () => void = () => {
    stopped = true;
  };

  void (async () => {
    let stream: MediaStream | null = null;
    let audio: AudioContext | null = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        onError((e as { name?: string })?.name === "NotAllowedError" ? "blocked" : "failed");
        return;
      }
      if (stopped) return;

      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported?.(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start(250);

      // Stop after a quiet spell. The shop may be noisy, so "quiet" is measured
      // against the quietest sound heard so far, not a fixed level.
      let spoke = false;
      try {
        audio = new AudioContext();
        const meter = audio.createAnalyser();
        meter.fftSize = 1024;
        audio.createMediaStreamSource(stream).connect(meter);
        const buf = new Float32Array(meter.fftSize);
        const started = Date.now();
        let floor = Infinity;
        let peak = 0;
        let lastLoud = started;
        const timer = window.setInterval(() => {
          meter.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          const level = Math.sqrt(sum / buf.length);
          floor = Math.min(floor * 1.002 + 1e-6, Math.max(level, 1e-4));
          peak = Math.max(peak, level);
          const now = Date.now();
          // Speech is well above the background; it may start the moment the mic opens.
          spoke = peak > floor * 3 + 0.01;
          if (level >= floor + (peak - floor) * 0.2) lastLoud = now;
          if ((spoke && now - lastLoud > PAUSE_MS) || (!spoke && now - started > NOTHING_MS) || now - started > MAX_MS) finish();
        }, 100);
        void done.then(() => clearInterval(timer));
      } catch {
        // No sound meter: the person taps stop, or it ends at the longest time.
        spoke = true;
        const t = window.setTimeout(() => finish(), MAX_MS);
        void done.then(() => clearTimeout(t));
      }

      finish = () => {
        stopped = true;
        if (rec.state !== "inactive") rec.stop();
      };
      if (stopped) finish();
      await done;
      stream.getTracks().forEach((t) => t.stop());

      const blob = new Blob(chunks, { type: rec.mimeType || type || "audio/webm" });
      if (!spoke || blob.size < 2000) {
        onError("no-speech");
        return;
      }
      onWorking?.();
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      const form = new FormData();
      form.append("audio", new File([blob], `speech.${ext}`, { type: blob.type }));
      form.append("lang", lang.startsWith("ml") ? "ml" : "en");
      const { data, error } = await supabase.functions.invoke("transcribe", { body: form });
      const text = String((data as { text?: string } | null)?.text ?? "").trim();
      if (error) onError("failed");
      else if (!text) onError("no-speech");
      else onText(text);
    } catch {
      onError("failed");
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      void audio?.close().catch(() => {});
      onEnd();
    }
  })();

  return () => finish();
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
