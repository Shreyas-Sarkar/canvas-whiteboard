import React from 'react';

export const accent = '#ff4a26';

// One pen stroke that writes a C and keeps going.
export function Mark(props) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      <path
        d="M45.5 15.5C39 6.5 24 6 14.5 16.5C4.5 27.5 6.5 47 20.5 53.5C33 59.3 48 53 48 41.5C48 34.5 42.5 30.5 37 32C30.5 33.8 29 41.5 33 47C38.5 54.5 51 54 58 46"
        fill="none" stroke={accent} strokeWidth="8.6" strokeLinecap="round" strokeLinejoin="round" pathLength="1"
      />
    </svg>
  );
}

export default function Brand() {
  return <a className="brand" href="/" aria-label="Canvas home"><Mark />Canvas</a>;
}
