import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

/**
 * Attachment inside a message. The wrapper has an aspect-ratio box from the first paint (4:3 until the
 * real size is known) so the list does not jump while the image loads.
 */
export default function ImageTile({ url, onOpen, onSettled }) {
  const [state, setState] = useState('loading'); // loading | ready | error
  const [ratio, setRatio] = useState(4 / 3);
  // Report after the layout for the real aspect ratio is committed (so the list can re-pin to the bottom).
  useEffect(() => {
    if (state !== 'loading') onSettled?.();
  }, [state, ratio]); // eslint-disable-line react-hooks/exhaustive-deps
  const width = Math.round(Math.min(360, 320 * ratio));

  return (
    <button
      type="button"
      className={`image-tile ${state}`}
      style={{ aspectRatio: String(ratio), width: `min(100%, ${width}px)` }}
      onClick={() => state !== 'error' && onOpen(url)}
      aria-label={state === 'error' ? 'Không tải được ảnh' : 'Xem ảnh lớn'}
      disabled={state === 'error'}
    >
      {state === 'error' ? (
        <span className="image-fallback">
          <ImageOff size={22} aria-hidden="true" />
          Không tải được ảnh
        </span>
      ) : (
        <img
          className="message-img"
          src={url}
          alt="Ảnh đính kèm"
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (w && h) setRatio(Math.min(3, Math.max(0.5, w / h)));
            setState('ready');
          }}
          onError={() => {
            setState('error');
          }}
        />
      )}
    </button>
  );
}
