import { createRouteHandler } from "uploadthing/next";
import { ourFileRouter } from "./core";

/** Handler HTTP UploadThing (GET/POST). */
export const { GET, POST } = createRouteHandler({
  router: ourFileRouter,
});
