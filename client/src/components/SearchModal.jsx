import React, { useMemo, useRef, useState } from 'react';
import { Search, X, Hash, SearchX } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap.js';
import { filterRooms } from '../chat.js';

/** Mobile room search: scrim + blur + 16px dialog (same family as the lightbox). */
export default function SearchModal({ rooms, currentRoomId, onSelect, onClose }) {
  const [query, setQuery] = useState('');
  const ref = useRef(null);
  useFocusTrap(true, ref, onClose);
  const results = useMemo(() => filterRooms(rooms, query), [rooms, query]);

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" ref={ref} role="dialog" aria-modal="true" aria-label="Tìm phòng">
        <div className="dialog-head">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm phòng…"
            aria-label="Tìm phòng"
            autoComplete="off"
            enterKeyHint="go"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0] && !e.nativeEvent.isComposing) onSelect(results[0].id);
            }}
          />
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Đóng tìm kiếm">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="search-results">
          {results.map((room) => (
            <button
              type="button"
              key={room.id}
              className="search-result"
              aria-current={room.id === currentRoomId ? 'true' : undefined}
              onClick={() => onSelect(room.id)}
            >
              <Hash size={16} aria-hidden="true" />
              <span>{room.name}</span>
            </button>
          ))}
          {results.length === 0 && (
            <div className="state-block">
              <SearchX size={28} aria-hidden="true" />
              <p>Không có phòng khớp “{query}”.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
