import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { agentIdSchema } from "./surface.ts";

const relativeImagePath = z.string().min(1).max(1000).refine(path => {
  const parts = path.replace(/^\.([\\/])/, "").split(/[\\/]/);
  return !/[:\x00-\x1f]/.test(path) && parts.every(part => part && !part.startsWith(".") && !/[ .]$/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) && /\.(?:png|jpe?g|gif)$/i.test(path);
}, "Use a workspace-relative PNG, JPEG or GIF path without hidden or parent directories.");
export const annotatedSchema = z.object({
  title:z.string().max(200), path:relativeImagePath,
  points:z.array(z.tuple([z.string().min(1).max(128),z.string().min(1).max(200),z.number().min(0).max(1),z.number().min(0).max(1),z.string().min(1).max(3000)])).min(1).max(32).refine(points => new Set(points.map(point => point[0])).size === points.length, "Annotation IDs must be unique."),
  alt:z.string().max(1000).default(""),
}).strict();
export type Annotation = z.infer<typeof annotatedSchema>["points"][number];
export const annotatedSyntax = 'AnnotatedVisual(title,relativeImage,[[id,label,x,y,detail]],alt?) xy 0..1 top-left';

export const annotatedRpc = defineRpc({
  name:"annotated.read",input:z.object({agentId:agentIdSchema,path:relativeImagePath}).strict(),
  output:z.object({uri:z.string().max(12_000_000),width:z.number().int().positive().max(20000),height:z.number().int().positive().max(20000)}).strict(),
});
export type AnnotatedImage = z.infer<typeof annotatedRpc.output>;
