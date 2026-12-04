import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { Sun, Moon, UploadCloud } from 'lucide-react';
import {
  mergeMessages, sortMessages, maxMessageId, backoffDelay, newClientMessageId,
  readJson, fetchMessages, filterRooms, normalizeName, isImageFile, uploadImage, byteLength,
  SAFE_HREF, HISTORY_PAGE, CATCH_UP_PAGE, MAX_NAME, MAX_UPLOAD_BYTES, MAX_CONTENT_BYTES,
} from './chat.js';
import { getTheme, saveTheme } from './theme.js';
import Wordmark from './components/Wordmark.jsx';
import Header from './components/Header.jsx';
import Sidebar from './components/Sidebar.jsx';
import SearchModal from './components/SearchModal.jsx';
import MessageList from './components/MessageList.jsx';
import Composer from './components/Composer.jsx';
import Lightbox from './components/Lightbox.jsx';
import ToastStack from './components/ToastStack.jsx';
import { SubmitOnEnter, imeDomEvents } from './components/editorExtensions.js';
import { useMedia } from './components/useMedia.js';

const NAME_KEY = 'chat_display_name';
const ACK_TIMEOUT_MS = 15000;

const ERROR_TEXT = {
  NOT_IN_ROOM: 'Chưa vào phòng này',
  INVALID_PAYLOAD: 'Dữ liệu không hợp lệ',
  EMPTY_CONTENT: 'Nội dung trống',
  TOO_LARGE: 'Nội dung quá dài (tối đa 10 KB)',
  IMAGE_INVALID: 'Ảnh không hợp lệ hoặc đã được dùng',
  DB_ERROR: 'Lỗi máy chủ khi lưu tin',
};

const CONNECTION_LABEL = {
  connected: 'Đã kết nối',
  connecting: 'Đang kết nối…',
  reconnecting: 'Đang kết nối lại…',
  offline: 'Mất mạng, chờ kết nối lại…',
};

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

