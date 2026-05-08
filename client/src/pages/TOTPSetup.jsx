import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, CheckCircle, ArrowRight } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../utils/api';
import { useAuth } from '../contexts/AuthContext';

export default function TOTPSetup() {
  const { setTotpEnabled } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState('loading'); // loading | scan | verify | done
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.auth.setupTotp()
      .then((res) => {
        setQrCode(res.qrCode);
        setSecret(res.secret);
        setStep('scan');
      })
      .catch((err) => setError(err.message));
  }, []);

  async function handleVerify(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.auth.verifyTotp(code);
      setTotpEnabled(true);
      setStep('done');
    } catch (err) {
      setError(err.message || 'Invalid code');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-obsidian flex items-center justify-center px-4">
      <div className="w-full max-w-sm animate-slide-up">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-vault/10 border border-vault/20 mb-4">
            <Shield className="w-7 h-7 text-vault" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary">Two-Factor Auth</h1>
          <p className="text-text-secondary text-sm mt-1">Secure your account with TOTP</p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-6 shadow-panel">
          {step === 'loading' && (
            <div className="text-center py-8 text-text-secondary">
              {error || 'Generating…'}
            </div>
          )}

          {step === 'scan' && (
            <div className="space-y-5">
              <div>
                <p className="text-text-primary font-medium mb-1">1. Scan QR code</p>
                <p className="text-text-secondary text-sm">Open your authenticator app (Authy, Google Authenticator, etc.) and scan this code.</p>
              </div>

              <div className="flex justify-center">
                <div className="bg-white p-3 rounded-xl">
                  {qrCode && <img src={qrCode} alt="TOTP QR Code" className="w-44 h-44" />}
                </div>
              </div>

              <div>
                <p className="text-text-secondary text-xs font-mono mb-1">Manual entry key:</p>
                <div className="bg-panel border border-border rounded-lg px-3 py-2 font-mono text-vault text-sm break-all select-all">
                  {secret}
                </div>
              </div>

              <button
                onClick={() => setStep('verify')}
                className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg hover:bg-vault-dim transition-colors flex items-center justify-center gap-2"
              >
                Next <ArrowRight size={16} />
              </button>
            </div>
          )}

          {step === 'verify' && (
            <form onSubmit={handleVerify} className="space-y-5">
              <div>
                <p className="text-text-primary font-medium mb-1">2. Enter verification code</p>
                <p className="text-text-secondary text-sm">Enter the 6-digit code from your authenticator app to confirm setup.</p>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-danger/10 border border-danger/20 text-danger text-sm">
                  {error}
                </div>
              )}

              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                autoFocus
                required
                className="w-full bg-panel border border-border rounded-lg px-3.5 py-3 text-text-primary placeholder-text-muted
                           font-mono text-center text-3xl tracking-widest
                           focus:outline-none focus:border-vault/50 focus:ring-1 focus:ring-vault/20 transition-colors"
              />

              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg hover:bg-vault-dim transition-colors
                           disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Verifying…' : 'Enable 2FA'}
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="text-center py-4 space-y-4">
              <CheckCircle className="w-12 h-12 text-vault mx-auto" />
              <div>
                <p className="text-text-primary font-semibold text-lg">2FA Enabled!</p>
                <p className="text-text-secondary text-sm mt-1">Your account is now protected with two-factor authentication.</p>
              </div>
              <button
                onClick={() => navigate('/chat')}
                className="w-full bg-vault text-obsidian font-semibold py-2.5 rounded-lg hover:bg-vault-dim transition-colors"
              >
                Go to VaultChat
              </button>
            </div>
          )}
        </div>

        {step === 'scan' && (
          <button
            onClick={() => navigate('/chat')}
            className="w-full text-center text-text-secondary text-sm mt-4 hover:text-text-primary transition-colors"
          >
            Skip for now →
          </button>
        )}
      </div>
    </div>
  );
}
