import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Lock, Eye, AlertTriangle, CheckCircle } from 'lucide-react';
import { api } from '../utils/api';
import { decrypt, decodeBase64 } from '../utils/crypto';

export default function OneTimeSecret() {
  const { token } = useParams();
  const [state, setState] = useState('loading'); // loading | ready | revealed | error | gone
  const [encData, setEncData] = useState(null);
  const [secretText, setSecretText] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const keyB64 = window.location.hash.slice(1);

  useEffect(() => {
    if (!token) { setState('error'); setError('No token provided'); return; }
    if (!keyB64) { setState('error'); setError('No decryption key in URL fragment'); return; }
    setState('ready');
  }, [token, keyB64]);

  async function reveal() {
    setState('loading');
    try {
      const res = await api.secrets.get(token);

      const key = decodeBase64(keyB64);
      const text = decrypt(res.encryptedData, res.nonce, key);

      if (text === null) {
        setState('error');
        setError('Decryption failed — the key in the URL may be corrupted.');
        return;
      }

      setSecretText(text);
      setState('revealed');
    } catch (err) {
      if (err.status === 404 || err.status === 410) {
        setState('gone');
      } else {
        setState('error');
        setError(err.message || 'Failed to retrieve secret');
      }
    }
  }

  const copy = async () => {
    await navigator.clipboard.writeText(secretText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-obsidian flex items-center justify-center px-4">
      <div className="w-full max-w-md animate-slide-up">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-vault/10 border border-vault/20 mb-4 animate-lock-spin">
            <Lock className="w-7 h-7 text-vault" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary">One-Time Secret</h1>
          <p className="text-text-secondary text-sm mt-1">This message self-destructs after you read it</p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-6 shadow-panel">
          {state === 'loading' && (
            <div className="text-center py-8 text-text-secondary text-sm">Retrieving secret…</div>
          )}

          {state === 'ready' && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 p-4 bg-vault/5 border border-vault/20 rounded-xl">
                <CheckCircle size={18} className="text-vault shrink-0 mt-0.5" />
                <div>
                  <p className="text-vault text-sm font-medium">Secret ready to reveal</p>
                  <p className="text-text-secondary text-xs mt-1">
                    Clicking reveal will fetch and permanently delete this secret from the server. This can only be done once.
                  </p>
                </div>
              </div>
              <button
                onClick={reveal}
                className="w-full flex items-center justify-center gap-2 bg-vault text-obsidian font-semibold py-3 rounded-xl hover:bg-vault-dim transition-colors"
              >
                <Eye size={18} /> Reveal Secret
              </button>
            </div>
          )}

          {state === 'revealed' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-vault text-sm font-medium">
                <Eye size={16} /> Secret revealed — this link is now dead
              </div>
              <div className="bg-panel border border-border rounded-xl p-4">
                <pre className="text-text-primary text-sm font-mono whitespace-pre-wrap break-words leading-relaxed">
                  {secretText}
                </pre>
              </div>
              <button
                onClick={copy}
                className="w-full flex items-center justify-center gap-2 border border-border text-text-secondary hover:text-text-primary hover:border-ghost py-2.5 rounded-xl text-sm transition-colors"
              >
                {copied ? (
                  <><CheckCircle size={15} className="text-vault" /> Copied!</>
                ) : (
                  'Copy to clipboard'
                )}
              </button>
              <p className="text-text-muted text-xs text-center">
                Save this secret now — it cannot be retrieved again.
              </p>
            </div>
          )}

          {state === 'gone' && (
            <div className="text-center py-4 space-y-4">
              <AlertTriangle className="w-12 h-12 text-danger mx-auto" />
              <div>
                <p className="text-text-primary font-semibold">Secret not available</p>
                <p className="text-text-secondary text-sm mt-2">
                  This secret has already been viewed, has expired, or was never created.
                  One-time secrets can only be read once.
                </p>
              </div>
            </div>
          )}

          {state === 'error' && (
            <div className="text-center py-4 space-y-4">
              <AlertTriangle className="w-12 h-12 text-danger mx-auto" />
              <div>
                <p className="text-text-primary font-semibold">Error</p>
                <p className="text-text-secondary text-sm mt-2">{error}</p>
              </div>
              <button
                onClick={() => setState('ready')}
                className="text-vault text-sm hover:text-vault-dim transition-colors"
              >
                Try again
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-text-muted text-xs mt-5">
          Powered by{' '}
          <Link to="/" className="text-vault hover:text-vault-dim transition-colors">
            VaultChat
          </Link>{' '}
          — end-to-end encrypted
        </p>
      </div>
    </div>
  );
}
