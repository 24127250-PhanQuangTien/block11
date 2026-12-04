import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap.js';

export default function Lightbox({ url, onClose }) {
  const ref = useRef(null);
  useFocusTrap(true, ref, onClose);
  return (
    <div className="modal-scrim lightbox" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lightbox-body" ref={ref} role="dialog" aria-modal="true" aria-label="Xem ảnh">
        <img className="lightbox-img" src={url} alt="Ảnh đính kèm (phóng to)" />
        <button type="button" className="btn-icon lightbox-close" onClick={onClose} aria-label="Đóng ảnh">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
