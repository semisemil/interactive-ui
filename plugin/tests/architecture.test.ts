import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import ts from "typescript";
import * as engine from "../shared/engine.ts";
import * as answer from "../shared/answer.ts";

// This is an integration contract, not a second compiler implemented in a test.
type Node = {tag:string;props:Record<string,any>;children:(Node|string)[]};
type Compiled = {plan:unknown;initial:Record<string,any>;render:(state:Record<string,any>,serial:number)=>Node};
const compile = (saved:unknown):Compiled => {
  const fn=(engine as unknown as {compileProgram?:(saved:unknown)=>Compiled}).compileProgram;
  assert.equal(typeof fn,"function","The production entry must expose its common compiled answer representation");
  return fn!(saved);
};
function nodes(root:Node):Node[] {return [root,...root.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];}
function nativeSource(){return JSON.stringify([{version:"1.0",createSurface:{surfaceId:"old",components:[
  {id:"root",component:"Column",children:["units","value"]},
  {id:"units",component:"Slider",label:"Units",value:{"@path":"/n"},min:0,max:10,step:1},
  {id:"value",component:"Text",text:["+",{"@input":"/n"},0]},
],dataModel:{n:2}}}]);}

test("all input formats become executable shared answer nodes, not old component payloads",()=>{
  const sources=[
    ['const state={n:2}; <box><slider label="Units" min={0} max={10} value={state.n} onChange={n=>({n})}/><text>{state.n}</text></box>',"openui"],
    ['Column([Slider("Units",$n=2,0,10),Text($n)])',"openui"],
    [nativeSource(),"a2ui"],
  ] as const;
  const renderers:string[]=[];
  for(const [source,backend] of sources){
    const saved=engine.persist(engine.createProgram(source,backend));
    let entered=false;
    const boundary=new Proxy(saved,{get(target,key,receiver){
      if(entered&&(key==="source"||key==="runtime"))throw Error("Runtime returned to an input adapter");
      return Reflect.get(target,key,receiver);
    }});
    const compiled=compile(boundary);
    entered=true;
    renderers.push(Function.prototype.toString.call(compiled.render));
    const first=nodes(compiled.render(compiled.initial,1));
    const slider=first.find(node=>node.tag==="slider");
    assert.ok(slider,"Old and new inputs must expose the same slider node, not a legacy component wrapper");
    assert.equal(slider.props.value,2);
    assert.equal(typeof slider.props.onChange,"function");
    const patch=slider.props.onChange(7);
    assert.ok(patch&&typeof patch==="object"&&!Array.isArray(patch));
    const next={...compiled.initial,...patch};
    const second=nodes(compiled.render(next,2));
    assert.equal(second.find(node=>node.tag==="slider")?.props.value,7);
    assert.ok(second.some(node=>node.tag==="text"&&node.children.includes("7")),"Derived text must read the event's state through the same evaluator");
    assert.equal(first.find(node=>node.tag==="slider")?.props.value,2,"An event cannot mutate a previous render snapshot");
    for(const node of second){
      assert.equal(typeof node.tag,"string");
      assert.ok(Array.isArray(node.children));
      assert.equal("type" in node,false,"The normalized tree must not carry an old Component renderer discriminator");
      assert.equal("runtime" in node.props,false);
      assert.equal("source" in node.props,false);
      assert.equal("components" in node.props,false,"Do not hide a parallel control renderer behind a normalized leaf");
    }
  }
  assert.equal(new Set(renderers).size,1,"A shared facade must not return format-specific render functions");
});

test("the public projection and local answer event agree after old-state restoration",()=>{
  for(const [source,backend] of [['Column([Slider("Units",$n=2,0,10),Text($n)])',"openui"],[nativeSource(),"a2ui"]] as const){
    const initial=engine.createProgram(source,backend);
    const control=engine.project(initial).components.find(node=>node.type==="Slider")!;
    assert.ok(control);
    const edited=engine.persist(engine.changeValue(initial,control.id,"value",8));
    const compiled=compile(edited);
    assert.equal(nodes(compiled.render(compiled.initial,0)).find(node=>node.tag==="slider")?.props.value,8);
    const projected=engine.project(edited).components.find(node=>node.id===control.id);
    assert.equal(projected?.props.value,8);
    assert.equal(projected?.type,"Slider","Compatibility wire identity survives the shared runtime");
  }
});

