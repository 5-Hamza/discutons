import type { Server } from "socket.io";
import type {
  ClientToServerEvents,
  PublicUser,
  ServerToClientEvents,
} from "@/lib/socket-types";

export type SocketData = {
  user: PublicUser;
};

export type ChatServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/**
 * Référence au serveur Socket.io du processus.
 * Permet aux Route Handlers (repli HTTP d'envoi) de diffuser un message
 * sur les mêmes canaux que les événements temps réel.
 *
 * Stockée sur globalThis : Next.js charge les Route Handlers dans un graphe de
 * modules distinct de celui du serveur personnalisé, donc une simple variable
 * de module ne serait pas partagée.
 */
const globalForChat = globalThis as unknown as {
  chatServer?: ChatServer | null;
};

export function setChatServer(server: ChatServer) {
  globalForChat.chatServer = server;
}

export function getChatServer(): ChatServer | null {
  return globalForChat.chatServer ?? null;
}
