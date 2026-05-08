import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { api } from '../utils/api';
import {
  generateKeyPair, generateSymmetricKey, generateSalt,
  encryptPrivateKey, decryptPrivateKey,
  encryptVaultKey, decryptVaultKey,
  encodeBase64, decodeBase64,
} from '../utils/crypto';

const AuthContext = createContext(null);

const SS_TOKEN = 'vc_token';
const SS_PRIVKEY = 'vc_privkey';
const SS_VAULTKEY = 'vc_vaultkey';
const SS_USER = 'vc_user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);       // { id, username, publicKey, isDecoy, totpEnabled }
  const [privateKey, setPrivateKey] = useState(null);   // Uint8Array
  const [vaultKey, setVaultKey] = useState(null);       // Uint8Array
  const [loading, setLoading] = useState(true);

  // Restore session from sessionStorage on mount
  useEffect(() => {
    const token = sessionStorage.getItem(SS_TOKEN);
    const privkeyB64 = sessionStorage.getItem(SS_PRIVKEY);
    const vaultkeyB64 = sessionStorage.getItem(SS_VAULTKEY);
    const userJson = sessionStorage.getItem(SS_USER);

    if (token && privkeyB64 && vaultkeyB64 && userJson) {
      try {
        setUser(JSON.parse(userJson));
        setPrivateKey(decodeBase64(privkeyB64));
        setVaultKey(decodeBase64(vaultkeyB64));
      } catch {
        sessionStorage.clear();
      }
    }
    setLoading(false);
  }, []);

  const persistSession = useCallback((token, userObj, privKey, vKey) => {
    sessionStorage.setItem(SS_TOKEN, token);
    sessionStorage.setItem(SS_USER, JSON.stringify(userObj));
    sessionStorage.setItem(SS_PRIVKEY, encodeBase64(privKey));
    sessionStorage.setItem(SS_VAULTKEY, encodeBase64(vKey));
  }, []);

  // ── Register ─────────────────────────────────────────────────────────────────
  const register = useCallback(async ({ username, password, decoyPassword }) => {
    // Generate user keypair and vault key
    const keyPair = generateKeyPair();
    const vKey = generateSymmetricKey();
    const kdfSalt = generateSalt();

    // Encrypt private key with PBKDF2-derived key
    const { encrypted: encPrivKey, nonce: keyNonce } = await encryptPrivateKey(
      keyPair.secretKey, password, kdfSalt
    );
    // Encrypt vault key with same derived key
    const { encrypted: encVaultKey, nonce: vaultKeyNonce } = await encryptVaultKey(
      vKey, password, kdfSalt
    );

    const res = await api.auth.register({
      username,
      password,
      decoyPassword: decoyPassword || undefined,
      publicKey: encodeBase64(keyPair.publicKey),
      encryptedPrivateKey: encPrivKey,
      keyNonce,
      kdfSalt,
      encryptedVaultKey: encVaultKey,
      vaultKeyNonce,
    });

    const userObj = { ...res.user, isDecoy: false, totpEnabled: false };
    persistSession(res.token, userObj, keyPair.secretKey, vKey);
    setUser(userObj);
    setPrivateKey(keyPair.secretKey);
    setVaultKey(vKey);

    return res;
  }, [persistSession]);

  // ── Login ─────────────────────────────────────────────────────────────────────
  const login = useCallback(async ({ username, password, totpCode }) => {
    const res = await api.auth.login({ username, password, totpCode });

    if (res.requireTotp) return { requireTotp: true };

    // Decrypt keys client-side using password
    const privKey = await decryptPrivateKey(
      res.user.encryptedPrivateKey,
      res.user.keyNonce,
      password,
      res.user.kdfSalt
    );
    if (!privKey) throw new Error('Failed to decrypt private key — wrong password?');

    const vKey = await decryptVaultKey(
      res.user.encryptedVaultKey,
      res.user.vaultKeyNonce,
      password,
      res.user.kdfSalt
    );
    if (!vKey) throw new Error('Failed to decrypt vault key');

    const userObj = {
      id: res.user.id,
      username: res.user.username,
      publicKey: res.user.publicKey,
      isDecoy: res.isDecoy,
      totpEnabled: res.user.totpEnabled,
    };

    persistSession(res.token, userObj, privKey, vKey);
    setUser(userObj);
    setPrivateKey(privKey);
    setVaultKey(vKey);

    return { ok: true, isDecoy: res.isDecoy };
  }, [persistSession]);

  // ── Logout ────────────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try { await api.auth.logout(); } catch { /* ignore */ }
    sessionStorage.clear();
    setUser(null);
    setPrivateKey(null);
    setVaultKey(null);
  }, []);

  // ── Panic ─────────────────────────────────────────────────────────────────────
  const panic = useCallback(async (password) => {
    await api.auth.panic(password);
    sessionStorage.clear();
    setUser(null);
    setPrivateKey(null);
    setVaultKey(null);
  }, []);

  // ── Update TOTP state ─────────────────────────────────────────────────────────
  const setTotpEnabled = useCallback((enabled) => {
    setUser((u) => {
      if (!u) return u;
      const updated = { ...u, totpEnabled: enabled };
      sessionStorage.setItem(SS_USER, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const value = {
    user,
    privateKey,
    vaultKey,
    loading,
    isAuthenticated: !!user,
    register,
    login,
    logout,
    panic,
    setTotpEnabled,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
