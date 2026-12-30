/** Contrats d'événements Socket.io partagés client / serveur. */

export type PublicUser = {
  id: string;
  name: string;
  image: string | null;
};

export type ChatMessage = {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  sender: PublicUser;
  roomId: string | null;
  conversationId: string | null;
};

export type Ack = (result: { ok: boolean }) => void;

/** Accusé d'envoi d'un message : confirme la persistance côté serveur. */
export type SendMessageAck = (
  result: { ok: true; message: ChatMessage } | { ok: false; error: string },
) => void;

export type ClientToServerEvents = {
  "room:join": (roomId: string, ack?: Ack) => void;
  "room:leave": (roomId: string) => void;
  "conversation:join": (conversationId: string, ack?: Ack) => void;
  "conversation:leave": (conversationId: string) => void;
  "message:send": (
    payload: {
      roomId?: string;
      conversationId?: string;
      content: string;
      imageUrl?: string | null;
    },
    ack?: SendMessageAck,
  ) => void;
  "typing:start": (payload: { roomId?: string; conversationId?: string }) => void;
  "typing:stop": (payload: { roomId?: string; conversationId?: string }) => void;
  "read:mark": (payload: { roomId?: string; conversationId?: string }) => void;
};

export type ServerToClientEvents = {
  "message:new": (message: ChatMessage) => void;
  "typing:update": (payload: {
    roomId?: string;
    conversationId?: string;
    user: PublicUser;
    typing: boolean;
  }) => void;
  "presence:update": (payload: { userId: string; online: boolean; lastSeenAt: string }) => void;
  "presence:sync": (onlineUserIds: string[]) => void;
  "read:update": (payload: {
    roomId?: string;
    conversationId?: string;
    userId: string;
    lastReadAt: string;
  }) => void;
  "error:app": (payload: { message: string }) => void;
};
