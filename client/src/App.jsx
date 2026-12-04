import React, { useState, useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import DOMPurify from 'dompurify';
import { 
  Bold, Italic, List, ListOrdered, Link as LinkIcon, Image as ImageIcon, 
  Send, X, Menu, RefreshCw, AlertCircle, LogOut, MessageSquare, User
} from 'lucide-react';

export default function App() {
  const [displayName, setDisplayName] = useState(() => localStorage.getItem('chat_display_name') || '');
  const [inputName, setInputName] = useState('');
  const [rooms, setRooms] = useState([]);
  const [currentRoomId, setCurrentRoomId] = useState(null);
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [uploading, setUploading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState({});
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const socketRef = useRef(null);
  const currentRoomIdRef = useRef(currentRoomId);
  currentRoomIdRef.current = currentRoomId;

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  // Fetch rooms on mount
  useEffect(() => {
    fetch('/api/rooms')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setRooms(data);
          setCurrentRoomId(prev => prev || data[0].id);
        }
      })
      .catch(err => console.error('Failed to fetch rooms:', err));
  }, []);

  // WebSocket connection management
  useEffect(() => {
    if (!displayName) return;

    let ws;
    let reconnectTimeout;
    let isMounted = true;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const connect = () => {
      if (!isMounted) return;
      setConnectionStatus('connecting');
      ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!isMounted) return;
        setConnectionStatus('connected');
        if (currentRoomIdRef.current) {
          ws.send(JSON.stringify({
            type: 'join',
            roomId: Number(currentRoomIdRef.current),
            displayName: displayNameRef.current
          }));
        }
      };

      ws.onmessage = (event) => {
        if (!isMounted) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'message:new') {
            const msg = data.message;
            const rId = msg.roomId;
            setMessagesByRoom(prev => {
              const list = prev[rId] || [];
              if (list.some(m => m.id === msg.id || (m.clientMessageId && m.clientMessageId === msg.clientMessageId))) {
                return prev;
              }
              return {
                ...prev,
                [rId]: [...list, msg]
              };
            });
          }
        } catch (e) {
          console.error('Failed to parse WS message:', e);
        }
      };

      ws.onclose = () => {
        if (!isMounted) return;
        setConnectionStatus('disconnected');
        reconnectTimeout = setTimeout(connect, 3000);
      };

      ws.onerror = (err) => {
        console.error('WebSocket error:', err);
        ws.close();
      };
    };

    connect();

    return () => {
      isMounted = false;
      clearTimeout(reconnectTimeout);
      if (ws) ws.close();
    };
  }, [displayName]);

  // Handle room change
  useEffect(() => {
    if (!currentRoomId || !displayName) return;

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'join',
        roomId: Number(currentRoomId),
        displayName: displayName
      }));
    }

    if (!messagesByRoom[currentRoomId]) {
      fetch(`/api/rooms/${currentRoomId}/messages?limit=50`)
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) {
            const sorted = data.sort((a, b) => a.id - b.id);
            setMessagesByRoom(prev => ({
              ...prev,
              [currentRoomId]: sorted
            }));
            setHasMoreMessages(prev => ({
              ...prev,
              [currentRoomId]: data.length === 50
            }));
          }
        })
        .catch(err => console.error('Failed to fetch messages:', err));
    }
  }, [currentRoomId, displayName]);

  const currentMessages = messagesByRoom[currentRoomId] || [];
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, currentRoomId]);

  const loadOlderMessages = async () => {
    if (loadingOlder || !currentMessages.length) return;
    const oldest = currentMessages[0];
    if (!oldest) return;

    setLoadingOlder(true);
    try {
      const res = await fetch(`/api/rooms/${currentRoomId}/messages?beforeId=${oldest.id}&limit=50`);
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const sorted = data.sort((a, b) => a.id - b.id);
        setMessagesByRoom(prev => ({
          ...prev,
          [currentRoomId]: [...sorted, ...(prev[currentRoomId] || [])]
        }));
        if (data.length < 50) {
          setHasMoreMessages(prev => ({ ...prev, [currentRoomId]: false }));
        }
      } else {
        setHasMoreMessages(prev => ({ ...prev, [currentRoomId]: false }));
      }
    } catch (err) {
      console.error('Failed to load older messages:', err);
    } finally {
      setLoadingOlder(false);
    }
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false }),
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'tiptap-editor-content',
      },
    },
  });


  const messagesEndRef = useRef(null);
  const handleImageSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError('');
    setUploading(true);

    const formData = new FormData();
    formData.append('image', file);

    try {
      const res = await fetch('/api/images', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Upload failed');
      }

      setSelectedImage({
        id: data.id,
        url: data.url,
        file: file
      });
      setImagePreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setUploadError(err.message || 'Không thể tải ảnh lên');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const removeSelectedImage = () => {
    setSelectedImage(null);
    setImagePreviewUrl(null);
  };

  const handleSendMessage = () => {
    if (!editor) return;
    const htmlContent = editor.getHTML();
    const textContent = editor.getText().trim();

    if (!textContent && !selectedImage) return;
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      alert('Chưa kết nối đến máy chủ WebSocket!');
      return;
    }

    const clientMessageId = 'msg_' + Math.random().toString(36).substring(2) + Date.now();
    const payload = {
      type: 'message:send',
      clientMessageId,
      roomId: Number(currentRoomId),
      content: htmlContent,
      imageId: selectedImage ? selectedImage.id : null
    };

    const optimisticMsg = {
      id: Date.now(),
      roomId: Number(currentRoomId),
      displayName: displayName,
      clientMessageId,
      contentFormat: 'html',
      contentVersion: 1,
      contentHtml: DOMPurify.sanitize(htmlContent),
      contentText: textContent,
      imageUrl: selectedImage ? selectedImage.url : null,
      imageWidth: null,
      imageHeight: null,
      createdAt: new Date().toISOString()
    };

    setMessagesByRoom(prev => ({
      ...prev,
      [currentRoomId]: [...(prev[currentRoomId] || []), optimisticMsg]
    }));

    socketRef.current.send(JSON.stringify(payload));
    editor.commands.clearContent();
    removeSelectedImage();
  };

  if (!displayName) {
    return (
      <div className="login-container">
        <div className="login-card">
          <div className="login-icon-wrapper">
            <MessageSquare size={36} className="text-indigo-600" />
          </div>
          <h1 className="login-title">Chào mừng đến với Room Chat</h1>
          <p className="login-subtitle">Nhập tên hiển thị của bạn để bắt đầu tham gia trò chuyện realtime.</p>
          
          <form onSubmit={(e) => {
            e.preventDefault();
            const trimmed = inputName.trim();
            if (!trimmed || trimmed.length > 50) return;
            setDisplayName(trimmed);
            localStorage.setItem('chat_display_name', trimmed);
          }}>
            <div className="form-group">
              <label className="form-label">Tên hiển thị</label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" />
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="Name"
                  value={inputName}
                  onChange={(e) => setInputName(e.target.value)}
                  maxLength={50}
                  autoFocus
                  required
                />
              </div>
            </div>
            <button 
              type="submit" 
              className="btn btn-primary w-full"
              disabled={!inputName.trim()}
            >
              Vào chat ngay
            </button>
          </form>
        </div>
      </div>
    );
  }

  const currentRoom = rooms.find(r => r.id === currentRoomId);

  return (
    <div className="app-layout">
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <MessageSquare size={24} className="text-indigo-600" />
            <span>Room Chat</span>
          </div>
          <button className="icon-btn mobile-close" onClick={() => setSidebarOpen(false)}>
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-section-title">Danh sách phòng</div>
        <div className="room-list">
          {rooms.map(room => (
            <button
              key={room.id}
              className={`room-item ${room.id === currentRoomId ? 'active' : ''}`}
              onClick={() => {
                setCurrentRoomId(room.id);
                setSidebarOpen(false);
              }}
            >
              <span className="room-hash">#</span>
              <span className="room-name">{room.name}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="user-avatar-initial">{displayName.charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <span className="user-name">{displayName}</span>
              <span className="user-status-text">Đang hoạt động</span>
            </div>
            <button 
              className="icon-btn" 
              title="Đổi tên"
              onClick={() => {
                localStorage.removeItem('chat_display_name');
                setDisplayName('');
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="chat-main">
        <header className="chat-header">
          <div className="chat-header-left">
            <button className="icon-btn mobile-toggle" onClick={() => setSidebarOpen(true)}>
              <Menu size={20} />
            </button>
            <div className="current-room-info">
              <h2 className="current-room-title">#{currentRoom ? currentRoom.name : 'Chọn phòng'}</h2>
              <span className="room-members-count">Phòng chat trực tuyến</span>
            </div>
          </div>

          <div className="chat-header-right">
            <div className={`connection-pill ${connectionStatus}`}>
              <span className="status-dot"></span>
              <span>
                {connectionStatus === 'connected' && 'Đã kết nối'}
                {connectionStatus === 'connecting' && 'Đang kết nối...'}
                {connectionStatus === 'disconnected' && 'Mất kết nối'}
              </span>
            </div>
          </div>
        </header>

        <div className="messages-container" aria-live="polite">
          {hasMoreMessages[currentRoomId] && (
            <div className="load-more-wrapper">
              <button 
                className="btn btn-secondary btn-sm"
                onClick={loadOlderMessages}
                disabled={loadingOlder}
              >
                {loadingOlder ? <RefreshCw className="spin" size={14} /> : 'Tải tin nhắn cũ hơn'}
              </button>
            </div>
          )}

          {currentMessages.length === 0 ? (
            <div className="empty-chat">
              <MessageSquare size={48} className="text-gray-300 mb-2" />
              <p>Chưa có tin nhắn nào trong phòng này.</p>
              <p className="text-xs text-gray-400">Hãy bắt đầu cuộc trò chuyện ngay bên dưới!</p>
            </div>
          ) : (
            currentMessages.map((msg, index) => {
              const isMe = msg.displayName === displayName;
              const showAvatar = index === 0 || currentMessages[index - 1].displayName !== msg.displayName;
              
              return (
                <div key={msg.id || msg.clientMessageId || index} className={`message-group ${isMe ? 'me' : ''}`}>
                  {showAvatar && !isMe && (
                    <div className="message-avatar" title={msg.displayName}>
                      {msg.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  {showAvatar && isMe && <div className="message-avatar-placeholder" />}

                  <div className="message-content-wrapper">
                    {showAvatar && (
                      <div className="message-meta">
                        <span className="message-author">{msg.displayName}</span>
                        <span className="message-time">
                          {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    )}
                    
                    <div className="message-bubble">
                      {msg.contentHtml && (
                        <div 
                          className="message-html"
                          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(msg.contentHtml) }}
                        />
                      )}
                      {msg.imageUrl && (
                        <div className="message-image-container">
                          <a href={msg.imageUrl} target="_blank" rel="noopener noreferrer">
                            <img src={msg.imageUrl} alt="Attachment" className="message-img" loading="lazy" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="composer-area">
          {imagePreviewUrl && (
            <div className="image-preview-bar">
              <div className="image-preview-thumb-wrapper">
                <img src={imagePreviewUrl} alt="Preview" className="image-preview-thumb" />
                <button className="image-preview-remove" onClick={removeSelectedImage} aria-label="Bỏ ảnh">
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {uploadError && (
            <div className="composer-error">
              <AlertCircle size={14} />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="composer-box">
            {editor && (
              <div className="composer-toolbar">
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={`toolbar-btn ${editor.isActive('bold') ? 'active' : ''}`}
                  title="In đậm (Bold)"
                  aria-label="In đậm"
                >
                  <Bold size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className={`toolbar-btn ${editor.isActive('italic') ? 'active' : ''}`}
                  title="In nghiêng (Italic)"
                  aria-label="In nghiêng"
                >
                  <Italic size={16} />
                </button>
                <span className="toolbar-divider" />
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                  className={`toolbar-btn ${editor.isActive('bulletList') ? 'active' : ''}`}
                  title="Danh sách dấu chấm"
                  aria-label="Danh sách dấu chấm"
                >
                  <List size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleOrderedList().run()}
                  className={`toolbar-btn ${editor.isActive('orderedList') ? 'active' : ''}`}
                  title="Danh sách số"
                  aria-label="Danh sách số"
                >
                  <ListOrdered size={16} />
                </button>
                <span className="toolbar-divider" />
                <button
                  type="button"
                  onClick={() => {
                    const previousUrl = editor.getAttributes('link').href;
                    const url = window.prompt('Nhập URL đường dẫn:', previousUrl);
                    if (url === null) return;
                    if (url === '') {
                      editor.chain().focus().extendMarkRange('link').unsetLink().run();
                      return;
                    }
                    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
                  }}
                  className={`toolbar-btn ${editor.isActive('link') ? 'active' : ''}`}
                  title="Chèn liên kết"
                  aria-label="Chèn liên kết"
                >
                  <LinkIcon size={16} />
                </button>
                
                <label className={`toolbar-btn ${uploading ? 'disabled' : ''}`} title="Đính kèm ảnh" aria-label="Đính kèm ảnh">
                  <ImageIcon size={16} />
                  <input 
                    type="file" 
                    accept="image/png, image/jpeg, image/gif, image/webp" 
                    onChange={handleImageSelect} 
                    style={{ display: 'none' }} 
                    disabled={uploading}
                  />
                </label>
              </div>
            )}

            <div className="tiptap-wrapper" onClick={() => editor?.commands.focus()}>
              <EditorContent editor={editor} />
            </div>

            <div className="composer-footer">
              <span className="composer-hint">Nhấn Enter để gửi, Shift + Enter để xuống dòng</span>
              <button 
                type="button" 
                className="btn btn-primary send-btn"
                onClick={handleSendMessage}
                title="Gửi tin nhắn"
                aria-label="Gửi tin nhắn"
              >
                <span>Send</span>
                <Send size={16} />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

