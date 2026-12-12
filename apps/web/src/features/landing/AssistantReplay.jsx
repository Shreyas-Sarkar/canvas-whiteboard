import React, { useEffect, useRef, useState } from 'react';
import Elements from '../boards/elements/Elements';
import { boardBounds } from '../boards/elements/geometry';
import { Mark } from '../../shared/Brand';
import run from './recorded-run.json';

const bounds = boardBounds(run.elements).join(' ');
// Boxes first, then their labels and the arrows between them, the way a person would draw it.
const order = { text: 2, rect: 0, ellipse: 0, diamond: 0, pen: 1, arrow: 1 };
const drawn = [...run.elements].sort((a, b) => a.x - b.x || order[a.type] - order[b.type]);

// Plays back a real answer from the assistant, saved once, so visitors never use up the daily quota.
export function AssistantReplay() {
  const section = useRef(null);
  const [typed, setTyped] = useState(run.prompt.length);
  const [shown, setShown] = useState(drawn.length);
  const done = typed === run.prompt.length && shown === drawn.length;

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      let letters = 0;
      let items = 0;
      setTyped(0);
      setShown(0);
      timer = setInterval(() => {
        if (letters < run.prompt.length) setTyped(letters += 1);
        // A short pause, shortened from the real wait, while the assistant thinks.
        else if (items < 18) items += 1;
        else if (items < drawn.length + 18) { items += 1; setShown(items - 18); }
        else clearInterval(timer);
      }, 45);
    }, { threshold: 0.45 });
    observer.observe(section.current);
    return () => { observer.disconnect(); clearInterval(timer); };
  }, []);

  return (
    <section ref={section} className="replay" aria-labelledby="replay-title">
      <div className="replay-copy">
        <h2 id="replay-title">Say it. See it on the board.</h2>
        <p>The assistant draws flows, sorts notes, and charts your numbers. You see a preview first, and nothing changes until you keep it.</p>
        <div className="replay-chat" aria-hidden="true">
          <p className="replay-you">{run.prompt.slice(0, typed)}<span className="replay-caret" data-on={typed < run.prompt.length} /></p>
          <p className="replay-answer" data-busy={!done}><Mark /> {done ? run.reply : typed < run.prompt.length ? '' : 'Drawing the flow'}</p>
        </div>
        <small>A recording of a real answer, sped up.</small>
      </div>
      <svg viewBox={bounds} role="img" aria-label="Login flow drawn by the assistant: open the app, enter credentials, verify details, then the dashboard, or an error message that leads back to try again">
        <Elements elements={drawn.slice(0, shown)} />
      </svg>
    </section>
  );
}
