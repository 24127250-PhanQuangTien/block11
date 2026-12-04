import React from 'react';
import { Menu, Search, Sun, Moon, WifiOff } from 'lucide-react';
import Wordmark from './Wordmark.jsx';
import { initialOf, avatarTone } from '../chat.js';

export function ConnectionPill({ connection, label }) {
  const cls = connection === 'connected' ? 'connected' : connection === 'offline' ? 'disconnected' : 'reconnecting';
  return (
    <div className={`connection-pill ${cls}`} data-state={connection} role="status">
      {connection === 'offline'
        ? <WifiOff size={16} aria-hidden="true" />
        : <span className="connection-dot" aria-hidden="true" />}
      <span className="connection-label">{label}</span>
    </div>
  );
}

export default function Header({
  connection, connectionLabel, theme, onToggleTheme, displayName, onChangeName,
  roomQuery, onRoomQuery, onOpenSearch, onOpenNav, navOpen,
}) {
  const nextTheme = theme === 'dark' ? 'sáng' : 'tối';
  return (
    <header className="app-header">
      <div className="header-row">
        <button
          type="button"
          className="btn-icon nav-toggle"
          onClick={onOpenNav}
          aria-label="Mở danh sách phòng"
          aria-expanded={navOpen}
          aria-controls="room-drawer"
        >
          <Menu size={18} aria-hidden="true" />
        </button>
        <Wordmark />

        <form className="header-search" role="search" onSubmit={(e) => e.preventDefault()}>
          <div className="search-pill">
            <input
              type="search"
              value={roomQuery}
              onChange={(e) => onRoomQuery(e.target.value)}
              placeholder="Tìm phòng…"
              aria-label="Tìm phòng"
              autoComplete="off"
              enterKeyHint="search"
            />
            <Search size={16} aria-hidden="true" />
          </div>
        </form>

        <div className="header-spacer" />
        <div className="header-actions">
          <ConnectionPill connection={connection} label={connectionLabel} />
          <button
            type="button"
            className="btn-icon"
            onClick={onToggleTheme}
            aria-label={`Chuyển sang giao diện ${nextTheme}`}
            title={`Giao diện ${nextTheme}`}
          >
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={onChangeName}
            aria-label={`Đổi tên hiển thị (hiện tại: ${displayName})`}
            title={`Đổi tên (${displayName})`}
            style={{ '--tint': avatarTone(displayName) }}
          >
            <span className="user-avatar-sm" aria-hidden="true" style={{ width: 28, height: 28, fontSize: 13 }}>
              {initialOf(displayName)}
            </span>
          </button>
        </div>
      </div>

      <div className="header-search-m">
        <button type="button" className="search-pill search-pill-btn" onClick={onOpenSearch} aria-haspopup="dialog">
          <Search size={16} aria-hidden="true" />
          <span>Tìm phòng…</span>
        </button>
      </div>
    </header>
  );
}
