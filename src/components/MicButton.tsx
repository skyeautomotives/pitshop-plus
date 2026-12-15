import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLang, useT } from "../i18n";
import { isAndroidApp } from "../lib/platform";
import { canListen, checkCloudSpeech, listen, onCloudSpeech, voiceLang } from "../lib/speech";

export function MicIcon({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

/** Whether voice can be used here; becomes true once OpenAI speech is found to be on. */
export function useCanListen(): boolean {
  const [can, setCan] = useState(canListen);
  useEffect(() => {
    const off = onCloudSpeech(() => setCan(canListen()));
    void checkCloudSpeech();
    return () => {
      off();
    };
  }, []);
  return can;
}

// Only one field listens at a time.
let stopActive: (() => void) | null = null;

/**
 * A small mic beside a field. Tap, speak, and the field gets what was heard
 * (turned into a number, phone or vehicle number by `onHeard`).
 * With `append`, the words are added after what the field already has.
 */
export default function MicButton({ label, onHeard, append }: { label: string; onHeard: (heard: string) => void; append?: string }) {
  const { t } = useT();
  const [appLang] = useLang();
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState(false);
  const can = useCanListen();
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      if (stopRef.current) {
        stopRef.current();
        if (stopActive === stopRef.current) stopActive = null;
      }
    },
    [],
  );

  if (!can) return null;

  function start() {
    stopActive?.();
    const base = append?.trim() ?? "";
    setListening(true);
    const stop = listen({
      lang: voiceLang(appLang),
      onText: (heard) => onHeard(base ? `${base}${/[.,;!?]$/.test(base) ? "" : ","} ${heard}` : heard),
      onWorking: () => setWorking(true),
      onEnd: () => {
        setListening(false);
        setWorking(false);
        if (stopActive === stop) stopActive = null;
        stopRef.current = null;
      },
      onError: (e) => {
        if (e === "no-speech") return;
        window.alert(e === "blocked" ? t(isAndroidApp ? "voice.blockedApp" : "voice.blocked") : t("voice.failed"));
      },
    });
    stopRef.current = stop;
    stopActive = stop;
  }

  return (
    <button
      type="button"
      className={`mic-btn${listening ? " listening" : ""}`}
      aria-pressed={listening}
      aria-label={working ? t("voice.working") : listening ? t("voice.listening") : t("voice.speakInto", { field: label })}
      title={working ? t("voice.working") : listening ? t("voice.listening") : t("voice.speakInto", { field: label })}
      onClick={() => (listening ? stopRef.current?.() : start())}
    >
      <MicIcon size={18} />
    </button>
  );
}

/** A field's input with a mic beside it. */
export function WithMic({ children, mic }: { children: ReactNode; mic: ReactNode }) {
  return (
    <div className="with-mic">
      {children}
      {mic}
    </div>
  );
}
