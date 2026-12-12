import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Pause, Play } from 'lucide-react';
import { Mark } from '../../shared/Brand';
import Elements from '../boards/elements/Elements';
import { boardBounds, selectionBounds } from '../boards/elements/geometry';
// Real answers from the assistant, saved once. Visitors see the real thing without using up the daily quota.
import recorded from './recorded-runs.json';

const blurbs = { flow: 'Describe a process. Get a diagram.', group: 'Messy notes, sorted by meaning.', chart: 'Numbers on a note become a chart.' };
const kinds = { text: 'words', bullets: 'words', rect: 'shape', ellipse: 'shape', diamond: 'shape', pen: 'line', arrow: 'line', chart: 'chart' };
const rank = { shape: 0, line: 1, words: 2, chart: 0 };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

// Drawn left to right, boxes before their labels, the way a person would. A connector waits until both its ends exist,
// and a bent one is stored as a line followed by an arrow that must stay together.
function drawingOrder(items) {
  let bend = null;
  const keyed = items.map(item => {
    const kind = kinds[item.type];
    let at = kind === 'line' ? item.x + item.w + 8 : item.x;
    if (item.type === 'arrow' && bend) { at = Math.max(at, bend.at); bend.at = at; }
    const entry = { item, at, rank: rank[kind] };
    bend = item.type === 'pen' ? entry : null;
    return entry;
  });
  return keyed.sort((a, b) => a.at - b.at || a.rank - b.rank).map(entry => entry.item);
}

const runs = recorded.map(run => {
  const updated = new Map(run.updated.map(item => [item.id, item]));
  const after = run.before.map(item => updated.get(item.id) ?? item);
  return {
    ...run, updated, after,
    added: drawingOrder(run.added),
    view: boardBounds([...run.before, ...after, ...run.added]),
    changed: selectionBounds([...run.added, ...run.updated]),
  };
});

function moved(run, progress) {
  if (!run.updated.size || progress === 1) return progress === 1 ? run.after : run.before;
  const spread = 0.5 / run.updated.size;
  let turn = 0;
  return run.before.map(item => {
    const target = run.updated.get(item.id);
    if (!target) return item;
    const amount = ease(Math.max(0, Math.min(1, (progress - turn * spread) / 0.5)));
    turn += 1;
    const between = key => item[key] + (target[key] - item[key]) * amount;
    return { ...target, x: between('x'), y: between('y'), rotation: between('rotation') };
  });
}

const finished = { phase: 'kept', typed: Infinity, progress: 1, play: 0 };

function usePlayback(run, playing, onEnd) {
  const [frame, setFrame] = useState(finished);
  const ended = useRef(onEnd);
  ended.current = onEnd;

  useEffect(() => {
    if (!playing) { setFrame(finished); return; }
    let stopped = false;
    let timer;
    let request;
    const set = patch => { if (!stopped) setFrame(current => ({ ...current, ...patch })); };
    const wait = ms => new Promise(resolve => { timer = setTimeout(resolve, ms); });
    const glide = (ms, draw) => new Promise(resolve => {
      let start;
      request = requestAnimationFrame(function tick(now) {
        start ??= now;
        const amount = Math.min(1, (now - start) / ms);
        draw(amount);
        if (amount < 1) request = requestAnimationFrame(tick); else resolve();
      });
    });
    async function perform() {
      set({ phase: 'typing', typed: 0, progress: 0, play: Math.random() });
      await wait(450);
      await glide(run.prompt.length * 34, amount => set({ typed: Math.ceil(amount * run.prompt.length) }));
      await wait(350);
      set({ phase: 'thinking' });
      await wait(1100);
      set({ phase: 'drawing' });
      if (run.updated.size) await glide(1900, amount => set({ progress: amount }));
      await wait(run.added.length * 85 + 650);
      set({ phase: 'preview', progress: 1 });
      await wait(1700);
      set({ phase: 'kept' });
      await wait(2600);
      if (!stopped) ended.current();
    }
    void perform();
    return () => { stopped = true; clearTimeout(timer); cancelAnimationFrame(request); };
  }, [run, playing]);

  return frame;
}

