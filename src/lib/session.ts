import { auth } from "@/auth";

/** Récupère la session ou lève une erreur 401 côté API. */
export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  return session.user;
}