test("a JSON-roundtripped shared plan runs and edits without an origin source or an input adapter",()=>{
  const hydrate=(answer as unknown as {hydrateAnswer?:(plan:unknown)=>Compiled}).hydrateAnswer;
  assert.equal(typeof hydrate,"function","The runtime must accept the common serialized execution plan directly");
  for(const [source,backend] of [
    ['const state={n:2}; <box><slider label="Units" min={0} max={10} value={state.n} onChange={n=>({n})}/><text>{state.n}</text></box>',"openui"],
    ['Column([Slider("Units",$n=2,0,10),Text($n)])',"openui"],
    [nativeSource(),"a2ui"],
  ] as const){
    const saved=engine.persist(engine.createProgram(source,backend));
    let entered=false;
    const boundary=new Proxy(saved,{get(target,key,receiver){
      if(entered&&(key==="source"||key==="runtime"))throw Error("Hydrated runtime returned to origin syntax");
      return Reflect.get(target,key,receiver);
    }});
    const compiled=compile(boundary);
    entered=true;
    assert.ok(compiled.plan&&typeof compiled.plan==="object","Plan is data, not an evaluator closure");
    const encoded=JSON.stringify(compiled.plan);
    assert.ok(encoded.length>2);
    assert.doesNotMatch(encoded,/Column\(|Slider\(|createSurface|@path|@input/,"Do not package an old source or binding language inside the shared plan");
    const restored=hydrate!(JSON.parse(encoded));
    const tree=nodes(restored.render(restored.initial,0));
    const slider=tree.find(node=>node.tag==="slider");
    assert.ok(slider);
    assert.equal(slider.props.value,2);
    const patch=slider.props.onChange(9);
    const next=nodes(restored.render({...restored.initial,...patch},1));
    assert.equal(next.find(node=>node.tag==="slider")?.props.value,9);
    assert.ok(next.some(node=>node.tag==="text"&&node.children.includes("9")));
    assert.equal(nodes(restored.render(restored.initial,2)).find(node=>node.tag==="slider")?.props.value,2,"Hydration and action dispatch do not mutate the saved initial state");
  }
});

test("reachable client rendering uses one implementation for an adjustable numeric control",async()=>{
  const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
  const entry=resolve(root,"index.client.tsx");
  const seen=new Set<string>(),owners=new Set<string>();
  const program=ts.createProgram([entry],{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.ReactJSX,skipLibCheck:true,allowImportingTsExtensions:true});
  const checker=program.getTypeChecker();
  function authoredField(fn:ts.FunctionDeclaration|ts.FunctionExpression|ts.ArrowFunction|ts.MethodDeclaration){
    return fn.parameters.some(parameter=>checker.getTypeAtLocation(parameter).getProperties().some(property=>{
      const value=checker.getTypeOfSymbolAtLocation(property,parameter);
      const fields=new Set(checker.getNonNullableType(value).getProperties().map(item=>item.name));
      return ["label","min","max","step"].every(name=>fields.has(name))||["tag","props","children"].every(name=>fields.has(name));
    }));
  }
  async function visit(file:string):Promise<void>{
    if(seen.has(file))return; seen.add(file);
    const source=await readFile(file,"utf8");
    const ast=program.getSourceFile(file)??ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,file.endsWith("tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
    const imports:string[]=[];
    function scan(node:ts.Node){
      if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&node.moduleSpecifier.text.startsWith("."))imports.push(node.moduleSpecifier.text);
      if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)||ts.isTemplateHead(node))assert.ok(!node.text.startsWith("local:"),`Origin-only renderer discriminator remains in ${file}`);
      if(ts.isPropertyAccessExpression(node)&&node.name.text==="local"){
        const receiver=new Set(checker.getTypeAtLocation(node.expression).getProperties().map(property=>property.name));
        assert.ok(!(receiver.has("declarations")&&receiver.has("inlineView")),`Surface context must not choose rendering or styling by input origin: ${file}`);
      }
      if((ts.isFunctionDeclaration(node)||ts.isFunctionExpression(node)||ts.isArrowFunction(node)||ts.isMethodDeclaration(node))&&node.body){
        let adjustable=false;
        function inspect(part:ts.Node){
          if(ts.isJsxOpeningElement(part)||ts.isJsxSelfClosingElement(part)){
            const attributes=part.attributes.properties.filter(ts.isJsxAttribute);
            const role=attributes.find(attribute=>["role","accessibilityRole"].includes(attribute.name.getText(ast)));
            if(role?.initializer&&ts.isStringLiteral(role.initializer)&&["slider","adjustable"].includes(role.initializer.text)){
              const range=attributes.find(attribute=>attribute.name.getText(ast)==="accessibilityValue");
              const value=range?.initializer;
              const expr=value&&ts.isJsxExpression(value)?value.expression:undefined;
              // An authored slider accepts both endpoints from the answer.
              // Frame indices and fixed rating scales start at a literal 0 or 1.
              if(expr&&ts.isObjectLiteralExpression(expr)&&["min","max","now"].every(key=>expr.properties.some(property=>{
                if(property.name?.getText(ast)!==key)return false;
                return key==="now"||!ts.isPropertyAssignment(property)||!ts.isNumericLiteral(property.initializer);
              })))adjustable=true;
            }
          }
          if(part!==node&&ts.isFunctionLike(part))return;
          ts.forEachChild(part,inspect);
        }
        inspect(node.body);
        if(adjustable&&authoredField(node))owners.add(file+":"+node.pos);
      }
      ts.forEachChild(node,scan);
    }
    scan(ast);
    for(const spec of imports){
      const path=resolve(dirname(file),spec);
      const candidates=/\.(tsx?|mjs)$/.test(path)?[path]:[path+".tsx",path+".ts"];
      for(const candidate of candidates){try{await readFile(candidate);await visit(candidate);break;}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}}
    }
  }
  await visit(entry);
  assert.ok(seen.size>1,"Inspect the actual shipped client dependency graph");
  assert.equal(owners.size,1,`The shipped graph must have one numeric slider implementation, not old/new styling and input paths: ${[...owners].join(", ")}`);
});

