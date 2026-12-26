import {z} from "zod";
import {answerPlanSchema,jsonValue,surfaceIdSchema,type Json} from "./surface.ts";

export type State=Record<string,Json>;
export type Backend="openui"|"a2ui";

// The persisted plan is trusted local compiler output, not an RPC input.
// State is stored once, in dataModel. Source is retained for declaration patches.
export const programFields={
  source:z.string(),plan:answerPlanSchema.optional(),dataModel:z.record(z.string(),jsonValue),
  inputLists:z.array(z.string()).optional(),
  generated:z.record(z.string(),z.object({keys:z.array(z.string()),nodes:z.array(z.string())})).optional(),
  runtime:z.union([z.string(),z.strictObject({kind:z.literal("a2ui"),compiler:z.literal(1),surfaceId:surfaceIdSchema})]).optional(),
};
const programSchema=z.object(programFields);
export type SavedProgram=z.infer<typeof programSchema>;
export type PresetOwnership=NonNullable<SavedProgram["generated"]>;
export type Program=Omit<SavedProgram,"runtime">&{runtime?:string};
export type Binding={target:string};
export type UiNode={filterAll?:string;id:string;typeName:string;props:Record<string,unknown>;bindings?:Map<string,Binding>;readTargets?:Record<string,string>};
