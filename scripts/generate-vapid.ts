import { generateVAPIDKeys } from "web-push";

/** Génère une paire de clés VAPID à copier dans .env (ne pas committer). */
const keys = generateVAPIDKeys();
console.log("NEXT_PUBLIC_VAPID_PUBLIC_KEY=" + keys.publicKey);
console.log("VAPID_PRIVATE_KEY=" + keys.privateKey);
console.log('VAPID_SUBJECT="mailto:admin@example.com"');
