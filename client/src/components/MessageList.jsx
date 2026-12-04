import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, MessageSquare, AlertCircle, ArrowDown, Check, Loader } from 'lucide-react';
import ImageTile from './ImageTile.jsx';
import { purify, buildTimeline, formatTime, initialOf, avatarTone, STICK_THRESHOLD_PX } from '../chat.js';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function MessageItem({ msg, continuation, isFresh, displayName, onResend, onOpenImage, onImageSettled }) {
  const isMe = msg.displayName === displayName;
  const html = msg.contentHtml ? purify(msg.contentHtml) : '';
  const full = new Date(msg.createdAt).toLocaleString('vi-VN');
  return (
    <div
      className={`message-group ${isMe ? 'me' : ''} ${continuation ? 'is-continuation' : ''} ${isFresh ? 'is-new' : ''}`}
      data-message-id={msg.id ?? ''}
      data-status={msg.status}
      style={{ '--tint': avatarTone(msg.displayName) }}
    >
      <div className="message-avatar" aria-hidden="true">{initialOf(msg.displayName)}</div>
      <div className="message-content-wrapper">
        {!continuation && (
          <div className="message-header-info">
            <span className="message-sender">{msg.displayName}</span>
            <time className="message-time" dateTime={msg.createdAt} title={full}>{formatTime(msg.createdAt)}</time>
          </div>
        )}
        <div className={`message-bubble ${html ? '' : 'image-only'}`}>
          {continuation && <span className="sr-only">{msg.displayName}: </span>}
          {html && <div className="message-html" dangerouslySetInnerHTML={{ __html: html }} />}
          {msg.imageUrl && <ImageTile url={msg.imageUrl} onOpen={onOpenImage} onSettled={onImageSettled} />}
        </div>
        {isMe && msg.status === 'sending' && (
          <div className="message-footer-status"><Loader size={12} className="spin" aria-hidden="true" />Đang gửi…</div>
        )}
        {isMe && msg.status === 'sent' && (
          <div className="message-footer-status"><Check size={12} aria-hidden="true" />Đã gửi</div>
        )}
        {msg.status === 'failed' && (
          <div className="message-footer-status error">
            <AlertCircle size={13} aria-hidden="true" />
            <span>Gửi lỗi{msg.error ? `: ${msg.error}` : ''}</span>
            <button type="button" className="btn-retry" onClick={() => onResend(msg)}>
              <RefreshCw size={12} aria-hidden="true" />Gửi lại
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Skeletons() {
  return (
    <div aria-hidden="true">
      {[false, false, true, false, true, false].map((me, i) => (
        <div key={i} className={`msg-skeleton ${me ? 'me' : ''}`}>
          <div className="skeleton" />
          <div className="skeleton" style={{ width: `${40 + ((i * 17) % 30)}%` }} />
        </div>
      ))}
    </div>
  );
}

export default function MessageList({
  roomId, messages, status, onRetryHistory, hasMore, loadingOlder, onLoadOlder, displayName, onResend, onOpenImage,
}) {
  const scrollerRef = useRef(null);
  const stickRef = useRef(true); // pinned to the newest message
  const anchorRef = useRef(null); // keeps position when older messages are prepended
  const knownRef = useRef({ room: roomId, keys: new Set(), maxId: 0 });
  const freshRef = useRef(new Set());
  const [showJump, setShowJump] = useState(false);
  const [unseen, setUnseen] = useState(0);

  const timeline = useMemo(() => buildTimeline(messages), [messages]);
  const lastMsg = messages[messages.length - 1];
  const lastKey = lastMsg?.clientMessageId ?? '';

  // Which messages are new arrivals (animate once). Not for history pages or the first load of a room.
  if (knownRef.current.room !== roomId) knownRef.current = { room: roomId, keys: new Set(), maxId: 0 };
  const known = knownRef.current;
  for (const m of messages) {
    if (known.keys.size > 0 && !known.keys.has(m.clientMessageId) && (m.id == null || m.id > known.maxId)) {
      freshRef.current.add(m.clientMessageId);
    }
  }

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  }, []);

  const onScroll = () => {
    const el = scrollerRef.current;
    const stick = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD_PX;
    stickRef.current = stick;
    setShowJump(!stick);
    if (stick) setUnseen(0);
  };

  // Room change: jump to the newest message.
  useLayoutEffect(() => {
    stickRef.current = true;
    setShowJump(false);
    setUnseen(0);
    scrollToBottom();
  }, [roomId, scrollToBottom]);

  // Older page loaded: restore the scroll offset so the viewport does not move.
  useLayoutEffect(() => {
    const a = anchorRef.current;
    const el = scrollerRef.current;
    if (!a || !el) return;
    const firstId = messages.find((m) => m.id != null)?.id;
    if (firstId != null && firstId < a.firstId) {
      el.scrollTop = a.top + (el.scrollHeight - a.height);
      anchorRef.current = null;
    }
  }, [messages]);

  // New tail: follow when pinned or when it is my own message, otherwise count it for the jump button.
  const prevTail = useRef({ room: roomId, key: lastKey, maxId: 0 });
  useLayoutEffect(() => {
    const prev = prevTail.current;
    const maxId = messages.reduce((mx, m) => (m.id != null && m.id > mx ? m.id : mx), 0);
    if (prev.room === roomId && prev.key !== lastKey) {
      const mine = lastMsg && lastMsg.displayName === displayName;
      if (stickRef.current || mine) {
        scrollToBottom(); // instant: smooth scrolling fires scroll events that would unpin the list mid-flight
      } else {
        const fresh = messages.filter((m) => m.id != null && m.id > prev.maxId && m.displayName !== displayName).length;
        if (fresh) setUnseen((u) => u + fresh);
      }
    }
    prevTail.current = { room: roomId, key: lastKey, maxId };
  }, [messages, roomId, lastKey, lastMsg, displayName, scrollToBottom]);

  // Remember what has been rendered (after commit) for the "is this new?" check above.
  useLayoutEffect(() => {
    const k = knownRef.current;
    for (const m of messages) {
      k.keys.add(m.clientMessageId);
      if (m.id != null && m.id > k.maxId) k.maxId = m.id;
    }
  }, [messages]);

  // Keep pinned to the bottom when the viewport resizes (composer grows, mobile keyboard).
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      if (stickRef.current) scrollToBottom();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollToBottom]);

  const handleLoadOlder = () => {
    const el = scrollerRef.current;
    const firstId = messages.find((m) => m.id != null)?.id;
    if (el && firstId != null) anchorRef.current = { top: el.scrollTop, height: el.scrollHeight, firstId };
    onLoadOlder();
  };

  const onImageSettled = useCallback(() => {
    if (stickRef.current) scrollToBottom();
  }, [scrollToBottom]);

  const loading = messages.length === 0 && status !== 'error' && status !== 'ready';

  return (
    <div className="messages-wrap">
      <div
        className="messages-container"
        ref={scrollerRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Tin nhắn"
        aria-busy={loading}
        tabIndex={-1}
      >
        <div className="messages-inner">
          {hasMore && (
            <div className="load-more-container">
              <button type="button" className="btn-load-more" onClick={handleLoadOlder} disabled={loadingOlder}>
                {loadingOlder
                  ? <><RefreshCw className="spin" size={14} aria-hidden="true" />Đang tải…</>
                  : 'Tải tin cũ hơn'}
              </button>
            </div>
          )}

          {loading && <Skeletons />}

          {messages.length === 0 && status === 'error' && (
            <div className="state-block error empty-state" role="alert">
              <AlertCircle size={40} aria-hidden="true" />
              <p>Không tải được tin nhắn của phòng này.</p>
              <button type="button" className="btn-secondary" onClick={onRetryHistory}>
                <RefreshCw size={14} aria-hidden="true" />Thử lại
              </button>
            </div>
          )}

          {messages.length === 0 && status === 'ready' && (
            <div className="state-block empty-state">
              <MessageSquare size={44} aria-hidden="true" />
              <p>Chưa có tin nhắn nào trong phòng này.<br />Hãy gửi tin đầu tiên!</p>
            </div>
          )}

          {timeline.map((item) => (item.type === 'day' ? (
            <div key={item.key} className="day-sep" role="separator" aria-label={item.label}><span>{item.label}</span></div>
          ) : (
            <MessageItem
              key={item.key}
              msg={item.msg}
              continuation={item.continuation}
              isFresh={freshRef.current.has(item.msg.clientMessageId)}
              displayName={displayName}
              onResend={onResend}
              onOpenImage={onOpenImage}
              onImageSettled={onImageSettled}
            />
          )))}
        </div>
      </div>

      {showJump && (
        <button
          type="button"
          className="jump-latest"
          onClick={() => {
            scrollToBottom(true);
            setUnseen(0);
          }}
        >
          <ArrowDown size={16} aria-hidden="true" />
          {unseen > 0 ? `${unseen} tin mới` : 'Tin mới nhất'}
        </button>
      )}
    </div>
  );
}
