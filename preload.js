'use strict';

/**
 * Preload script — runs in a sandboxed context with access to a limited
 * subset of Node/Electron APIs. Exposes a safe bridge via contextBridge
 * so the renderer can communicate with the main process without nodeIntegration.
 */

const { contextBridge, ipcRenderer } = require('electron');

// Allowlist of IPC channels the renderer may SEND (one-way)
const SEND_CHANNELS = new Set(['notify', 'open-external', 'focus-window']);

// Allowlist of IPC channels the renderer may INVOKE (request/reply)
const INVOKE_CHANNELS = new Set(['get-app-info', 'show-open-dialog', 'show-save-dialog']);

// Allowlist of channels the renderer may RECEIVE (from main → renderer)
const RECEIVE_CHANNELS = new Set(['deep-link']);

contextBridge.exposeInMainWorld('electronAPI', {
  /** Is this app running inside Electron? */
  isElectron: true,

  /**
   * Send a desktop notification.
   * Only fires when the window is not focused (handled in main).
   */
  notify(title, body) {
    ipcRenderer.send('notify', { title, body });
  },

  /** Open a URL in the system's default browser (https only). */
  openExternal(url) {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      ipcRenderer.send('open-external', url);
    }
  },

  /** Bring the main window to front (e.g. when a message arrives). */
  focusWindow() {
    ipcRenderer.send('focus-window');
  },

  /** Get app version, platform, etc. */
  getAppInfo() {
    return ipcRenderer.invoke('get-app-info');
  },

  /**
   * Native file open dialog (for vault import).
   * @param {Electron.OpenDialogOptions} options
   */
  showOpenDialog(options) {
    return ipcRenderer.invoke('show-open-dialog', options);
  },

  /**
   * Native file save dialog (for vault export).
   * @param {Electron.SaveDialogOptions} options
   */
  showSaveDialog(options) {
    return ipcRenderer.invoke('show-save-dialog', options);
  },

  /**
   * Listen for a main-process event (deep-link, etc.).
   * Validates channel against allowlist.
   */
  on(channel, callback) {
    if (!RECEIVE_CHANNELS.has(channel)) {
      console.warn(`[preload] Blocked unknown receive channel: ${channel}`);
      return () => {};
    }
    const wrapped = (_event, ...args) => callback(...args);
    ipcRenderer.on(channel, wrapped);
    // Return unsubscribe function
    return () => ipcRenderer.off(channel, wrapped);
  },
});
