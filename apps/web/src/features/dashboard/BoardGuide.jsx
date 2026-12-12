import React, { useRef, useState } from 'react';
import {
  ArrowRight, ChartNoAxesColumn, Copy, Hand, List, MousePointer2, Pencil, RotateCcw,
  Shapes, Share2, Sparkles, StickyNote, X,
} from 'lucide-react';
import Elements from '../boards/elements/Elements';
import { arrow, box, bullets, item, label, note, paper } from '../boards/elements/compose.js';
import { sample, signups } from './sample.js';
import './board-guide.css';

const { yellow, mint, sky, rose } = paper;
const reminder = note('reminder', 60, 62, 'Bring a box for leftover books', yellow, -4, [160, 112]);
const list = bullets('tasks', 263, 80, 'Sort by genre\nLabel tables\nPack extras', 176, 100);
const sequence = [
  box('start', 16, 90, sky, 120, 62), label('drop', 36, 105, 'Drop off', 23, 95),
  arrow('next', 144, 121, 183, 121),
  box('question', 192, 62, yellow, 122, 118, 'diamond'), label('check', 224, 105, 'Full?', 23, 60),
  arrow('then', 322, 121, 361, 121),
  box('end', 369, 86, mint, 114, 70, 'ellipse'), label('pack', 404, 105, 'Pack', 23, 69),
];

const lessons = [
  {
    name: 'Sticky notes', icon: StickyNote, title: 'Capture an idea',
    steps: [
      ['Sticky note', 'Click the canvas, type an idea and choose Save note. Drag first to set the note size.'],
      ['Edit', 'Double-click the note with Select to change the wording.'],
      ['Color', 'Select a note and pick a fill color in the bottom bar to group related ideas.'],
    ],
    art: [reminder, note('kids', 260, 58, 'Make a table for kids’ books', mint, 4, [165, 112])],
    motion: 'sticky',
  },
  {
    name: 'Text & lists', icon: List, title: 'Turn ideas into tasks',
    steps: [
      ['Text', 'Click for a label or drag out a text box. Set the font, size and color below the canvas.'],
      ['Handwriting', 'Choose the feather for a handwritten heading.'],
      ['Bullets', 'Press Enter for each new item. Long items wrap under their first word.'],
    ],
    art: [{ ...label('day', 40, 58, 'Saturday', 22, 175), font: 'sans' }, label('title', 40, 95, 'Book swap', 36, 200), list],
    motion: 'write',
  },
  {
    name: 'Shapes & arrows', icon: Shapes, title: 'Map a decision',
    steps: [
      ['Rectangle, Diamond, Ellipse', 'Drag out a step, a decision or an endpoint. Add labels with Text.'],
      ['Arrow & Line', 'Drag from start to finish. Arrows show direction, lines simply connect.'],
      ['Solid & Sketch', 'Choose clean edges or hand-drawn strokes in the bottom bar.'],
    ],
    art: sequence, motion: 'flow',
  },
  {
    name: 'Pen & eraser', icon: Pencil, title: 'Mark what matters',
    steps: [
      ['Pen', 'Choose a stroke color and width, then drag to draw freehand.'],
      ['Eraser', 'Click or drag across items to remove them. It removes the whole item.'],
      ['Undo & Redo', 'Use the arrows in the header to step back or restore a change.'],
    ],
    art: [label('task', 78, 72, 'Pack the extra books', 37, 372)],
    motion: 'ink',
  },
  {
    name: 'Select & move', icon: MousePointer2, title: 'Line up the notes',
    steps: [
      ['Select', 'Click an item, then drag to move it. Drag over empty space to select several items.'],
      ['Resize & rotate', 'Drag the corner handle to resize or the rotation handle to turn the selection.'],
      ['Duplicate & delete', 'Use the bottom bar to copy a selection or remove it.'],
    ],
    art: [{ ...reminder, rotation: 0 }, note('sort', 250, 62, 'Sort donations by genre', rose, 0, [160, 112])],
    motion: 'move',
  },
  {
    name: 'Pan & zoom', icon: Hand, title: 'Find the whole board',
    steps: [
      ['Pan canvas', 'Choose the hand and drag to move the view without moving any items.'],
      ['Zoom', 'Use + and − to move closer or farther away.'],
      ['Fit board', 'Click the frame icon or the zoom percentage to bring every item into view.'],
      ['Background', 'Choose dots, grid or plain in the header.'],
    ],
    art: sample.elements, motion: 'fit',
  },
  {
    name: 'Charts & media', icon: ChartNoAxesColumn, title: 'Show the numbers',
    steps: [
      ['Insert chart', 'Enter labels and values, then choose a bar, line, pie or donut chart.'],
      ['Add emoji', 'Pick a reaction, then click where it belongs.'],
      ['Upload image', 'When available, add a PNG, JPEG or WebP up to 2 MB.'],
    ],
    art: [{ ...signups, x: 85, y: 10, w: 330, h: 220 }, item('star', 'emoji', 386, 18, 56, 56, { emoji: '⭐' })],
    motion: 'place',
  },
  {
    name: 'AI assistant', icon: Sparkles, title: 'Group related ideas',
    steps: [
      ['Ask', 'When available, open the assistant at the bottom right. Try “Group the notes by theme.”'],
      ['Review', 'Check the preview on the canvas. Choose Keep it to apply the changes or Discard to leave the board as it was.'],
    ],
    art: [
      label('prep', 62, 9, 'Before opening', 26, 190), label('after', 291, 9, 'At closing', 26, 150),
      ...['Sort books', 'Label tables', 'Pack extras', 'Count tokens'].map((text, i) =>
        note('idea' + i, i < 2 ? 50 : 275, 58 + i % 2 * 86, text, i < 2 ? mint : yellow, 0, [170, 63])),
    ],
    motion: 'group',
  },
  {
    name: 'Share & export', icon: Share2, title: 'Bring others in',
    steps: [
      ['Share', 'Invite a teammate by email. Editors can change the board. Viewers can look around.'],
      ['Export', 'Download the whole board as a PNG for sharing or an SVG for sharp details at any size.'],
    ],
    art: [reminder, list], motion: 'share',
  },
];

