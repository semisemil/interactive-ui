import { z } from "zod";
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { historySchema } from "./history.ts";
import { sceneEventEdit, wireData } from "./scene-wire.ts";
import { recordId, recordText } from "./records.ts";
import type { AnswerPlan } from "./answer.ts";

export const agentIdSchema = z.string().min(1);
export const surfaceIdSchema = z.string().min(1).max(128);
export const jsonValue = z.json();
export type Json = z.infer<typeof jsonValue>;
export const componentSchema = z.object({
  id: z.string(), type: z.string(), props: z.record(z.string(), jsonValue),
  children: z.array(z.string()).optional(), editable: z.array(z.string()).optional(), binding: z.string().optional(),
  sceneInputs: z.array(z.string()).optional(),
  readBindings: z.record(z.string(), z.string()).optional(),
});
export type Component = z.infer<typeof componentSchema>;
const choiceSelection = z.object({
  optionId: z.string().min(1).optional(),
  weights: z.record(z.string(), z.number().int().min(0).max(5)).optional(),
  promptIndices: z.array(z.number().int().nonnegative()).optional(),
}).strict();
const selection = z.object({
  promptIndex: z.number().int().nonnegative().optional(),
  promptIndices: z.array(z.number().int().nonnegative()).optional(),
  optionId: z.string().min(1).optional(),
  weights: z.record(z.string(), z.number().int().min(0).max(5)).optional(),
  answers: z.record(z.string(), choiceSelection).optional(),
  included: z.array(z.string().min(1)).optional(),
}).strict();
export type ChoiceSubmission = z.infer<typeof choiceSelection>;
export const selectionsSchema=z.record(z.string(),selection);
// Plans are server outputs only. Hydration validates the executable representation.
export const answerPlanSchema=z.custom<AnswerPlan>(value=>!!value && typeof value==="object" && !Array.isArray(value));
export const surfaceSchema = z.object({
  agentId: agentIdSchema, surfaceId: surfaceIdSchema, title: z.string(),
  revision: z.number().int().positive(), presentation: z.enum(["inline","pane"]),
  deleted: z.boolean(), components: z.array(componentSchema), plan: answerPlanSchema.optional(),
  conflicts: z.array(z.object({componentId:z.string(),prop:z.string(),value:jsonValue,serverValue:jsonValue})),
  history: historySchema.optional(),selections:selectionsSchema.optional(),
  updatedAt: z.string(),
});
export const summarySchema = surfaceSchema.pick({agentId:true,surfaceId:true,title:true,revision:true,presentation:true,deleted:true,updatedAt:true});
export const surfaceKey = z.object({agentId:agentIdSchema,surfaceId:surfaceIdSchema});
// Only the bound editor knows the order and types of the optional columns.
const itemRow=z.tuple([recordId,recordText],z.union([z.boolean(),z.string()]))
  .refine(row=>row.length<=5,"Too many record fields");
export const stateEditSchema=z.object({
  state:z.string().regex(/^\$?[A-Za-z_][A-Za-z0-9_]*$/),
  op:z.enum(["set","add","remove"]).optional(),
  itemId:z.string().min(1).max(128).optional(),
  field:z.enum(["text","done","date","status"]).optional(),
  value:wireData.pipe(jsonValue).optional(),
  item:wireData.pipe(z.union([z.record(z.string(),jsonValue),itemRow])).optional(),
});
export type StateEdit=z.infer<typeof stateEditSchema>;
export const renderInput = z.object({
  operation: z.enum(["create","update","delete"]),surfaceId:surfaceIdSchema,
  operationId:z.string().min(1).max(128), expectedRevision:z.number().int().positive().optional(),
  title:z.string().min(1).max(160).optional(), presentation:z.enum(["inline","pane"]).optional(),source:z.string().max(61440).optional(),stateEdits:z.array(stateEditSchema).min(1).max(32).optional(),
});
const editEnvelope = surfaceKey.extend({
  operationId:z.string().min(1).max(128),expectedRevision:z.number().int().positive(),
}).strict();
const valueEditInput = editEnvelope.extend({
  componentId:z.string(),prop:z.string(),value:jsonValue,itemId:z.string().optional(),field:z.string().optional(),
  resolve:z.enum(["user","server"]).optional(),
});
const patchEditInput = editEnvelope.extend({patch:wireData.pipe(z.record(z.string(),jsonValue))});
export const editInput = z.union([valueEditInput,editEnvelope.extend(sceneEventEdit.shape),patchEditInput]);
export type ValueEditInput=z.infer<typeof valueEditInput>;
export type Submission = z.infer<typeof selection>;
export const submitInput = surfaceKey.extend({
  operationId:z.string().min(1).max(128),expectedRevision:z.number().int().positive(),
  componentId:z.string(),destination:z.enum(["send","composer"]).optional(), ...selection.shape,
}).strict();
export const readSnapshotSchema=z.object({surfaceId:surfaceIdSchema,title:z.string(),presentation:z.enum(["inline","pane"]),revision:z.number().int().positive(),source:z.string()});
export const resultSchema = z.object({ok:z.boolean(),surface:surfaceSchema.optional(),error:z.string().optional(),snapshot:readSnapshotSchema.optional(),message:z.string().optional()});
export const galleryRpc=defineRpc({name:"gallery.preview",input:z.object({id:z.string().max(64)}),output:surfaceSchema});
export const getRpc=defineRpc({name:"surface.get",input:surfaceKey,output:resultSchema});
export const editRpc=defineRpc({name:"surface.edit",input:editInput,output:resultSchema});
export const historyInput=surfaceKey.extend({
  operationId:z.string().min(1).max(128),expectedRevision:z.number().int().positive(),direction:z.enum(["undo","redo"]),
}).strict();
export type HistoryInput=z.infer<typeof historyInput>;
export const historyRpc=defineRpc({name:"surface.history",input:historyInput,output:resultSchema});
export const submitRpc=defineRpc({name:"surface.submit",input:submitInput,output:resultSchema});
export const watchRpc=defineSubscription({name:"surface.watch",input:z.object({agentId:agentIdSchema,surfaceId:surfaceIdSchema.optional(),eventsOnly:z.boolean().optional()}),event:z.object({type:z.enum(["snapshot","changed","open"]),surface:surfaceSchema,requestId:z.string().optional()})});
export const timelineSchema=z.object({surfaceId:surfaceIdSchema,title:z.string(),revision:z.number().int(),presentation:z.enum(["inline","pane"]),retired:z.boolean().optional()});
export type SurfaceView=z.infer<typeof surfaceSchema>;
export type SurfaceSummary=z.infer<typeof summarySchema>;
export type RenderInput=z.infer<typeof renderInput>;
export type EditInput=z.infer<typeof editInput>;
export type SubmitInput=z.infer<typeof submitInput>;
export type Result=z.infer<typeof resultSchema>;
export type SurfaceEvent=z.infer<typeof watchRpc.event>;

