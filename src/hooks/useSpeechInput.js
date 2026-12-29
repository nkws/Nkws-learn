import { useCallback, useEffect, useRef, useState } from "react";

// Mandarin speech-to-text through the browser's own recogniser.
//
// iPad Safari's recogniser is unreliable (WebKit bugs 321436 and 225298): it
// can start, show the mic, and then never report a result, an error or an end,
// above all after speech playback or after a session was cut short. So:
//   - each attempt uses a fresh recogniser and is left to end by itself;
//   - it starts right after a short spoken cue, which developers report helps
//     on affected versions. If that attempt fails, the next one starts straight
//     from the tap instead, in case the cue is what broke it;
//   - timers end an attempt that goes silent, and two failures in a row tell
//     the screen to offer the keyboard's own mic instead.
const NO_SPEECH_MS = 10_000; // nothing recognised at all
const SETTLED_MS = 2_500;    // words stopped changing: the child has finished
const GRACE_MS = 1_500;      // time for the recogniser to end by itself
const CUE_MAX_MS = 1_800;    // the cue's end event sometimes never fires
const MAX_FAILURES = 2;

const Recogniser = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function useSpeechInput({ speakCue, onText }) {
  const [state, setState] = useState("idle"); // idle | cue | listening
  const [interim, setInterim] = useState("");
  const [failure, setFailure] = useState(null); // null | "unheard" | "blocked"
  const [failures, setFailures] = useState(0);
  const session = useRef(null);
  const latest = useRef({ speakCue, onText });

  useEffect(() => { latest.current = { speakCue, onText }; });

  const clearTimers = (s) => { clearTimeout(s.timer); clearTimeout(s.grace); };

  // Ends the attempt for the screen. The recogniser itself gets GRACE_MS to
  // end naturally before it is stopped.
  const finish = useCallback((s, reason) => {
    if (s.done) return;
    s.done = true;
    clearTimers(s);
    if (session.current === s) session.current = null;
    if (s.recogniser && !s.ended) {
      s.grace = setTimeout(() => { if (!s.ended) { try { s.recogniser.stop(); } catch { /* already stopped */ } } }, GRACE_MS);
    }
    setState("idle");
    setInterim("");
    if (reason === "cancelled") return;
    const text = s.text.trim();
    if (text) {
      setFailure(null);
      setFailures(0);
      latest.current.onText(text);
    } else {
      setFailure(reason === "blocked" ? "blocked" : "unheard");
      setFailures((n) => (reason === "blocked" ? MAX_FAILURES : n + 1));
    }
  }, []);

  const listen = useCallback((s) => {
    if (s.done || s.recogniser) return;
    clearTimers(s);
    const r = new (Recogniser())();
    s.recogniser = r;
    r.lang = "zh-CN";
    r.continuous = false;
    r.interimResults = true;
    r.onresult = (e) => {
      if (s.done) return;
      s.text = Array.from(e.results, (res) => res[0].transcript).join("");
      setInterim(s.text);
      clearTimeout(s.timer);
      s.timer = setTimeout(() => finish(s), SETTLED_MS);
    };
    r.onerror = (e) => {
      const blocked = e.error === "not-allowed" || e.error === "service-not-allowed";
      finish(s, blocked && !s.cued ? "blocked" : undefined);
    };
    r.onend = () => { s.ended = true; clearTimeout(s.grace); finish(s); };
    s.timer = setTimeout(() => finish(s), NO_SPEECH_MS);
    try {
      r.start();
      setState("listening");
    } catch {
      s.ended = true;
      finish(s);
    }
  }, [finish]);

  const start = useCallback(() => {
    if (session.current || !Recogniser()) return;
    const s = { text: "", done: false, ended: false, recogniser: null, cued: failures % 2 === 0 };
    session.current = s;
    setFailure(null);
    if (!s.cued) { listen(s); return; }
    setState("cue");
    s.timer = setTimeout(() => listen(s), CUE_MAX_MS);
    latest.current.speakCue(() => listen(s));
  }, [failures, listen]);

  const done = useCallback(() => { if (session.current) finish(session.current); }, [finish]);
  const cancel = useCallback(() => { if (session.current) finish(session.current, "cancelled"); }, [finish]);

  useEffect(() => () => {
    const s = session.current;
    if (s) { s.done = true; clearTimers(s); try { s.recogniser?.abort(); } catch { /* not running */ } }
  }, []);

  return {
    supported: Boolean(Recogniser()), state, interim, failure,
    useKeyboard: failures >= MAX_FAILURES, start, done, cancel,
  };
}
