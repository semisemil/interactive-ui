import {autoClose,mergeStatements,split,tokenize} from "./vendor/lang-core/index.mjs";
import {parser} from "./catalog.ts";
import type {Program} from "./program.ts";

export function readCompact(program:Program,names?:readonly string[]) {
  const statements=split(tokenize(program.source));
  const ids=new Set(statements.map(statement=>statement.id));
  const requested=new Set((names??statements.map(statement=>statement.id)).map(name=>!ids.has(name)&&!name.startsWith("$")&&ids.has("$"+name)?"$"+name:name));
  const found=new Set(statements.filter(statement=>requested.has(statement.id)).map(statement=>statement.id));
  const missing=[...requested].filter(name=>!found.has(name));
  if(missing.length)throw Error("Unknown declarations: "+missing.join(", "));

  const source=statements.filter(statement=>requested.has(statement.id)).flatMap(statement=>{
    if(statement.id.startsWith("$")&&Object.hasOwn(program.dataModel,statement.id)){
      return [statement.id+" = "+JSON.stringify(program.dataModel[statement.id])];
    }
    return [program.source.slice(statement.start,statement.end).trim()];
  }).join("\n");
  return {source};
}
function statementIds(source:string): string[] {
  return split(tokenize(source)).map(statement=>statement.id);
}

export function parseSource(source:string){
  const parsed=parser.parse(source);
  const {incomplete,unresolved,orphaned,errors}=parsed.meta;
  const problems=errors.map(error=>error.message);
  if(incomplete) problems.push("Incomplete OpenUI source");
  if(unresolved.length) problems.push("Unresolved references: "+unresolved.join(", "));
  if(orphaned.length) problems.push("Unreachable statements: "+orphaned.join(", "));
  if(parsed.queryStatements.length || parsed.mutationStatements.length) problems.push("Tool calls are not supported");
  if(problems.length) throw new Error(problems.join("; "));
  return parsed;
}

export function compactStatements(patch:string){
  if(!patch || autoClose(patch).wasIncomplete) throw new Error("Empty or incomplete OpenUI source");
  const statements=split(tokenize(patch));
  let end=0;
  for(const statement of statements){
    if(statement.start===undefined||statement.end===undefined) throw new Error("Missing statement source offsets");
    if(patch.slice(end,statement.start).trim()) throw new Error("Unparsed text outside OpenUI statements");
    end=statement.end;
  }
  if(patch.slice(end).trim() || !statements.length) throw new Error("No valid OpenUI statements in source");
  return statements;
}

export function mergeCompact(previous:Program|undefined,patch:string):Program{
  const statements=compactStatements(patch);
  const source=mergeStatements(previous?.source??"",patch);
  if(!source) throw new Error("Empty OpenUI program");
  const nextIds=new Set(statementIds(source));
  const oldIds=new Set(statementIds(previous?.source??""));
  const dataModel=structuredClone(previous?.dataModel??{});
  for(const {id} of statements){
    if(!nextIds.has(id) && !oldIds.has(id)) throw new Error("Unreachable new statement: "+id);
    if(id.startsWith("$")) delete dataModel[id];
  }
  return {source,dataModel};
}
