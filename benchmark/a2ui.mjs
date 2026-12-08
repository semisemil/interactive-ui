import {A2uiGenerator, Catalog, CatalogConfig, DirectJsonFormatFactory, ExpressFormatFactory} from "@a2ui/agent";
import {NodeResolver, ResolvedBinding, isComponentNode, isWritable} from "@a2ui/web_core/resolution";
import {getValue} from "@a2ui/web_core/reactivity";
import {z} from "zod";

export const catalogId = "https://example.invalid/benchmark/v1";
const surfaceId = "main";
const common = name => ({$ref: `common_types.json#/$defs/${name}`});
const scalar = type => ({type});
const record = properties => ({type:"object", properties, required:Object.keys(properties), additionalProperties:false});
const list = items => ({type:"array", items});
const boundList = (items, description) => ({
  description, anyOf:[list(items), common("DataBinding")],
});
const string = scalar("string");
const number = scalar("number");
const boolean = scalar("boolean");
const comparisonRow = record({name:string,value:number});
const todoRow = record({id:string,text:string,done:boolean});
const planRow = record({id:string,text:string,date:string,status:string});
const component = (name, description, properties) => ({
  type:"object", description,
  properties:{component:{const:name}, ...properties},
  required:["component", ...Object.keys(properties)],
});

const catalog = Catalog.fromJson({
  protocolVersion:"1.0",
  catalogId,
  components:{
    Column:component("Column","Vertical layout.", {children:common("ChildList")}),
    Chart:component("Chart","Numeric chart.", {title:common("DynamicString"), labels:boundList(string,"String[] labels"), values:boundList(number,"Number[] values")}),
    Comparison:component("Comparison","Comparison table.", {title:common("DynamicString"), rows:boundList(comparisonRow,"Rows [{name:string,value:number}]")}),
    ChoiceForm:component("ChoiceForm","Single selection form.", {title:common("DynamicString"), options:boundList(string,"String[] options"), selected:common("DynamicString")}),
    Todo:component("Todo","Editable task list.", {title:common("DynamicString"), items:boundList(todoRow,"Items [{id:string,text:string,done:boolean}]")}),
    Plan:component("Plan","Editable schedule.", {title:common("DynamicString"), items:boundList(planRow,"Items [{id:string,text:string,date:string,status:string}]")}),
    Calculator:component("Calculator","Quantity and unit price; total is computed by the view.", {title:common("DynamicString"), quantity:common("DynamicNumber"), unitPrice:common("DynamicNumber")}),
  },
});

const schemas = {
  Chart:z.object({title:z.string(),labels:z.array(z.string()),values:z.array(z.number())}),
  Comparison:z.object({title:z.string(),rows:z.array(z.object({name:z.string(),value:z.number()}))}),
  ChoiceForm:z.object({title:z.string(),options:z.array(z.string()),selected:z.string()}),
  Todo:z.object({title:z.string(),items:z.array(z.object({id:z.string(),text:z.string(),done:z.boolean()}))}),
  Plan:z.object({title:z.string(),items:z.array(z.object({id:z.string(),text:z.string(),date:z.string(),status:z.string()}))}),
  Calculator:z.object({title:z.string(),quantity:z.number(),unitPrice:z.number()}),
};
const clone = value => structuredClone(value);
const editable = {Todo:"items",Plan:"items",Calculator:"quantity",ChoiceForm:"selected"};
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function unwrap(value) {
  if (value instanceof ResolvedBinding) return unwrap(value.value);
  if (Array.isArray(value)) return value.map(unwrap);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key,unwrap(entry)]));
  }
  return value;
}

