'use client';

import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:5000';

let socket: Socket | null = null;

export const getSocket = (): Socket | null => socket;

/**
 * Connects with the JWT in the handshake — the server verifies it and
 * automatically joins this user's room. Identity is server-derived;
 * clients can never subscribe to another user's events.
 */
export const connectSocket = (_userId?: string): Socket => {
  if (socket?.connected) return socket;

  /* The handshake carries the httpOnly session cookie; no token in JS. */
  socket = io(SOCKET_URL, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
  });

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
