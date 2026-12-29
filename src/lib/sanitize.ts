import { sanitize } from "isomorphic-dompurify";

const MAX_MESSAGE_LENGTH = 4000;

/**
 * Neutralise le HTML / XSS dans un message.
 * On conserve uniquement le texte brut : aucune balise n'est autorisée.
 */
export function sanitizeMessageContent(raw: string): string {
  const stripped = sanitize(raw, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true,
  });

  return stripped.replace(/\u0000/g, "").trim().slice(0, MAX_MESSAGE_LENGTH);
}

/** Valide qu'une URL d'image provient bien d'UploadThing. */
export function isAllowedImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return (
      parsed.hostname === "utfs.io" ||
      parsed.hostname === "ufs.sh" ||
      parsed.hostname.endsWith(".ufs.sh")
    );
  } catch {
    return false;
  }
}
