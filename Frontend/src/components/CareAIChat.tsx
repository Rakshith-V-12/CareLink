import { FormEvent, useState } from 'react';
import { browseMedicinesApi } from '../api/client';
import { useI18n } from '../i18n';
import { Icon } from './UI';

interface ChatMessage {
  sender: 'bot' | 'user';
  text: string;
  showBookCta?: boolean;
}

export function CareAIChat({
  onBookAppointment,
}: {
  onBookAppointment?: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { sender: 'bot', text: 'Hello! How can I help with your medicines, storage tips, or pharmacy availability today?' },
  ]);

  async function askQuestion(question: string) {
    const clean = question.trim();
    if (!clean) return;
    setMessages((prev) => [...prev, { sender: 'user', text: clean }]);
    setInput('');

    const lower = clean.toLowerCase();
    if (lower.includes('prescribe') || lower.includes('diagnos') || lower.includes('fever') || lower.includes('pain') || lower.includes('symptom')) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: "I can't diagnose a condition or prescribe medicine. A CareLink doctor can safely assess your symptoms and recommend the right care.",
          showBookCta: Boolean(onBookAppointment),
        },
      ]);
      return;
    }

    if (lower.includes('insulin') || lower.includes('store') || lower.includes('storage')) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: 'Store unopened insulin in a refrigerator (2°C–8°C) away from the freezer. Keep tablets in a cool, dry place away from direct sunlight, and check your pharmacist label for specific instructions.',
        },
      ]);
      return;
    }

    if (lower.includes('available') || lower.includes('stock') || lower.includes('paracetamol') || lower.includes('amoxicillin') || lower.includes('vitamin')) {
      try {
        const keyword = lower.includes('paracetamol')
          ? 'Paracetamol'
          : lower.includes('amoxicillin')
          ? 'Amoxicillin'
          : lower.includes('vitamin')
          ? 'Vitamin'
          : '';
        const list = await browseMedicinesApi(keyword ? { search: keyword } : undefined);
        if (list.length > 0) {
          const summary = list
            .slice(0, 3)
            .map((m) => `${m.medicine_name} (${m.stock_quantity} in stock at ${m.pharmacy_name}, ₹${Number(m.unit_price).toFixed(2)})`)
            .join('; ');
          setMessages((prev) => [
            ...prev,
            { sender: 'bot', text: `Live pharmacy stock found: ${summary}. You can order directly from the Order medicines tab.` },
          ]);
          return;
        }
      } catch {
        // Fallback below
      }
    }

    setMessages((prev) => [
      ...prev,
      {
        sender: 'bot',
        text: 'Always follow the dosage and timing printed on your doctor’s prescription. You can check live availability in Order medicines or consult a CareLink doctor for medical advice.',
      },
    ]);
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
              I share general medicine information, storage tips and live stock availability. I can&apos;t diagnose or prescribe. Please consult your doctor.
            </span>
          </div>
          <div className="chat-body">
            {messages.map((m, idx) => (
              <div key={idx} className={m.sender === 'user' ? 'user-message' : 'bot-message'}>
                <div>{m.text}</div>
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

            <p>Suggested questions</p>
            <button type="button" onClick={() => askQuestion('How should I store insulin?')}>
              How should I store insulin?
            </button>
            <button type="button" onClick={() => askQuestion('Is Paracetamol available?')}>
              Is Paracetamol available?
            </button>
            <button type="button" onClick={() => askQuestion('Can you prescribe something for my fever?')}>
              Can you prescribe something for my fever?
            </button>
          </div>
          <form className="chat-input" onSubmit={handleSubmit}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a medicine…"
            />
            <button type="submit" aria-label="Send message">
              <Icon name="chevron" size={18} />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
