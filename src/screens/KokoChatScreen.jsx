import { useCallback, useEffect, useRef, useState } from "react";
import { useTTS } from "../hooks/useSpeech";
import { useSpeechInput } from "../hooks/useSpeechInput";
import { KOKO_TOPICS, MAX_CHILD_CHARS } from "../data/kokoTopics";
import { sendToKoko } from "../utils/kokoChat";

// 和Koko聊天 — the child taps, speaks Mandarin, checks what was heard, sends it,
// and Koko answers aloud. Typing (or the iPad keyboard's own mic) always works
// as the other way in.
const ERRORS = {
  try_again: "Koko没听到，请再试一次。 Koko couldn't answer. Please try again.",
  daily_limit: "今天聊完了，明天再来！ That's all for today. Come back tomorrow!",
  chat_over: "这次聊完了！ This chat has finished.",
};

function KokoBubble({ message, pinyin, showEnglish, onSpeak }) {
  return (
    <div className="chat-bubble-row koko">
      <span className="avatar">🦊</span>
      <div className="chat-bubble bubble-koko kc-bubble">
        {pinyin && <span className="kc-pinyin">{pinyin(message.zh)}</span>}
        <span className="kc-zh">{message.zh}</span>
        {showEnglish && message.english && <span className="kc-english">{message.english}</span>}
        <button className="speak-btn speak-btn--big" onClick={() => onSpeak(message.zh)} aria-label="再听一次 Read aloud">🔊</button>
      </div>
    </div>
  );
}

