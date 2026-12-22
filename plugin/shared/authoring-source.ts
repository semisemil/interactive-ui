import {authoringBody,componentCalls,joinCallLines} from "./root.ts";
import {normalizeSyntax} from "./syntax-normalize.ts";
import {usageComponents} from "./component-usage.ts";

export const catalogKey="interactive-ui.catalog";

// Check the submitted patch only. Replaying or editing another declaration
// in a historical document must not require rewriting its saved source.
export const catalogVersion=3;
const waveA = new Set(["Calculator","CacheCost","CardPreview","Comparison","RichText","InlineExploration","AnnotatedVisual"]);
const waveB = new Set(["Step","Compare","KnowledgeCheck","Timeline","Board","Calendar","Badge","Callout","Progress"]);
const waveC = new Set(["WeightedChoice","ChoiceForm","Form","QuickQuestions","Todo","Plan","Schedule"]);
function retired(calls:Set<string>,version:number) {
  for(const name of calls){
    if(name==="RenderError" || version>=1 && waveA.has(name) || version>=2 && waveB.has(name) || version>=3 && waveC.has(name))return name;
  }
}
export function retiredCall(source:string,version=catalogVersion) {
  return retired(componentCalls(source),version);
}
export function checkAuthoring(source:string) {
  const body=authoringBody(source);
  if(body.startsWith("[")||body.startsWith("```"))throw Error("Expected compact OpenUI source, not native JSON");
  const calls=componentCalls(body);
  const name=retired(calls,catalogVersion);
  if(name)throw Error("Component disabled for new authoring: "+name);
  for(const call of calls)
    if(call!=="Input" && !usageComponents.some(id=>id===call))throw Error("Unknown component: "+call);
  normalizeSyntax(joinCallLines(body));
}