function Example({ lesson }) {
  const [run, setRun] = useState(0);
  return (
    <div className="guide-example">
      <svg key={run} className={'guide-demo demo-' + lesson.motion} viewBox="0 0 500 240" aria-hidden="true">
        <g className="guide-art">
          <Elements elements={lesson.art} />
          {lesson.motion === 'sticky' && <MousePointer2 className="guide-pointer" x="398" y="150"
            size={32} fill="var(--ink)" color="white" strokeWidth={1.4} />}
          {lesson.motion === 'ink' && (
            <path d="M78 136 Q202 128 380 132 Q239 136 156 148" fill="none" stroke="var(--accent)"
              strokeWidth="5" pathLength="1" strokeLinecap="round" />
          )}
          {lesson.motion === 'move' && <rect x="245" y="57" width="170" height="122" stroke="var(--accent)" fill="none" strokeWidth="2" />}
          {lesson.motion === 'share' && <>
            <text x="60" y="210" fontSize="17">Maya · Editor</text>
            <text x="263" y="210" fontSize="17">Leo · Viewer</text>
          </>}
        </g>
      </svg>
      <button className="guide-replay" onClick={() => setRun(run + 1)}><RotateCcw size={14} /> Replay</button>
    </div>
  );
}

export default function BoardGuide({ panel, onClose, onPanel, onCreate, disabled }) {
  const [lesson, setLesson] = useState(lessons[0]);
  const heading = useRef(null);
  const preview = panel === 'sample';
  const [zoomed, setZoomed] = useState(false);

  function switchPanel() {
    onPanel(preview ? 'tools' : 'sample');
    heading.current.focus();
  }

  return (
    <section className="board-guide" aria-labelledby="guide-title">
      <div className="dash-width">
        <div className="guide-heading">
          <h2 id="guide-title" tabIndex={-1} ref={heading}>{preview ? 'Sample board' : 'Board guide'}</h2>
          <button onClick={onClose} aria-label="Close guide"><X size={20} /></button>
        </div>
        <div className={preview ? 'guide-layout guide-preview' : 'guide-layout'}>
          {preview ? <>
            <div>
              <div className="guide-paper" data-zoomed={zoomed}>
                <svg viewBox="-28 -10 946 592" role="img" aria-label="Book swap plan with stations, owners, tasks and volunteer signups">
                  <Elements elements={sample.elements} />
                </svg>
              </div>
              <button className="guide-zoom" onClick={() => setZoomed(!zoomed)}>
                {zoomed ? 'Fit board' : 'Zoom in'}
              </button>
            </div>
            <div className="guide-copy">
              <h3>{sample.title}</h3>
              <p>Follow a book from drop-off to pickup. Each station has an owner and a short task list.</p>
              <p>Make a private copy to move notes, change tasks or update the chart. The original stays here.</p>
              <button className="primary" disabled={disabled} onClick={() => onCreate(sample.id)}><Copy size={16} /> Make a copy</button>
              <button className="guide-link" onClick={switchPanel}>Explore the tools <ArrowRight size={16} /></button>
              <a className="guide-link" href="/sample">View the onboarding example <ArrowRight size={16} /></a>
            </div>
          </> : <>
            <nav aria-label="Guide topics">
              {lessons.map(topic => (
                <button key={topic.name} aria-pressed={lesson === topic} onClick={() => setLesson(topic)}>
                  <topic.icon size={17} aria-hidden="true" /> {topic.name}
                </button>
              ))}
            </nav>
            <select aria-label="Guide topic" value={lesson.name} onChange={event => setLesson(lessons[event.target.selectedIndex])}>
              {lessons.map(topic => <option key={topic.name}>{topic.name}</option>)}
            </select>
            <Example key={lesson.name} lesson={lesson} />
            <div className="guide-copy" aria-live="polite">
              <h3>{lesson.title}</h3>
              {lesson.steps.map(([name, description]) => <p key={name}><strong>{name}.</strong> {description}</p>)}
              <button className="guide-link" onClick={switchPanel}>Try the sample board <ArrowRight size={16} /></button>
            </div>
          </>}
        </div>
      </div>
    </section>
  );
}
