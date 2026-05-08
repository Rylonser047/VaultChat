import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ username: '', password: '', totpCode: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [requireTotp, setRequireTotp] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await login({
        username: form.username.trim(),
        password: form.password,
        totpCode: form.totpCode || undefined,
      });
      if (res?.requireTotp) {
        setRequireTotp(true);
        setLoading(false);
        return;
      }
      navigate('/chat');
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-obsidian flex items-center justify-center px-4">
      <div className="w-full max-w-sm animate-slide-up">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-vault/10 border border-vault/20 mb-4 animate-lock-spin">
            <Lock className="w-7 h-7 text-vault" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">VaultChat</h1>
          <p className="text-text-secondary text-sm mt-1">End-to-end encrypted</p>
        </div>

        {/* Card */}
        <div className="bg-surface border border-border rounded-2xl p-6 shadow-panel">
          <h2 className="text-lg font-semibold text-text-primary mb-5">
            {requireTotp ? 'Two-Factor Auth' : 'Sign in'}
          </h2>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!requireTotp && (
              <>
                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                    Username
                  </label>
                  <input
                    type="text"
                    value={form.username}
                    onChange={set('username')}
                    placeholder="satoshi"
                    autoComplete="username"
                    required
                    className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                               focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={set('password')}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      required
                      className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 pr-10 text-text-primary placeholder-text-muted
                                 focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary transition-colors"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {requireTotp && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Shield size={16} className="text-vault" />
                  <p className="text-text-secondary text-sm">Enter the code from your authenticator app</p>
                </div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                  6-digit code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={form.totpCode}
                  onChange={set('totpCode')}
                  placeholder="000000"
                  autoFocus
                  required
                  className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                             font-mono text-center text-2xl tracking-widest
                             focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg mt-2
                         hover:bg-vault-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing in…' : requireTotp ? 'Verify' : 'Sign in'}
            </button>

            {requireTotp && (
              <button
                type="button"
                onClick={() => { setRequireTotp(false); setForm((f) => ({ ...f, totpCode: '' })); }}
                className="w-full text-text-secondary text-sm hover:text-text-primary transition-colors py-1"
              >
                ← Back
              </button>
            )}
          </form>
        </div>

        <p className="text-center text-text-secondary text-sm mt-5">
          No account?{' '}
          <Link to="/register" className="text-vault hover:text-vault-dim transition-colors font-medium">
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
