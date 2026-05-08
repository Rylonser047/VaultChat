/**
 * Safe wrapper around the Electron contextBridge API.
 * Falls back gracefully when running in a regular browser.
 */

const api = typeof window !== 'undefined' ? window.electronAPI : null;

export const isElectron = !!api?.isElectron;

/** Send a desktop notification (no-op in browser). */
export function notify(title, body) {
  api?.notify(title, body);
}

/** Open a URL in the system browser (uses shell.openExternal in Electron). */
export function openExternal(url) {
  if (api) {
    api.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

/** Bring the Electron window to the foreground. */
export function focusWindow() {
  api?.focusWindow();
}

/** Get app version / platform info. Returns null in browser. */
export async function getAppInfo() {
  return api ? api.getAppInfo() : null;
}

/**
 * Open a native file picker for vault import.
 * Falls back to an invisible <input type="file"> in the browser.
 * @returns {Promise<{ filePath: string, content: string } | null>}
 */
export async function openVaultFile() {
  if (api) {
    const result = await api.showOpenDialog({
      title:       'Import Vault Backup',
      filters:     [{ name: 'JSON', extensions: ['json'] }],
      properties:  ['openFile'],
    });
    if (result.canceled || !result.filePaths?.length) return null;
    return result.filePaths[0];
  }
  // Browser fallback — return null; caller handles <input type="file">
  return null;
}

/**
 * Open a native save-file dialog for vault export.
 * Returns the chosen path (Electron) or null (browser — caller triggers download).
 */
export async function saveVaultFile(defaultName) {
  if (api) {
    const result = await api.showSaveDialog({
      title:           'Export Vault Backup',
      defaultPath:     defaultName,
      filters:         [{ name: 'JSON', extensions: ['json'] }],
      properties:      ['createDirectory', 'showOverwriteConfirmation'],
    });
    if (result.canceled) return null;
    return result.filePath;
  }
  return null;
}

/**
 * Listen for deep-link events (vaultchat://) from main process.
 * Returns an unsubscribe function.
 */
export function onDeepLink(callback) {
  if (api?.on) {
    return api.on('deep-link', callback);
  }
  return () => {};
}
