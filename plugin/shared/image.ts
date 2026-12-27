import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { agentIdSchema } from "./surface.ts";
import { workspaceParts } from "./workspace-path.ts";

export const imageLimit = 8 * 1024 * 1024;
export const imageFormats = ["png", "jpeg", "gif", "webp"] as const;
export type ImageFormat = typeof imageFormats[number];
export const imageMaxSide = 20_000;
export const imageMaxPixels = 20_000_000;
export const imageMaxUriLength = "data:image/jpeg;base64,".length + Math.ceil(imageLimit / 3) * 4;

export function imageFormat(path: string): ImageFormat | undefined {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return;
  const ext = path.slice(dot + 1).toLowerCase();
  return ext === "jpg" ? "jpeg" : imageFormats.find(format => format === ext);
}
export const imagePath = z.string().refine(path => !!workspaceParts(path) && !!imageFormat(path),
  "Use a workspace-relative PNG, JPEG, GIF or WebP path.");

export const imagePreferences = defineSettings({
  id: "image", scope: "host", version: 1,
  schema: z.object({ imageLoadMode: z.enum(["explicit", "auto"]).default("explicit") }),
});

const uriPrefixes = imageFormats.map(format => "data:image/" + format + ";base64,");
function validUri(uri: string) {
  const start = uriPrefixes.find(prefix => uri.startsWith(prefix))?.length;
  if (!start) return false;
  const length = uri.length - start;
  const pad = uri.endsWith("==") ? 2 : uri.endsWith("=") ? 1 : 0;
  if (!length || length % 4 || length / 4 * 3 - pad > imageLimit) return false;
  const body = uri.slice(start, uri.length - pad);
  // Standard base64 has zero unused bits in the final sextet.
  return !/[^A-Za-z0-9+/]/.test(body) &&
    (pad === 0 || (pad === 1 ? /[AEIMQUYcgkosw048]$/ : /[AQgw]$/).test(body));
}

const side = z.number().int().min(1).max(imageMaxSide);
export const imageRpc = defineRpc({
  name: "image.read",
  input: z.object({ agentId: agentIdSchema, path: imagePath }).strict(),
  output: z.object({ uri: z.string().max(imageMaxUriLength).refine(validUri), width: side, height: side })
    .strict().refine(({ width, height }) => width * height <= imageMaxPixels),
});
export type ImageData = z.infer<typeof imageRpc.output>;
