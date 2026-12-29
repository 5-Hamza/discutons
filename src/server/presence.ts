/**
 * Présence en mémoire : un utilisateur est en ligne tant qu'au moins
 * un socket authentifié lui est associé. Suffisant pour un seul processus Node.
 * En multi-instance, il faudrait un adaptateur Redis pour Socket.io.
 */
const socketsByUser = new Map<string, Set<string>>();

export function addPresence(userId: string, socketId: string): boolean {
  const set = socketsByUser.get(userId) ?? new Set<string>();
  const wasOffline = set.size === 0;
  set.add(socketId);
  socketsByUser.set(userId, set);
  return wasOffline;
}

export function removePresence(userId: string, socketId: string): boolean {
  const set = socketsByUser.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    socketsByUser.delete(userId);
    return true;
  }
  return false;
}

export function isOnline(userId: string): boolean {
  return (socketsByUser.get(userId)?.size ?? 0) > 0;
}

export function listOnlineUserIds(): string[] {
  return [...socketsByUser.keys()];
}
