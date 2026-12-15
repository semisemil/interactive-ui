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
  styleId:z.enum(["fieldwork","ledger","paseo","editorial","soft","studio"]).optional(),
  size:z.enum(["compact","normal","large"]).optional(),
  colors:z.object({surface0:color,surface1:color,surface2:color,foreground:color,foregroundMuted:color,border:color,accent:color,
    secondary:z.string().regex(/^#[\da-f]{6}$/i).optional()}),
});
export type DiagramRenderInput=z.infer<typeof diagramRenderInput>;
export const diagramSvgSchema=z.object({svg:z.string().max(500000),theme:z.string().max(1000),width:z.number().positive(),height:z.number().positive()});
export type DiagramSvg=z.infer<typeof diagramSvgSchema>;

// Match the SVG's intrinsic aspect ratio without stretching small graphs.
// The enclosing surface owns scrolling, never the embedded document.
export function diagramHeight(image:Pick<DiagramSvg,"width"|"height">,available:number) {
  const scale=Math.min(1,Math.max(1,available)/image.width);
  return Math.max(1,Math.ceil(image.height*scale));
}
export const diagramRpc=defineRpc({name:"diagram.render",input:diagramRenderInput,output:diagramSvgSchema});
