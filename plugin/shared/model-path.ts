import type {Json} from "./surface.ts";

type Model=Record<string,Json>;

// State keys retain the existing $ prefix so item edits work in either protocol.
export function targetFor(path:string){
  if(!/^\/[A-Za-z_][\w-]*(?:\/[\w-]+)*$/.test(path)||path.split("/").some(k=>["__proto__","constructor","prototype"].includes(k)))
    throw Error("Unsupported A2UI path: "+path);
  return "$"+path.slice(1);
}

export function readTarget(model:Model,target:string):Json {
  let value:Json=model;
  for(const key of target.split("/")){
    if(!value||typeof value!=="object"||!Object.hasOwn(value,key))throw Error("Missing data: "+target);
    value=(value as Model)[key];
  }
  return value;
}

export function writeTarget(model:Model,target:string,value:Json|undefined){
  const keys=target.split("/");
  const last=keys.pop()!;
  let parent=model;
  function assertIndex(key:string){
    if(Array.isArray(parent)&&(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=parent.length))throw Error("Invalid array index: "+target);
  }
  for(const key of keys){
    assertIndex(key);
    if(value===undefined&&!Object.hasOwn(parent,key))return;
    const child=Object.hasOwn(parent,key)?parent[key]:{};
    if(!child||typeof child!=="object")throw Error("Invalid object path: "+target);
    parent[key]=Array.isArray(child)?child.slice():{...child};
    parent=parent[key] as Model;
  }
  assertIndex(last);
  if(value!==undefined)parent[last]=value;
  else if(Array.isArray(parent))parent.splice(Number(last),1);
  else delete parent[last];
}
