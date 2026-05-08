import { useState, useRef, useCallback, useEffect } from 'react';
import { Send, Timer, Lock } from 'lucide-react';
import { useSocket } from '../contexts/SocketContext';

const DESTRUCT_OPTIONS = [
  { value: null, label: 'Never' },
  { value: 60, label: '1 min' },
  { value: 3600, label: '1 hour' },
  { value: 86400, label: '24 hours' },
];

export default function MessageInput({ onSend, roomId, disabled }) {
  const { emit } = useSocket();
  const [text, setText] = useState('');
  const [selfDestruct, setSelfDestruct] = useState(null);
  const [showTimer, setShowTimer] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const textareaRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const handleTyping = useCallback(() => {
    if (!isTyping) {
      setIsTyping(true);
      emit('typing-start', roomId);
    }
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      emit('typing-stop', roomId);
    }, 2000);
  }, [isTyping, emit, roomId]);

  useEffect(() => {
    return () => {
      clearTimeout(typingTimeoutRef.current);
      if (isTyping) emit('typing-stop', roomId);
    };
  }, [roomId, isTyping, emit]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 150) + 'px';
  }, [text]);

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;

    const sdAt = selfDestruct
      ? Math.floor(Date.now() / 1000) + selfDestruct
      : null;

    onSend(trimmed, sdAt);
    setText('');
    setSelfDestruct(null);
    setShowTimer(false);

    // Stop typing indicator
    clearTimeout(typingTimeoutRef.current);
    setIsTyping(false);
    emit('typing-stop', roomId);

    textareaRef.current?.focus();
  }

  return (
    <div className="px-4 py-3 border-t border-border bg-surface">
      {/* Self-destruct timer picker */}
      {showTimer && (
        <div className="flex gap-2 mb-2 animate-slide-up">
          {DESTRUCT_OPTIONS.map((opt) => (
            <button
              key={String(opt.value)}
              onClick={() => { setSelfDestruct(opt.value); setShowTimer(false); }}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors
                ${selfDestruct === opt.value
                  ? 'bg-vault/15 border-vault/30 text-vault'
                  : 'border-border text-text-secondary hover:border-ghost hover:text-text-primary'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        {/* Timer toggle */}
        <button
          onClick={() => setShowTimer((s) => !s)}
          title="Self-destruct timer"
          className={`p-2 rounded-lg transition-colors shrink-0 ${
            selfDestruct
              ? 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
              : 'text-text-muted hover:text-text-secondary hover:bg-panel'
          }`}
        >
          <Timer size={16} />
        </button>

        {/* Input */}
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => { setText(e.target.value); handleTyping(); }}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={disabled ? 'View-only mode' : 'Message… (Enter to send, Shift+Enter for newline)'}
            rows={1}
            className="w-full bg-panel border border-border rounded-xl px-4 py-2.5 pr-10 text-text-primary placeholder-text-muted text-sm
                       focus:outline-none focus:border-vault/40 focus:ring-1 focus:ring-vault/10 transition-colors
                       resize-none overflow-hidden disabled:opacity-50 disabled:cursor-not-allowed"
          />
          {/* Encryption indicator */}
          <Lock size={12} className="absolute right-3 bottom-3 text-vault/40 pointer-events-none" />
        </div>

        {/* Send */}
        <button
          onClick={handleSend}
          disabled={!text.trim() || disabled}
          className="p-2.5 rounded-xl bg-vault text-obsidian hover:bg-vault-dim transition-colors shrink-0
                     disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <Send size={16} />
        </button>
      </div>

      {selfDestruct && (
        <p className="text-orange-400 text-xs mt-1.5 pl-10">
          Message will self-destruct in {DESTRUCT_OPTIONS.find((o) => o.value === selfDestruct)?.label}
        </p>
      )}
    </div>
  );
}
