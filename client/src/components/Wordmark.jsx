import React from 'react';

/** Own wordmark: speech-bubble mark + "LUMEN" (first syllable in lime). */
export default function Wordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <path d="M7 5h18a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-9l-6 5v-5H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
        <g className="wm-dots">
          <circle cx="11.5" cy="13.5" r="1.7" />
          <circle cx="16" cy="13.5" r="1.7" />
          <circle cx="20.5" cy="13.5" r="1.7" />
        </g>
      </svg>
      <span><span className="wm-lu">LU</span><span className="wm-men">MEN</span></span>
    </span>
  );
}
