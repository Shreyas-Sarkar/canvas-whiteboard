import React, { useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Download, Maximize, Minus, Plus, SquarePen, Users } from 'lucide-react';
import { Artwork } from '../boards/Artwork';
import Brand from '../../shared/Brand';
import './landing.css';

function SamplePreview() {
  const [zoom, setZoom] = useState(() => matchMedia('(max-width: 650px)').matches ? 1 : 0);
  const viewport = useRef(null);
  const drag = useRef(null);

  function startPan(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || zoom === 0) return;
    const surface = event.currentTarget;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      left: surface.scrollLeft,
      top: surface.scrollTop,
    };
    surface.setPointerCapture(event.pointerId);
  }

  function pan(event) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { x, y, left, top } = drag.current;
    event.currentTarget.scrollTo(left + x - event.clientX, top + y - event.clientY);
  }

  function setPreviewZoom(value) {
    setZoom(value);
    if (value === 0) viewport.current.scrollTo(0, 0);
  }

  return (
    <figure className="landing-preview" aria-labelledby="landing-preview-title">
      <figcaption className="landing-preview-header">
        <span id="landing-preview-title"><SquarePen size={16} aria-hidden="true" /> Sample board</span>
        <a href="/sample">Open full sample <ArrowUpRight size={16} aria-hidden="true" /></a>
      </figcaption>
      <div
        className="landing-preview-canvas"
        data-zoom={zoom}
        ref={viewport}
        role="region"
        aria-label="Scrollable board preview"
        tabIndex={0}
        onPointerDown={startPan}
        onPointerMove={pan}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        <svg viewBox="0 0 952 552" role="img" aria-label="First-run onboarding, a sample journey map from a first visit to a first saved idea">
          <Artwork />
        </svg>
      </div>
      <div className="landing-preview-footer">
        <p>View only</p>
        <div className="landing-preview-controls" role="group" aria-label="Preview zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom === 0} onClick={() => setPreviewZoom(zoom - 1)}><Minus size={18} aria-hidden="true" /></button>
          <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom === 2} onClick={() => setPreviewZoom(zoom + 1)}><Plus size={18} aria-hidden="true" /></button>
          <button type="button" aria-label="Fit board" title="Fit board" onClick={() => setPreviewZoom(0)}><Maximize size={16} aria-hidden="true" /> Fit</button>
        </div>
      </div>
    </figure>
  );
}

function Workflow() {
  return (
    <section className="landing-workflow" id="how-it-works" aria-labelledby="landing-workflow-title">
      <div className="landing-container landing-workflow-layout">
        <h2 id="landing-workflow-title">From blank canvas to <span>shipped idea.</span></h2>
        <ol className="landing-steps" role="list">
          <li>
            <div className="landing-step-copy">
              <h3>Open a canvas</h3>
              <p>Start with a private board. Drop in a sticky note to capture the first question.</p>
            </div>
            <div className="landing-step-art landing-step-notes" aria-hidden="true">
              <span>How do people get started?</span>
              <span>What comes next?</span>
            </div>
          </li>
          <li>
            <div className="landing-step-copy">
              <h3>Map it out</h3>
              <p>Organize your notes, connect the steps with arrows, and add an image or chart for context.</p>
            </div>
            <div className="landing-step-art landing-step-flow" aria-hidden="true">
              <span>Sign up</span>
              <ArrowRight size={16} />
              <span>First board</span>
              <ArrowRight size={16} />
              <span>Save an idea</span>
            </div>
          </li>
          <li>
            <div className="landing-step-copy">
              <h3>Share &amp; ship</h3>
              <p>Invite teammates to edit or view. Export the finished board as a PNG or SVG.</p>
            </div>
            <div className="landing-step-art landing-step-share" aria-hidden="true">
              <span><Users size={17} /> Editor <span className="landing-step-art-divider">/</span> Viewer</span>
              <span><Download size={17} /> PNG <span className="landing-step-art-divider">/</span> SVG</span>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}

export function LandingPage() {
  return (
    <div className="landing">
      <header className="landing-header">
        <nav className="landing-container" aria-label="Main navigation">
          <Brand />
          <div className="landing-nav-links">
            <a className="landing-workflow-link" href="#how-it-works">How it works</a>
            <a href="/login">Sign in</a>
          </div>
        </nav>
      </header>
      <main>
        <section className="landing-hero landing-container" aria-labelledby="landing-title">
          <h1 id="landing-title">A whiteboard for<br /> <span>working things out.</span></h1>
          <p>Sketch a flow, collect notes, and invite your team to work on the same board.</p>
          <div className="landing-actions">
            <a className="primary" href="/signup">Create a board <ArrowRight size={18} aria-hidden="true" /></a>
            <a className="landing-secondary" href="/sample">Explore the sample</a>
          </div>
          <SamplePreview />
        </section>
        <Workflow />
      </main>
      <footer className="landing-footer">
        <div className="landing-container landing-footer-layout">
          <Brand />
          <nav aria-label="Footer navigation">
            <a href="/sample">Sample board</a>
            <a href="#how-it-works">How it works</a>
            <a href="/login">Sign in</a>
          </nav>
          <a className="landing-footer-action" href="/signup">Start a board <ArrowUpRight size={17} aria-hidden="true" /></a>
        </div>
      </footer>
    </div>
  );
}
