import type {Json} from "./surface.ts";

type Model=Record<string,Json>;

// State keys retain the existing $ prefix so item edits work in either protocol.
export function targetFor(path:string){
  if(!/^\/[A-Za-z_][\w-]*(?:\/[\w-]+)*$/.test(path)||path.split("/").some(k=>["__proto__","constructor","prototype"].includes(k)))
    throw Error("Unsupported A2UI path: "+path);
  return "$"+path.slice(1);
}

export function findTarget(model:Model,target:string):Json|undefined {
  let value:Json=model;
  for(const key of target.split("/")){
    if(!value||typeof value!=="object"||!Object.hasOwn(value,key))return;
    value=(value as Model)[key];
  }
  return value;
}

export function readTarget(model:Model,target:string):Json {
  const value=findTarget(model,target);
  if(value===undefined)throw Error("Missing data: "+target);
  return value;
}

// Either an edit to a list item or a replacement of its parent changes the list.
export function pathsOverlap(left:string,right:string){
  return left===right||left.startsWith(right+"/")||right.startsWith(left+"/");
}

// Explicit replacements retire only the affected paths. When an array item
// disappears, the remaining paths must follow the items, not their old indices.
export function rebaseInputLists(paths:string[]|undefined,target:string,spliced=false) {
  const kept=paths?.filter(path=>path!==target&&!path.startsWith(target+"/"));
  if(!spliced||!kept?.length)return kept;
  const prefix=target.slice(0,target.lastIndexOf("/")+1);
  const removed=Number(target.slice(prefix.length));
  return kept.map(path=>{
    if(!path.startsWith(prefix))return path;
    const [index,...tail]=path.slice(prefix.length).split("/");
    return Number(index)>removed?prefix+[Number(index)-1,...tail].join("/"):path;
  });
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
  else if(Array.isArray(parent)){
    parent.splice(Number(last),1);
    return true;
  }
  else delete parent[last];
}
