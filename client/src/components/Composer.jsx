import React, { useRef } from 'react';
import { EditorContent } from '@tiptap/react';
import {
  Bold, Italic, List, ListOrdered, Link as LinkIcon, Image as ImageIcon, Send, X, RefreshCw, AlertCircle, ImageOff,
} from 'lucide-react';
import { byteLength, MAX_CONTENT_BYTES } from '../chat.js';

const kb = (n) => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : kb(n));

function ToolButton({ editor, active, onClick, label, children, disabled }) {
  return (
    <button
      type="button"
      className={`toolbar-btn ${active ? 'is-active' : ''}`}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled || !editor}
    >
      {children}
    </button>
  );
}

export default function Composer({
  editor, attachment, uploadError, validation, canSend, connection, onSend, onLink,
  onPickFile, onRemoveAttachment, onRetryUpload,
}) {
  const fileRef = useRef(null);
  const uploading = attachment?.status === 'uploading';
  const html = editor ? editor.getHTML() : '';
  const bytes = byteLength(html);
  const showCounter = bytes > MAX_CONTENT_BYTES * 0.8;
  const over = bytes > MAX_CONTENT_BYTES;
  const empty = !editor || editor.isEmpty;
  const errorText = validation || uploadError;
  const notConnected = connection !== 'connected';

  const run = (fn) => () => editor && fn(editor.chain().focus()).run();

  return (
    <div className="composer-container">
      <div className="composer-inner">
        {attachment?.status === 'ready' && (
          <div className="image-preview-banner">
            <img className="attach-thumb" src={attachment.previewUrl} alt="Xem trước ảnh" />
            <div className="attach-meta">
              <span className="attach-name">{attachment.name}</span>
              <span className="attach-sub">{fileSize(attachment.size)} · sẵn sàng gửi</span>
            </div>
            <div className="attach-actions">
              <button type="button" className="btn-icon" onClick={onRemoveAttachment} aria-label="Bỏ ảnh">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {attachment && attachment.status !== 'ready' && (
          <div className="attachment-chip" data-state={attachment.status}>
            {attachment.status === 'error'
              ? <span className="attach-thumb" style={{ display: 'grid', placeItems: 'center' }}><ImageOff size={20} aria-hidden="true" /></span>
              : <img className="attach-thumb" src={attachment.previewUrl} alt="" />}
            <div className="attach-meta">
              <span className="attach-name">{attachment.name}</span>
              {attachment.status === 'uploading' ? (
                <>
                  <span className="attach-sub">Đang tải ảnh… {Math.round(attachment.progress * 100)}%</span>
                  <div
                    className="progress"
                    role="progressbar"
                    aria-label="Tiến trình tải ảnh"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(attachment.progress * 100)}
                  >
                    <span style={{ width: `${Math.round(attachment.progress * 100)}%` }} />
                  </div>
                </>
              ) : (
                <span className="attach-sub">Chưa tải lên được · gửi tin sẽ bỏ qua ảnh này</span>
              )}
            </div>
            <div className="attach-actions">
              {attachment.status === 'error' && (
                <button type="button" className="btn-secondary" onClick={onRetryUpload}>
                  <RefreshCw size={14} aria-hidden="true" />Thử lại
                </button>
              )}
              <button type="button" className="btn-icon" onClick={onRemoveAttachment} aria-label="Bỏ ảnh">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {errorText && (
          <div className="composer-error error-text" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{errorText}</span>
          </div>
        )}

        <div className={`composer-box ${errorText || over ? 'invalid' : ''} ${notConnected ? 'offline' : ''}`}>
          <div className="composer-toolbar" role="toolbar" aria-label="Định dạng tin nhắn">
            <ToolButton editor={editor} label="In đậm" active={!!editor?.isActive('bold')} onClick={run((c) => c.toggleBold())}>
              <Bold size={16} aria-hidden="true" />
            </ToolButton>
            <ToolButton editor={editor} label="In nghiêng" active={!!editor?.isActive('italic')} onClick={run((c) => c.toggleItalic())}>
              <Italic size={16} aria-hidden="true" />
            </ToolButton>
            <span className="toolbar-sep" aria-hidden="true" />
            <ToolButton editor={editor} label="Danh sách dấu chấm" active={!!editor?.isActive('bulletList')} onClick={run((c) => c.toggleBulletList())}>
              <List size={16} aria-hidden="true" />
            </ToolButton>
            <ToolButton editor={editor} label="Danh sách số" active={!!editor?.isActive('orderedList')} onClick={run((c) => c.toggleOrderedList())}>
              <ListOrdered size={16} aria-hidden="true" />
            </ToolButton>
            <ToolButton editor={editor} label="Chèn liên kết" active={!!editor?.isActive('link')} onClick={onLink}>
              <LinkIcon size={16} aria-hidden="true" />
            </ToolButton>
            <span className="toolbar-sep" aria-hidden="true" />
            <ToolButton editor={editor} label="Đính kèm ảnh" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <RefreshCw className="spin" size={16} aria-hidden="true" /> : <ImageIcon size={16} aria-hidden="true" />}
            </ToolButton>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              tabIndex={-1}
              aria-hidden="true"
              style={{ display: 'none' }}
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onPickFile(file);
              }}
            />
          </div>

          <div className="tiptap-wrapper" onClick={() => editor?.commands.focus()}>
            {empty && <div className="composer-placeholder" aria-hidden="true">Nhập tin nhắn… (dán hoặc kéo thả ảnh để đính kèm)</div>}
            <EditorContent editor={editor} />
          </div>

          <div className="composer-footer">
            <span id="composer-hint" className={`composer-hint ${notConnected ? 'warn' : ''}`}>
              {notConnected
                ? 'Đang kết nối lại. Nội dung của bạn vẫn được giữ, chưa gửi được.'
                : 'Enter để gửi · Shift+Enter xuống dòng'}
            </span>
            {showCounter && (
              <span className={`composer-counter ${over ? 'over' : ''}`} aria-live="polite">
                {kb(bytes)} / 10 KB{over ? ' · quá dài' : ''}
              </span>
            )}
            <button
              type="button"
              className="btn-send send-btn"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Gửi tin nhắn"
              aria-describedby="composer-hint"
            >
              <span>Gửi</span>
              <Send size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
