import {
  generateReactHelpers,
  generateUploadButton,
} from "@uploadthing/react";
import type { OurFileRouter } from "@/app/api/uploadthing/core";

/** Helpers React typés pour le routeur UploadThing. */
export const { useUploadThing, uploadFiles } = generateReactHelpers<OurFileRouter>();
export const UploadButton = generateUploadButton<OurFileRouter>();
