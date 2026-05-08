import { useState } from 'react';
import { X, Hash, Lock } from 'lucide-react';

export default function RoomModal({ onClose, onCreate }) {
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    setLoading(true);
    try {
      await onCreate({ name: name.trim(), isPrivate });
    } catch (err) {
      setError(err.message || 'Failed to create room');
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-surface border border-border rounded-2xl p-6 w-full max-w-sm shadow-panel animate-slide-up">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-text-primary font-semibold">Create Room</h3>
          <button onClick={onClose} className="text-text-muted hover:text-text-secondary transition-colors">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
              Room Name
            </label>
            <div className="relative">
              <Hash size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="general"
                maxLength={64}
                required
                autoFocus
                className="w-full bg-panel border border-border rounded-lg pl-9 pr-4 py-2.5 text-text-primary placeholder-text-muted
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPrivate((p) => !p)}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors text-left
              ${isPrivate
                ? 'border-vault/30 bg-vault/5 text-vault'
                : 'border-border bg-panel text-text-secondary hover:border-ghost'}`}
          >
            <Lock size={15} />
            <div>
              <p className="text-sm font-medium">Private room</p>
              <p className="text-xs opacity-60">Only accessible via invite link</p>
            </div>
            <div className={`ml-auto w-4 h-4 rounded border flex items-center justify-center transition-colors ${isPrivate ? 'bg-vault border-vault' : 'border-ghost'}`}>
              {isPrivate && <div className="w-2 h-2 rounded-sm bg-obsidian" />}
            </div>
          </button>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-border rounded-lg text-text-secondary hover:text-text-primary text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="flex-1 bg-vault text-obsidian font-semibold py-2.5 rounded-lg text-sm
                         hover:bg-vault-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Creating…' : 'Create Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
