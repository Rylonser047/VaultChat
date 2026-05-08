import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff, ChevronDown } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    username: '',
    password: '',
    confirm: '',
    decoyPassword: '',
  });
  const [showPass, setShowPass] = useState(false);
  const [showDecoy, setShowDecoy] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirm) {
      return setError('Passwords do not match');
    }
    if (form.password.length < 8) {
      return setError('Password must be at least 8 characters');
    }
    if (form.decoyPassword && form.decoyPassword === form.password) {
      return setError('Decoy password must differ from your real password');
    }

    setLoading(true);
    try {
      await register({
        username: form.username.trim(),
        password: form.password,
        decoyPassword: form.decoyPassword || undefined,
      });
      navigate('/setup-totp');
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-obsidian flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm animate-slide-up">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-vault/10 border border-vault/20 mb-4 animate-lock-spin">
            <Lock className="w-7 h-7 text-vault" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">VaultChat</h1>
          <p className="text-text-secondary text-sm mt-1">Create your encrypted account</p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-6 shadow-panel">
          <h2 className="text-lg font-semibold text-text-primary mb-5">Create account</h2>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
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
                minLength={3}
                maxLength={32}
                pattern="[a-zA-Z0-9_-]+"
                required
                className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
              />
              <p className="text-text-muted text-xs mt-1">Letters, numbers, _ and - only</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.password}
                  onChange={set('password')}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 pr-10 text-text-primary placeholder-text-muted
                             focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                />
                <button type="button" onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary">
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                Confirm password
              </label>
              <input
                type="password"
                value={form.confirm}
                onChange={set('confirm')}
                placeholder="••••••••"
                autoComplete="new-password"
                required
                className="w-full bg-panel border border-border rounded-lg px-3.5 py-2.5 text-text-primary placeholder-text-muted
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
              />
            </div>

            {/* Advanced options */}
            <div className="border border-border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setAdvancedOpen((o) => !o)}
                className="w-full flex items-center justify-between px-4 py-3 text-sm text-text-secondary hover:text-text-primary hover:bg-panel transition-colors"
              >
                <span>Advanced security options</span>
                <ChevronDown size={15} className={`transition-transform ${advancedOpen ? 'rotate-180' : ''}`} />
              </button>

              {advancedOpen && (
                <div className="px-4 pb-4 pt-1 border-t border-border bg-panel">
                  <label className="block text-xs font-medium text-text-secondary mb-1.5 uppercase tracking-wider">
                    Decoy password <span className="normal-case text-text-muted">(optional)</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showDecoy ? 'text' : 'password'}
                      value={form.decoyPassword}
                      onChange={set('decoyPassword')}
                      placeholder="••••••••"
                      className="w-full bg-muted border border-border rounded-lg px-3.5 py-2.5 pr-10 text-text-primary placeholder-text-muted
                                 focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
                    />
                    <button type="button" onClick={() => setShowDecoy((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary">
                      {showDecoy ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-text-muted text-xs mt-2">
                    Logging in with this password shows an empty vault — useful under duress.
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg mt-2
                         hover:bg-vault-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        </div>

        <p className="text-center text-text-secondary text-sm mt-5">
          Already have an account?{' '}
          <Link to="/login" className="text-vault hover:text-vault-dim transition-colors font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
