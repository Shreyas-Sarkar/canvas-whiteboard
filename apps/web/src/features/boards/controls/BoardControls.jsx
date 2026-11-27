import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight, Check, Circle, Copy, Diamond, Eraser, Feather, Grip, Grid2X2, Hand, List, Minus,
  MousePointer2, Pencil, Redo2, Scan, Square, StickyNote, Trash2, Type, Undo2, Waves,
} from 'lucide-react';
import './board-controls.css';

const toolGroups = [
  [
    ['select', 'Select', MousePointer2],
    ['hand', 'Pan canvas', Hand],
    ['text', 'Text', Type],
    ['handwriting', 'Handwriting', Feather],
    ['sticky', 'Place or edit sticky note', StickyNote],
    ['bullets', 'Bullets', List],
  ],
  [
    ['rect', 'Rectangle', Square],
    ['ellipse', 'Ellipse', Circle],
    ['diamond', 'Diamond', Diamond],
    ['line', 'Line', Minus],
    ['arrow', 'Arrow', ArrowRight],
  ],
  [['pen', 'Pen', Pencil], ['eraser', 'Eraser', Eraser]],
];

const patterns = [['dots', 'Dots', Grip], ['grid', 'Grid', Grid2X2], ['plain', 'Plain', Square]];
const inkColors = [
  ['Ink', '#303c36'], ['Green', '#276d4c'], ['Blue', '#245ad8'], ['Red', '#d8193f'],
  ['Amber', '#d57911'], ['Violet', '#7840d8'], ['Teal', '#0898a4'], ['Pink', '#dd498f'],
];
const fillColors = [
  ['No fill', 'none'], ['White', '#ffffff'], ['Yellow', '#fff0b8'], ['Mint', '#ddefdf'],
  ['Blue', '#e2ecff'], ['Pink', '#f8dcec'], ['Lavender', '#e7e0fa'], ['Peach', '#f9e1c9'],
  ['Gray', '#e3e8e5'],
];
const widths = [1, 2, 4];
const sizes = [14, 18, 24, 34, 48];
const textTools = ['text', 'handwriting', 'sticky', 'bullets'];
const filledTools = ['sticky', 'rect', 'ellipse', 'diamond'];
const strokeTools = ['rect', 'ellipse', 'diamond', 'line', 'arrow', 'pen'];

function ControlButton({ label, children, ...props }) {
  return <button type="button" aria-label={label} title={label} {...props}>{children}</button>;
}

export function HistoryControls({ canUndo, canRedo, onUndo, onRedo }) {
  return (
    <div className="board-history" role="group" aria-label="Edit history">
      <ControlButton label="Undo" onClick={onUndo} disabled={!canUndo}><Undo2 /></ControlButton>
      <ControlButton label="Redo" onClick={onRedo} disabled={!canRedo}><Redo2 /></ControlButton>
    </div>
  );
}

export function ToolRail({ tool, onTool, readOnly, onFit, children }) {
  const groups = readOnly ? [[toolGroups[0][1]]] : toolGroups;
  return (
    <aside className="board-tool-rail" aria-label="Canvas tools">
      {groups.map(group => (
        <div className="board-tool-group" key={group[0][0]}>
          {group.map(([value, label, Icon]) => (
            <ControlButton
              key={value}
              label={label}
              aria-pressed={readOnly || value === tool}
              onClick={() => onTool(value)}
            >
              <Icon />
            </ControlButton>
          ))}
        </div>
      ))}
      <div className="board-tool-group">
        <ControlButton label="Fit board" onClick={onFit}><Scan /></ControlButton>
        {children}
      </div>
    </aside>
  );
}

