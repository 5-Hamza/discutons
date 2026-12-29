import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ChatApp } from "@/components/chat/chat-app";

/**
 * Layout protégé : session obligatoire (contrôle réel, pas seulement le proxy).
 * ChatApp vit ici pour ne pas être démonté lors du changement de salon / DM.
 */
export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }
  return (
    <>
      <ChatApp />
      {children}
    </>
  );
}
