import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square, X } from 'lucide-react';
import { Mark } from '../../../shared/Brand';
import './assistant.css';

const starters = {
  empty: ['Map a login flow with error states', 'Brainstorm ways to get our first 100 users', 'Plan a small product launch'],
  board: ['Summarize this board', 'What are we missing?', 'Group the notes by theme'],
  selection: ['Make these shorter and clearer', 'Turn these into a flow', 'Give me more like these'],
};

function Usage({ usage }) {
  if (!usage) return null;
  return <span className="assistant-usage">{usage.demo ? 'Demo account' : `${usage.remaining} of ${usage.limit} left today`}</span>;
}

export function Assistant({ usage, ask, itemCount, selectionCount, pending, onDecide }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [step, setStep] = useState('');
  const running = useRef(null);
  const input = useRef(null);
  const trigger = useRef(null);
  const log = useRef(null);
  const spent = usage && !usage.demo && usage.remaining === 0;
  const busy = Boolean(step);
  const blocked = busy || pending || spent;

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, step, pending, open]);
  useEffect(() => () => running.current?.abort(), []);

  const say = message => setMessages(current => [...current, { id: crypto.randomUUID(), ...message }]);

  async function send(text) {
    const message = text.trim();
    if (!message || blocked) return;
    setDraft('');
    say({ from: 'you', text: message });
    setStep('Reading the board');
    const controller = new AbortController();
    running.current = controller;
    try {
      const { reply, change, summary } = await ask(message, { signal: controller.signal, onStep: setStep });
      say({ from: 'assistant', text: reply, proposal: change ? { summary, state: 'waiting' } : null });
    } catch (error) {
      say(controller.signal.aborted ? { from: 'note', text: 'Stopped.' } : { from: 'error', text: error.message, retry: message });
    } finally {
      running.current = null;
      setStep('');
      input.current?.focus();
    }
  }

  function decide(accepted) {
    const outcome = onDecide(accepted);
    setMessages(current => current.map(message => message.proposal?.state === 'waiting'
      ? { ...message, proposal: { ...message.proposal, state: outcome } } : message));
    input.current?.focus();
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  const ideas = starters[selectionCount ? 'selection' : itemCount ? 'board' : 'empty'];

  return (
    <>
      {open && (
        <section className="assistant" role="dialog" aria-label="Assistant" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
          <header className="assistant-head">
            <h2>Assistant</h2><Usage usage={usage} />
            <button type="button" aria-label="Close assistant" onClick={close}><X size={18} aria-hidden="true" /></button>
          </header>
          <div ref={log} className="assistant-log" role="log" aria-label="Conversation" tabIndex={0}>
            {!messages.length && (
              <div className="assistant-empty">
                <p>{selectionCount ? `What should I do with the ${selectionCount === 1 ? 'selected item' : `${selectionCount} selected items`}?` : 'What are you working out?'}</p>
                {ideas.map(idea => <button key={idea} type="button" disabled={blocked} onClick={() => send(idea)}>{idea}</button>)}
              </div>
            )}
            {messages.map(({ id, from, text, proposal, retry }) => (
              <div key={id} className={`assistant-${from}`} role={from === 'error' ? 'alert' : undefined}>
                <p>{text}</p>
                {retry && !blocked && <button type="button" className="assistant-retry" onClick={() => send(retry)}>Try again</button>}
                {proposal && (proposal.state === 'waiting' ? (
                  <div className="assistant-decision">
                    {proposal.summary !== text.replace(/\.$/, '') && <span>{proposal.summary}</span>}
                    <button type="button" onClick={() => decide(false)}>Discard</button>
                    <button type="button" className="primary" onClick={() => decide(true)}>Keep it</button>
                  </div>
                ) : <small>{proposal.state}</small>)}
              </div>
            ))}
            {busy && <div className="assistant-working" role="status"><Mark /> {step}</div>}
          </div>
          <form className="assistant-form" onSubmit={event => { event.preventDefault(); void send(draft); }}>
            <textarea
              ref={input}
              rows={2}
              maxLength={600}
              aria-label="Message the assistant"
              placeholder={spent ? 'No messages left today' : pending ? 'Keep or discard the changes first' : 'Ask for anything on this board'}
              value={draft}
              disabled={spent}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                void send(draft);
              }}
            />
            {busy
              ? <button type="button" className="assistant-send" aria-label="Stop" onClick={() => running.current?.abort()}><Square size={14} fill="currentColor" aria-hidden="true" /></button>
              : <button type="submit" className="assistant-send" aria-label="Send" disabled={blocked || !draft.trim()}><ArrowUp size={18} aria-hidden="true" /></button>}
          </form>
          <p className="assistant-fine">Uses Google Gemini. Don’t enter private info.</p>
        </section>
      )}
      <button ref={trigger} type="button" className="assistant-open" aria-label={open ? 'Hide assistant' : 'Open assistant'} title="Assistant" aria-expanded={open} data-busy={busy} data-waiting={Boolean(pending) && !open} onClick={() => setOpen(current => !current)}>
        {open ? <X size={22} aria-hidden="true" /> : <Mark />}
      </button>
    </>
  );
}
