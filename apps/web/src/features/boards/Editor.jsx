import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChartNoAxesColumn, Eye, Minus, Plus } from 'lucide-react';
import { Artwork } from './Artwork';
import Elements from './elements/Elements';
import { boardBounds, defaultStyle, elementBounds, fromNotes, selectionBounds } from './elements/geometry';
import Selection from './editing/Selection';
import { useEditing } from './editing/useEditing';
import { BackgroundControls, HistoryControls, PropertiesBar, ToolRail } from './controls/BoardControls';
import { boardImageBounds, BoardImageArtwork, BoardImageToolbar } from './BoardImage';
import { ChartEditor } from './media/ChartEditor';
import { EmojiPicker } from './media/EmojiPicker';
import { ImageUpload } from './media/ImageUpload';
import { ExportMenu } from './export/ExportMenu';
import { ShareBoard } from './collaboration/ShareBoard';
import { runBoardTool } from '../../../../../packages/board-tools/index.js';
import { useBoardAgentTools } from './assistant/agent-tools';
import { Assistant } from './assistant/Assistant';
import { settleProposal } from './assistant/proposal';
import { ProposalPreview } from './assistant/ProposalPreview';
import { PeerCursors, Presence } from './collaboration/Presence';
import { boardContent, mergeBoard } from './collaboration/mergeBoard';
import Brand from '../../shared/Brand';
import './editor.css';

const phoneQuery = '(max-width: 650px)';
const sampleBounds = [0, 0, 952, 552];
const sampleFirstStageBounds = [0, 0, 360, 442];
const initialView = { x: 0, y: 0, z: 1 };
const saveDelay = 650;
const saveConflictMessage = 'Someone else changed the same item. Reload to see the saved board.';
const pendingImageId = '00000000-0000-4000-8000-000000000000';

function imageSize({ width, height }) {
  const scale = Math.min(320 / width, 240 / height, Math.max(1, 80 / Math.max(width, height)));
  return [Math.max(1, width * scale), Math.max(1, height * scale)];
}

export function Icon({ title, children, ...props }) {
  return <button type="button" aria-label={title} title={title} {...props}>{children}</button>;
}

