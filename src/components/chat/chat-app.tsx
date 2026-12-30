"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Bell,
  Hash,
  ImagePlus,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Send,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSocket } from "@/hooks/use-socket";
import { enableBrowserPush } from "@/lib/push-client";
import type { ChatMessage, PublicUser } from "@/lib/socket-types";
import { cn } from "@/lib/utils";

type RoomItem = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isPrivate: boolean;
  memberCount: number;
  isMember: boolean;
  unread: number;
};

type ConversationItem = {
  id: string;
  peer: PublicUser & { lastSeenAt?: string };
  unread: number;
  lastMessage: { content: string; createdAt: string; senderId: string } | null;
};

type DirectoryUser = PublicUser & { email: string; lastSeenAt: string };

type ActiveTarget =
  | { kind: "room"; room: RoomItem }
  | { kind: "dm"; conversation: ConversationItem }
  | null;

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Application de chat : barre latérale, fil, compositeur, temps réel. */
export function ChatApp() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const initialSlug = pathname.startsWith("/chat/salons/")
    ? pathname.slice("/chat/salons/".length)
    : undefined;
  const initialConversationId = pathname.startsWith("/chat/messages/")
    ? pathname.slice("/chat/messages/".length)
    : undefined;
  const { socket, connected } = useSocket();
  const joinedRoomId = useRef<string | null>(null);
  const joinedConversationId = useRef<string | null>(null);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveTarget>(null);
  const [draft, setDraft] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [typing, setTyping] = useState<PublicUser | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [uploadsEnabled, setUploadsEnabled] = useState(false);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomPrivate, setNewRoomPrivate] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const me = session?.user;

  async function refreshSidebar() {
    const [roomsRes, convRes, usersRes] = await Promise.all([
      fetch("/api/rooms"),
      fetch("/api/conversations"),
      fetch("/api/users"),
    ]);
    if (roomsRes.ok) {
      const data = (await roomsRes.json()) as { rooms: RoomItem[] };
      setRooms(data.rooms);
    }
    if (convRes.ok) {
      const data = (await convRes.json()) as { conversations: ConversationItem[] };
      setConversations(data.conversations);
    }
    if (usersRes.ok) {
      const data = (await usersRes.json()) as { users: DirectoryUser[] };
      setUsers(data.users);
    }
  }

  useEffect(() => {
    // Chargement initial de la barre latérale et du statut UploadThing.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch initial, pas de rendu en cascade utile à éviter ici
    void refreshSidebar();
    fetch("/api/uploadthing/status")
      .then((r) => r.json())
      .then((d: { enabled: boolean }) => setUploadsEnabled(d.enabled))
      .catch(() => setUploadsEnabled(false));
  }, []);

  async function loadMessages(target: ActiveTarget, cursor?: string | null) {
    if (!target) return;
    const url =
      target.kind === "room"
        ? `/api/rooms/${target.room.id}/messages${cursor ? `?cursor=${cursor}` : ""}`
        : `/api/conversations/${target.conversation.id}/messages${cursor ? `?cursor=${cursor}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) {
      toast.error("Impossible de charger l'historique");
      return;
    }
    const data = (await res.json()) as { messages: ChatMessage[]; nextCursor: string | null };
    setNextCursor(data.nextCursor);
    setMessages((prev) => (cursor ? [...data.messages, ...prev] : data.messages));
  }

  async function openRoom(room: RoomItem) {
    if (!room.isMember) {
      const join = await fetch(`/api/rooms/${room.id}/join`, { method: "POST" });
      if (!join.ok) {
        const data = (await join.json()) as { error?: string };
        toast.error(data.error ?? "Impossible de rejoindre le salon");
        return;
      }
      await refreshSidebar();
    }
    const next = { kind: "room" as const, room: { ...room, isMember: true } };
    setActive(next);
    setMessages([]);
    setSidebarOpen(false);
    stickToBottom.current = true;
    await loadMessages(next);
    await joinChannel("room", room.id);
    socket.current?.emit("read:mark", { roomId: room.id });
    router.replace(`/chat/salons/${room.slug}`);
  }

  async function openConversation(conversation: ConversationItem) {
    const next = { kind: "dm" as const, conversation };
    setActive(next);
    setMessages([]);
    setSidebarOpen(false);
    stickToBottom.current = true;
    await loadMessages(next);
    await joinChannel("dm", conversation.id);
    socket.current?.emit("read:mark", { conversationId: conversation.id });
    router.replace(`/chat/messages/${conversation.id}`);
  }

  function joinChannel(kind: "room" | "dm", id: string) {
    return new Promise<void>((resolve) => {
      const s = socket.current;
      if (!s?.connected) {
        // Sans connexion temps réel, l'accusé n'arriverait jamais :
        // l'envoi se fera par HTTP, on ne bloque pas.
        resolve();
        return;
      }
      const event = kind === "room" ? "room:join" : "conversation:join";
      const timer = setTimeout(resolve, 4000);
      s.emit(event, id, (result) => {
        clearTimeout(timer);
        if (result?.ok) {
          if (kind === "room") joinedRoomId.current = id;
          else joinedConversationId.current = id;
        }
        resolve();
      });
    });
  }

  // Ouverture initiale depuis l'URL.
  useEffect(() => {
    if (active || rooms.length === 0) return;
    if (initialSlug) {
      const room = rooms.find((r) => r.slug === initialSlug);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronise l'URL avec le salon actif
      if (room) void openRoom(room);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ouverture initiale depuis l'URL
  }, [active, initialSlug, rooms]);

  useEffect(() => {
    if (active || conversations.length === 0) return;
    if (initialConversationId) {
      const conversation = conversations.find((c) => c.id === initialConversationId);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronise l'URL avec la conversation active
      if (conversation) void openConversation(conversation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ouverture initiale depuis l'URL
  }, [active, conversations, initialConversationId]);

  // Rejoindre à nouveau le canal après une reconnexion Socket.io.
  useEffect(() => {
    if (!connected || !active) return;
    if (active.kind === "room") void joinChannel("room", active.room.id);
    else void joinChannel("dm", active.conversation.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reconnexion uniquement
  }, [connected]);

  // Abonnements Socket.io
  useEffect(() => {
    const s = socket.current;
    if (!s) return;

    const onMessage = (message: ChatMessage) => {
      setMessages((prev) => {
        const belongs =
          (active?.kind === "room" && message.roomId === active.room.id) ||
          (active?.kind === "dm" && message.conversationId === active.conversation.id);
        if (!belongs) return prev;
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message];
      });
      void refreshSidebar();
      if (
        active &&
        ((active.kind === "room" && message.roomId === active.room.id) ||
          (active.kind === "dm" && message.conversationId === active.conversation.id))
      ) {
        s.emit(
          "read:mark",
          active.kind === "room"
            ? { roomId: active.room.id }
            : { conversationId: active.conversation.id },
        );
      }
    };

    const onTyping = (payload: {
      roomId?: string;
      conversationId?: string;
      user: PublicUser;
      typing: boolean;
    }) => {
      const match =
        (active?.kind === "room" && payload.roomId === active.room.id) ||
        (active?.kind === "dm" && payload.conversationId === active.conversation.id);
      if (!match) return;
      setTyping(payload.typing ? payload.user : null);
    };

    const onPresence = (payload: { userId: string; online: boolean }) => {
      setOnline((prev) => {
        const next = new Set(prev);
        if (payload.online) next.add(payload.userId);
        else next.delete(payload.userId);
        return next;
      });
    };

    s.on("message:new", onMessage);
    s.on("typing:update", onTyping);
    s.on("presence:update", onPresence);
    s.on("presence:sync", (ids) => setOnline(new Set(ids)));
    s.on("error:app", ({ message }) => toast.error(message));

    return () => {
      s.off("message:new", onMessage);
      s.off("typing:update", onTyping);
      s.off("presence:update", onPresence);
      s.off("presence:sync");
      s.off("error:app");
    };
  }, [active, socket, connected]);

  // Auto-scroll intelligent : on ne suit le bas que si l'utilisateur y est déjà.
  useEffect(() => {
    const el = listRef.current;
    if (!el || !stickToBottom.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  const title = useMemo(() => {
    if (!active) return "Discutons";
    if (active.kind === "room") return active.room.name;
    return active.conversation.peer.name;
  }, [active]);

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 40 && nextCursor && active) {
      const previousHeight = el.scrollHeight;
      void loadMessages(active, nextCursor).then(() => {
        requestAnimationFrame(() => {
          el.scrollTop = el.scrollHeight - previousHeight;
        });
      });
    }
  }

  function emitTyping(isTyping: boolean) {
    if (!active || !socket.current) return;
    socket.current.emit(isTyping ? "typing:start" : "typing:stop", {
      roomId: active.kind === "room" ? active.room.id : undefined,
      conversationId: active.kind === "dm" ? active.conversation.id : undefined,
    });
  }

  function onDraftChange(value: string) {
    setDraft(value);
    emitTyping(true);
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => emitTyping(false), 1200);
  }

  /** Ajoute un message au fil, sans doublon avec la diffusion temps réel. */
  function appendMessage(message: ChatMessage) {
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    void refreshSidebar();
  }

  /**
   * Envoi avec accusé Socket.io, puis repli HTTP si le canal temps réel
   * n'est pas disponible : le message est enregistré dans les deux cas.
   */
  async function sendChatMessage(
    target: NonNullable<ActiveTarget>,
    payload: { content: string; imageUrl: string | null },
  ): Promise<ChatMessage | null> {
    const s = socket.current;
    const ids =
      target.kind === "room"
        ? { roomId: target.room.id }
        : { conversationId: target.conversation.id };

    if (s?.connected) {
      const ack = await new Promise<
        { ok: true; message: ChatMessage } | { ok: false; error: string } | null
      >((resolve) => {
        const timer = setTimeout(() => resolve(null), 6000);
        s.emit("message:send", { ...ids, ...payload }, (result) => {
          clearTimeout(timer);
          resolve(result);
        });
      });
      if (ack?.ok) return ack.message;
      if (ack) {
        toast.error(ack.error);
        return null;
      }
      // Pas d'accusé : on tente l'envoi HTTP ci-dessous.
    }

    const url =
      target.kind === "room"
        ? `/api/rooms/${target.room.id}/messages`
        : `/api/conversations/${target.conversation.id}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as
      | { message?: ChatMessage; error?: string }
      | null;
    if (!res.ok || !data?.message) {
      toast.error(data?.error ?? "Le message n'a pas pu être envoyé.");
      return null;
    }
    return data.message;
  }

  async function sendMessage() {
    if (!active || sending) return;
    const content = draft.trim();
    if (!content && !imageUrl) return;
    const target = active;

    // Rejoindre le canal sans bloquer l'envoi si le temps réel est indisponible.
    if (target.kind === "room" && joinedRoomId.current !== target.room.id) {
      void joinChannel("room", target.room.id);
    }
    if (target.kind === "dm" && joinedConversationId.current !== target.conversation.id) {
      void joinChannel("dm", target.conversation.id);
    }

    setSending(true);
    try {
      const message = await sendChatMessage(target, { content, imageUrl });
      // En cas d'échec le brouillon est conservé pour réessayer.
      if (!message) return;
      appendMessage(message);
      setDraft("");
      setImageUrl(null);
      emitTyping(false);
      stickToBottom.current = true;
    } finally {
      setSending(false);
    }
  }

  async function createRoom() {
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newRoomName, isPrivate: newRoomPrivate }),
    });
    const data = (await res.json()) as { room?: RoomItem; error?: string };
    if (!res.ok || !data.room) {
      toast.error(data.error ?? "Création impossible");
      return;
    }
    setCreating(false);
    setNewRoomName("");
    await refreshSidebar();
    const roomsRes = await fetch("/api/rooms");
    const roomsData = (await roomsRes.json()) as { rooms: RoomItem[] };
    const created = roomsData.rooms.find((r) => r.id === data.room?.id);
    if (created) void openRoom(created);
  }

  async function startDm(userId: string) {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    const data = (await res.json()) as { conversation?: { id: string }; error?: string };
    if (!res.ok || !data.conversation) {
      toast.error(data.error ?? "Conversation impossible");
      return;
    }
    await refreshSidebar();
    const convRes = await fetch("/api/conversations");
    const convData = (await convRes.json()) as { conversations: ConversationItem[] };
    const conversation = convData.conversations.find((c) => c.id === data.conversation?.id);
    if (conversation) void openConversation(conversation);
  }

  async function invite() {
    if (active?.kind !== "room") return;
    const res = await fetch(`/api/rooms/${active.room.id}/invite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error ?? "Invitation impossible");
      return;
    }
    toast.success("Membre ajouté");
    setInviteEmail("");
  }

  async function onPickImage(file: File) {
    if (!uploadsEnabled) {
      toast.error("UploadThing n'est pas configuré (UPLOADTHING_TOKEN).");
      return;
    }
    try {
      const { uploadFiles } = await import("@/lib/uploadthing");
      const uploaded = await uploadFiles("chatImage", { files: [file] });
      const url = uploaded[0]?.ufsUrl;
      if (url) setImageUrl(url);
    } catch {
      toast.error("Échec de l'envoi de l'image");
    }
  }

  async function onEnablePush() {
    const result = await enableBrowserPush();
    if (result === "ok") toast.success("Notifications activées");
    else if (result === "unconfigured") toast.message("Notifications indisponibles : clés VAPID manquantes.");
    else if (result === "denied") toast.error("Permission de notification refusée");
    else toast.error("Notifications non supportées par ce navigateur");
  }

  return (
    <div className="flex h-svh overflow-hidden bg-zinc-100 dark:bg-zinc-950">
      {/* Barre latérale */}
      <aside
        className={cn(
          "absolute inset-y-0 left-0 z-30 flex w-80 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:static md:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        )}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div>
            <p className="font-semibold">Discutons</p>
            <p className="text-xs text-zinc-500">
              {connected ? "Connecté" : "Hors ligne"} · {me?.name}
            </p>
          </div>
          <div className="flex items-center">
            <ThemeToggle />
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Salons</p>
            <Button variant="ghost" size="icon" onClick={() => setCreating((v) => !v)} aria-label="Nouveau salon">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {creating ? (
            <div className="mb-3 space-y-2 rounded-xl border border-zinc-200 p-2 dark:border-zinc-700">
              <Input
                placeholder="Nom du salon"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={newRoomPrivate}
                  onChange={(e) => setNewRoomPrivate(e.target.checked)}
                />
                Salon privé
              </label>
              <Button size="sm" className="w-full" onClick={() => void createRoom()}>
                Créer
              </Button>
            </div>
          ) : null}
          <ul className="space-y-1">
            {rooms.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => void openRoom(room)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    active?.kind === "room" && active.room.id === room.id && "bg-teal-50 dark:bg-teal-950",
                  )}
                >
                  {room.isPrivate ? <Lock className="h-4 w-4 text-zinc-400" /> : <Hash className="h-4 w-4 text-zinc-400" />}
                  <span className="flex-1 truncate">{room.name}</span>
                  {room.unread > 0 ? <Badge>{room.unread}</Badge> : null}
                </button>
              </li>
            ))}
          </ul>

          <p className="mb-2 mt-5 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Messages privés
          </p>
          <ul className="space-y-1">
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <button
                  type="button"
                  onClick={() => void openConversation(conversation)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    active?.kind === "dm" &&
                      active.conversation.id === conversation.id &&
                      "bg-teal-50 dark:bg-teal-950",
                  )}
                >
                  <span className="relative">
                    <Avatar className="h-7 w-7">
                      <AvatarImage src={conversation.peer.image ?? undefined} />
                      <AvatarFallback>{initials(conversation.peer.name)}</AvatarFallback>
                    </Avatar>
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-zinc-900",
                        online.has(conversation.peer.id) ? "bg-emerald-500" : "bg-zinc-400",
                      )}
                    />
                  </span>
                  <span className="flex-1 truncate">{conversation.peer.name}</span>
                  {conversation.unread > 0 ? <Badge>{conversation.unread}</Badge> : null}
                </button>
              </li>
            ))}
          </ul>

          <p className="mb-2 mt-5 px-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Membres
          </p>
          <ul className="space-y-1">
            {users.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  onClick={() => void startDm(user.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <span className="relative">
                    <Avatar className="h-7 w-7">
                      <AvatarImage src={user.image ?? undefined} />
                      <AvatarFallback>{initials(user.name)}</AvatarFallback>
                    </Avatar>
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-zinc-900",
                        online.has(user.id) ? "bg-emerald-500" : "bg-zinc-400",
                      )}
                    />
                  </span>
                  <span className="flex-1 truncate">{user.name}</span>
                  <MessageCircle className="h-3.5 w-3.5 text-zinc-400" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <Button variant="outline" className="w-full" onClick={() => void onEnablePush()}>
            <Bell className="h-4 w-4" />
            Notifications
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => signOut({ callbackUrl: "/" })}>
            <LogOut className="h-4 w-4" />
            Déconnexion
          </Button>
        </div>
      </aside>

      {sidebarOpen ? (
        <button
          type="button"
          className="absolute inset-0 z-20 bg-black/40 md:hidden"
          aria-label="Fermer le menu"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      {/* Fil de discussion */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold">{title}</h1>
            {active?.kind === "dm" ? (
              <p className="text-xs text-zinc-500">
                {online.has(active.conversation.peer.id) ? "En ligne" : "Hors ligne"}
              </p>
            ) : active?.kind === "room" ? (
              <p className="flex items-center gap-1 text-xs text-zinc-500">
                <Users className="h-3 w-3" />
                {active.room.memberCount} membre{active.room.memberCount > 1 ? "s" : ""}
                {active.room.isPrivate ? " · privé" : " · public"}
              </p>
            ) : (
              <p className="text-xs text-zinc-500">Choisissez un salon ou un contact</p>
            )}
          </div>
        </header>

        {active?.kind === "room" && active.room.isPrivate ? (
          <div className="flex gap-2 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <Input
              placeholder="Inviter par e-mail"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Button variant="secondary" onClick={() => void invite()}>
              Inviter
            </Button>
          </div>
        ) : null}

        <div ref={listRef} onScroll={onScroll} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {nextCursor ? (
            <p className="text-center text-xs text-zinc-400">Faites défiler vers le haut pour charger plus</p>
          ) : null}
          {!active ? (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">
              Sélectionnez un salon ou démarrez un message privé.
            </div>
          ) : null}
          {messages.map((message) => {
            const mine = message.sender.id === me?.id;
            return (
              <div key={message.id} className={cn("flex gap-2", mine ? "justify-end" : "justify-start")}>
                {!mine ? (
                  <Avatar className="mt-1 h-8 w-8">
                    <AvatarImage src={message.sender.image ?? undefined} />
                    <AvatarFallback>{initials(message.sender.name)}</AvatarFallback>
                  </Avatar>
                ) : null}
                <div
                  className={cn(
                    "max-w-[78%] rounded-2xl px-3 py-2 text-sm shadow-sm",
                    mine
                      ? "rounded-br-md bg-teal-700 text-white"
                      : "rounded-bl-md bg-white text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50",
                  )}
                >
                  {!mine ? (
                    <p className="mb-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                      {message.sender.name}
                    </p>
                  ) : null}
                  {/* Texte brut uniquement : le contenu a été sanitizé côté serveur. */}
                  {message.content ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : null}
                  {message.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={message.imageUrl}
                      alt="Image envoyée"
                      className="mt-2 max-h-64 rounded-lg object-cover"
                    />
                  ) : null}
                  <p className={cn("mt-1 text-[10px]", mine ? "text-teal-100" : "text-zinc-400")}>
                    {format(new Date(message.createdAt), "HH:mm", { locale: fr })}
                  </p>
                </div>
              </div>
            );
          })}
          {typing ? (
            <p className="text-xs italic text-zinc-500">{typing.name} est en train d&apos;écrire…</p>
          ) : null}
        </div>

        <form
          className="border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
        >
          {imageUrl ? (
            <div className="mb-2 flex items-center gap-2 text-xs text-zinc-500">
              Image prête à l&apos;envoi
              <button type="button" onClick={() => setImageUrl(null)} className="underline">
                retirer
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onPickImage(file);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={!active}
              onClick={() => fileRef.current?.click()}
              aria-label="Joindre une image"
            >
              <ImagePlus className="h-4 w-4" />
            </Button>
            <textarea
              value={draft}
              disabled={!active}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={active ? "Écrire un message…" : "Choisissez une conversation"}
              rows={1}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-teal-500/40 dark:border-zinc-700 dark:bg-zinc-950"
            />
            <Button type="submit" size="icon" disabled={!active || sending}>
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
