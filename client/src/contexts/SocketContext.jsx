import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { notify, focusWindow } from '../utils/electron';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  // Track the user's active room so we only notify for background rooms
  const activeRoomRef = useRef(null);

  useEffect(() => {
    const token = sessionStorage.getItem('vc_token');
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
      return;
    }

    const socket = io('/', {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
    });

    socketRef.current = socket;

    socket.on('connect',    () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      console.error('[socket] connect error:', err.message);
      setConnected(false);
    });

    // Desktop notification for messages in non-active rooms
    socket.on('new-message', (msg) => {
      if (msg.userId === user.id) return; // own message
      if (msg.roomId === activeRoomRef.current) return; // visible room

      // Notify via Electron or Web Notification API
      const title = `VaultChat — #${msg.username}`;
      const body  = '🔒 New encrypted message';
      notify(title, body);
      focusWindow();

      // Browser notification fallback
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(title, { body, silent: true });
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user]);

  // Request browser notification permission once
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const emit = (event, data) => {
    if (socketRef.current?.connected) socketRef.current.emit(event, data);
  };

  const on  = (event, handler) => socketRef.current?.on(event, handler);
  const off = (event, handler) => socketRef.current?.off(event, handler);

  const joinRoom  = (roomId) => { activeRoomRef.current = roomId; emit('join-room', roomId); };
  const leaveRoom = (roomId) => { if (activeRoomRef.current === roomId) activeRoomRef.current = null; emit('leave-room', roomId); };

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, emit, on, off, joinRoom, leaveRoom }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}
