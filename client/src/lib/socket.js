import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

/**
 * Base URL for Socket.IO connections.
 * Dev: points straight at the API server (client/.env sets VITE_SOCKET_URL)
 * so sockets bypass Vite's WebSocket proxy — which otherwise logs noisy
 * "ws proxy ... ECONNABORTED" errors whenever a connection is torn down.
 * Fallback: same origin (works when the API is served by the same host).
 */
export const SOCKET_BASE = import.meta.env.VITE_SOCKET_URL || '/';

/**
 * Socket.IO connection hook. Any visitor (logged in or not) can connect.
 * - pass { role } to join a role room (ngo | district_official)
 * - pass { ngoId } so an NGO joins its own id-scoped room to receive only its alerts
 * - pass { trackingToken } so an anonymous citizen joins the room for their report
 * Returns { connected, socket, ping }.
 */
export function useSocket({ role, trackingToken, ngoId } = {}) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [ping, setPing] = useState(null);

  useEffect(() => {
    const socket = io(SOCKET_BASE, {
      transports: ['websocket'],
      auth: { role, trackingToken, ngoId },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (trackingToken) socket.emit('join:tracking', trackingToken);
      // Prove the pipe works (Prompt 2 replaces this with real events).
      socket.emit('ping', { from: 'client' }, (pong) => setPing(pong));
    });
    socket.on('ping:result', (pong) => setPing(pong));
    socket.on('disconnect', () => setConnected(false));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [role, trackingToken, ngoId]);

  return { connected, socket: socketRef.current, ping };
}