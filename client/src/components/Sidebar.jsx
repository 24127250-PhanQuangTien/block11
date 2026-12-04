import React, { useRef } from 'react';
import { Hash, X, RefreshCw, AlertCircle, SearchX, MessageSquare, PanelLeftOpen } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap.js';
import { initialOf, avatarTone } from '../chat.js';

export default function Sidebar({
  rooms, allRooms, status, onRetry, currentRoomId, onSelect, open, overlay, onClose, onOpen, query, displayName,
}) {
  const ref = useRef(null);
  useFocusTrap(open && overlay, ref, onClose);

  return (
    <>
      {open && overlay && <div className="scrim" aria-hidden="true" onClick={onClose} />}
      <aside
        ref={ref}
        id="room-drawer"
        className={`sidebar ${open ? 'open' : ''}`}
        aria-label="Danh sách phòng"
        role={open && overlay ? 'dialog' : undefined}
        aria-modal={open && overlay ? 'true' : undefined}
      >
        <div className="sidebar-header">
          <h2 className="sidebar-title bar-heading">Phòng</h2>
          <button type="button" className="btn-icon drawer-close" onClick={onClose} aria-label="Đóng danh sách phòng">
            <X size={18} aria-hidden="true" />
          </button>
          <button type="button" className="btn-icon rail-expand" onClick={onOpen} aria-label="Mở rộng danh sách phòng">
            <PanelLeftOpen size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="rooms-list" aria-label="Phòng chat" aria-busy={status === 'loading'}>
          {status === 'loading' && (
            <div className="rooms-skeleton" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}
            </div>
          )}

          {status === 'error' && (
            <div className="state-block error" role="alert">
              <AlertCircle size={28} aria-hidden="true" />
              <p>Không tải được danh sách phòng.</p>
              <button type="button" className="btn-secondary" onClick={onRetry}>
                <RefreshCw size={14} aria-hidden="true" /> Thử lại
              </button>
            </div>
          )}

          {status === 'ready' && allRooms.length === 0 && (
            <div className="state-block">
              <MessageSquare size={28} aria-hidden="true" />
              <p>Chưa có phòng nào.</p>
            </div>
          )}

          {status === 'ready' && allRooms.length > 0 && rooms.length === 0 && (
            <div className="state-block">
              <SearchX size={28} aria-hidden="true" />
              <p>Không có phòng khớp “{query}”.</p>
            </div>
          )}

          {status === 'ready' && rooms.map((room) => (
            <button
              type="button"
              key={room.id}
              className={`room-btn ${room.id === currentRoomId ? 'active' : ''}`}
              aria-current={room.id === currentRoomId ? 'true' : undefined}
              title={room.name}
              onClick={() => onSelect(room.id)}
            >
              <Hash size={16} className="room-hash" aria-hidden="true" />
              <span className="room-initial" aria-hidden="true">{initialOf(room.name)}</span>
              <span className="room-name">{room.name}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="user-avatar-sm" aria-hidden="true" style={{ '--tint': avatarTone(displayName) }}>
            {initialOf(displayName)}
          </span>
          <div className="user-info">
            <span className="user-name">{displayName}</span>
            <span className="user-status">Tên hiển thị</span>
          </div>
        </div>
      </aside>
    </>
  );
}