export function BackgroundControls({ background, onBackground }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    panel.current.querySelector('[aria-pressed="true"]')?.focus();
    function closeOutside(event) {
      if (wrapper.current && !wrapper.current.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [open]);

  return (
    <div className="board-background" ref={wrapper}>
      <ControlButton
        ref={trigger}
        label="Canvas background"
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
      >
        <Grid2X2 />
      </ControlButton>
      {open && (
        <div ref={panel} id={panelId} className="board-background-panel" role="group" aria-label="Canvas background pattern">
          <span className="board-property-label">Pattern</span>
          {patterns.map(([value, label, Icon]) => (
            <button
              type="button"
              key={value}
              aria-pressed={value === (background ?? 'dots')}
              onClick={() => {
                onBackground(value);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <Icon />
              <span>{label}</span>
              {value === (background ?? 'dots') && <Check className="board-pattern-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PropertyGroup({ label, children }) {
  return (
    <div className="board-property-group" role="group" aria-label={label}>
      <span aria-hidden="true" className="board-property-label">{label}</span>
      {children}
    </div>
  );
}

function ColorSwatches({ label, options, value, onChange }) {
  const validColor = /^#[0-9a-f]{6}$/i.test(value);
  const custom = validColor && !options.some(([, color]) => color === value);
  return (
    <PropertyGroup label={label}>
      {options.map(([name, color]) => (
        <ControlButton
          key={color}
          label={color === 'none' ? name : `${label} color ${name}`}
          className={color === 'none' ? 'board-swatch board-clear-swatch' : 'board-swatch'}
          style={color === 'none' ? undefined : { '--swatch-color': color }}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
        />
      ))}
      <span
        className={custom ? 'board-custom-swatch is-custom' : 'board-custom-swatch'}
        style={custom ? { '--swatch-color': value } : undefined}
      >
        <input
          type="color"
          aria-label={`Custom ${label.toLowerCase()} color`}
          title={`Custom ${label.toLowerCase()} color`}
          value={validColor ? value : '#303c36'}
          onChange={event => onChange(event.currentTarget.value)}
        />
      </span>
    </PropertyGroup>
  );
}

function FontControls({ font, fontSize, onStyle }) {
  return (
    <>
      <PropertyGroup label="Font">
        <ControlButton label="Sans serif" aria-pressed={font === 'sans'} onClick={() => onStyle({ font: 'sans' })}>
          Aa
        </ControlButton>
        <ControlButton label="Caveat" className="board-caveat-option" aria-pressed={font === 'hand'} onClick={() => onStyle({ font: 'hand' })}>
          Aa
        </ControlButton>
      </PropertyGroup>
      <PropertyGroup label="Size">
        {sizes.map(size => (
          <ControlButton
            key={size}
            label={`Font size ${size}`}
            aria-pressed={size === fontSize}
            onClick={() => onStyle({ fontSize: size })}
          >
            {size}
          </ControlButton>
        ))}
        <input
          key={fontSize}
          className="board-font-size"
          type="number"
          aria-label="Custom font size"
          title="Custom font size"
          defaultValue={fontSize ?? 24}
          min={1}
          max={512}
          onBlur={event => {
            const input = event.currentTarget;
            const size = input.valueAsNumber;
            if (size >= 1 && size <= 512 && Number.isInteger(size)) {
              if (size !== fontSize) onStyle({ fontSize: size });
            } else {
              input.value = fontSize ?? 24;
            }
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </PropertyGroup>
    </>
  );
}

export function PropertiesBar({ tool, style, onStyle, background, onBackground, selectionCount, onDuplicate, onDelete, onEdit }) {
  const selected = selectionCount > 0;
  const media = ['image', 'emoji', 'chart'].includes(tool);
  const text = textTools.includes(tool) || (selected && !!style?.font);
  const filled = filledTools.includes(tool) || (selected && !media && style?.fill !== undefined);
  const stroke = strokeTools.includes(tool) || (selected && !media && !text);
  if (!text && !filled && !stroke && !selected && !onBackground) return null;

  return (
    <div className="board-properties" role="group" aria-label="Canvas properties">
      {(stroke || text || filled) && (
        <div className="board-property-row">
          {(stroke || text) && (
            <ColorSwatches
              label={text ? 'Text' : 'Stroke'}
              options={inkColors}
              value={style?.stroke}
              onChange={color => onStyle({ stroke: color })}
            />
          )}
          {filled && (
            <ColorSwatches label="Fill" options={fillColors} value={style?.fill} onChange={fill => onStyle({ fill })} />
          )}
        </div>
      )}
      {(stroke || text || selected || onBackground) && (
        <div className="board-property-row">
          {stroke && (
            <>
              <PropertyGroup label="Width">
                {widths.map(width => (
                  <ControlButton
                    key={width}
                    label={`Stroke width ${width}`}
                    aria-pressed={width === style?.strokeWidth}
                    onClick={() => onStyle({ strokeWidth: width })}
                  >
                    <span className="board-width-sample" style={{ '--sample-size': `${width + 2}px` }} />
                  </ControlButton>
                ))}
              </PropertyGroup>
              <PropertyGroup label="Style">
                <ControlButton label="Solid style" aria-pressed={!style?.sketch} onClick={() => onStyle({ sketch: false })}><Minus /></ControlButton>
                <ControlButton label="Sketch style" aria-pressed={!!style?.sketch} onClick={() => onStyle({ sketch: true })}><Waves /></ControlButton>
              </PropertyGroup>
            </>
          )}
          {text && <FontControls font={style?.font} fontSize={style?.fontSize} onStyle={onStyle} />}
          {selected && (
            <PropertyGroup label="Selection">
              {onEdit && <ControlButton label="Edit chart" onClick={onEdit}><Pencil /></ControlButton>}
              <ControlButton label="Duplicate selection" onClick={onDuplicate}><Copy /></ControlButton>
              <ControlButton label="Delete selection" onClick={onDelete}><Trash2 /></ControlButton>
            </PropertyGroup>
          )}
          {onBackground && <BackgroundControls background={background} onBackground={onBackground} />}
        </div>
      )}
    </div>
  );
}
