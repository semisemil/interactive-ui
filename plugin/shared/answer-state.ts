import type {Json} from "./surface.ts";

export type AnswerState=Record<string,Json>;
export const blocked:ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor", "caller", "callee", "arguments"]);

export class StateBudget {
  operations = 0;
  allocation = 0;
  constructor(readonly operationLimit=50000) {}
  use(amount = 1) { if ((this.operations += amount) > this.operationLimit) throw new Error("Answer execution limit exceeded"); }
  allocate(amount: number) { if ((this.allocation += amount) > 250000) throw new Error("Answer allocation limit exceeded"); }
}

export function key(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") throw new Error("Invalid property name");
  const result = String(value);
  if (blocked.has(result)) throw new Error("Unsafe property access");
  return result;
}

// A frozen history field only needs validation once. Still charge the full
// execution budget every time, including the merged state after a tick.
const fields=new WeakMap<object,{bytes:number;cost?:{operations:number;allocation:number}}>();
export function json(value: any, budget: StateBudget, depth = 0, seen = new Set<object>()): Json {
  budget.use();
  if (depth > 80) throw new Error("Answer state nesting limit exceeded");
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") { budget.allocate(value.length); return value; }
  if (!value || typeof value !== "object" || seen.has(value)) throw new Error("Answer state must be finite JSON");
  const shared=depth===1 ? fields.get(value) : undefined;
  if(shared){
    const cost=shared.cost;
    if(cost){
      budget.use(cost.operations);
      budget.allocate(cost.allocation);
      return value;
    }
  }
  const {operations,allocation}=budget;
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== null && proto !== Object.prototype) throw new Error("Invalid answer state object");
  if (Array.isArray(value)) { budget.allocate(value.length); budget.use(value.length); }
  seen.add(value);
  const result: any = Array.isArray(value) ? [] : {};
  for (const name of Object.keys(value)) {
    budget.use(); budget.allocate(name.length + 1);
    const descriptor = Object.getOwnPropertyDescriptor(value, name)!;
    if (!Object.hasOwn(descriptor, "value")) throw new Error("State accessors are not allowed");
    result[key(name)] = json(descriptor.value, budget, depth + 1, seen);
  }
  seen.delete(value);
  if(shared){
    shared.cost={operations:budget.operations-operations,allocation:budget.allocation-allocation};
    return value;
  }
  return result;
}

export function stateValue(value: any, budget: StateBudget): AnswerState {
  const result = json(value, budget);
  if (!result || Array.isArray(result) || typeof result !== "object") throw new Error("Answer state must be an object");
  return result as AnswerState;
}

// Only trees copied and frozen here may be shared. Reuse at the same
// top-level depth so the depth and size limits still apply to every frame.
export function snapshot(state:AnswerState) {
  let bytes=0;
  function copy(value:Json,depth:number):Json {
    if(depth>32)throw Error("State depth limit");
    if(typeof value==="number" && Number.isFinite(value)||typeof value==="boolean"||value===null){
      bytes+=8;
      return value;
    }
    if(typeof value==="string"){
      bytes+=value.length+2;
      return value;
    }
    if(typeof value!=="object")throw Error("Invalid state value");
    const known=depth===1 ? fields.get(value)?.bytes : undefined;
    if(known!==undefined){bytes+=known;return value;}
    const start=bytes;
    bytes+=2;
    const result=Array.isArray(value)?new Array<Json>(value.length):{};
    for(const key of Object.keys(value)){
      if(key==="__proto__"||key==="constructor"||key==="prototype")throw Error("Invalid state key");
      bytes+=key.length+4;
      const child=copy((value as AnswerState)[key],depth+1);
      if(bytes>65536)throw Error("State size limit");
      if(Array.isArray(result)){
        const index=Number(key);
        if(Number.isInteger(index)&&index>=0&&index<result.length&&String(index)===key)result[index]=child;
      }else (result as AnswerState)[key]=child;
    }
    Object.freeze(result);
    if(depth===1)fields.set(result,{bytes:bytes-start});
    return result;
  }
  return {state:copy(state,0) as AnswerState,bytes};
}
