import {z} from "zod";
import {jsonValue,surfaceIdSchema,type Json,type SurfaceView} from "./surface.ts";

export type State=Record<string,Json>;
export type Backend="openui"|"a2ui";

// Old books contain a serialized runtime. New books pin only the compiler
// revision and surface identity; native JSON remains its own source of truth.
export const programFields={
  source:z.string(),dataModel:z.record(z.string(),jsonValue),
  inputLists:z.array(z.string()).optional(),
  generated:z.record(z.string(),z.object({keys:z.array(z.string()),nodes:z.array(z.string())})).optional(),
  runtime:z.union([z.string(),z.strictObject({kind:z.literal("a2ui"),compiler:z.literal(1),surfaceId:surfaceIdSchema})]).optional(),
};
const programSchema=z.object(programFields);
export type SavedProgram=z.infer<typeof programSchema>;
export type PresetOwnership=NonNullable<SavedProgram["generated"]>;
export type Program=Omit<SavedProgram,"runtime">&{runtime?:string};
export type Binding={field:{value:unknown;setValue:(value:Json)=>void};target:string};
export type UiNode={filterAll?:string;id:string;typeName:string;props:Record<string,unknown>;bindings?:Map<string,Binding>;readTargets?:Record<string,string>};
export type Evaluation={
  components:SurfaceView["components"];dataModel:State;bindings:Map<string,Binding>;
  store:{getSnapshot:()=>unknown;dispose:()=>void};
};
export function bindingKey(id:string,prop:string){return JSON.stringify([id,prop]);}

export interface Runtime {
  apply(previous:Program|undefined,patch:string,surfaceId?:string):Program;
  evaluate(program:Program):Evaluation;
  read(program:Program,names?:readonly string[]):{source:string};
  update(program:Program,state:State,keys:Set<string>):State;
  attach(program:Program,surfaceId:string,copy:boolean):Program;
  persist(program:Program):SavedProgram;
}
