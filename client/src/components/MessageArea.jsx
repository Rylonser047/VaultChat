import { useEffect, useRef } from 'react';
import { Trash2, Clock } from 'lucide-react';

function formatTime(ts) {
  const d = new Date(typeof ts === 'number' && ts < 1e12 ? ts * 1000 : ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDate(ts) {
  const d = new Date(typeof ts === 'number' && ts < 1e12 ? ts * 1000 : ts);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function selfDestructLabel(ts) {
  if (!ts) return null;
  const secsLeft = ts - Math.floor(Date.now() / 1000);
  if (secsLeft <= 0) return 'Expired';
  if (secsLeft < 60) return `${secsLeft}s`;
  if (secsLeft < 3600) return `${Math.floor(secsLeft / 60)}m`;
  return `${Math.floor(secsLeft / 3600)}h`;
}

function groupMessagesByDate(messages) {
  const groups = [];
  let currentDate = null;

  for (const msg of messages) {
    const date = formatDate(msg.createdAt || msg.created_at);
    if (date !== currentDate) {
      currentDate = date;
      groups.push({ type: 'date', label: date });
    }
    groups.push({ type: 'message', msg });
  }
  return groups;
}

export default function MessageArea({
  messages,
  currentUserId,
  loading,
  typingUsers,
  onDeleteMessage,
}) {
  const bottomRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const grouped = groupMessagesByDate(messages);

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-y-auto px-5 py-4 space-y-0.5"
      style={{ background: '#0a0a0a' }}
    >
      {loading && (
        <div className="text-center py-12 text-text-muted text-sm">Loading messages…</div>
      )}

      {!loading && messages.length === 0 && (
        <div className="text-center py-12">
          <div className="text-4xl mb-3">🔒</div>
          <p className="text-text-muted text-sm">No messages yet</p>
          <p className="text-text-muted text-xs mt-1">Messages are end-to-end encrypted</p>
        </div>
      )}

      {grouped.map((item, i) => {
        if (item.type === 'date') {
          return (
            <div key={`date-${i}`} className="flex items-center gap-3 py-3">
              <div className="flex-1 h-px bg-border" />
              <span className="text-text-muted text-xs">{item.label}</span>
              <div className="flex-1 h-px bg-border" />
            </div>
          );
        }

        const { msg } = item;
        const isMine = msg.userId === currentUserId;
        const ts = msg.createdAt || msg.created_at;
        const sdLabel = selfDestructLabel(msg.selfDestructAt || msg.self_destruct_at);

        return (
          <div
            key={msg.id}
            className={`group flex gap-2.5 py-0.5 animate-fade-in ${isMine ? 'flex-row-reverse' : ''}`}
          >
            {/* Avatar */}
            {!isMine && (
              <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center shrink-0 mt-1">
                <span className="text-text-muted text-xs font-bold">
                  {msg.username?.[0]?.toUpperCase()}
                </span>
              </div>
            )}

            <div className={`max-w-[72%] ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
              {/* Name + time */}
              {!isMine && (
                <div className="flex items-center gap-2 mb-1 px-1">
                  <span className="text-vault text-xs font-medium">{msg.username}</span>
                  <span className="text-text-muted text-xs">{formatTime(ts)}</span>
                  {sdLabel && (
                    <span className="flex items-center gap-0.5 text-xs text-orange-400">
                      <Clock size={10} /> {sdLabel}
                    </span>
                  )}
                </div>
              )}

              <div className={`relative flex items-end gap-1.5 ${isMine ? 'flex-row-reverse' : ''}`}>
                {/* Bubble */}
                <div
                  className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed break-words
                    ${isMine
                      ? 'bg-vault/15 border border-vault/20 text-text-primary rounded-tr-sm'
                      : 'bg-surface border border-border text-text-primary rounded-tl-sm'}`}
                >
                  {msg.text}
                </div>

                {/* Mine timestamp + self destruct */}
                {isMine && (
                  <div className="flex flex-col items-end gap-0.5 mb-0.5">
                    <span className="text-text-muted text-xs whitespace-nowrap">{formatTime(ts)}</span>
                    {sdLabel && (
                      <span className="flex items-center gap-0.5 text-xs text-orange-400 whitespace-nowrap">
                        <Clock size={10} /> {sdLabel}
                      </span>
                    )}
                  </div>
                )}

                {/* Delete button */}
                {isMine && (
                  <button
                    onClick={() => onDeleteMessage(msg.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-text-muted hover:text-danger rounded"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Typing indicator */}
      {typingUsers.length > 0 && (
        <div className="flex items-center gap-2 py-1 animate-fade-in">
          <div className="flex gap-1 px-3 py-2 bg-surface border border-border rounded-2xl rounded-tl-sm">
            <span className="text-text-muted text-xs">
              {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing
            </span>
            <div className="flex items-end gap-0.5 ml-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="w-1 h-1 rounded-full bg-text-muted animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