export default function KokoChatScreen({ activeChild, onBack }) {
  const { speak } = useTTS("zh");
  const [topic, setTopic] = useState(null);
  const [chatId, setChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [starter, setStarter] = useState("");
  const [draft, setDraft] = useState("");
  const [heard, setHeard] = useState(false); // draft came from speech
  const [typing, setTyping] = useState(false);
  const [help, setHelp] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [over, setOver] = useState(false);
  const [pinyin, setPinyin] = useState(null); // converter, loaded on demand
  const [showPinyin, setShowPinyin] = useState(false);
  const bottomRef = useRef(null);
  const openRef = useRef(true);

  useEffect(() => {
    openRef.current = true;
    return () => { openRef.current = false; window.speechSynthesis?.cancel(); };
  }, []);

  const mic = useSpeechInput({
    speakCue: (onEnd) => speak("请说", null, { onEnd }),
    onText: (text) => { setDraft(text.slice(0, MAX_CHILD_CHARS)); setHeard(true); },
  });
  const keyboard = typing || !mic.supported || mic.useKeyboard;
  const listening = mic.state !== "idle";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending, error, help]);

  const togglePinyin = async () => {
    if (!pinyin) {
      const mod = await import("pinyin-pro");
      setPinyin(() => (s) => mod.pinyin(s, { nonZh: "consecutive" }));
    }
    setShowPinyin((v) => !v);
  };

  const begin = (t) => {
    setTopic(t);
    setChatId(crypto.randomUUID());
    setMessages([{ from: "koko", zh: t.opener, english: null }]);
    setStarter(t.starter);
    setDraft(""); setHeard(false); setHelp(false); setError(null); setOver(false);
    speak(t.opener); // from the tap, so iPad Safari allows sound
  };

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    const res = await sendToKoko({ childId: activeChild.id, chatId, topicId: topic.id, text });
    if (!openRef.current) return;
    setSending(false);
    if (res.error) {
      setError(res.error);
      if (res.error !== "try_again") setOver(true);
      return; // the draft stays, so nothing has to be said twice
    }
    setMessages((m) => [...m, { from: "child", zh: text }, { from: "koko", zh: res.reply, english: res.english }]);
    setStarter(res.starter);
    setDraft(""); setHeard(false); setHelp(false);
    setOver(res.chatOver);
    speak(res.reply);
  }, [draft, sending, activeChild, chatId, topic, speak]);

  const startMic = () => { setDraft(""); setHeard(false); setError(null); mic.start(); };

  if (!topic) {
    return (
      <div className="screen writing-screen">
        <div className="chat-topbar">
          <button className="back-btn" onClick={onBack} aria-label="Back">←</button>
          <span className="topbar-topic">和Koko聊天 Chat</span>
        </div>
        <div className="writing-body">
          <span className="hero-mascot">🦊</span>
          <h1 className="hero-title">和Koko聊天</h1>
          <p className="kc-about">
            Koko是电脑，不是真人。爸爸妈妈会看到你们的聊天。
            <br />
            Koko is a computer (AI), not a real person. Mum and Dad can read your chats. Please don't tell Koko your full name, address or school.
          </p>
          <p className="home-pick-label">你想聊什么？ What shall we talk about?</p>
          <div className="topic-list">
            {KOKO_TOPICS.map((t) => (
              <button key={t.id} className="topic-card" onClick={() => begin(t)}>
                <span className="topic-icon">{t.icon}</span>
                <div className="topic-info">
                  <h2 className="topic-title">{t.zh}</h2>
                  <p className="topic-desc">{t.en}</p>
                </div>
                <span className="topic-arrow">›</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const lastKoko = messages.findLastIndex((m) => m.from === "koko");

  return (
    <div className="screen chat-screen">
      <div className="chat-topbar">
        <button className="back-btn" onClick={() => { mic.cancel(); window.speechSynthesis?.cancel(); setTopic(null); }} aria-label="Back">←</button>
        <button className={`kc-toggle${showPinyin ? " active" : ""}`} onClick={togglePinyin} aria-pressed={showPinyin}>拼音 Pinyin</button>
        <span className="topbar-topic">{topic.icon} {topic.zh}</span>
      </div>

      <div className="chat-messages">
        {messages.map((m, i) => (m.from === "koko" ? (
          <KokoBubble key={i} message={m} pinyin={showPinyin ? pinyin : null} showEnglish={help && i === lastKoko} onSpeak={(zh) => speak(zh)} />
        ) : (
          <div key={i} className="chat-bubble-row student">
            <div className="chat-bubble bubble-student kc-zh">{m.zh}</div>
          </div>
        )))}
        {sending && <p className="kc-status">Koko在想…… Thinking…</p>}
        {error && <p className="kc-status kc-error" role="alert">{ERRORS[error]}</p>}
        <div ref={bottomRef} />
      </div>

      <div className="kc-controls">
        {over ? (
          <button className="btn-primary kc-send" onClick={() => setTopic(null)}>聊完了！ Finish</button>
        ) : (
          <>
            {help && starter && <p className="kc-starter">你可以说 You could start with: <strong>{starter}</strong></p>}

            {keyboard ? (
              <>
                <p className="kc-hint">
                  {mic.useKeyboard && !typing && "这里听不清楚。 The mic isn't working well here. "}
                  点一下框框，再点键盘上的话筒🎤说中文。 Tap the box, then the mic on a Chinese keyboard.
                </p>
                <textarea
                  className="kc-input" rows={2} lang="zh-CN" maxLength={MAX_CHILD_CHARS} value={draft} disabled={sending}
                  placeholder="我想说……" aria-label="你想说的话 Your message"
                  onChange={(e) => { setDraft(e.target.value); setHeard(false); }}
                />
              </>
            ) : draft ? (
              <p className="kc-heard">
                {heard && <span className="kc-hint">Koko听到 Koko heard:</span>}
                <span className="kc-zh">{draft}</span>
              </p>
            ) : (
              <>
                <button className={`kc-mic${listening ? " listening" : ""}`} onClick={mic.state === "listening" ? mic.done : startMic} disabled={sending || mic.state === "cue"}>
                  <span className="kc-mic-icon">🎤</span>
                  {mic.state === "listening" ? "说完了，点一下 Done" : mic.state === "cue" ? "准备…… Ready…" : "点一下，说中文 Tap to talk"}
                </button>
                <p className="kc-hint" aria-live="polite">
                  {mic.interim || (mic.failure ? "没听清楚，请再说一次。 I didn't catch that. Try again." : "\u00a0")}
                </p>
              </>
            )}

            {(keyboard || draft) && (
              <div className="kc-row">
                {!keyboard && <button className="btn-secondary" onClick={startMic} disabled={sending}>再说一次 Again</button>}
                <button className="btn-primary kc-send" onClick={send} disabled={!draft.trim() || sending}>对，告诉Koko Send</button>
              </div>
            )}

            <div className="kc-row">
              <button className="kc-toggle" onClick={() => setHelp((h) => !h)} aria-pressed={help}>💡 帮帮我 Help</button>
              {mic.supported && !mic.useKeyboard && (
                <button className="kc-toggle" onClick={() => { mic.cancel(); setTyping((t) => !t); }}>
                  {typing ? "🎤 用说的 Talk" : "⌨️ 用键盘 Keyboard"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
