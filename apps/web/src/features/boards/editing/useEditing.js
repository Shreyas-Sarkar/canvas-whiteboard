import { fitText } from '../elements/text-layout.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { containsPoint, createElement, defaultStyle, elementBounds, selectionBounds } from '../elements/geometry.js';
import { rebaseSnapshot, sameDrawing } from '../collaboration/mergeBoard.js';
import { dragBox, transformSelection, withinMarquee } from './edit-geometry.js';
import { fitsCanvasBudget, maxElements, validElement } from '../../../../../../packages/board-elements/validation.js';

export const textTools = new Set(['text', 'sticky', 'bullets', 'handwriting']);
const clipboardType = 'application/x-canvas-elements';

function drawingType(tool) {
  return tool === 'handwriting' ? 'text' : tool;
}

function isInput(target) {
  return target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable);
}

function drawingSnapshot({ elements, background }) {
  return { elements, background };
}

export function useEditing({ draft, setDraft, tool, setTool, enabled, keyboard = true, zoom, assets, resolveAsset, onClipboardError, onPlace, onEditChart }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [styleByTool, setStyleByTool] = useState({});
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [edit, setEdit] = useState(null);
  const [preview, setPreview] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [capacityMessage, setCapacityMessage] = useState('');
  const gesture = useRef(null);
  const clipboard = useRef(null);
  const pasteCopies = useRef(null);
  const discardInteraction = useCallback(() => {
    gesture.current = null;
    setPreview(null);
    setMarquee(null);
    setEdit(null);
    setCapacityMessage('');
  }, []);
  const resetHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
    setSelectedIds([]);
  }, []);
  const rebaseHistory = useCallback((base, next) => {
    const rebase = snapshot => rebaseSnapshot(snapshot, base, next);
    setPast(items => items.map(rebase));
    setFuture(items => items.map(rebase));
    setEdit(current => current && !current.changed ? { ...current, before: rebase(current.before) } : current);
  }, []);
  const selection = draft.elements.filter(element => selectedIds.includes(element.id));
  const visible = preview ?? draft.elements;
  const selectedBounds = selectionBounds(visible.filter(element => selectedIds.includes(element.id)));
  const activeType = drawingType(tool);
  const toolStyle = {
    ...defaultStyle(activeType),
    ...(tool === 'handwriting' ? { font: 'hand' } : {}),
    ...styleByTool[tool],
  };
  const style = selection[0] ?? toolStyle;

  function history(snapshot = draft) {
    setPast(items => [...items.slice(-39), drawingSnapshot(snapshot)]);
    setFuture([]);
  }

  function commit(patch) {
    if (!enabled || (patch.elements && !hasRoom(patch.elements))) return false;
    history();
    setDraft(current => ({ ...current, ...patch }));
    return true;
  }

  function hasRoom(elements) {
    const fits = fitsCanvasBudget(elements);
    setCapacityMessage(fits ? '' : 'Board size limit reached. Remove some artwork before adding more.');
    return fits;
  }

  function canInsertElement(element) {
    return enabled && draft.elements.length < maxElements && validElement(element)
      && fitsCanvasBudget([...draft.elements, element]);
  }

  function openText(element) {
    setEdit({ element, before: draft, changed: false });
  }

  function placeText(point, end = point) {
    if (!enabled || edit || draft.elements.length >= maxElements) return false;
    openText(createElement(activeType, point, end, toolStyle));
    return true;
  }

  function editText(text) {
    const fitted = fitText({ ...edit.element, text });
    const element = fitted.h > 100000 ? { ...fitted, h: 100000 } : fitted;
    const exists = draft.elements.some(item => item.id === element.id);
    if (!exists && (!text.trim() || draft.elements.length >= maxElements)) {
      setEdit({ ...edit, element });
      return;
    }
    const elements = exists ? draft.elements.map(item => item.id === element.id ? element : item) : [...draft.elements, element];
    if (!hasRoom(elements)) return;
    if (!edit.changed) history(edit.before);
    setEdit({ ...edit, element, changed: true });
    setDraft(current => ({ ...current, elements }));
  }

  function setActiveTool(next) {
    setSelectedIds([]);
    setTool(next);
  }

  function restore(direction) {
    const source = direction === 'undo' ? past : future;
    if (!enabled || !source.length) return;
    // A teammate's edit can leave a step with nothing left to change. Skip those.
    const index = source.findLastIndex(snapshot => !sameDrawing(snapshot, draft));
    const target = source[index];
    const remaining = source.slice(0, Math.max(0, index));
    if (target && (target.elements.length > maxElements || !hasRoom(target.elements))) {
      setCapacityMessage('Board size limit reached. Remove some artwork before adding more.');
      return;
    }
    const opposite = items => target ? [...items, drawingSnapshot(draft)] : items;
    if (direction === 'undo') {
      setPast(remaining);
      setFuture(opposite);
    } else {
      setFuture(remaining);
      setPast(opposite);
    }
    if (!target) return;
    setDraft(current => ({ ...current, ...target }));
    setSelectedIds([]);
    setEdit(null);
  }

  function hit(elements, point) {
    return elements.findLast(element => containsPoint(element, point, 7 / zoom));
  }

  function start(point, event) {
    if (!enabled || edit) return;
    const target = hit(draft.elements, point);
    if (tool === 'select') {
      const handle = event.target.getAttribute('data-handle');
      if (handle && selectedBounds) {
        gesture.current = { kind: handle, start: point, bounds: selectedBounds, ids: selectedIds };
      } else if (target) {
        let ids = selectedIds;
        if (event.shiftKey) {
          ids = ids.includes(target.id) ? ids.filter(id => id !== target.id) : [...ids, target.id];
        } else if (!ids.includes(target.id)) {
          ids = [target.id];
        }
        setSelectedIds(ids);
        if (ids.includes(target.id)) {
          gesture.current = { kind: 'move', start: point, ids, bounds: selectionBounds(draft.elements.filter(item => ids.includes(item.id))) };
        }
      } else {
        if (!event.shiftKey) setSelectedIds([]);
        gesture.current = { kind: 'marquee', start: point, ids: event.shiftKey ? selectedIds : [] };
      }
    } else if (tool === 'eraser') {
      gesture.current = { kind: 'erase', removed: new Set(target ? [target.id] : []) };
      if (target) setPreview(draft.elements.filter(item => item.id !== target.id));
    } else if (textTools.has(tool)) {
      gesture.current = { kind: 'text', start: point, target };
    } else if (tool === 'emoji') {
      gesture.current = { kind: 'place' };
    } else {
      gesture.current = { kind: 'draw', start: point, points: [point], id: crypto.randomUUID() };
    }
  }

  function updatedGesture(point) {
    const current = gesture.current;
    if (!current) return null;
    if (current.kind === 'erase') {
      const target = hit(draft.elements.filter(item => !current.removed.has(item.id)), point);
      if (target) current.removed.add(target.id);
      return current.removed.size ? draft.elements.filter(item => !current.removed.has(item.id)) : null;
    }
    if (current.kind === 'draw') {
      const last = current.points.at(-1);
      if (tool === 'pen' && Math.hypot(last.x - point.x, last.y - point.y) > 0.8 / zoom) {
        if (current.points.length === 4096) {
          current.points = current.points.filter((_, index) => index % 2 === 0);
        }
        current.points.push(point);
      }
      const element = createElement(activeType, current.start, point, { ...toolStyle, id: current.id }, current.points);
      return element && draft.elements.length < maxElements ? [...draft.elements, element] : null;
    }
    if (['move', 'resize', 'rotate'].includes(current.kind)) {
      return transformSelection(draft.elements, current, point);
    }
    return null;
  }

  function move(point, dragged) {
    const current = gesture.current;
    if (!current) return;
    if (current.kind === 'marquee') {
      if (dragged) setMarquee(dragBox(current.start, point));
    } else if (dragged || current.kind === 'erase') {
      setPreview(updatedGesture(point));
    }
  }

  function cancel() {
    gesture.current = null;
    setMarquee(null);
    setPreview(null);
  }

  function finish(point, dragged) {
    const current = gesture.current;
    if (!current) return;
    if (current.kind === 'marquee') {
      if (dragged) {
        const box = dragBox(current.start, point);
        const picked = draft.elements.filter(item => withinMarquee(elementBounds(item), box)).map(item => item.id);
        setSelectedIds([...new Set([...current.ids, ...picked])]);
      }
    } else if (current.kind === 'place') {
      if (!dragged) onPlace(point);
    } else if (current.kind === 'text') {
      const target = current.target;
      if (!dragged && target?.type === activeType) openText(target);
      else placeText(current.start, dragged ? point : current.start);
    } else if (current.kind === 'erase' && !dragged && current.removed.size) {
      commit({ elements: draft.elements.filter(item => !current.removed.has(item.id)) });
    } else if (dragged || current.kind === 'draw' || current.kind === 'erase') {
      const next = updatedGesture(point);
      if (next && next.every(validElement)) commit({ elements: next });
    }
    cancel();
  }

  function applyStyle(patch) {
    if (selection.length) {
      const elements = draft.elements.map(element => {
        if (!selectedIds.includes(element.id)) return element;
        const next = fitText({ ...element, ...patch });
        return validElement(next) ? next : element;
      });
      if (elements.some((element, index) => element !== draft.elements[index])) commit({ elements });
    } else {
      setStyleByTool(current => ({ ...current, [tool]: { ...current[tool], ...patch } }));
    }
  }

  function insertCopies(items, resolved = new Set()) {
    if (!items?.length || items.length + draft.elements.length > maxElements) return;
    const copies = items.map(item => ({ ...item, id: crypto.randomUUID(), x: item.x + 24, y: item.y + 24 }));
    if (!copies.every(item => validElement(item) && (item.type !== 'image' || Object.hasOwn(assets, item.assetId) || resolved.has(item.assetId)))) return;
    if (!commit({ elements: [...draft.elements, ...copies] })) return;
    setTool('select');
    setSelectedIds(copies.map(item => item.id));
  }

  useLayoutEffect(() => {
    pasteCopies.current = enabled ? insertCopies : null;
    return () => { pasteCopies.current = null; };
  });

  function removeSelection() {
    if (!selection.length) return;
    commit({ elements: draft.elements.filter(item => !selectedIds.includes(item.id)) });
    setSelectedIds([]);
  }

  function editElement(element) {
    if (textTools.has(element.type)) openText(element);
    if (element.type === 'chart') onEditChart(element);
  }

  useEffect(() => {
    if (!enabled || !keyboard) return;
    function keydown(event) {
      if (event.defaultPrevented || isInput(event.target) || event.target.closest?.('dialog')) return;
      const key = event.key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;
      if (mod && key === 'z') {
        event.preventDefault();
        restore(event.shiftKey ? 'redo' : 'undo');
      } else if (mod && key === 'y') {
        event.preventDefault();
        restore('redo');
      } else if (mod && key === 'd' && selection.length) {
        event.preventDefault();
        insertCopies(selection);
      } else if (mod && key === 'a') {
        event.preventDefault();
        setTool('select');
        setSelectedIds(draft.elements.map(item => item.id));
      } else if (!mod && (key === 'delete' || key === 'backspace') && selection.length) {
        event.preventDefault();
        removeSelection();
      } else if (key === 'escape') {
        cancel();
        setSelectedIds([]);
      } else if (key === 'enter' && !event.target.closest?.('button,a') && selection.length === 1) {
        editElement(selection[0]);
      }
    }
    function copy(event) {
      if (isInput(event.target) || event.target.closest?.('dialog') || !selection.length || !event.clipboardData) return;
      clipboard.current = selection;
      event.clipboardData.setData(clipboardType, JSON.stringify(selection));
      event.clipboardData.setData('text/plain', selection.map(item => item.text || item.type).join('\n'));
      event.preventDefault();
    }
    async function paste(event) {
      if (isInput(event.target) || event.target.closest?.('dialog') || !event.clipboardData) return;
      const raw = event.clipboardData.getData(clipboardType);
      let items;
      try {
        items = raw ? JSON.parse(raw) : event.clipboardData.types.length ? null : clipboard.current;
      } catch {
        return;
      }
      if (!Array.isArray(items) || items.length > maxElements || !items.every(validElement)) return;
      event.preventDefault();
      const missing = new Set(items.filter(item => item.type === 'image' && !Object.hasOwn(assets, item.assetId)).map(item => item.assetId));
      try {
        await Promise.all([...missing].map(id => {
          if (!resolveAsset) throw Error('Images are unavailable.');
          return resolveAsset(id);
        }));
        pasteCopies.current?.(items, missing);
      } catch {
        if (pasteCopies.current) onClipboardError('The copied image is unavailable on this board.');
      }
    }
    document.addEventListener('keydown', keydown);
    document.addEventListener('copy', copy);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('copy', copy);
      document.removeEventListener('paste', paste);
    };
  });

  return {
    placeText,
    visible, selectedBounds, selectionCount: selection.length, marquee, edit, style,
    capacityMessage,
    busy: Boolean(gesture.current || edit),
    selectedChart: selection.length === 1 && selection[0].type === 'chart' ? selection[0] : null,
    selectionType: selection.length ? selection[0].type : null,
    canUndo: past.length > 0, canRedo: future.length > 0,
    start, move, finish, cancel, setActiveTool, editText, applyStyle,
    closeText: () => setEdit(null),
    doubleClick: point => {
      const target = hit(draft.elements, point);
      if (enabled && tool === 'select' && target) editElement(target);
    },
    canInsertElement,
    insertElement: element => {
      if (!enabled || draft.elements.length >= maxElements || !validElement(element)) return false;
      if (!commit({ elements: [...draft.elements, element] })) return false;
      setTool('select');
      setSelectedIds([element.id]);
      return true;
    },
    // Puts a whole set of changes on the board as one step, so one undo takes all of it back.
    replaceElements: (elements, select = []) => {
      if (elements.length > maxElements || !elements.every(validElement) || !commit({ elements })) return false;
      setTool('select');
      setSelectedIds(select);
      return true;
    },
    selectedIds: selection.map(item => item.id),
    updateElement: element => {
      if (validElement(element)) {
        commit({ elements: draft.elements.map(current => current.id === element.id ? element : current) });
      }
    },
    changeBackground: background => {
      if (background !== draft.background) commit({ background });
    },
    undo: () => restore('undo'),
    redo: () => restore('redo'),
    resetHistory,
    rebaseHistory,
    discardInteraction,
    dismissCapacityMessage: () => setCapacityMessage(''),
    duplicate: () => insertCopies(selection),
    removeSelection,
  };
}
