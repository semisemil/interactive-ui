import assert from "node:assert/strict";
import {dirname,resolve,sep} from "node:path";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import ts from "typescript";

// Node's type stripping does not support TSX. Load the real client graph locally,
// replacing only the native primitives and Paseo hooks, not rendering or layout.
export function testClient(host:object){
  const paseo={defineTranslations:(messages:unknown)=>messages,useTranslation:()=>({locale:"en"}),
    useSettings:()=>({status:"loading"}),...host};
  const require=createRequire(import.meta.url);
  const renderer=require("react-test-renderer");
  const native={
    Platform:{OS:"web"},useWindowDimensions:()=>({width:800,height:800}),
    View:"View",Pressable:"Pressable",Text:"Text",Image:"Image",
    Animated:{View:"View",createAnimatedComponent:(c:unknown)=>c,Value:class{setValue(){} interpolate(){return 1;}}},
  };
  const modules=new Map<string,Record<string,any>>();
  function load(id:string,from=import.meta.dirname):any{
    if(id==="react-native")return native;
    if(id==="@getpaseo/plugin/client")return paseo;
    if(id==="@getpaseo/plugin/client/ui")return {ScrollView:"ScrollView",Markdown:"Markdown",Icon:"Icon",Select:"Select",HtmlFrame:"HtmlFrame"};
    if(!id.startsWith("."))return require(id);
    const base=resolve(from,id);
    const file=[base,base+".ts",base+".tsx"].find(existsSync);
    assert(file,id);
    if(!file.endsWith(".tsx") && !file.includes(sep+"client"+sep))return require(file);
    if(modules.has(file))return modules.get(file);
    const exports={};
    modules.set(file,exports);
    const {outputText}=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
    }});
    new Function("require","exports",outputText)((child:string)=>load(child,dirname(file)),exports);
    return exports;
  }
  const colors={surface0:"#ffffff",surface1:"#fafafa",surface2:"#eeeeee",foreground:"#111111",
    foregroundMuted:"#555555",border:"#aaaaaa",accent:"#0066aa",accentForeground:"#ffffff",
    statusSuccess:"#118811",statusWarning:"#885500",statusDanger:"#aa2222"};
  return {renderer,colors,native,load};
}