test("entry adapters do not retain separate runtime lifecycle implementations",async()=>{
  const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
  const seen=new Set<string>(),runtimes:string[]=[];
  async function visit(file:string):Promise<void>{
    if(seen.has(file))return;seen.add(file);
    const source=await readFile(file,"utf8");
    const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
    const imports:string[]=[];
    function scan(node:ts.Node){
      if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&node.moduleSpecifier.text.startsWith("."))imports.push(node.moduleSpecifier.text);
      if(ts.isObjectLiteralExpression(node)){
        const methods=new Set(node.properties.flatMap(property=>property.name?[property.name.getText(ast).replace(/^['"]|['"]$/g,"")]:[]));
        // These are the established runtime lifecycle operations, not parser
        // names. Translators may keep apply/read/persist but cannot own a
        // second evaluate/update/attach loop, even behind a common facade.
        if(["evaluate","apply","update","attach"].every(name=>methods.has(name)))runtimes.push(file+":"+node.pos);
      }
      ts.forEachChild(node,scan);
    }
    scan(ast);
    for(const spec of imports){
      if(!spec.endsWith(".ts"))continue;
      await visit(resolve(dirname(file),spec));
    }
  }
  await visit(resolve(root,"shared/engine.ts"));
  assert.ok(runtimes.length<=1,`Multiple runtime lifecycle owners remain reachable after entry: ${runtimes.join(", ")}`);
});
