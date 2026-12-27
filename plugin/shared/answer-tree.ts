import type {AnswerNode} from "./answer.ts";


const names = new Map([
  "Snapshot","Column","Row","Card","Tabs","Reveal","Details","Steps","Text","Slider","TextInput","TextArea","Select","MultiSelect",
  "NumberInput","Checkbox","DatePicker","Button","InputForm","GuidedChoice","Grid","Metric","Table","Kanban",
  "Chart","Plot","Diagram","DataView","Swatch","Track","Sample","Scene","Play","Drawing","Image","Math","Bar",
  "RenderError","Unsupported","Todo","Plan","Schedule","QuickQuestions","Form","ChoiceForm","WeightedChoice",
].map(name=>[name.toLowerCase(),name]));
names.set("box","Column");
names.set("input","TextInput");

export function answerTag(type:string) {
  return type==="Column"?"box":type==="TextInput"?"input":type.toLowerCase();
}

export function componentName(tag:string) {
  const name=names.get(tag.toLowerCase());
  if(!name)throw Error("Unsupported component "+tag);
  return name;
}

// Normalization assigns one ID per displayed occurrence. Event lookup indexes
// these same objects, never a second copy of their properties or descendants.
export type RenderNode = Omit<AnswerNode,"id"|"props"|"children"> & {
  id:string;
  props:Record<string,any>;
  children:(RenderNode|string)[];
};

export function childrenOf(node:RenderNode):RenderNode[] {
  if(node.tag==="drawing"||node.tag==="text"||node.tag==="button")return [];
  return node.children.filter((child):child is RenderNode=>typeof child!=="string");
}

export function viewsOf(node:RenderNode){
  return childrenOf(node).filter(child=>child.props.owner!==node.id);
}

const indices = new WeakMap<AnswerNode,Map<string,RenderNode>>();
export function answerNodes(root:AnswerNode) {
  const cached=indices.get(root);
  if(cached)return cached;
  const nodes=new Map<string,RenderNode>();
  function visit(node:RenderNode) {
    if(!node.id || nodes.has(node.id))throw Error("Missing or duplicate component ID: "+node.id);
    nodes.set(node.id,node);
    for(const child of childrenOf(node))visit(child);
  }
  visit(root as RenderNode);
  indices.set(root,nodes);
  return nodes;
}
