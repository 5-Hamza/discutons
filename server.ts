import "dotenv/config";
import { createServer } from "node:http";
import next from "next";
import { attachSocketServer } from "./src/server/socket";

/**
 * Serveur Node personnalisé : Next.js + Socket.io sur le même port.
 * `next start` ne peut pas héberger Socket.io ; ce fichier est obligatoire.
 */
const port = Number.parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";
const dev = process.env.NODE_ENV !== "production";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  attachSocketServer(httpServer);

  httpServer.listen(port, hostname, () => {
    console.log(
      `> Discutons prêt sur http://localhost:${port} (${dev ? "développement" : "production"})`,
    );
  });
});