function inspect(state, change) {
  const surface = state.getSurface(surfaceId);
  if (!surface) throw new Error(`Missing surface '${surfaceId}'.`);
  const resolver = new NodeResolver(surface);
  try {
    const root = getValue(resolver.rootNode);
    if (!root) throw new Error("Missing root node.");
    const components = [];
    function visit(node) {
      if (!isComponentNode(node) || node.state !== "resolved") throw new Error("Unresolved component.");
      const rawProps = getValue(node.props);
      if (node.type === "Column") {
        for (const child of rawProps.children) visit(child);
        return;
      }
      const schema = schemas[node.type];
      if (!schema) throw new Error(`Unsupported component: ${node.type}`);
      const props = schema.parse(unwrap(rawProps));
      if (editable[node.type]) {
        const binding = rawProps[editable[node.type]];
        if (!(binding instanceof ResolvedBinding) || !isWritable(binding)) throw new Error(`${node.componentId}.${editable[node.type]} is not data-bound`);
      }
      if (change && node.componentId === change.id && editable[node.type] === change.prop) {
        const binding = rawProps[change.prop];
        if (!(binding instanceof ResolvedBinding) || !isWritable(binding)) throw new Error(`${node.componentId}.${change.prop} is not data-bound`);
        change.path = binding.path;
        schema.parse({...props,[change.prop]:change.value});
      }
      if (node.type === "Calculator") props.total = props.quantity * props.unitPrice;
      components.push({id:node.componentId,type:node.type,props});
    }
    visit(root);
    if (components.length === 0) throw new Error("Surface has no rendered components.");
    return {components,state:clone(surface.dataModel.get("/"))};
  } finally {
    resolver.dispose();
  }
}

export function createSession({format = "express"} = {}) {
  const factory = format === "direct-json" ? new DirectJsonFormatFactory() : new ExpressFormatFactory({surfaceId});
  const generator = new A2uiGenerator([new CatalogConfig(catalog)], undefined, factory);
  const processor = generator.createProcessor({"1.0":{supportedCatalogIds:[catalogId]}});
  const state = processor.createState();
  let snapshot = null;
  return {
    prompt: processor.promptSnippet + (format === "express" ? '\nFor this single-surface session use surface("main") for initial creation; for subsequent component or data changes use surface("main", update=true) and output only changed assignments. A data-only patch is valid without a root assignment, for example:\n<a2ui>\nsurface("main", update=true)\n$/example = "new"\n</a2ui>\nDo not recreate the surface.' : '\nUse surfaceId "main" for the single surface. After creation use only updateComponents or updateDataModel messages for changed values. Do not recreate the surface.'),
    apply(raw) {
      try {
        const next = state.transaction(() => {
          const parts = processor.parseResponse(raw,{state});
          const messages = parts.flatMap(part => part.type === "a2ui" ? part.a2ui : []);
          if (!messages.length) throw new Error("No A2UI messages in response.");
          if (state.surfaceIds.some(id => id !== surfaceId)) throw new Error(`Only surface '${surfaceId}' is supported.`);
          const next = inspect(state);
          if (snapshot && JSON.stringify(snapshot) === JSON.stringify(next)) throw new Error("No change to rendered surface or data.");
          return next;
        });
        snapshot = next;
        return {ok:true,errors:[],snapshot:clone(snapshot)};
      } catch(error) {
        return {ok:false,errors:[errorMessage(error)],snapshot: snapshot && clone(snapshot)};
      }
    },
    edit(id, prop, value) {
      try {
        const change = {id,prop,value};
        inspect(state,change);
        if (!change.path) throw new Error(`Missing editable binding for ${id}.${prop}`);
        const next = state.transaction(() => {
          state.apply({version:"1.0",updateDataModel:{surfaceId,path:change.path,value}});
          return inspect(state);
        });
        snapshot = next;
        return {ok:true,errors:[],snapshot:clone(snapshot)};
      } catch(error) {
        return {ok:false,errors:[errorMessage(error)],snapshot:snapshot && clone(snapshot)};
      }
    },
    snapshot() { return snapshot && clone(snapshot); },
    context() { return snapshot ? JSON.stringify(snapshot) : ""; },
  };
}
export function createDirectSession() { return createSession({format:"direct-json"}); }




