import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Plus, Settings, Vault, Hash, Wifi, WifiOff } from 'lucide-react';
import { useSocket } from '../contexts/SocketContext';
import { useAuth } from '../contexts/AuthContext';

export default function Sidebar({ rooms, activeRoom, onSelectRoom, onCreateRoom, loading }) {
  const { connected } = useSocket();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const filtered = rooms.filter((r) =>
    r.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <aside className="w-60 shrink-0 flex flex-col bg-surface border-r border-border h-screen">
      {/* Brand */}
      <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-7 h-7 rounded-lg bg-vault/10 border border-vault/20 flex items-center justify-center">
            <Lock size={14} className="text-vault" />
          </div>
          <span className="text-text-primary font-bold tracking-tight">VaultChat</span>
          <div className="ml-auto">
            {connected
              ? <Wifi size={13} className="text-vault" />
              : <WifiOff size={13} className="text-text-muted" />}
          </div>
        </div>

        {/* Search rooms */}
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search rooms…"
          className="w-full bg-panel border border-border rounded-lg px-3 py-1.5 text-text-primary placeholder-text-muted text-xs
                     focus:outline-none focus:border-vault/40 transition-colors"
        />
      </div>

      {/* Rooms list */}
      <div className="flex-1 overflow-y-auto py-2">
        <div className="flex items-center justify-between px-3 py-1.5 mb-1">
          <span className="text-text-muted text-xs uppercase tracking-wider font-medium">Rooms</span>
          <button
            onClick={onCreateRoom}
            className="text-text-muted hover:text-vault transition-colors"
            title="Create room"
          >
            <Plus size={14} />
          </button>
        </div>

        {loading ? (
          <div className="px-3 py-4 text-text-muted text-xs text-center">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="px-3 py-4 text-center">
            <p className="text-text-muted text-xs mb-2">
              {search ? 'No rooms found' : 'No rooms yet'}
            </p>
            {!search && (
              <button onClick={onCreateRoom} className="text-vault text-xs hover:text-vault-dim transition-colors">
                + Create a room
              </button>
            )}
          </div>
        ) : (
          filtered.map((room) => (
            <button
              key={room.id}
              onClick={() => onSelectRoom(room)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg mx-1 transition-all text-left
                ${activeRoom?.id === room.id
                  ? 'bg-vault/10 text-vault'
                  : 'text-text-secondary hover:bg-panel hover:text-text-primary'}`}
              style={{ width: 'calc(100% - 8px)' }}
            >
              <Hash size={14} className="shrink-0 opacity-60" />
              <span className="text-sm truncate">{room.name}</span>
              {room.is_private === 1 && (
                <Lock size={10} className="ml-auto shrink-0 opacity-50" />
              )}
            </button>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-border p-3 space-y-1">
        <button
          onClick={() => navigate('/vault')}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-text-secondary hover:bg-panel hover:text-text-primary transition-colors text-sm"
        >
          <Vault size={14} className="shrink-0" />
          Vault
        </button>
        <button
          onClick={() => navigate('/settings')}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-text-secondary hover:bg-panel hover:text-text-primary transition-colors text-sm"
        >
          <Settings size={14} className="shrink-0" />
          Settings
        </button>

        {/* User pill */}
        <div className="flex items-center gap-2.5 px-3 py-2 mt-1 rounded-lg bg-panel">
          <div className="w-6 h-6 rounded-full bg-vault/20 border border-vault/30 flex items-center justify-center">
            <span className="text-vault text-xs font-bold">
              {user?.username?.[0]?.toUpperCase()}
            </span>
          </div>
          <span className="text-text-secondary text-xs truncate flex-1">{user?.username}</span>
          {user?.isDecoy && (
            <span className="text-danger text-xs">decoy</span>
          )}
        </div>
      </div>
    </aside>
  );
}
