import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, AlertTriangle, LogOut, ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../utils/api';
import {
  generateSalt, encryptPrivateKey, encryptVaultKey,
  decryptPrivateKey, decryptVaultKey, encodeBase64,
} from '../utils/crypto';

export default function Settings() {
  const { user, privateKey, vaultKey, logout, panic, setTotpEnabled } = useAuth();
  const navigate = useNavigate();

  const [section, setSection] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  // Change password state
  const [cpForm, setCpForm] = useState({ current: '', newPass: '', confirm: '' });

  // Disable TOTP state
  const [dtForm, setDtForm] = useState({ password: '', code: '' });

  // Panic state
  const [panicConfirm, setPanicConfirm] = useState('');

  function msg(err, ok) {
    setError(err || '');
    setSuccess(ok || '');
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    msg();
    if (cpForm.newPass !== cpForm.confirm) return msg('Passwords do not match');
    if (cpForm.newPass.length < 8) return msg('Password must be at least 8 characters');

    setLoading(true);
    try {
      // Re-derive key for new password, re-encrypt private key + vault key
      const kdfSalt = generateSalt();

      const { encrypted: encPrivKey, nonce: keyNonce } = await encryptPrivateKey(
        privateKey, cpForm.newPass, kdfSalt
      );
      const { encrypted: encVaultKey, nonce: vaultKeyNonce } = await encryptVaultKey(
        vaultKey, cpForm.newPass, kdfSalt
      );

      await api.auth.changePassword({
        currentPassword: cpForm.current,
        newPassword: cpForm.newPass,
        encryptedPrivateKey: encPrivKey,
        keyNonce,
        kdfSalt,
        encryptedVaultKey: encVaultKey,
        vaultKeyNonce,
      });

      msg('', 'Password changed. You will be logged out.');
      setTimeout(() => logout(), 2000);
    } catch (err) {
      msg(err.message || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  }

  async function handleSetupTotp() {
    navigate('/setup-totp');
  }

  async function handleDisableTotp(e) {
    e.preventDefault();
    msg();
    setLoading(true);
    try {
      await api.auth.disableTotp(dtForm.password, dtForm.code);
      setTotpEnabled(false);
      msg('', '2FA disabled successfully');
      setSection(null);
    } catch (err) {
      msg(err.message || 'Failed to disable 2FA');
    } finally {
      setLoading(false);
    }
  }

  async function handlePanic(e) {
    e.preventDefault();
    if (panicConfirm !== 'DELETE') return msg('Type DELETE to confirm');
    msg();
    setLoading(true);
    try {
      // Prompt for password
      const password = prompt('Enter your password to confirm wipe:');
      if (!password) { setLoading(false); return; }
      await panic(password);
      navigate('/login');
    } catch (err) {
      msg(err.message || 'Panic failed');
      setLoading(false);
    }
  }

  const Section = ({ id, title, desc, danger }) => (
    <button
      onClick={() => setSection(section === id ? null : id)}
      className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl border transition-colors text-left
        ${danger
          ? 'border-danger/20 bg-danger/5 hover:bg-danger/10'
          : 'border-border bg-surface hover:bg-panel'}`}
    >
      <div>
        <p className={`font-medium text-sm ${danger ? 'text-danger' : 'text-text-primary'}`}>{title}</p>
        <p className="text-text-muted text-xs mt-0.5">{desc}</p>
      </div>
      <ChevronRight size={16} className={`text-text-muted transition-transform ${section === id ? 'rotate-90' : ''}`} />
    </button>
  );

  return (
    <div className="min-h-screen bg-obsidian">
      <div className="border-b border-border bg-surface px-6 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <button onClick={() => navigate('/chat')} className="text-text-secondary hover:text-text-primary text-sm transition-colors">← Chat</button>
          <span className="text-border">|</span>
          <h1 className="text-text-primary font-semibold">Settings</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-6 py-8 space-y-3">
        {/* User info */}
        <div className="bg-surface border border-border rounded-xl px-4 py-4 mb-6">
          <p className="text-text-muted text-xs uppercase tracking-wider mb-1">Signed in as</p>
          <p className="text-text-primary font-semibold font-mono">{user.username}</p>
          {user.isDecoy && (
            <p className="text-danger text-xs mt-1">⚠ Decoy mode — changes disabled</p>
          )}
        </div>

        {(error || success) && (
          <div className={`p-3 rounded-lg text-sm border ${error
            ? 'bg-danger/10 border-danger/20 text-danger'
            : 'bg-vault/10 border-vault/20 text-vault'}`}
          >
            {error || success}
          </div>
        )}

        {/* Change password */}
        <Section id="password" title="Change Password" desc="Update your account password and re-encrypt your keys" />
        {section === 'password' && (
          <form onSubmit={handleChangePassword} className="bg-panel border border-border rounded-xl p-4 space-y-3 animate-slide-up">
            <SF label="Current password" type="password" value={cpForm.current} onChange={(e) => setCpForm((f) => ({ ...f, current: e.target.value }))} required />
            <SF label="New password" type="password" value={cpForm.newPass} onChange={(e) => setCpForm((f) => ({ ...f, newPass: e.target.value }))} required />
            <SF label="Confirm new password" type="password" value={cpForm.confirm} onChange={(e) => setCpForm((f) => ({ ...f, confirm: e.target.value }))} required />
            <Btn loading={loading} disabled={user.isDecoy}>Change Password</Btn>
          </form>
        )}

        {/* TOTP */}
        <Section
          id="totp"
          title={user.totpEnabled ? 'Manage 2FA' : 'Enable 2FA'}
          desc={user.totpEnabled ? 'Disable two-factor authentication' : 'Protect your account with an authenticator app'}
        />
        {section === 'totp' && (
          <div className="bg-panel border border-border rounded-xl p-4 animate-slide-up">
            {user.totpEnabled ? (
              <form onSubmit={handleDisableTotp} className="space-y-3">
                <p className="text-text-secondary text-sm">Enter your password and current 2FA code to disable.</p>
                <SF label="Password" type="password" value={dtForm.password} onChange={(e) => setDtForm((f) => ({ ...f, password: e.target.value }))} required />
                <SF label="2FA Code" type="text" inputMode="numeric" maxLength={6} value={dtForm.code} onChange={(e) => setDtForm((f) => ({ ...f, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))} placeholder="000000" required />
                <Btn loading={loading}>Disable 2FA</Btn>
              </form>
            ) : (
              <div>
                <p className="text-text-secondary text-sm mb-3">Add an extra layer of security to your account.</p>
                <button onClick={handleSetupTotp} className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg text-sm hover:bg-vault-dim transition-colors">
                  Set up 2FA →
                </button>
              </div>
            )}
          </div>
        )}

        {/* Logout */}
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border border-border bg-surface hover:bg-panel transition-colors text-left"
        >
          <LogOut size={16} className="text-text-secondary" />
          <span className="text-text-primary text-sm font-medium">Sign out</span>
        </button>

        {/* Panic */}
        <Section
          id="panic"
          title="Panic Button"
          desc="Permanently wipe your entire account — messages, vault, rooms — instantly"
          danger
        />
        {section === 'panic' && (
          <form onSubmit={handlePanic} className="bg-danger/5 border border-danger/20 rounded-xl p-4 space-y-3 animate-slide-up">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="text-danger shrink-0 mt-0.5" />
              <p className="text-danger text-sm">
                <strong>This is irreversible.</strong> All your data will be permanently deleted: messages, vault items, rooms, and account. There is no recovery.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-danger/70 mb-1.5 uppercase tracking-wider">
                Type DELETE to confirm
              </label>
              <input
                type="text"
                value={panicConfirm}
                onChange={(e) => setPanicConfirm(e.target.value)}
                placeholder="DELETE"
                className="w-full bg-panel border border-danger/30 rounded-lg px-3.5 py-2.5 text-danger placeholder-danger/30
                           focus:outline-none focus:border-danger focus:ring-1 focus:ring-danger/20 transition-colors font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={loading || panicConfirm !== 'DELETE'}
              className="w-full bg-danger text-white font-semibold py-2.5 rounded-lg text-sm
                         hover:bg-danger-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Wiping…' : 'WIPE ACCOUNT'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function SF({ label, ...props }) {
  return (
    <div>
      <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">{label}</label>
      <input {...props} className="w-full bg-muted border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors" />
    </div>
  );
}

function Btn({ children, loading, disabled }) {
  return (
    <button type="submit" disabled={loading || disabled} className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg text-sm hover:bg-vault-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
      {loading ? 'Saving…' : children}
    </button>
  );
}
