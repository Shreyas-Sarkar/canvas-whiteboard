import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChartColumn, ChartLine, ChartPie, Donut, Plus, Trash2, X } from 'lucide-react';
import { maxChartRows, maxChartValue, validChart } from '../../../../../../packages/board-elements/media.js';
import { validText } from '../../../../../../packages/board-elements/text.js';
import './media-controls.css';

const options = [
  ['bar', 'Bar', ChartColumn], ['line', 'Line', ChartLine], ['pie', 'Pie', ChartPie], ['donut', 'Donut', Donut],
];
const colors = ['#276d4c', '#245ad8', '#d8193f', '#d57911', '#7840d8', '#0898a4', '#dd498f'];
const defaultChart = {
  title: 'Comparison',
  type: 'bar',
  rows: [30, 55, 40, 68].map((value, index) => ({ label: `Q${index + 1}`, value, color: colors[index] })),
};

function withDraftKey(row, id) {
  return { ...row, id, value: String(row.value) };
}

export function ChartEditor({ value = defaultChart, onSave, onClose }) {
  const chart = value ?? defaultChart;
  const [type, setType] = useState(chart.type);
  const [title, setTitle] = useState(chart.title);
  const [rows, setRows] = useState(() => chart.rows.map(withDraftKey));
  const [submitted, setSubmitted] = useState(false);
  const dialog = useRef(null);
  const titleInput = useRef(null);
  const nextRow = useRef(chart.rows.length);
  const pendingRow = useRef(null);
  const formId = useId();
  const formHeading = `${formId}-heading`;
  const dataHeading = `${formId}-data`;
  const titleError = submitted && !validText(title, 80);
  const radial = type === 'pie' || type === 'donut';
  const data = {
    type,
    title: title.trim(),
    rows: rows.map(row => ({ label: row.label.trim(), value: row.value === '' ? NaN : Number(row.value), color: row.color })),
  };
  const missingPositive = submitted && radial && data.rows.every(row => row.value === 0);

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    titleInput.current?.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  function updateRow(id, change) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...change } : row));
  }

  function addRow() {
    const id = nextRow.current++;
    pendingRow.current = id;
    const row = withDraftKey({ label: '', value: 0, color: colors[rows.length % colors.length] }, id);
    setRows(current => [...current, row]);
  }

  function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (validChart(data)) onSave(data);
    else requestAnimationFrame(() => dialog.current?.querySelector('[aria-invalid="true"]')?.focus());
  }

  return (
    <dialog ref={dialog} className="chart-editor" aria-labelledby={formHeading}
      onCancel={event => { event.preventDefault(); onClose(); }} onKeyDown={event => event.stopPropagation()}>
      <form onSubmit={submit} noValidate>
        <div className="chart-editor-heading">
          <h2 id={formHeading}>{chart === defaultChart ? 'Add chart' : 'Edit chart'}</h2>
          <button type="button" className="chart-editor-icon" onClick={onClose} aria-label="Close chart editor">
            <X size={16} />
          </button>
        </div>

        <fieldset className="chart-type-fields">
          <legend>Type</legend>
          <div className="chart-type-options">
            {options.map(([key, name, Icon]) => (
              <label key={key}>
                <input type="radio" name={`${formId}-type`} value={key} checked={type === key} onChange={() => setType(key)} />
                <span><Icon size={17} aria-hidden="true" />{name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="chart-title-field">
          Title
          <input ref={titleInput} type="text" value={title} maxLength={80} onChange={event => setTitle(event.target.value)}
            aria-invalid={titleError || undefined} aria-describedby={titleError ? `${formId}-title-error` : undefined} />
        </label>
        {titleError && <p className="chart-editor-error" id={`${formId}-title-error`} role="alert">Enter a valid title.</p>}

        <section className="chart-data-fields" aria-labelledby={dataHeading}>
          <div className="chart-data-heading">
            <h3 id={dataHeading}>Data</h3>
            <button type="button" className="chart-editor-add" onClick={addRow} disabled={rows.length >= maxChartRows}>
              <Plus size={14} aria-hidden="true" /> Add row
            </button>
          </div>
          {missingPositive && <p className="chart-editor-error" role="alert">Enter at least one value greater than zero.</p>}
          <div className="chart-editor-rows">
            {rows.map(({ id, label, value, color }, index) => {
              const rowNumber = index + 1;
              const number = data.rows[index].value;
              const invalidLabel = submitted && (!label.trim() || !validText(label, 40));
              const invalidValue = submitted && (!Number.isFinite(number) || Math.abs(number) > maxChartValue || (radial && number < 0));
              const labelErrorId = `${formId}-label-${id}`;
              const valueErrorId = `${formId}-value-${id}`;
              return (
                <div className="chart-editor-row" key={id}>
                  <input type="color" aria-label={`Row ${rowNumber} color`} value={color}
                    onChange={event => updateRow(id, { color: event.target.value })} />
                  <input type="text" aria-label={`Row ${rowNumber} label`} placeholder="Label" maxLength={40} value={label}
                    aria-invalid={invalidLabel || undefined} aria-describedby={invalidLabel ? labelErrorId : undefined}
                    ref={input => {
                      if (input && pendingRow.current === id) {
                        pendingRow.current = null;
                        input.focus();
                      }
                    }}
                    onChange={event => updateRow(id, { label: event.target.value })} />
                  <input type="number" aria-label={`Row ${rowNumber} value`} placeholder="Value" step="any" value={value}
                    aria-invalid={invalidValue || undefined} aria-describedby={invalidValue ? valueErrorId : undefined}
                    onChange={event => updateRow(id, { value: event.target.value })} />
                  <button type="button" className="chart-editor-icon" disabled={rows.length === 1}
                    onClick={() => setRows(current => current.filter(row => row.id !== id))} aria-label={`Remove row ${rowNumber}`}>
                    <Trash2 size={15} />
                  </button>
                  {invalidLabel && <p id={labelErrorId} className="chart-editor-error" role="alert">Enter a label for row {rowNumber}.</p>}
                  {invalidValue && (
                    <p id={valueErrorId} className="chart-editor-error" role="alert">
                      Enter a value between {radial ? '0' : '−1,000,000,000'} and 1,000,000,000 for row {rowNumber}.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="chart-editor-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" type="submit">Save chart</button>
        </div>
      </form>
    </dialog>
  );
}
