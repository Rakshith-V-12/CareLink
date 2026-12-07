import { FormEvent, useEffect, useRef, useState } from 'react';
import { askCareAIApi } from '../api/client';
import { useI18n } from '../i18n';
import { Icon } from './UI';

interface ChatMessage {
  sender: 'bot' | 'user';
  text: string;
  showBookCta?: boolean;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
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
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  async function askQuestion(question: string) {
    const clean = question.trim();
    if (!clean || loading) return;

    const historySnapshot = messages.slice(-8).map((m) => ({ sender: m.sender, text: m.text }));
    setMessages((prev) => [...prev, { sender: 'user', text: clean }]);
    setInput('');
    setLoading(true);

    try {
      const res = await askCareAIApi(clean, historySnapshot);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: res.reply,
          showBookCta: Boolean(res.showBookCta && onBookAppointment),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: 'Sorry, I couldn’t reach CareAI right now. Please try again in a moment, or check the Order medicines / Book appointment tabs directly.',
        },
      ]);
    } finally {
      setLoading(false);
    }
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
        <aside className="chat-panel" aria-label="CareAI Pharmacy Assistant">
          <div className="chat-head">
            <span><Icon name="message" size={18} /></span>
            <div>
              <b>CareAI Pharmacy Assistant</b>
              <small><i /> Online · General guidance</small>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
          </div>
          <div className="disclaimer">
            <Icon name="shield" size={16} />
            <span>
              I share general medicine info, storage tips, live stock and your CareLink records. I can&apos;t diagnose or prescribe. Please consult your doctor.
            </span>
          </div>
          <div className="chat-body" ref={bodyRef}>
            {messages.map((m, idx) => (
              <div key={idx} className={m.sender === 'user' ? 'user-message' : 'bot-message'}>
                <div style={{ whiteSpace: 'pre-line' }}>{m.text}</div>
                {m.showBookCta && onBookAppointment && (
                  <button
                    type="button"
                    className="btn primary small"
                    onClick={() => {
                      setOpen(false);
                      onBookAppointment();
                    }}
                  >
                    Book a doctor appointment
                  </button>
                )}
              </div>
            ))}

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
