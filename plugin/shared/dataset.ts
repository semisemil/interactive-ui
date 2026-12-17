import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { agentIdSchema } from "./surface.ts";

export const defaultFileMiB = 2;
export const maximumFileMiB = 10;
export const fileLimitMiB = z.number().int().min(1).max(maximumFileMiB).default(defaultFileMiB);
export const datasetPreferences = defineSettings({
  id: "dataset",
  scope: "host",
  version: 1,
  schema: z.object({ maxFileMiB: fileLimitMiB }),
});

export const datasetRpc = defineRpc({
  name: "dataset.read",
  input: z.object({ agentId: agentIdSchema, path: z.string().min(1) }).strict(),
  output: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))),
  }),
});
export type Dataset = z.infer<typeof datasetRpc.output>;