function Stage({ run, frame }) {
  const art = useRef(null);
  const { phase, play, progress } = frame;
  const drawn = ['drawing', 'preview', 'kept'].includes(phase);
  // Gives every outline the same nominal length, so one animation can draw any of them.
  useLayoutEffect(() => {
    for (const path of art.current.querySelectorAll('.show-line path, .show-shape path, .show-shape ellipse')) path.setAttribute('pathLength', 1);
  }, [drawn, play, run]);
  const [x, y, w, h] = run.changed;

  return (
    <svg ref={art} className="show-art" data-phase={phase} viewBox={run.view.join(' ')} role="img" aria-label={`Board after asking: ${run.prompt}. ${run.summary}.`}>
      <Elements elements={moved(run, progress)} />
      {drawn && run.added.map((item, index) => (
        <g key={play + item.id} className={`show-${kinds[item.type]}`} style={{ '--delay': `${index * 85 + (run.updated.size ? -1700 : 0)}ms` }}>
          <Elements elements={[item]} />
        </g>
      ))}
      <rect className="show-frame" x={x - 18} y={y - 18} width={w + 36} height={h + 36} rx="12" />
    </svg>
  );
}

export function AssistantShow() {
  const section = useRef(null);
  const [index, setIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [calm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(false);
  const [take, setTake] = useState(0);
  const run = runs[index];
  const playing = inView && !paused && !calm;
  // A fresh object restarts the playback when the same example is chosen again.
  const [current, setCurrent] = useState(run);
  const frame = usePlayback(current, playing, () => choose((index + 1) % runs.length));
  const { phase } = frame;

  function choose(next) {
    setIndex(next);
    setCurrent({ ...runs[next] });
    setTake(value => value + 1);
  }

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.3 });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={section} className="show" aria-labelledby="show-title">
      <div className="show-width">
        <div className="show-top">
          <div className="show-copy">
            <h2 id="show-title">Say it. Watch it land on the board.</h2>
            <p>The built-in assistant draws, sorts, and charts alongside you. Pick one and watch.</p>
            <div className="show-picks" role="group" aria-label="Assistant examples">
              {runs.map((item, at) => (
                <button key={item.key} type="button" aria-pressed={at === index} onClick={() => { setPaused(false); choose(at); }}>
                  <strong>{item.prompt}</strong><span>{blurbs[item.key]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="show-stage">
            <Stage key={take} run={current} frame={frame} />
            <div className="show-bar" data-phase={phase} aria-hidden="true">
              <Mark />
              {phase === 'typing' && <span className="show-typed">{current.prompt.slice(0, frame.typed)}<i /></span>}
              {(phase === 'thinking' || phase === 'drawing') && <span>{phase === 'thinking' ? 'Reading the board' : current.step}</span>}
              {phase === 'preview' && (
                <>
                  <span>{current.summary}</span><b className="show-no">Discard</b>
                  <b className="show-yes">Keep it<svg viewBox="0 0 20 20"><path d="M1 1 6 19 10 11 19 8Z" /></svg></b>
                </>
              )}
              {phase === 'kept' && <span className="show-done"><Check size={17} /> {current.summary}</span>}
            </div>
          </div>
        </div>
        <div className="show-foot">
          <p><strong>You approve every change.</strong> It shows a preview first, and one undo takes it all back.</p>
          <p><strong>It works from your board.</strong> Ask about everything on it, or only the notes you’ve selected.</p>
          <p><strong>Bring your own AI agent.</strong> Agents in Chrome can use the same tools through WebMCP, an early browser standard.</p>
        </div>
        <div className="show-note">
          <small>Real answers from the assistant, recorded and replayed.</small>
          {!calm && <button type="button" onClick={() => setPaused(value => !value)}>{paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />} {paused ? 'Play' : 'Pause'}</button>}
        </div>
      </div>
    </section>
  );
}
