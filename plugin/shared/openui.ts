import {normalizeSyntax} from "./syntax-normalize.ts";
import {parseSource} from "./compact.ts";
import {flatten} from "./a2ui.ts";
import {readerState,readerId,historical} from "./legacy.ts";
import type {Program,State} from "./program.ts";

// Compact declarations are syntax only. Keep named state and released
// component identities; never initialize an SDK store or evaluate its tree.
export function compactDefinitions(program:Program) {
  const parsed=parseSource(normalizeSyntax(program.source));
  const items=flatten(parsed,{});
  const initial:State={};
  for(const [key,value] of Object.entries(parsed.stateDeclarations))
    initial[key]=Object.hasOwn(program.dataModel,key)?program.dataModel[key]:value as State[string];
  const owners=new Set(items.filter(item=>Object.hasOwn(historical,item.component)).map(item=>readerId(item.id)));
  for(const [key,value] of Object.entries(program.dataModel)){
    const match=readerState.exec(key);
    if(match&&owners.has(match[1]))initial[key]=value;
  }
  return {items,initial};
}
