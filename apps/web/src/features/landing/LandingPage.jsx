import React, { useSyncExternalStore, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Elements from '../boards/elements/Elements';
import { accent } from '../../shared/accent';
import Brand, { Mark, wasSignedIn } from '../../shared/Brand';
import { AssistantReplay } from './AssistantReplay';
import { PlayBoard } from './PlayBoard';
import './landing.css';

const chartTypes = ['Bar', 'Line', 'Pie', 'Donut'];

function shape(id, type, x, y, w, h, data) {
  return { id, type, x, y, w, h, rotation: 0, stroke: '#16181d', fill: 'none', strokeWidth: 2, sketch: false, ...data };
}

function ChartCell() {
  const [type, setType] = useState('Bar');
  const [friday, setFriday] = useState(62);
  const rows = [['Mon', 12, '#c9cdd6'], ['Tue', 19, '#9aa1b0'], ['Wed', 31, '#6b7280'], ['Thu', 54, '#16181d'], ['Fri', friday, accent]]
    .map(([label, value, color]) => ({ label, value, color }));
  return (
    <article className="cell cell-chart">
      <div className="cell-copy">
        <h3>Charts live on the board</h3>
        <p>Type in your numbers and the chart redraws. No spreadsheet, no screenshots.</p>
        <div className="cell-controls">
          <div className="segments" role="group" aria-label="Chart type">
            {chartTypes.map(value => <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{value}</button>)}
          </div>
          <label className="slider">Friday <input type="range" min="5" max="90" value={friday} onChange={event => setFriday(Number(event.target.value))} /> <output>{friday}</output></label>
        </div>
      </div>
      <svg viewBox="0 0 460 320" role="img" aria-label={`${type} chart of signups by day`}>
        <Elements elements={[shape('landing-chart', 'chart', 0, 0, 460, 320, { chart: { type: type.toLowerCase(), title: 'Signups', rows } })]} />
      </svg>
    </article>
  );
}

function SketchCell() {
  const [sketch, setSketch] = useState(true);
  const font = sketch ? 'hand' : 'sans';
  const text = (id, x, y, w, value) => shape(id, 'text', x, y, w, 30, { text: value, font, fontSize: sketch ? 24 : 17 });
  return (
    <article className="cell cell-sketch">
      <svg viewBox="0 0 320 130" role="img" aria-label="An idea box with an arrow to a decision diamond">
        <Elements elements={[
          shape('landing-idea', 'rect', 8, 34, 104, 60, { fill: '#ffe58a', sketch }), text('landing-idea-text', 38, 50, 60, 'Idea'),
          shape('landing-arrow', 'arrow', 124, 64, 62, 1, { stroke: accent, sketch, strokeWidth: 3, points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }),
          shape('landing-decision', 'diamond', 196, 8, 116, 112, { fill: '#cfe0ff', sketch }), text('landing-decision-text', 232, 50, 60, 'Ship?'),
        ]} />
      </svg>
      <h3>Rough when thinking, tidy when sharing</h3>
      <div className="segments" role="group" aria-label="Drawing style">
        <button type="button" aria-pressed={sketch} onClick={() => setSketch(true)}>Rough</button>
        <button type="button" aria-pressed={!sketch} onClick={() => setSketch(false)}>Tidy</button>
      </div>
    </article>
  );
}

function useMedia(query) {
  return useSyncExternalStore(notify => {
    const media = matchMedia(query);
    media.addEventListener('change', notify);
    return () => media.removeEventListener('change', notify);
  }, () => matchMedia(query).matches);
}

export function LandingPage() {
  // The board needs side room for its notes, so it switches to the narrow arrangement sooner.
  const compact = useMedia('(max-width: 900px)');
  const [signedIn] = useState(wasSignedIn);
  const start = signedIn ? '/new' : '/signup';
  const pitch = (
    <div className="hero-pitch">
      <h1>A whiteboard for <span>working things out.
        <svg className="hero-line" viewBox="0 0 600 34" preserveAspectRatio="none" aria-hidden="true">
          <path d="M6 22C120 8 250 6 372 10C450 12 530 14 594 10C500 15 400 20 318 29" pathLength="1" />
        </svg>
      </span></h1>
      <div>
        <p>Sketch the flow, drop in the numbers, and sort it out with your team on one live board.</p>
        <div className="hero-actions">
          <a className="cta" href={start}>Create a board <ArrowRight size={18} aria-hidden="true" /></a>
          <a className="cta-quiet" href="/sample">Explore the sample</a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="home">
      <header className="home-header">
        <nav aria-label="Main navigation">
          <Brand home />
          {signedIn ? <a href="/boards">Your boards</a> : <a href="/login">Sign in</a>}
        </nav>
      </header>
      <main>
        <section className="hero">
          <PlayBoard key={String(compact)} compact={compact}>{pitch}</PlayBoard>
        </section>
        <AssistantReplay />
        <section className="features" aria-labelledby="features-title">
          <h2 id="features-title">Everything the conversation needs, on one surface.</h2>
          <div className="cells">
            <ChartCell />
            <SketchCell />
            <article className="cell cell-share">
              <h3>Bring people in, take the board out</h3>
              <p>Invite teammates as editors or viewers and change your mind any time. Export the whole board as PNG or SVG.</p>
            </article>
          </div>
        </section>
        <section className="closing">
          <Mark />
          <h2>Got something to work out?</h2>
          <a className="cta" href={start}>Create a board <ArrowRight size={18} aria-hidden="true" /></a>
        </section>
      </main>
      <footer className="home-footer">
        <span>Canvas</span>
        <nav aria-label="Footer navigation"><a href="/sample">Sample board</a>{signedIn ? <a href="/boards">Your boards</a> : <a href="/login">Sign in</a>}</nav>
      </footer>
    </div>
  );
}
