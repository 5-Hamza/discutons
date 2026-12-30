"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@/lib/socket-types";

export type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Connexion Socket.io authentifiée par cookie de session. */
export function useSocket() {
  const socketRef = useRef<ChatSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket: ChatSocket = io({
      path: "/socket.io",
      withCredentials: true,
      // Démarre en polling puis passe en WebSocket (ordre par défaut de
      // Socket.io) : certains proxys d'aperçu refusent l'upgrade WebSocket
      // direct, ce qui rendait la connexion impossible.
      tryAllTransports: true,
    });
    socketRef.current = socket;
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  return { socket: socketRef, connected };
}
