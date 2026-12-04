import React, { useEffect, useState } from 'react';
import { AlertCircle, Info, X } from 'lucide-react';

const LIFETIME = { error: 8000, info: 5000 };

function Toast({ toast, onDismiss }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return undefined;
    const t = setTimeout(() => onDismiss(toast.id), LIFETIME[toast.kind] ?? 5000);
    return () => clearTimeout(t);
  }, [paused, toast.id, toast.kind, onDismiss]);

  const Icon = toast.kind === 'error' ? AlertCircle : Info;
  return (
    <div
      className={`toast ${toast.kind}`}
      role={toast.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon size={18} className="toast-icon" aria-hidden="true" />
      <span className="toast-text">{toast.text}</span>
      <button type="button" className="btn-icon" onClick={() => onDismiss(toast.id)} aria-label="Đóng thông báo">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-region">
      {toasts.map((t) => <Toast key={t.id} toast={t} onDismiss={onDismiss} />)}
    </div>
  );
}
