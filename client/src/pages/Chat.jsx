import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import { api } from '../utils/api';
import {
  encrypt, decrypt, generateSymmetricKey,
  encryptRoomKeyForMember, decryptRoomKey,
  encodeBase64, decodeBase64,
} from '../utils/crypto';
import Sidebar from '../components/Sidebar';
import MessageArea from '../components/MessageArea';
import MessageInput from '../components/MessageInput';
import RoomModal from '../components/RoomModal';

export default function Chat() {
  const { user, privateKey } = useAuth();
  const { socket, on, off, joinRoom, leaveRoom, emit } = useSocket();

  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [roomKeys, setRoomKeys] = useState({}); // roomId -> Uint8Array
  const [messages, setMessages] = useState([]); // decrypted for active room
  const [rawMessages, setRawMessages] = useState({}); // roomId -> encrypted[]
  const [members, setMembers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]); // usernames typing
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // ── Load rooms ─────────────────────────────────────────────────────────────
  const loadRooms = useCallback(async () => {
    try {
      const data = await api.rooms.list();
      setRooms(data);

      // Decrypt room keys
      const keys = {};
      for (const room of data) {
        if (room.encrypted_room_key && room.room_key_nonce && privateKey) {
          // Room key was encrypted by the owner using box(roomKey, ownerPrivKey, memberPubKey)
          // We decrypt using box.open(encrypted, nonce, ownerPubKey, myPrivKey)
          // But we stored it as secretbox for simplicity — actually we used encryptForRecipient (box)
          // The owner's public key is needed — stored in room.owner_public_key
          // For self-created rooms, the owner is the user themselves
          const decrypted = decryptRoomKey(
            room.encrypted_room_key,
            room.room_key_nonce,
            room.owner_public_key || user.publicKey,
            privateKey
          );
          if (decrypted) keys[room.id] = decrypted;
        }
      }
      setRoomKeys(keys);
    } catch (err) {
      console.error('Failed to load rooms:', err);
    } finally {
      setLoadingRooms(false);
    }
  }, [privateKey, user]);

  useEffect(() => {
    if (privateKey) loadRooms();
  }, [loadRooms, privateKey]);

  // ── Socket events ──────────────────────────────────────────────────────────
  useEffect(() => {
    const handleNewMessage = (msg) => {
      setRawMessages((prev) => ({
        ...prev,
        [msg.roomId]: [...(prev[msg.roomId] || []), msg],
      }));

      if (activeRoom?.id === msg.roomId) {
        const key = roomKeys[msg.roomId];
        if (key) {
          const text = decrypt(msg.encryptedContent, msg.nonce, key);
          setMessages((prev) => [...prev, { ...msg, text: text || '[encrypted]' }]);
        }

        // Mark as read
        emit('mark-read', { roomId: msg.roomId, messageIds: [msg.id] });
      }
    };

    const handleMessageDeleted = ({ roomId, messageId }) => {
      if (activeRoom?.id === roomId) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
      setRawMessages((prev) => ({
        ...prev,
        [roomId]: (prev[roomId] || []).filter((m) => m.id !== messageId),
      }));
    };

    const handleTypingStart = ({ roomId, userId, username }) => {
      if (activeRoom?.id === roomId && userId !== user.id) {
        setTypingUsers((prev) => prev.includes(username) ? prev : [...prev, username]);
      }
    };

    const handleTypingStop = ({ roomId, userId }) => {
      if (activeRoom?.id === roomId) {
        setTypingUsers((prev) => {
          const member = members.find((m) => m.user_id === userId);
          return prev.filter((u) => u !== member?.username);
        });
      }
    };

    on('new-message', handleNewMessage);
    on('message-deleted', handleMessageDeleted);
    on('user-typing', handleTypingStart);
    on('user-stopped-typing', handleTypingStop);

    return () => {
      off('new-message', handleNewMessage);
      off('message-deleted', handleMessageDeleted);
      off('user-typing', handleTypingStart);
      off('user-stopped-typing', handleTypingStop);
    };
  }, [on, off, activeRoom, roomKeys, user, members, emit]);

  // ── Select room ────────────────────────────────────────────────────────────
  const selectRoom = useCallback(async (room) => {
    if (activeRoom) leaveRoom(activeRoom.id);

    setActiveRoom(room);
    setMessages([]);
    setTypingUsers([]);
    setLoadingMessages(true);

    joinRoom(room.id);

    try {
      const [msgs, mems] = await Promise.all([
        api.rooms.messages(room.id, { limit: 50 }),
        api.rooms.members(room.id),
      ]);

      setMembers(mems);

      const key = roomKeys[room.id];
      if (key) {
        const decrypted = msgs.map((m) => ({
          ...m,
          text: decrypt(m.encrypted_content, m.nonce, key) || '[encrypted]',
        }));
        setMessages(decrypted);
        setRawMessages((prev) => ({ ...prev, [room.id]: msgs }));

        // Mark all as read
        const unread = msgs.map((m) => m.id);
        if (unread.length) emit('mark-read', { roomId: room.id, messageIds: unread });
      }
    } catch (err) {
      console.error('Failed to load messages:', err);
    } finally {
      setLoadingMessages(false);
    }
  }, [activeRoom, leaveRoom, joinRoom, roomKeys, emit]);

  // ── Send message ───────────────────────────────────────────────────────────
  const sendMessage = useCallback((text, selfDestructAt) => {
    if (!activeRoom || !text.trim()) return;
    const key = roomKeys[activeRoom.id];
    if (!key) return;

    const { encrypted, nonce } = encrypt(text, key);
    emit('send-message', {
      roomId: activeRoom.id,
      encryptedContent: encrypted,
      nonce,
      selfDestructAt,
    });
  }, [activeRoom, roomKeys, emit]);

  // ── Create room ────────────────────────────────────────────────────────────
  const createRoom = useCallback(async ({ name, isPrivate }) => {
    const roomKey = generateSymmetricKey();
    const { encrypted, nonce } = encryptRoomKeyForMember(
      roomKey, user.publicKey, privateKey
    );

    const room = await api.rooms.create({
      name,
      isPrivate,
      encryptedRoomKey: encrypted,
      roomKeyNonce: nonce,
    });

    setRoomKeys((prev) => ({ ...prev, [room.id]: roomKey }));
    setRooms((prev) => [{ ...room, role: 'owner' }, ...prev]);
    setShowCreateRoom(false);
    selectRoom({ ...room, role: 'owner' });
  }, [user, privateKey, selectRoom]);

  // ── Delete message ─────────────────────────────────────────────────────────
  const deleteMessage = useCallback((messageId) => {
    emit('delete-message', { roomId: activeRoom.id, messageId });
  }, [activeRoom, emit]);

  return (
    <div className="flex h-screen bg-obsidian overflow-hidden">
      <Sidebar
        rooms={rooms}
        activeRoom={activeRoom}
        onSelectRoom={selectRoom}
        onCreateRoom={() => setShowCreateRoom(true)}
        loading={loadingRooms}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {activeRoom ? (
          <>
            {/* Room header */}
            <div className="flex items-center gap-3 px-5 py-3.5 border-b border-border bg-surface">
              <div>
                <h2 className="text-text-primary font-semibold text-sm"># {activeRoom.name}</h2>
                <p className="text-text-muted text-xs">{members.length} member{members.length !== 1 ? 's' : ''}</p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-vault animate-pulse" />
                <span className="text-vault text-xs font-mono">E2E encrypted</span>
              </div>
            </div>

            <MessageArea
              messages={messages}
              currentUserId={user.id}
              loading={loadingMessages}
              typingUsers={typingUsers}
              onDeleteMessage={deleteMessage}
            />

            <MessageInput
              onSend={sendMessage}
              roomId={activeRoom.id}
              disabled={activeRoom.role === 'viewer'}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center animate-fade-in">
              <div className="text-5xl mb-4">🔒</div>
              <p className="text-text-secondary">Select a room to start chatting</p>
              <button
                onClick={() => setShowCreateRoom(true)}
                className="mt-4 text-vault text-sm hover:text-vault-dim transition-colors"
              >
                + Create your first room
              </button>
            </div>
          </div>
        )}
      </div>

      {showCreateRoom && (
        <RoomModal
          onClose={() => setShowCreateRoom(false)}
          onCreate={createRoom}
        />
      )}
    </div>
  );
}
