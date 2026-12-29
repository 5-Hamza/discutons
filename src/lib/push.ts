import { sendNotification, setVapidDetails } from "web-push";
import { prisma } from "@/lib/prisma";

export type PushPayload = {
  title: string;
  body: string;
  url: string;
};

/** Indique si les clés VAPID sont configurées. */
export function isPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY,
  );
}

function configureWebPush() {
  if (!isPushConfigured()) return false;
  setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@discutons.local",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  return true;
}

/**
 * Envoie une notification Web Push à tous les navigateurs d'un utilisateur.
 * Les abonnements expirés (410 / 404) sont purgés.
 */
export async function sendPushToUser(userId: string, payload: PushPayload) {
  if (!configureWebPush()) return;

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload),
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
        }
      }
    }),
  );
}
