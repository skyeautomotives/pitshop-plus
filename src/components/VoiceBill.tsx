import { useEffect, useMemo, useRef, useState } from "react";
import { useLang, useT } from "../i18n";
import { knownItems } from "../lib/api";
import { formatINR } from "../lib/money";
import { isAndroidApp } from "../lib/platform";
import { canListen, listen, type ListenError } from "../lib/speech";
import {
  isEmptyVoiceBill,
  isEmptyVoiceComplaint,
  parseVoiceBill,
  parseVoiceComplaint,
  type KnownItem,
  type VoiceBill as Parsed,
  type VoiceComplaint,
} from "../lib/voiceBill";

const LANG_KEY = "pitstop:voice-lang";
type SpeechLang = "en-IN" | "ml-IN";

function savedLang(appLang: string): SpeechLang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en-IN" || v === "ml-IN") return v;
  } catch {
    /* storage unavailable */
  }
  return appLang === "ml" ? "ml-IN" : "en-IN";
}

function rupees(v: string): string {
  const n = Number(v);
  return Number.isFinite(n) ? formatINR(Math.round(n * 100)) : v;
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

type Props =
  | { kind: "bill"; sale: boolean; onApply: (v: Parsed) => void }
  | { kind: "complaint"; onApply: (v: VoiceComplaint) => void };

/** Speak a bill or complaint: what was heard is shown, can be corrected, and fills the form only on a tap. */
export default function VoiceBill(props: Props) {
  const bill = props.kind === "bill";
  const { t } = useT();
  const [appLang] = useLang();
  const [open, setOpen] = useState(false);
  const [lang, setLangState] = useState<SpeechLang>(() => savedLang(appLang));
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<ListenError | null>(null);
  const [done, setDone] = useState(false);
  const [known, setKnown] = useState<KnownItem[]>([]);
  const stopRef = useRef<(() => void) | null>(null);
  const supported = useMemo(canListen, []);

  useEffect(() => {
    if (!open || !bill) return;
    let live = true;
    knownItems()
      .then((k) => live && setKnown(k))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, bill]);

  useEffect(() => () => stopRef.current?.(), []);

  const parsed = useMemo(() => parseVoiceBill(text, known), [text, known]);
  const complaint = useMemo(() => parseVoiceComplaint(text), [text]);
  const empty = bill ? isEmptyVoiceBill(parsed) : isEmptyVoiceComplaint(complaint);

  function chooseLang(l: SpeechLang) {
    stopRef.current?.();
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* storage unavailable */
    }
  }

  function start() {
    setError(null);
    setDone(false);
    const before = text.trim();
    setListening(true);
    stopRef.current = listen({
      lang,
      onText: (heard) => setText(before ? `${before} ${heard}` : heard),
      onEnd: () => {
        setListening(false);
        stopRef.current = null;
      },
      onError: setError,
    });
  }

  function stop() {
    stopRef.current?.();
  }

  function openPanel() {
    setOpen(true);
    setDone(false);
    if (supported) start();
  }

  function close() {
    stop();
    setOpen(false);
  }

  function fill() {
    stop();
    if (props.kind === "bill") props.onApply(parsed);
    else props.onApply(complaint);
    setText("");
    setOpen(false);
    setDone(true);
  }

  if (!open) {
    return (
      <section className="card voice-card">
        <div className="voice-start">
          <button type="button" className="btn btn-secondary voice-mic" onClick={openPanel}>
            <MicIcon />
            {t(bill ? "voice.start" : "voice.complaintStart")}
          </button>
          <p className="hint">{t(bill ? "voice.intro" : "voice.complaintIntro")}</p>
        </div>
        {done && (
          <p className="alert alert-info" role="status">
            {t(bill ? "voice.filled" : "voice.complaintFilled")}
          </p>
        )}
      </section>
    );
  }

  const rows: [string, string][] = [];
  const who = bill ? parsed : complaint;
  if (who.vehicleReg) rows.push([t("customer.vehicleReg"), who.vehicleReg]);
  if (who.customerName) rows.push([t("customer.name"), who.customerName]);
  if (who.phone) rows.push([t("customer.phone"), who.phone]);
  if (!bill) {
    if (complaint.vehicleName) rows.push([t("complaint.vehicleName"), complaint.vehicleName]);
    if (complaint.odometerKm) rows.push([t("complaint.km"), complaint.odometerKm]);
    if (complaint.description) rows.push([t("complaint.otherProblems"), complaint.description]);
    if (complaint.advance) rows.push([t("complaint.advance"), rupees(complaint.advance)]);
  }
  if (bill) for (const i of parsed.items)
    rows.push([i.description, `${i.quantity !== "1" ? `${i.quantity} × ` : ""}${rupees(i.price)}${i.known ? ` (${t("voice.known")})` : ""}`]);
  if (props.kind === "bill" && parsed.labour && !props.sale) rows.push([t("bill.labourCharge"), rupees(parsed.labour)]);
  if (bill && parsed.painting) rows.push([t("bill.painting"), rupees(parsed.painting)]);
  if (bill && parsed.washing) rows.push([t("bill.washing"), rupees(parsed.washing)]);
  if (bill && parsed.discount)
    rows.push([t("bill.discount"), parsed.discount.mode === "percent" ? `${parsed.discount.value}%` : rupees(parsed.discount.value)]);

  return (
    <section className="card voice-card" aria-label={t(bill ? "voice.title" : "voice.complaintTitle")}>
      <h2>{t(bill ? "voice.title" : "voice.complaintTitle")}</h2>
      <div className="voice-controls">
        <div className="segmented segmented-sm" role="group" aria-label={t("voice.language")}>
          {(
            [
              ["en-IN", "English"],
              ["ml-IN", "മലയാളം"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={lang === id} onClick={() => chooseLang(id)} disabled={listening}>
              {label}
            </button>
          ))}
        </div>
        {supported && (
          <button
            type="button"
            className={`btn voice-mic${listening ? " btn-primary listening" : " btn-secondary"}`}
            aria-pressed={listening}
            onClick={listening ? stop : start}
          >
            <MicIcon />
            {listening ? t("voice.listening") : t("voice.tapToSpeak")}
          </button>
        )}
      </div>
      {!supported && <p className="hint">{t("voice.keyboardMic")}</p>}
      {error && (
        <p className="alert alert-error" role="alert">
          {error === "blocked" ? t(isAndroidApp ? "voice.blockedApp" : "voice.blocked") : error === "no-speech" ? t("voice.noSpeech") : t("voice.failed")}
        </p>
      )}
      <div className="field">
        <label htmlFor="f-voiceText">{t("voice.heard")}</label>
        <textarea
          id="f-voiceText"
          rows={3}
          value={text}
          lang={lang === "ml-IN" ? "ml" : "en"}
          placeholder={t(bill ? "voice.example" : "voice.complaintExample")}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
      </div>
      {text.trim() !== "" &&
        (empty ? (
          <p className="hint">{t("voice.nothing")}</p>
        ) : (
          <div className="voice-preview">
            <h3>{t("voice.willFill")}</h3>
            <dl>
              {rows.map(([k, v], n) => (
                <div key={n}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      {bill && parsed.leftover.length > 0 && <p className="hint">{t("voice.notUnderstood", { words: parsed.leftover.join(", ") })}</p>}
      <div className="voice-actions">
        <button type="button" className="btn btn-primary" onClick={fill} disabled={empty}>
          {t(bill ? "voice.fill" : "voice.complaintFill")}
        </button>
        <button type="button" className="btn btn-outline" onClick={close}>
          {t("voice.close")}
        </button>
      </div>
    </section>
  );
}
