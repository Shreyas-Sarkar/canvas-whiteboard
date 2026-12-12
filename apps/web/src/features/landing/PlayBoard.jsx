import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, MousePointer2, MoveUpRight, Pencil, RotateCcw, StickyNote, Undo2 } from 'lucide-react';
import Elements from '../boards/elements/Elements';
import Selection from '../boards/editing/Selection';
import { textTools, useEditing } from '../boards/editing/useEditing';
import { PeerCursors } from '../boards/collaboration/Presence';
import { accent } from '../../shared/accent';
import { noteId, scenes, writtenItem } from './play-scenes';

const tools = [
  ['select', 'Move things', MousePointer2], ['sticky', 'Sticky note', StickyNote], ['pen', 'Pen', Pencil],
  ['arrow', 'Arrow', MoveUpRight], ['eraser', 'Eraser', Eraser],
];
const people = { maya: { id: 'maya', name: 'Maya', color: '#b0357a' }, alex: { id: 'alex', name: 'Alex', color: '#0b7a66' }, assistant: { id: 'assistant', name: 'Assistant', color: '#c2361a' } };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const boardOf = elements => ({ title: '', background: 'dots', elements });
const stillness = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function PlayBoard({ compact, children }) {
  const surface = useRef(null);
  const canvas = useRef(null);
  const dragged = useRef(null);
  const scene = scenes[compact ? 'compact' : 'wide'];
  const [draft, setDraft] = useState(() => {
    const later = stillness() ? [] : (scene.assistant ?? []).map(step => step.show).filter(Boolean).map(noteId);
    return boardOf(scene.elements(accent).filter(element => !later.includes(element.id)));
  });
  const [tool, setTool] = useState('select');
  const [width, setWidth] = useState(scene.width);
  const [near, setNear] = useState(false);
  const [cursors, setCursors] = useState({});
  const latest = useRef(draft);
  latest.current = draft;

  const zoom = Math.min(1, width / scene.width);
  const top = compact ? 330 : 0;
  const editing = useEditing({
    draft, setDraft, tool, setTool, enabled: true, keyboard: near, zoom, assets: {},
    onClipboardError: () => {}, onPlace: () => {}, onEditChart: () => {},
  });
  const { edit, rebaseHistory } = editing;
  const held = useRef(false);
  held.current = editing.busy;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(surface.current);
    const leave = event => { if (!surface.current.contains(event.target)) setNear(false); };
    document.addEventListener('pointerdown', leave);
    // Touching a note moves it. Touching empty board still scrolls the page.
    const board = canvas.current;
    const grab = event => { if (event.target.closest('[data-element-id], [data-handle]')) event.preventDefault(); };
    board.addEventListener('touchstart', grab, { passive: false });
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', leave);
      board.removeEventListener('touchstart', grab);
    };
  }, []);

  useEffect(() => {
    if (tool === 'pen' || tool === 'arrow') editing.applyStyle({ stroke: accent, strokeWidth: tool === 'pen' ? 4 : 2 });
  }, [tool]);

  // Teammates edit through the same merge code as real collaborators, so undo never touches their work.
  const teammateEdit = useCallback(change => {
    const before = latest.current;
    const next = boardOf(change(before.elements));
    latest.current = next;
    setDraft(next);
    rebaseHistory(before, next);
  }, [rebaseHistory]);

  useEffect(() => {
    if (stillness()) {
      setCursors({ maya: scene.maya.at(-1).to, alex: scene.alex.at(-1).to });
      return;
    }
    let stopped = false;
    let frame = 0;
    const running = new Set();
    function tick(now) {
      for (const animation of [...running]) animation(now);
      frame = running.size && !stopped ? requestAnimationFrame(tick) : 0;
    }
    const animate = (ms, draw) => new Promise(resolve => {
      let start;
      running.add(function step(now) {
        start ??= now;
        const progress = Math.min(1, (now - start) / ms);
        draw(progress);
        if (progress === 1) { running.delete(step); resolve(); }
      });
      frame ||= requestAnimationFrame(tick);
    });
    const pause = ms => new Promise(resolve => { setTimeout(resolve, ms); });

    async function perform(who, steps) {
      let [x, y] = steps[0].at;
      const point = (nextX, nextY) => setCursors(current => ({ ...current, [who]: [nextX, nextY] }));
      for (const { to, drag, write, show, ms } of steps.slice(1)) {
        if (stopped) return;
        if (show) {
          const item = scene.elements(accent).find(element => element.id === noteId(show));
          if (!latest.current.elements.some(element => element.id === item.id)) teammateEdit(elements => [...elements, item]);
          await pause(ms);
        } else if (write) {
          const blank = writtenItem(write);
          await animate(ms, progress => {
            const text = write.text.slice(0, Math.ceil(progress * write.text.length));
            if (text === latest.current.elements.find(element => element.id === blank.id)?.text) return;
            teammateEdit(elements => [...elements.filter(element => element.id !== blank.id), { ...blank, text }]);
          });
        } else {
          const target = drag && latest.current.elements.find(element => element.id === noteId(drag));
          const [fromX, fromY] = [x, y];
          // Let go if the visitor is busy: their hands come first.
          const carrying = target && !held.current;
          await animate(ms, progress => {
            const amount = ease(progress);
            x = fromX + (to[0] - fromX) * amount;
            y = fromY + (to[1] - fromY) * amount;
            point(x, y);
            if (carrying && !held.current) teammateEdit(elements => elements.map(element => element.id === target.id
              ? { ...element, x: target.x + x - fromX, y: target.y + y - fromY } : element));
          });
        }
        await pause(250);
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void pause(500).then(() => perform('maya', scene.maya));
      void pause(1100).then(() => perform('alex', scene.alex));
      if (scene.assistant) void pause(1900).then(() => perform('assistant', scene.assistant));
    }, { threshold: 0.35 });
    observer.observe(surface.current);
    return () => { stopped = true; observer.disconnect(); cancelAnimationFrame(frame); };
  }, [scene, teammateEdit]);

  function world(event) {
    const bounds = canvas.current.getBoundingClientRect();
    return { x: (event.clientX - bounds.left - bounds.width / 2) / zoom, y: (event.clientY - bounds.top - top) / zoom };
  }

  function pointerDown(event) {
    if (event.button !== 0 || dragged.current) return;
    setNear(true);
    dragged.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    editing.start(world(event), event);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    const current = dragged.current;
    if (current?.id !== event.pointerId) return;
    current.moved ||= Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 4;
    editing.move(world(event), current.moved);
  }

  function pointerUp(event) {
    const current = dragged.current;
    if (current?.id !== event.pointerId) return;
    dragged.current = null;
    editing.finish(world(event), current.moved);
  }

  function cancel(event) {
    if (dragged.current?.id !== event.pointerId) return;
    dragged.current = null;
    editing.cancel();
  }

  const peers = Object.entries(cursors).map(([who, [x, y]]) => ({ ...people[who], cursor: { x, y } }));

  return (
    <>
    <div className="play" ref={surface} onPointerEnter={() => setNear(true)} onFocus={() => setNear(true)}>
      <svg
        ref={canvas}
        className={`play-canvas play-tool-${tool}`}
        role="group"
        aria-label="Playable board"
        aria-describedby="play-help"
        tabIndex={0}
        onKeyDown={event => {
          if (event.key !== 'Enter' || tool !== 'sticky' || edit) return;
          event.preventDefault();
          editing.placeText({ x: -75, y: 200 });
        }}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onDoubleClick={event => editing.doubleClick(world(event))}
      >
        <g transform={`translate(${width / 2} ${top}) scale(${zoom})`}>
          <Elements elements={editing.visible} assets={{}} />
          <Selection bounds={editing.selectedBounds} marquee={editing.marquee} zoom={zoom} />
          <PeerCursors peers={peers} zoom={zoom} />
        </g>
      </svg>
      {children}
      {edit && textTools.has(edit.element.type) && (
        <textarea
          className="play-text"
          aria-label="Note text"
          autoFocus
          maxLength={120}
          value={edit.element.text}
          placeholder="Type something"
          style={{
            left: width / 2 + edit.element.x * zoom, top: top + edit.element.y * zoom,
            width: Math.max(90, edit.element.w * zoom), height: Math.max(44, edit.element.h * zoom),
            fontSize: Math.max(16, edit.element.fontSize * zoom),
            background: edit.element.fill === 'none' ? '#fff' : edit.element.fill,
          }}
          onChange={event => editing.editText(event.target.value)}
          onBlur={() => { editing.closeText(); editing.setActiveTool('select'); }}
          onKeyDown={event => {
            if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) { event.preventDefault(); event.currentTarget.blur(); }
          }}
        />
      )}
      <div className="play-tools" role="toolbar" aria-label="Board tools">
        {tools.map(([value, title, Icon]) => (
          <button key={value} type="button" aria-label={title} title={title} aria-pressed={tool === value} onClick={() => editing.setActiveTool(value)}>
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
        <span className="play-divider" />
        <button type="button" aria-label="Undo" title="Undo" disabled={!editing.canUndo} onClick={editing.undo}><Undo2 size={18} aria-hidden="true" /></button>
        <button type="button" aria-label="Start over" title="Start over" onClick={() => {
          editing.resetHistory();
          setDraft(boardOf(scene.elements(accent)));
        }}><RotateCcw size={17} aria-hidden="true" /></button>
      </div>
    </div>
    <p className="play-help" id="play-help">Go on, move something. Maya, Alex, and the assistant are scripted here, and nothing is saved.</p>
    </>
  );
}