export default function App() {
  const [displayName, setDisplayName] = useState(() => localStorage.getItem(NAME_KEY) || '');
  const [inputName, setInputName] = useState('');
  const [theme, setTheme] = useState(getTheme);
  const [rooms, setRooms] = useState([]);
  const [roomsStatus, setRoomsStatus] = useState('loading'); // loading | ready | error
  const [roomQuery, setRoomQuery] = useState('');
  const [currentRoomId, setCurrentRoomId] = useState(null);
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [historyStatus, setHistoryStatus] = useState({}); // roomId -> loading | ready | error
  const [hasMore, setHasMore] = useState({});
  const [connection, setConnection] = useState('connecting');
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [joinedRoomId, setJoinedRoomId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [attachment, setAttachment] = useState(null); // {id, file, name, size, previewUrl, status, progress, imageId?, url?}
  const [uploadError, setUploadError] = useState('');
  const [validation, setValidation] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [dragging, setDragging] = useState(false);

  const overlayNav = useMedia('(max-width: 1023px)');

  const socketRef = useRef(null);
  const currentRoomRef = useRef(currentRoomId);
  currentRoomRef.current = currentRoomId;
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const messagesRef = useRef(messagesByRoom);
  messagesRef.current = messagesByRoom;
  const joinedRef = useRef(joinedRoomId);
  joinedRef.current = joinedRoomId;
  const loadedRoomsRef = useRef(new Set()); // rooms whose first history page is loaded
  const syncingRef = useRef(new Set());
  const resyncRef = useRef(new Set());
  const sendRef = useRef(() => {});
  const attachFilesRef = useRef(() => {});
  const uploadRef = useRef({ seq: 0, abort: null });
  const dragDepthRef = useRef(0);
  const toastSeq = useRef(0);

  // ---- toasts -----------------------------------------------------------------
  const dismissToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const notify = useCallback((text, kind = 'error') => {
    setToasts((prev) => {
      if (prev.some((t) => t.text === text)) return prev; // no spam of identical toasts
      toastSeq.current += 1;
      return [...prev.slice(-2), { id: toastSeq.current, kind, text }];
    });
  }, []);

  // ---- theme ------------------------------------------------------------------
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  };

  // ---- message list helpers -------------------------------------------------
  const mergeInto = useCallback((roomId, incoming) => {
    setMessagesByRoom((prev) => ({ ...prev, [roomId]: mergeMessages(prev[roomId], incoming) }));
  }, []);

  const updatePending = useCallback((clientMessageId, fn) => {
    setMessagesByRoom((prev) => {
      for (const [roomId, list] of Object.entries(prev)) {
        const i = list.findIndex((m) => m.id == null && m.clientMessageId === clientMessageId);
        if (i >= 0) {
          const next = [...list];
          next[i] = fn(list[i]);
          return { ...prev, [roomId]: next };
        }
      }
      return prev;
    });
  }, []);

  const failPending = useCallback((clientMessageId, error) => {
    updatePending(clientMessageId, (m) => (m.status === 'sending' ? { ...m, status: 'failed', error } : m));
  }, [updatePending]);

  // After `joined`: first visit loads the latest page; later visits/reconnects fetch everything after
  // the newest id we hold (afterId loop until a short page), merged by id.
  const syncRoom = useCallback(async (roomId) => {
    if (syncingRef.current.has(roomId)) {
      resyncRef.current.add(roomId);
      return;
    }
    syncingRef.current.add(roomId);
    const firstLoad = !loadedRoomsRef.current.has(roomId);
    try {
      let afterId = maxMessageId(messagesRef.current[roomId]);
      if (firstLoad || afterId === 0) {
        if (firstLoad) setHistoryStatus((prev) => ({ ...prev, [roomId]: 'loading' }));
        const page = await fetchMessages(roomId, { limit: HISTORY_PAGE });
        loadedRoomsRef.current.add(roomId);
        mergeInto(roomId, page);
        setHasMore((prev) => ({ ...prev, [roomId]: page.length === HISTORY_PAGE }));
        setHistoryStatus((prev) => ({ ...prev, [roomId]: 'ready' }));
        return;
      }
      for (;;) {
        const page = await fetchMessages(roomId, { afterId, limit: CATCH_UP_PAGE });
        if (page.length) {
          mergeInto(roomId, page);
          afterId = page[page.length - 1].id;
        }
        if (page.length < CATCH_UP_PAGE) break;
      }
    } catch (err) {
      if (firstLoad) setHistoryStatus((prev) => ({ ...prev, [roomId]: 'error' }));
      else notify(`Không bù được tin nhắn: ${err.message}`);
    } finally {
      syncingRef.current.delete(roomId);
      if (resyncRef.current.delete(roomId)) syncRoom(roomId);
    }
  }, [mergeInto, notify]);

  // ---- rooms ------------------------------------------------------------------
  const loadRooms = useCallback(() => {
    let cancelled = false;
    setRoomsStatus('loading');
    fetch('/api/rooms')
      .then(async (res) => {
        const data = await readJson(res);
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        if (cancelled) return;
        setRooms(data);
        setRoomsStatus('ready');
        setCurrentRoomId((prev) => prev ?? data[0]?.id ?? null);
      })
      .catch(() => !cancelled && setRoomsStatus('error'));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => loadRooms(), [loadRooms]);

  // ---- WebSocket: one socket per session, reconnect with backoff ---------------
  useEffect(() => {
    if (!displayName) return undefined;
    let disposed = false;
    let attempt = 0;
    let timer = null;
    const url = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

    const sendJoin = (sock) => {
      const roomId = currentRoomRef.current;
      if (roomId && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ type: 'join', roomId: Number(roomId), displayName: displayNameRef.current }));
      }
    };

    const handleFrame = (data) => {
      switch (data.type) {
        case 'joined':
          setJoinedRoomId(data.roomId);
          if (data.roomId === currentRoomRef.current) syncRoom(data.roomId);
          break;
        case 'message:ack':
        case 'message:new':
          if (data.message) mergeInto(data.message.roomId, [data.message]);
          break;
        case 'error': {
          const text = ERROR_TEXT[data.code] || data.message || data.code;
          if (data.clientMessageId) failPending(data.clientMessageId, text);
          else notify(`Lỗi: ${text}`);
          break;
        }
        default:
          break;
      }
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      clearTimeout(timer);
      if (!navigator.onLine) {
        setConnection('offline'); // the `online` event reconnects
        return;
      }
      setConnection('reconnecting');
      setRetryAttempt(attempt + 1);
      timer = setTimeout(connect, backoffDelay(attempt++));
    };

    // Called once per socket, from onclose or when we drop it ourselves (offline).
    const handleClosed = (sock) => {
      if (socketRef.current !== sock) return;
      socketRef.current = null;
      setJoinedRoomId(null);
      // Unacked messages may or may not be saved; mark them failed so "Gửi lại" (same clientMessageId) is safe.
      setMessagesByRoom((prev) => {
        let changed = false;
        const next = {};
        for (const [roomId, list] of Object.entries(prev)) {
          next[roomId] = list.map((m) => {
            if (m.status !== 'sending') return m;
            changed = true;
            return { ...m, status: 'failed', error: 'Mất kết nối' };
          });
        }
        return changed ? next : prev;
      });
      scheduleReconnect();
    };

    function connect() {
      if (disposed) return;
      clearTimeout(timer);
      if (!navigator.onLine) {
        setConnection('offline');
        return;
      }
      const sock = new WebSocket(url);
      socketRef.current = sock;
      sock.onopen = () => {
        if (socketRef.current !== sock) return;
        attempt = 0;
        setRetryAttempt(0);
        setConnection('connected');
        sendJoin(sock);
      };
      sock.onmessage = (event) => {
        if (socketRef.current !== sock) return;
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        handleFrame(data);
      };
      sock.onclose = () => handleClosed(sock);
      sock.onerror = () => {}; // onclose always follows
    }

    const onOffline = () => {
      const sock = socketRef.current;
      if (sock) {
        handleClosed(sock);
        sock.close();
      } else {
        clearTimeout(timer);
        setConnection('offline');
      }
    };
    const onOnline = () => {
      attempt = 0;
      if (!socketRef.current) connect();
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    setConnection('connecting');
    connect();

    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      const sock = socketRef.current;
      socketRef.current = null;
      if (sock) sock.close();
      setJoinedRoomId(null);
    };
  }, [displayName, syncRoom, mergeInto, failPending, notify]);

  // ---- room switch: join, then the `joined` handler loads / catches up ------------
  useEffect(() => {
    if (!currentRoomId || !displayName) return;
    const sock = socketRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify({ type: 'join', roomId: Number(currentRoomId), displayName }));
    }
  }, [currentRoomId, displayName]);

  const currentMessages = useMemo(() => messagesByRoom[currentRoomId] || [], [messagesByRoom, currentRoomId]);

  const loadOlderMessages = async () => {
    const oldest = currentMessages.find((m) => m.id != null);
    if (loadingOlder || !oldest) return;
    const roomId = currentRoomId;
    setLoadingOlder(true);
    try {
      const page = await fetchMessages(roomId, { beforeId: oldest.id, limit: HISTORY_PAGE });
      mergeInto(roomId, page);
      setHasMore((prev) => ({ ...prev, [roomId]: page.length === HISTORY_PAGE }));
    } catch (err) {
      notify(`Không tải được tin cũ: ${err.message}`);
    } finally {
      setLoadingOlder(false);
    }
  };

  // ---- image attachment: pick / paste / drop -> upload with progress ----------------
  const discardAttachmentFiles = (att) => {
    if (att?.previewUrl) URL.revokeObjectURL(att.previewUrl);
  };

  const clearAttachment = useCallback(() => {
    uploadRef.current.seq += 1; // ignore results of any in-flight upload
    uploadRef.current.abort?.abort();
    uploadRef.current.abort = null;
    setAttachment((prev) => {
      discardAttachmentFiles(prev);
      return null;
    });
  }, []);

  const startUpload = useCallback(async (file, existing) => {
    const seq = ++uploadRef.current.seq;
    uploadRef.current.abort?.abort();
    const controller = new AbortController();
    uploadRef.current.abort = controller;
    const previewUrl = existing?.previewUrl || URL.createObjectURL(file);
    setUploadError('');
    setAttachment((prev) => {
      if (prev && prev.previewUrl !== previewUrl) discardAttachmentFiles(prev);
      return { id: seq, file, name: file.name, size: file.size, previewUrl, status: 'uploading', progress: 0 };
    });
    try {
      const { imageId, url } = await uploadImage(file, {
        signal: controller.signal,
        onProgress: (p) => {
          if (uploadRef.current.seq === seq) setAttachment((prev) => (prev && prev.id === seq ? { ...prev, progress: p } : prev));
        },
      });
      if (uploadRef.current.seq !== seq) return;
      setAttachment((prev) => (prev && prev.id === seq ? { ...prev, status: 'ready', progress: 1, imageId, url } : prev));
    } catch (err) {
      if (err.aborted || uploadRef.current.seq !== seq) return;
      // The draft lives in Tiptap state and is never touched here.
      setAttachment((prev) => (prev && prev.id === seq ? { ...prev, status: 'error' } : prev));
      setUploadError(`Tải ảnh lỗi: ${err.message}. Nội dung đang soạn vẫn được giữ.`);
    }
  }, []);

  const attachFile = useCallback((file) => {
    if (!file) return;
    if (uploadRef.current.abort && attachment?.status === 'uploading') {
      notify('Đang tải một ảnh lên, vui lòng đợi xong rồi chọn ảnh khác.', 'info');
      return;
    }
    if (!isImageFile(file)) {
      setUploadError('Tải ảnh lỗi: chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF. Nội dung đang soạn vẫn được giữ.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Tải ảnh lỗi: ảnh vượt quá 5 MB. Nội dung đang soạn vẫn được giữ.');
      return;
    }
    startUpload(file);
  }, [attachment?.status, notify, startUpload]);

  const attachFiles = useCallback((fileList) => {
    const files = [...fileList];
    if (!files.length) return;
    if (files.length > 1) notify('Mỗi tin nhắn chỉ gửi được 1 ảnh, đã chọn ảnh đầu tiên.', 'info');
    attachFile(files.find((f) => f.type.startsWith('image/')) || files[0]);
  }, [attachFile, notify]);
  attachFilesRef.current = attachFiles;

  useEffect(() => () => {
    uploadRef.current.abort?.abort();
  }, []);

  // A dropped file outside the chat column must not make the browser navigate away from the app.
  useEffect(() => {
    const stop = (e) => { if (hasFiles(e)) e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  const dragHandlers = {
    onDragEnter: (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragging(true);
    },
    onDragOver: (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragging(false);
    },
    onDrop: (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);
      attachFiles(e.dataTransfer.files);
    },
  };

  // ---- editor -----------------------------------------------------------------------
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({
        openOnClick: false,
        autolink: true,
        isAllowedUri: (url) => SAFE_HREF.test(url),
      }),
      SubmitOnEnter.configure({ onSubmit: () => sendRef.current() }),
    ],
    content: '',
    onUpdate: () => setValidation(''),
    editorProps: {
      attributes: {
        class: 'tiptap-editor-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Soạn tin nhắn',
        spellcheck: 'true',
        lang: 'vi',
      },
      handleDOMEvents: imeDomEvents,
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault();
        attachFilesRef.current(files);
        return true;
      },
    },
  });

  const transmit = (frame) => {
    const sock = socketRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN || joinedRef.current !== frame.roomId) return false;
    sock.send(JSON.stringify(frame));
    setTimeout(() => failPending(frame.clientMessageId, 'Không nhận được xác nhận'), ACK_TIMEOUT_MS);
    return true;
  };

  const handleSendMessage = () => {
    if (!editor || !currentRoomId) return;
    if (attachment?.status === 'uploading') return;
    const html = editor.getHTML();
    const text = editor.getText().trim();
    const image = attachment?.status === 'ready' ? attachment : null;
    if (!text && !image) {
      setValidation('Hãy nhập nội dung hoặc đính kèm một ảnh trước khi gửi.');
      editor.commands.focus();
      return;
    }
    if (byteLength(html) > MAX_CONTENT_BYTES) {
      setValidation('Nội dung quá dài (tối đa 10 KB). Hãy rút gọn tin nhắn.');
      editor.commands.focus();
      return;
    }

    const roomId = Number(currentRoomId);
    const sock = socketRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN || joinedRef.current !== roomId) {
      // Keep the draft (and attachment) untouched while disconnected.
      notify('Chưa kết nối tới phòng. Tin nhắn chưa được gửi, nội dung vẫn được giữ.');
      return;
    }

    const clientMessageId = newClientMessageId();
    const frame = { type: 'message:send', clientMessageId, roomId, content: html };
    if (image) frame.imageId = image.imageId;

    const optimistic = {
      id: null,
      roomId,
      displayName,
      clientMessageId,
      contentFormat: 'html',
      contentVersion: 1,
      contentHtml: text ? html : '',
      imageUrl: image?.url ?? null,
      createdAt: new Date().toISOString(),
      status: 'sending',
      frame,
    };
    setMessagesByRoom((prev) => ({ ...prev, [roomId]: sortMessages([...(prev[roomId] || []), optimistic]) }));
    transmit(frame);
    editor.commands.clearContent();
    clearAttachment();
    setUploadError('');
    setValidation('');
  };
  sendRef.current = handleSendMessage;

  const retryMessage = (msg) => {
    updatePending(msg.clientMessageId, (m) => ({ ...m, status: 'sending', error: undefined }));
    if (!transmit(msg.frame)) failPending(msg.clientMessageId, 'Chưa kết nối lại, thử lại sau');
  };

  const setLink = () => {
    if (!editor) return;
    const previous = editor.getAttributes('link').href;
    const input = window.prompt('Nhập URL (http, https hoặc mailto):', previous || 'https://');
    if (input === null) return;
    const value = input.trim();
    if (!value || value === 'https://') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    const href = SAFE_HREF.test(value) ? value : (/^[^\s:/]+\.[^\s]+$/.test(value) ? `https://${value}` : null);
    if (!href) {
      notify('Liên kết chỉ chấp nhận http, https hoặc mailto.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  };

  const selectRoom = (roomId) => {
    setCurrentRoomId(roomId);
    setSidebarOpen(false);
    setSearchOpen(false);
  };

  const changeName = () => {
    localStorage.removeItem(NAME_KEY);
    setInputName(displayName);
    setDisplayName('');
  };

  // ---- login screen -------------------------------------------------------------------
  if (!displayName) {
    const name = normalizeName(inputName);
    return (
      <div className="login-container">
        <button
          type="button"
          className="btn-icon login-theme"
          onClick={toggleTheme}
          aria-label={`Chuyển sang giao diện ${theme === 'dark' ? 'sáng' : 'tối'}`}
        >
          {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </button>
        <main className="login-card">
          <Wordmark />
          <h1 className="login-title">Vào phòng chat</h1>
          <p className="login-subtitle">Nhập tên hiển thị (chỉ là nhãn, không phải tài khoản) để vào trò chuyện.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name || name.length > MAX_NAME) return;
              localStorage.setItem(NAME_KEY, name);
              setDisplayName(name);
            }}
          >
            <div className="form-group">
              <label className="form-label" htmlFor="display-name">Tên hiển thị</label>
              <input
                id="display-name"
                type="text"
                className="form-input"
                placeholder="Ví dụ: Nguyễn Văn An"
                value={inputName}
                onChange={(e) => setInputName(e.target.value)}
                maxLength={MAX_NAME}
                autoComplete="nickname"
                aria-describedby="name-help"
                autoFocus
                required
              />
              <div className="form-help" id="name-help">
                <span>Hỗ trợ tiếng Việt có dấu.</span>
                <span>{Array.from(inputName).length}/{MAX_NAME}</span>
              </div>
            </div>
            <button type="submit" className="btn-primary" disabled={!name}>
              Vào chat
            </button>
          </form>
        </main>
      </div>
    );
  }

  const currentRoom = rooms.find((r) => r.id === currentRoomId);
  const visibleRooms = filterRooms(rooms, roomQuery);
  const uploading = attachment?.status === 'uploading';
  const canSend = connection === 'connected' && joinedRoomId === currentRoomId && !uploading;
  const connectionLabel = connection === 'reconnecting' && retryAttempt > 1
    ? `${CONNECTION_LABEL.reconnecting} (lần ${retryAttempt})`
    : CONNECTION_LABEL[connection];

  // ---- chat screen ---------------------------------------------------------------------
  return (
    <div className="app-shell">
      <a className="skip-link" href="#chat-main">Bỏ qua tới khung chat</a>

      <Header
        connection={connection}
        connectionLabel={connectionLabel}
        theme={theme}
        onToggleTheme={toggleTheme}
        displayName={displayName}
        onChangeName={changeName}
        roomQuery={roomQuery}
        onRoomQuery={setRoomQuery}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenNav={() => setSidebarOpen(true)}
        navOpen={sidebarOpen}
      />

      <div className="app-body">
        <Sidebar
          rooms={visibleRooms}
          allRooms={rooms}
          status={roomsStatus}
          onRetry={loadRooms}
          currentRoomId={currentRoomId}
          onSelect={selectRoom}
          open={sidebarOpen}
          overlay={overlayNav}
          onClose={() => setSidebarOpen(false)}
          onOpen={() => setSidebarOpen(true)}
          query={roomQuery}
          displayName={displayName}
        />

        <main id="chat-main" className="chat-main" tabIndex={-1} {...dragHandlers}>
          <div className="chat-header">
            <h2 className="room-title">#{currentRoom ? currentRoom.name : '…'}</h2>
          </div>

          {connection !== 'connected' && (
            <div className={`connection-strip ${connection === 'offline' ? 'disconnected' : ''}`} aria-hidden="true">
              {connection === 'offline'
                ? 'Mất mạng. Tin cũ vẫn đọc được, sẽ tự kết nối lại khi có mạng.'
                : `${connectionLabel} Tin nhắn bị lỡ sẽ được bù lại tự động.`}
            </div>
          )}

          <MessageList
            roomId={currentRoomId}
            messages={currentMessages}
            status={historyStatus[currentRoomId]}
            onRetryHistory={() => syncRoom(currentRoomId)}
            hasMore={!!hasMore[currentRoomId]}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlderMessages}
            displayName={displayName}
            onResend={retryMessage}
            onOpenImage={setLightboxUrl}
          />

          <Composer
            editor={editor}
            attachment={attachment}
            uploadError={uploadError}
            validation={validation}
            canSend={canSend}
            connection={connection}
            onSend={handleSendMessage}
            onLink={setLink}
            onPickFile={attachFile}
            onRemoveAttachment={() => {
              clearAttachment();
              setUploadError('');
            }}
            onRetryUpload={() => attachment?.file && startUpload(attachment.file, attachment)}
          />

          {dragging && (
            <div className="drop-overlay" aria-hidden="true">
              <UploadCloud size={36} />
              <span>Thả ảnh vào đây để đính kèm</span>
            </div>
          )}
        </main>
      </div>

      {searchOpen && (
        <SearchModal rooms={rooms} currentRoomId={currentRoomId} onSelect={selectRoom} onClose={() => setSearchOpen(false)} />
      )}
      {lightboxUrl && <Lightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
