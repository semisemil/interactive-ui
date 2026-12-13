import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { agentIdSchema } from "./surface";

export const datasetRpc = defineRpc({
  name: "dataset.read",
  input: z.object({ agentId: agentIdSchema, path: z.string().min(1) }).strict(),
  output: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))),
  }),
});
export type Dataset = z.infer<typeof datasetRpc.output>;
