import { FormEvent, useEffect, useRef, useState } from 'react';
import { askCareAIApi } from '../api/client';
import { useI18n } from '../i18n';
import { Icon } from './UI';

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  showBookCta?: boolean;
  questionPrompt?: string;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'welcome',
    sender: 'bot',
    text: 'Hello! I’m CareAI. Ask me about any medicine, storage or missed-dose tips, live pharmacy stock, your appointments/prescriptions/orders, or general health guidance.',
  },
];

const SUGGESTIONS = [
  'How should I store insulin?',
  'List available medicines',
  'Tell me about Ibuprofen',
  'What if I missed a dose?',
  'Show my appointments',
];

export function CareAIChat({
  onBookAppointment,
}: {
  onBookAppointment?: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [typingId, setTypingId] = useState<string | null>(null);
  const [typedChars, setTypedChars] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, loading, open, typedChars]);

  // Typewriter reveal for newest bot reply (respects prefers-reduced-motion)
  useEffect(() => {
    if (!typingId) return;
    const msg = messages.find((m) => m.id === typingId);
    if (!msg) {
      setTypingId(null);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setTypingId(null);
      return;
    }
    if (typedChars >= msg.text.length) {
      setTypingId(null);
      return;
    }
    const step = Math.max(3, Math.ceil(msg.text.length / 45));
    const timer = window.setTimeout(() => {
      setTypedChars((c) => Math.min(msg.text.length, c + step));
    }, 18);
    return () => window.clearTimeout(timer);
  }, [typingId, typedChars, messages]);

  async function askQuestion(question: string, isRegenerate = false) {
    const clean = question.trim();
    if (!clean || loading) return;

    const historySnapshot = messages
      .slice(-8)
      .map((m) => ({ sender: m.sender, text: m.text }));

    if (!isRegenerate) {
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, sender: 'user', text: clean },
      ]);
      setInput('');
    }
    setLoading(true);

    try {
      const res = await askCareAIApi(clean, historySnapshot);
      const botId = `b-${Date.now()}`;
      setMessages((prev) => {
        const base = isRegenerate && prev[prev.length - 1]?.sender === 'bot' ? prev.slice(0, -1) : prev;
        return [
          ...base,
          {
            id: botId,
            sender: 'bot',
            text: res.reply,
            showBookCta: Boolean(res.showBookCta && onBookAppointment),
            questionPrompt: clean,
          },
        ];
      });
      setTypedChars(0);
      setTypingId(botId);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text: 'Sorry, I couldn’t reach CareAI right now. Please try again in a moment, or check the Order medicines / Book appointment tabs directly.',
          questionPrompt: clean,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleNewChat() {
    setMessages(INITIAL_MESSAGES);
    setTypingId(null);
    setInput('');
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    askQuestion(input);
  }

  return (
    <>
      <button type="button" className="chat-fab" onClick={() => setOpen((v) => !v)}>
        <Icon name={open ? 'chevron' : 'message'} />
        <span>{t('Ask CareAI')}</span>
      </button>

      {open && (
        <aside className="chat-panel focal-glow-border" aria-label="CareAI Pharmacy Assistant">
          <div className="chat-head">
            <span><Icon name="message" size={18} /></span>
            <div>
              <b>CareAI Assistant</b>
              <small><i /> Online · Medical &amp; Portal AI</small>
            </div>
            <button
              type="button"
              onClick={handleNewChat}
              title="Start a new chat"
              aria-label="New chat"
              style={{ fontSize: 11, width: 'auto', padding: '0 8px', borderRadius: 7 }}
            >
              New
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
          </div>
          <div className="disclaimer">
            <Icon name="shield" size={16} />
            <span>
              Restricted to medical/health topics, CareLink app help, and your portal records. I can&apos;t diagnose or prescribe.
            </span>
          </div>
          <div className="chat-body" ref={bodyRef}>
            {messages.map((m, idx) => {
              const isTyping = m.id === typingId;
              const shownText = isTyping ? m.text.slice(0, typedChars) : m.text;
              const isLastBot = m.sender === 'bot' && idx === messages.length - 1 && m.id !== 'welcome';

              return (
                <div key={m.id} className={m.sender === 'user' ? 'user-message' : 'bot-message'}>
                  <div style={{ whiteSpace: 'pre-line' }}>
                    {shownText}
                    {isTyping && <span className="typewriter-cursor" />}
                  </div>

                  {m.sender === 'bot' && m.id !== 'welcome' && !isTyping && (
                    <div className="careai-msg-actions">
                      <button
                        type="button"
                        className="careai-mini-btn"
                        onClick={() => handleCopy(m.id, m.text)}
                      >
                        {copiedId === m.id ? 'Copied ✓' : 'Copy'}
                      </button>
                      {isLastBot && m.questionPrompt && (
                        <button
                          type="button"
                          className="careai-mini-btn"
                          disabled={loading}
                          onClick={() => askQuestion(m.questionPrompt!, true)}
                        >
                          Regenerate
                        </button>
                      )}
                    </div>
                  )}

                  {m.showBookCta && onBookAppointment && !isTyping && (
                    <button
                      type="button"
                      className="btn primary small"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        setOpen(false);
                        onBookAppointment();
                      }}
                    >
                      Book a doctor appointment
                    </button>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="bot-message">
                <div>CareAI is thinking…</div>
              </div>
            )}

            {messages.length <= 1 && (
              <>
                <p>Suggested questions</p>
                {SUGGESTIONS.map((q) => (
                  <button key={q} type="button" onClick={() => askQuestion(q)}>
                    {q}
                  </button>
                ))}
              </>
            )}
          </div>
          <form className="chat-input" onSubmit={handleSubmit}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about any medicine, symptom, or order…"
              disabled={loading}
            />
            <button type="submit" aria-label="Send message" disabled={loading}>
              <Icon name="chevron" size={18} />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