function zoomAround(view, factor, from, to = from) {
  const z = Math.min(5, Math.max(0.025, view.z * factor));
  return {
    z,
    x: to.x - (from.x - view.x) * z / view.z,
    y: to.y - (from.y - view.y) * z / view.z,
  };
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

const emptyAssets = Object.freeze({});

export default function Editor({
  board, onSave, onCreate, presence, requestMembers, imageStorage,
  requestImage, requestAssets, requestAssistant, askAssistant, onImageUploaded, onAssetUploaded,
}) {
  const sample = !board;
  const canvas = useRef(null);
  const pointers = useRef(new Map());
  const pointerStart = useRef(null);
  const dragged = useRef(false);
  const keyboardNote = useRef(false);
  const saveInProgress = useRef(false);
  const uncertainSave = useRef(null);
  const discardOnReload = useRef(false);
  const revision = useRef(board?.revision);
  const [view, setView] = useState(initialView);
  const [tool, setTool] = useState(sample ? 'hand' : board.elements?.length || board.notes?.length ? 'select' : 'sticky');
  const [{ draft, persisted, conflict }, setCanvasState] = useState(() => {
    const initial = {
      title: board?.title ?? 'First-run onboarding',
      elements: board?.elements ?? fromNotes(board?.notes ?? []),
      background: board?.background ?? 'dots',
    };
    return { draft: initial, persisted: initial, conflict: false };
  });
  const setDraft = useCallback(update => setCanvasState(current => ({
    ...current, draft: typeof update === 'function' ? update(current.draft) : update,
  })), []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(() => matchMedia(phoneQuery).matches);
  const [chart, setChart] = useState(null);
  const [emoji, setEmoji] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [assistant, setAssistant] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [agentNotice, setAgentNotice] = useState('');
  const thread = useRef(null);
  const viewer = board?.role === 'viewer';
  const canSave = !sample && !viewer;
  const readOnly = !canSave || phone;
  // While a proposal is on screen the board can be explored but not edited.
  const reviewing = Boolean(proposal) && !readOnly;
  const canPan = readOnly || reviewing || tool === 'hand';
  const dirty = draft !== persisted;
  const saveError = conflict ? saveConflictMessage : error;
  const imageUrl = board?.image_url;
  const assets = board?.assets ?? emptyAssets;
  const editing = useEditing({
    draft, setDraft, tool, setTool, assets, enabled: !readOnly, keyboard: !reviewing, zoom: view.z,
    resolveAsset: imageStorage ? async id => onAssetUploaded(await requestAssets('GET', '/' + id)) : undefined,
    onClipboardError: setMediaError,
    onPlace: point => insertMedia('emoji', { emoji }, [64, 64], point),
    onEditChart: element => setChart({ element }),
  });
  const { edit, busy: editingBusy, resetHistory, rebaseHistory, discardInteraction } = editing;
  const editLabel = { sticky: 'Sticky note', bullets: 'Bullet list', text: 'Text' }[edit?.element.type];

  useEffect(() => {
    const media = matchMedia(phoneQuery);
    const update = () => setPhone(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!viewer) return;
    pointers.current.clear();
    keyboardNote.current = false;
    discardInteraction();
    setChart(null);
    setEmoji('');
    setMediaError('');
    setProposal(null);
    resetHistory();
  }, [viewer, discardInteraction, resetHistory]);

  useEffect(() => {
    if (!board || board.revision < revision.current) return;
    if (!viewer && (saving || editingBusy || chart || dirty)) return;
    if (board.revision === revision.current && (!viewer || !dirty)) return;
    const remote = boardContent({ ...board, elements: board.elements ?? fromNotes(board.notes ?? []) });
    revision.current = board.revision;
    uncertainSave.current = null;
    setCanvasState({ draft: remote, persisted: remote, conflict: false });
    setError('');
    if (viewer) resetHistory();
    else rebaseHistory(draft, remote);
  }, [board, saving, dirty, draft, viewer, chart, editingBusy, resetHistory, rebaseHistory]);

  useEffect(() => {
    if (readOnly || !requestAssistant) return;
    let current = true;
    requestAssistant('GET', '').then(status => { if (current) setAssistant(status); }).catch(() => {});
    return () => { current = false; };
  }, [readOnly, board?.id]);

  const latest = useRef({});
  latest.current = { draft, dirty, conflict };

  async function askForChange(message, options) {
    void save();
    // The assistant reads the saved board, so give the latest edit a moment to arrive.
    for (let wait = 0; wait < 20 && latest.current.dirty && !latest.current.conflict; wait += 1) {
      await new Promise(resolve => { setTimeout(resolve, 150); });
    }
    const base = latest.current.draft.elements;
    const answer = await askAssistant({ message, selected: editing.selectedIds, threadId: thread.current }, options);
    thread.current = answer.threadId;
    setAssistant(current => ({ ...current, ...answer.usage }));
    if (answer.change) {
      editing.setActiveTool('select');
      setProposal({ change: answer.change, base, view });
      const touched = new Set(answer.change.removed);
      const area = selectionBounds([...answer.change.added, ...answer.change.updated, ...base.filter(item => touched.has(item.id))]);
      const everything = selectionBounds([...base, ...answer.change.added, ...answer.change.updated]);
      // Show the whole board when it is not much bigger than the change, so nothing nearby is cut off.
      frameBoard(everything[2] * everything[3] < 3 * area[2] * area[3] ? everything : area, 64, 440);
    }
    return answer;
  }

  function decideProposal(accepted) {
    const { change, base, view: before } = proposal;
    setProposal(null);
    requestAssistant('POST', `/${thread.current}/decision`, { accepted }).catch(() => {});
    if (!accepted) {
      setView(before);
      return 'Discarded';
    }
    const { elements, settled, skipped } = settleProposal(change, base, draft.elements);
    if (!editing.replaceElements(elements, settled.added.map(item => item.id))) return 'This didn’t fit on the board';
    return skipped ? `Added. ${skipped} ${skipped === 1 ? 'item was' : 'items were'} left alone because a teammate changed them.` : 'On the board. Undo takes it all back.';
  }

  useBoardAgentTools({
    enabled: Boolean(board) && !readOnly,
    readBoard: () => draft,
    runTool(name, args) {
      if (reviewing || editingBusy || chart) throw Error('The person using this board is in the middle of something. Try again shortly.');
      const { elements, change, summary } = runBoardTool(name, draft.elements, args);
      if (!editing.replaceElements(elements, (change.added ?? []).map(item => item.id))) throw Error('The board could not take that change.');
      const changed = [...(change.added ?? []), ...(change.updated ?? [])];
      if (changed.length) frameBoard(selectionBounds(changed), 64);
      setAgentNotice(summary);
      return `${summary}. The change is on the board and can be undone.`;
    },
  });

  function frameBoard([left, top, boardWidth, boardHeight], topInset = 47, rightInset = 24) {
    const { clientWidth: width, clientHeight: height } = canvas.current;
    const rail = canvas.current.parentElement.querySelector('.board-tool-rail');
    const leftInset = rail ? Math.max(24, rail.offsetLeft + rail.offsetWidth + 12) : 24;
    const availableHeight = Math.max(1, height - topInset - 47);
    const z = Math.min(1.35, Math.max(1, width - leftInset - rightInset) / boardWidth, availableHeight / boardHeight);
    setView({
      z,
      x: (rightInset > 24 ? leftInset + (width - leftInset - rightInset - boardWidth * z) / 2 : Math.max(leftInset, (width - boardWidth * z) / 2)) - left * z,
      y: topInset + (availableHeight - boardHeight * z) / 2 - top * z,
    });
  }

  function fitBoard() {
    frameBoard(sample ? sampleBounds : boardBounds(draft.elements, imageUrl ? boardImageBounds : undefined));
  }

  useLayoutEffect(() => {
    if (sample && phone) frameBoard(sampleFirstStageBounds, 96);
    else if (phone) {
      const overview = boardBounds(draft.elements, imageUrl ? boardImageBounds : undefined);
      const openingElement = draft.elements.find(element => element.type === 'chart')
        ?? draft.elements.find(element => element.text?.trim()) ?? draft.elements[0];
      const fitScale = (canvas.current.clientWidth - 48) / overview[2];
      if (openingElement && fitScale < 0.55) frameBoard(elementBounds(openingElement));
      else fitBoard();
    } else fitBoard();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    function wheel(event) {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        setView(current => zoomAround(current, Math.exp(-event.deltaY * 0.012), point));
        return;
      }
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      setView(current => ({ ...current, x: current.x - event.deltaX * unit, y: current.y - event.deltaY * unit }));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  function pointOnCanvas(event) {
    const rect = canvas.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function zoomInPlace(factor) {
    const point = { x: canvas.current.clientWidth / 2, y: canvas.current.clientHeight / 2 };
    setView(current => zoomAround(current, factor, point));
  }

  function useCanvasKeyboard(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const offsets = { ArrowLeft: [48, 0], ArrowRight: [-48, 0], ArrowUp: [0, 48], ArrowDown: [0, -48] };
    const offset = Object.hasOwn(offsets, event.key) && offsets[event.key];
    if (offset) {
      event.preventDefault();
      setView(current => ({ ...current, x: current.x + offset[0], y: current.y + offset[1] }));
    } else if (event.key === 'Enter' && tool === 'sticky' && !readOnly) {
      event.preventDefault();
      const { clientWidth: width, clientHeight: height } = canvas.current;
      keyboardNote.current = editing.placeText(worldPoint({ x: width / 2, y: height / 2 }));
    }
  }

  function pointerDown(event) {
    if (event.button !== 0) return;
    const active = pointers.current;
    const point = pointOnCanvas(event);
    if (!active.size) {
      pointerStart.current = point;
      dragged.current = false;
    }
    active.set(event.pointerId, point);
    if (active.size > 1) {
      dragged.current = true;
      editing.cancel();
    } else if (!canPan) {
      editing.start(worldPoint(point), event);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    const point = pointOnCanvas(event);
    presence?.sendCursor(worldPoint(point));
    const active = pointers.current;
    const previous = active.get(event.pointerId);
    if (!previous) return;

    const other = [...active.entries()].find(([id]) => id !== event.pointerId)?.[1];
    active.set(event.pointerId, point);

    if (other) {
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(point.x - other.x, point.y - other.y);
      setView(current => zoomAround(
        current,
        newDistance / Math.max(1, oldDistance),
        midpoint(previous, other),
        midpoint(point, other),
      ));
    } else {
      const start = pointerStart.current;
      dragged.current ||= Math.hypot(point.x - start.x, point.y - start.y) >= 4;
      if (canPan) {
        setView(current => ({
          ...current,
          x: current.x + point.x - previous.x,
          y: current.y + point.y - previous.y,
        }));
      } else {
        editing.move(worldPoint(point), dragged.current);
      }
    }
  }

  function pointerUp(event) {
    if (!pointers.current.delete(event.pointerId) || canPan || pointers.current.size) return;
    editing.finish(worldPoint(pointOnCanvas(event)), dragged.current);
  }

  function worldPoint(point) {
    return { x: (point.x - view.x) / view.z, y: (point.y - view.y) / view.z };
  }

  function createMedia(type, data, [width, height], at) {
    const offset = (draft.elements.filter(element => element.type === type).length % 5) * 26;
    const center = at ?? worldPoint({
      x: canvas.current.clientWidth / 2 + offset,
      y: canvas.current.clientHeight / 2 + offset,
    });
    return {
      ...defaultStyle(type), ...data, type, id: crypto.randomUUID(), rotation: 0,
      x: center.x - width / 2, y: center.y - height / 2, w: width, h: height,
    };
  }

  function insertMedia(type, data, size, at) {
    const saved = editing.insertElement(createMedia(type, data, size, at));
    setMediaError(saved ? '' : 'The item could not be placed. Check the board size and try again.');
    if (saved && type === 'emoji') setEmoji('');
    return saved;
  }

  function uploadedImage(asset) {
    onAssetUploaded(asset);
    return insertMedia('image', { assetId: asset.id }, imageSize(asset));
  }

  function saveChart(data) {
    if (chart.element) {
      editing.updateElement({ ...chart.element, chart: data });
    } else {
      insertMedia('chart', { chart: data }, [420, 296]);
    }
    setChart(null);
  }

  function cancelPointer(event) {
    if (pointers.current.delete(event.pointerId)) editing.cancel();
  }

  const save = useCallback(async () => {
    if (!dirty || !canSave || conflict || saveInProgress.current) return;
    const snapshot = uncertainSave.current ?? draft;
    saveInProgress.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await onSave(snapshot, revision.current, persisted);
      if (result.revision < revision.current) return;
      revision.current = result.revision;
      uncertainSave.current = null;
      setCanvasState(current => {
        if (current.draft === snapshot) return { draft: result.content, persisted: result.content, conflict: false };
        const { merged, conflicts } = mergeBoard(snapshot, current.draft, result.content, { preserveLocal: true });
        return { draft: merged, persisted: result.content, conflict: conflicts.length > 0 };
      });
      if (result.rebased) rebaseHistory(snapshot, result.content);
    } catch (error) {
      uncertainSave.current = !error.status || error.status >= 500 ? snapshot : null;
      setError(error.message);
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }, [dirty, canSave, conflict, draft, persisted, onSave, rebaseHistory]);

  useEffect(() => {
    if (!canSave || !dirty || saving || saveError) return;
    const timer = setTimeout(save, saveDelay);
    return () => clearTimeout(timer);
  }, [canSave, dirty, saving, saveError, save]);

  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event) {
      if (discardOnReload.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  function reloadSavedBoard() {
    discardOnReload.current = true;
    location.reload();
  }

  function closeNote() {
    editing.closeText();
    if (keyboardNote.current) {
      keyboardNote.current = false;
      canvas.current.focus();
    }
    void save();
  }

  // Removed items stay visible, crossed out, until the change is accepted.
  const previewed = reviewing ? settleProposal({ ...proposal.change, removed: [] }, proposal.base, draft.elements) : null;
  if (previewed) previewed.settled.removed = proposal.change.removed;

  return (
    <main className="editor">
      <h1 className="visually-hidden">{sample ? 'Sample board' : 'Board editor'}</h1>
      <header>
        <Brand />
        <span className="divider" />
        {sample ? <strong>{draft.title}</strong> : (
          <>
            <a href="/boards" aria-label="Dashboard"><ArrowLeft /></a>
            <input
              className="boardTitle"
              aria-label="Board title"
              maxLength={120}
              value={draft.title}
              readOnly={readOnly}
              onChange={event => {
                const title = event.target.value;
                setDraft(current => ({ ...current, title }));
              }}
              onBlur={() => void save()}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
            />
          </>
        )}
        {!readOnly && <HistoryControls canUndo={editing.canUndo && !reviewing} canRedo={editing.canRedo && !reviewing} onUndo={editing.undo} onRedo={editing.redo} />}
        <span className="spacer" />
        {presence && <Presence peers={presence.peers} connected={presence.connected} stale={presence.stale} />}
        {!readOnly && !reviewing && <BackgroundControls background={draft.background} onBackground={editing.changeBackground} />}
        {!sample && <ExportMenu
          elements={draft.elements}
          background={draft.background}
          title={draft.title}
          imageUrl={imageUrl}
          assets={assets}
          requestAsset={imageStorage ? assetId => requestAssets('GET', '/' + assetId) : undefined}
          requestLegacyImage={board.image_updated_at ? () => requestImage('GET', '') : undefined}
        />}
        {!sample && !phone && <ShareBoard role={board.role} request={requestMembers} />}
        {sample ? (
          <>
            <span className="mode"><Eye size={15} /> View only</span>
            <button className="primary" onClick={onCreate}>Create your board</button>
          </>
        ) : (
          <small role="status">
            {saveError ? 'Changes pending' : saving || dirty ? 'Saving…' : readOnly ? 'View only' : 'All changes saved'}
          </small>
        )}
      </header>

      <section className="surface">
        <svg
          ref={canvas}
          aria-label="Whiteboard canvas"
          aria-describedby="canvas-keyboard-help"
          tabIndex={0}
          onKeyDown={useCanvasKeyboard}
          className={`canvas ${canPan ? 'hand' : tool} pattern-${draft.background}`}
          style={{
            backgroundPosition: `${view.x}px ${view.y}px`,
            backgroundSize: `${Math.max(12, view.z * 20)}px ${Math.max(12, view.z * 20)}px`,
          }}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerLeave={() => presence?.sendCursor(null)}
          onPointerUp={pointerUp}
          onPointerCancel={cancelPointer}
          onLostPointerCapture={cancelPointer}
          onDoubleClick={event => editing.doubleClick(worldPoint(pointOnCanvas(event)))}
        >
          <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
            {sample ? <Artwork /> : (
              <>
                <BoardImageArtwork imageUrl={imageUrl} />
                <Elements elements={previewed?.elements ?? editing.visible} assets={assets} />
                {reviewing && <ProposalPreview change={previewed.settled} elements={draft.elements} zoom={view.z} />}
                {presence && <PeerCursors peers={presence.peers} zoom={view.z} />}
                {!readOnly && !reviewing && <Selection bounds={editing.selectedBounds} marquee={editing.marquee} zoom={view.z} />}
              </>
            )}
          </g>
        </svg>
        <p className="canvas-keyboard-help" id="canvas-keyboard-help">
          Arrow keys pan.{!readOnly && tool === 'sticky' && ' Enter places a sticky note.'}
        </p>

        <ToolRail
          tool={canPan ? 'hand' : tool}
          onTool={next => { setEmoji(''); setMediaError(''); editing.setActiveTool(next); }}
          readOnly={readOnly || reviewing}
          onFit={fitBoard}
        >
          {!readOnly && !reviewing && <EmojiPicker onPick={value => {
            setEmoji(value);
            setMediaError('');
            editing.setActiveTool('emoji');
          }} />}
          {!readOnly && !reviewing && <Icon title="Insert chart" onClick={() => setChart({})}><ChartNoAxesColumn /></Icon>}
          {!readOnly && !reviewing && imageStorage && <ImageUpload request={requestAssets} onUploaded={uploadedImage}
            canPlace={dimensions => editing.canInsertElement(createMedia('image', { assetId: pendingImageId }, imageSize(dimensions)))} />}
          {!sample && imageUrl && (
            <BoardImageToolbar
              storageAvailable={imageStorage}
              imageUrl={imageUrl}
              request={requestImage}
              onUploaded={onImageUploaded}
              readOnly={readOnly}
            />
          )}
        </ToolRail>
        {!readOnly && !reviewing && !edit && (
          <PropertiesBar
            tool={editing.selectionType ?? tool}
            style={editing.style}
            onStyle={editing.applyStyle}
            selectionCount={editing.selectionCount}
            onDuplicate={editing.duplicate}
            onDelete={editing.removeSelection}
            onEdit={editing.selectedChart ? () => setChart({ element: editing.selectedChart }) : undefined}
          />
        )}

        <div className="zoom">
          <Icon title="Zoom out" onClick={() => zoomInPlace(0.8)}><Minus /></Icon>
          <button onClick={fitBoard} title="Fit to board">{Math.round(view.z * 100)}%</button>
          <Icon title="Zoom in" onClick={() => zoomInPlace(1.25)}><Plus /></Icon>
        </div>

        {!readOnly && !reviewing && !draft.elements.length && tool === 'sticky' && !edit && (
          <div className="hint">Click the canvas to place your first sticky note.</div>
        )}
        {!readOnly && tool === 'emoji' && emoji && (
          <div className="hint" role="status">
            Click the canvas to place {emoji}.
            {' '}<button type="button" onClick={() => { setEmoji(''); editing.setActiveTool('select'); }}>Cancel</button>
          </div>
        )}
        {!readOnly && assistant?.enabled && (
          <Assistant
            usage={assistant.demo || assistant.limit ? assistant : null}
            ask={askForChange}
            itemCount={draft.elements.length}
            selectionCount={editing.selectionCount}
            pending={reviewing}
            onDecide={decideProposal}
          />
        )}
        {agentNotice && !readOnly && (
          <div className="hint agent-notice" role="status">
            <span>An AI agent changed this board: {agentNotice}.</span>
            <button type="button" onClick={() => { editing.undo(); setAgentNotice(''); }}>Undo</button>
            <button type="button" onClick={() => setAgentNotice('')}>OK</button>
          </div>
        )}
        {mediaError && <div className="alert" role="alert">{mediaError}</div>}
        {editing.capacityMessage && (
          <div className="alert" role="alert">
            {editing.capacityMessage}{' '}
            <button type="button" onClick={editing.dismissCapacityMessage}>Dismiss</button>
          </div>
        )}
        {chart && !readOnly && <ChartEditor value={chart.element?.chart} onSave={saveChart} onClose={() => setChart(null)} />}
        {saveError && (
          <div className="alert" role="alert">
            {saveError} {!conflict && <button type="button" onClick={() => void save()}>Retry save</button>}
            {' '}<button type="button" onClick={reloadSavedBoard}>Discard draft and reload</button>
          </div>
        )}
        {edit && !readOnly && (
          <form
            className="noteForm"
            onSubmit={event => { event.preventDefault(); closeNote(); }}
            onKeyDown={event => { if (event.key === 'Escape') closeNote(); }}
          >
            <label>
              {editLabel}
              <textarea
                required
                autoFocus
                maxLength={1000}
                value={edit.element.text}
                onChange={event => editing.editText(event.target.value)}
              />
            </label>
            <button type="button" onClick={closeNote}>Close</button>
            <button className="primary" disabled={!edit.element.text.trim()}>{edit.element.type === 'sticky' ? 'Save note' : 'Save text'}</button>
          </form>
        )}
      </section>
    </main>
  );
}
