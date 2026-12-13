import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const diagramNodeSchema=z.object({id:z.string().min(1).max(128),text:z.string().max(3000),detail:z.string().max(3000).optional()});
export const diagramEdgeSchema=z.object({from:z.string().min(1).max(128),to:z.string().min(1).max(128)});
export type DiagramNode=z.infer<typeof diagramNodeSchema>;
export type DiagramEdge=z.infer<typeof diagramEdgeSchema>;
const color=z.string().max(64);
export const diagramRenderInput=z.object({
  nodes:z.array(diagramNodeSchema).min(1).max(32),edges:z.array(diagramEdgeSchema).max(80),
  width:z.number().int().min(240).max(1440),
  colors:z.object({surface0:color,surface1:color,surface2:color,foreground:color,foregroundMuted:color,border:color,accent:color}),
});
export type DiagramRenderInput=z.infer<typeof diagramRenderInput>;
export const diagramSvgSchema=z.object({svg:z.string().max(500000),theme:z.string().max(1000),width:z.number().positive(),height:z.number().positive()});
export type DiagramSvg=z.infer<typeof diagramSvgSchema>;
export const diagramRpc=defineRpc({name:"diagram.render",input:diagramRenderInput,output:diagramSvgSchema});
