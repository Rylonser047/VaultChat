import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Lock, Key, FileText, Link2, Plus, Search, Download, Upload,
  Eye, EyeOff, Copy, Trash2, CheckCircle, ExternalLink
} from 'lucide-react';
import nacl from 'tweetnacl';
import { encodeBase64 } from 'tweetnacl-util';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../utils/api';
import { encrypt, decrypt } from '../utils/crypto';

const TABS = [
  { id: 'password', label: 'Passwords', icon: Lock },
  { id: 'apikey', label: 'API Keys', icon: Key },
  { id: 'note', label: 'Secure Notes', icon: FileText },
  { id: 'onetimesecret', label: 'One-Time Secrets', icon: Link2 },
];

const DESTRUCT_OPTIONS = [
  { value: 1, label: '1 hour' },
  { value: 24, label: '24 hours' },
  { value: 72, label: '3 days' },
  { value: 0, label: 'Never' },
];

export default function Vault() {
  const { vaultKey, user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('password');
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [copied, setCopied] = useState(null);
  const [revealedItems, setRevealedItems] = useState(new Set());

  // One-time secret state
  const [secretText, setSecretText] = useState('');
  const [secretExpiry, setSecretExpiry] = useState(24);
  const [secretLink, setSecretLink] = useState('');
  const [secretLoading, setSecretLoading] = useState(false);

  const loadItems = useCallback(async () => {
    if (tab === 'onetimesecret') return;
    setLoading(true);
    try {
      const data = await api.vault.list({ type: tab });
      const decrypted = data.map((item) => {
        const text = decrypt(item.encrypted_data, item.nonce, vaultKey);
        let parsed = {};
        try { parsed = JSON.parse(text || '{}'); } catch { parsed = { raw: text }; }
        return { ...item, data: parsed };
      });
      setItems(decrypted);
    } catch (err) {
      console.error('Vault load error:', err);
    } finally {
      setLoading(false);
    }
  }, [tab, vaultKey]);

  useEffect(() => { loadItems(); }, [loadItems]);

  const filtered = items.filter((i) =>
    i.label.toLowerCase().includes(search.toLowerCase())
  );

  const copy = async (text, id) => {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  const toggleReveal = (id) => {
    setRevealedItems((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const deleteItem = async (id) => {
    if (!confirm('Delete this vault item?')) return;
    await api.vault.delete(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const exportVault = async () => {
    const data = await api.vault.export();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `vaultchat-backup-${Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const importVault = async () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      const text = await file.text();
      const { items: rawItems } = JSON.parse(text);
      await api.vault.import(rawItems);
      loadItems();
    };
    input.click();
  };

  const createSecret = async () => {
    if (!secretText.trim()) return;
    setSecretLoading(true);
    try {
      const key = nacl.randomBytes(32);
      const { encrypted, nonce } = encrypt(secretText, key);
      const res = await api.secrets.create({
        encryptedData: encrypted,
        nonce,
        expiresIn: secretExpiry,
      });
      const keyB64 = encodeBase64(key);
      const link = `${window.location.origin}/s/${res.token}#${keyB64}`;
      setSecretLink(link);
      setSecretText('');
    } catch (err) {
      alert('Failed to create secret: ' + err.message);
    } finally {
      setSecretLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-obsidian">
      {/* Header */}
      <div className="border-b border-border bg-surface px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/chat')} className="text-text-secondary hover:text-text-primary text-sm transition-colors">← Chat</button>
            <span className="text-border">|</span>
            <h1 className="text-text-primary font-semibold">Vault</h1>
            {user.isDecoy && (
              <span className="text-xs bg-danger/10 text-danger border border-danger/20 rounded px-2 py-0.5">Decoy Mode</span>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={exportVault} className="flex items-center gap-1.5 text-text-secondary hover:text-text-primary text-sm transition-colors px-3 py-1.5 rounded-lg hover:bg-panel">
              <Download size={14} /> Export
            </button>
            <button onClick={importVault} className="flex items-center gap-1.5 text-text-secondary hover:text-text-primary text-sm transition-colors px-3 py-1.5 rounded-lg hover:bg-panel">
              <Upload size={14} /> Import
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-6">
        {/* Tabs */}
        <div className="flex gap-1 bg-surface border border-border rounded-xl p-1 mb-6">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => { setTab(id); setSearch(''); setSecretLink(''); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all
                ${tab === id
                  ? 'bg-vault/10 text-vault border border-vault/20'
                  : 'text-text-secondary hover:text-text-primary hover:bg-panel'}`}
            >
              <Icon size={15} />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        {/* One-time secret tab */}
        {tab === 'onetimesecret' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-surface border border-border rounded-2xl p-5">
              <h3 className="text-text-primary font-medium mb-3">Create One-Time Secret</h3>
              <p className="text-text-secondary text-sm mb-4">
                The secret is encrypted in your browser. The decryption key is embedded in the link — the server never sees it. The link dies after the first view.
              </p>

              <textarea
                value={secretText}
                onChange={(e) => setSecretText(e.target.value)}
                placeholder="Paste your secret here…"
                rows={4}
                className="w-full bg-panel border border-border rounded-lg px-4 py-3 text-text-primary placeholder-text-muted font-mono text-sm
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors resize-none"
              />

              <div className="flex items-center gap-3 mt-3">
                <select
                  value={secretExpiry}
                  onChange={(e) => setSecretExpiry(Number(e.target.value))}
                  className="bg-panel border border-border rounded-lg px-3 py-2 text-text-primary text-sm focus:outline-none focus:border-vault/50"
                >
                  {DESTRUCT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <span className="text-text-muted text-xs">expiry</span>
                <button
                  onClick={createSecret}
                  disabled={secretLoading || !secretText.trim()}
                  className="ml-auto bg-vault text-obsidian font-semibold px-4 py-2 rounded-lg text-sm
                             hover:bg-vault-dim transition-colors disabled:opacity-50"
                >
                  {secretLoading ? 'Creating…' : 'Generate Link'}
                </button>
              </div>

              {secretLink && (
                <div className="mt-4 p-3 bg-vault/5 border border-vault/20 rounded-lg">
                  <p className="text-vault text-xs mb-2 font-medium">Secret link (share this once):</p>
                  <div className="flex items-center gap-2">
                    <span className="flex-1 font-mono text-xs text-text-secondary break-all">{secretLink}</span>
                    <button onClick={() => copy(secretLink, 'link')} className="text-vault hover:text-vault-dim">
                      {copied === 'link' ? <CheckCircle size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Vault items tabs */}
        {tab !== 'onetimesecret' && (
          <>
            {/* Toolbar */}
            <div className="flex gap-3 mb-4">
              <div className="flex-1 relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${tab === 'password' ? 'passwords' : tab === 'apikey' ? 'API keys' : 'notes'}…`}
                  className="w-full bg-surface border border-border rounded-lg pl-9 pr-4 py-2.5 text-text-primary placeholder-text-muted text-sm
                             focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                />
              </div>
              <button
                onClick={() => setShowAdd(true)}
                className="flex items-center gap-2 bg-vault text-obsidian font-semibold px-4 py-2.5 rounded-lg text-sm hover:bg-vault-dim transition-colors"
              >
                <Plus size={15} /> Add
              </button>
            </div>

            {/* Items */}
            {loading ? (
              <div className="text-center py-16 text-text-muted">Loading…</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <p className="text-text-muted">No items yet</p>
                <button onClick={() => setShowAdd(true)} className="text-vault text-sm mt-2 hover:text-vault-dim">
                  + Add your first item
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {filtered.map((item) => (
                  <VaultItem
                    key={item.id}
                    item={item}
                    type={tab}
                    revealed={revealedItems.has(item.id)}
                    copied={copied}
                    onReveal={() => toggleReveal(item.id)}
                    onCopy={copy}
                    onDelete={() => deleteItem(item.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showAdd && (
        <VaultItemModal
          type={tab}
          vaultKey={vaultKey}
          onClose={() => setShowAdd(false)}
          onSave={async (data) => {
            const { encrypted, nonce } = encrypt(JSON.stringify(data.payload), vaultKey);
            await api.vault.create({
              type: tab,
              label: data.label,
              encryptedData: encrypted,
              nonce,
            });
            setShowAdd(false);
            loadItems();
          }}
        />
      )}
    </div>
  );
}

// ── Vault Item Card ────────────────────────────────────────────────────────────
function VaultItem({ item, type, revealed, copied, onReveal, onCopy, onDelete }) {
  const d = item.data || {};

  return (
    <div className="bg-surface border border-border rounded-xl px-4 py-3.5 flex items-start gap-3 hover:border-ghost transition-colors animate-fade-in">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <p className="text-text-primary font-medium text-sm truncate">{item.label}</p>
          {type === 'apikey' && d.service && (
            <span className="text-xs text-text-muted bg-muted px-1.5 py-0.5 rounded font-mono">{d.service}</span>
          )}
        </div>

        {type === 'password' && (
          <div className="space-y-0.5">
            {d.username && <p className="text-text-secondary text-xs font-mono">{d.username}</p>}
            <p className="text-text-muted text-xs font-mono">
              {revealed ? d.password || '—' : '••••••••••••'}
            </p>
            {d.url && (
              <a href={d.url} target="_blank" rel="noreferrer" className="text-vault text-xs flex items-center gap-1 hover:text-vault-dim">
                <ExternalLink size={10} /> {d.url}
              </a>
            )}
          </div>
        )}

        {type === 'apikey' && (
          <p className="text-text-muted text-xs font-mono">
            {revealed ? d.key || '—' : '••••••••••••••••••••••••••••••••'}
          </p>
        )}

        {type === 'note' && (
          <p className="text-text-secondary text-xs line-clamp-2 whitespace-pre-wrap">
            {revealed ? d.content || '—' : '••• click reveal to read •••'}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {(type === 'password' || type === 'apikey') && (
          <button
            onClick={() => onCopy(type === 'password' ? d.password : d.key, item.id)}
            className="p-1.5 text-text-muted hover:text-vault transition-colors rounded"
            title="Copy"
          >
            {copied === item.id ? <CheckCircle size={14} className="text-vault" /> : <Copy size={14} />}
          </button>
        )}
        <button
          onClick={onReveal}
          className="p-1.5 text-text-muted hover:text-text-secondary transition-colors rounded"
          title={revealed ? 'Hide' : 'Reveal'}
        >
          {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
        <button
          onClick={onDelete}
          className="p-1.5 text-text-muted hover:text-danger transition-colors rounded"
          title="Delete"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

// ── Add Vault Item Modal ───────────────────────────────────────────────────────
function VaultItemModal({ type, onClose, onSave }) {
  const [label, setLabel] = useState('');
  const [fields, setFields] = useState({});
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setFields((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!label.trim()) return;
    setLoading(true);
    try {
      await onSave({ label, payload: fields });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-surface border border-border rounded-2xl p-6 w-full max-w-md shadow-panel animate-slide-up">
        <h3 className="text-text-primary font-semibold mb-4">
          Add {type === 'password' ? 'Password' : type === 'apikey' ? 'API Key' : 'Secure Note'}
        </h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Field label="Label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. GitHub" required />
          {type === 'password' && (
            <>
              <Field label="Username / Email" value={fields.username || ''} onChange={set('username')} placeholder="user@example.com" />
              <Field label="Password" value={fields.password || ''} onChange={set('password')} placeholder="••••••••" type="password" required />
              <Field label="URL" value={fields.url || ''} onChange={set('url')} placeholder="https://github.com" />
            </>
          )}
          {type === 'apikey' && (
            <>
              <Field label="Service" value={fields.service || ''} onChange={set('service')} placeholder="OpenAI" />
              <Field label="API Key" value={fields.key || ''} onChange={set('key')} placeholder="sk-…" type="password" required mono />
            </>
          )}
          {type === 'note' && (
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">Content</label>
              <textarea
                value={fields.content || ''}
                onChange={set('content')}
                placeholder="Your secure note…"
                rows={5}
                required
                className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors resize-none font-mono text-sm"
              />
            </div>
          )}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-border rounded-lg text-text-secondary hover:text-text-primary text-sm transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="flex-1 bg-vault text-obsidian font-semibold py-2.5 rounded-lg text-sm hover:bg-vault-dim transition-colors disabled:opacity-50">
              {loading ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, mono, ...props }) {
  return (
    <div>
      <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">{label}</label>
      <input
        {...props}
        className={`w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                   focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors
                   ${mono ? 'font-mono' : ''}`}
      />
    </div>
  );
}
