import assert from "node:assert/strict";
import test from "node:test";
import {buildHint} from "../server/session.ts";
import {renderDiagram} from "../server/diagram-renderer.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {disabledCall} from "../shared/component-usage.ts";
import {applyProgram,changeValue,persist,project} from "../shared/engine.ts";
import {gallery} from "../shared/gallery.ts";
import {linkedDisplay} from "../shared/links.ts";
import type {Json} from "../shared/surface.ts";

const paths=`$a=true
$b=true
a=Checkbox("A",$a)
b=Checkbox("B",$b)
map=Diagram("Water",[["s","Source"],["a","A"],["b","B"],["c","C"]],[["a","c"],["s","a",$a],{from:"s",to:"b",open:$b},["b","c"],["c","s"]],{source:"s"})
Column([map,a,b])`;
const paint=`$r=false
$g=false
$b=false
r=Checkbox("Red",$r)
g=Checkbox("Green",$g)
b=Checkbox("Blue",$b)
shade=Swatch("Mix",[["*",255,$r],["*",255,$g],["*",255,$b]])
Column([shade,r,g,b])`;

for(const protocol of ["openui","a2ui"] as const){
  const compile=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"rd":undefined);
  function result(source:string,id:string,drafts?:Map<string,Json>,frame?:Record<string,Json>){
    const {components}=project(compile(source));
    const byId=new Map(components.map(c=>[c.id,c]));
    return linkedDisplay(byId.get(id)!,byId,drafts,frame)?.props;
  }
  test(protocol+" one open branch reaches the sink even with reverse declaration order, cycles and a dead branch",()=>{
    const program=compile(paths);
    const route=(a:boolean,b:boolean)=>{
      const edited=changeValue(changeValue(program,"a","value",a),"b","value",b);
      const {components}=project(persist(edited));
      const byId=new Map(components.map(c=>[c.id,c]));
      const diagram=byId.get("map")!;
      assert.ok(!("network" in diagram.props));
      const bound=linkedDisplay(diagram,byId)!;
      assert.equal(bound.props.edges,diagram.props.edges);
      return bound.props.network;
    };
    assert.deepEqual(route(false,true),{source:0,reached:[true,false,true,true],links:["idle","closed","live","live","live"]});
    assert.deepEqual(route(false,false),{source:0,reached:[true,false,false,false],links:["idle","closed","closed","idle","idle"]});
    assert.deepEqual(route(true,false),{source:0,reached:[true,true,false,true],links:["live","live","closed","idle","live"]});
    assert.deepEqual(route(true,true),{source:0,reached:[true,true,true,true],links:["live","live","live","live","live"]});
  });

  test(protocol+" parallel edges use their own switch; ordinary diagrams still reject duplicates or missing endpoints",()=>{
    const parallel=`Diagram("Routes",[["a","A"],["b","B"]],[["a","b",false],["b","a"],["a","b",true]],{source:"a"})`;
    assert.deepEqual(result(parallel,"root")?.network,{source:0,reached:[true,true],links:["closed","live","live"]});
    for(const invalid of [paths.replace('source:"s"','source:"other"'),paths.replace(',{source:"s"}',''),
      paths.replace('$a=true','$a=2').replace('Checkbox("A",$a)','Slider("A",$a,0,5)'),
      parallel.replace(',{source:"a"}','').replace(',false','').replace(',true',''),parallel.replace('["b","a"]','["b","z"]')])
      assert.throws(()=>compile(invalid),invalid);
  });

  test(protocol+" real RGB results use inputs or the current frame; invalid channels never wrap or reuse the previous color",()=>{
    for(let mask=0;mask<8;mask++){
      const flags=new Map(["r","g","b"].map((key,i)=>[key,Boolean(mask&(4>>i))]));
      assert.deepEqual(result(paint,"shade",flags)?.rgb,[mask&4?255:0,mask&2?255:0,mask&1?255:0]);
    }
    const ramp='Play("Ramp",{v:1},[{v:2}],[Swatch("Tone",["@v",98.5,255])])';
    const id=project(compile(ramp)).components.find(c=>c.type==="Swatch")!.id;
    assert.deepEqual(result(ramp,id,undefined,{v:2,step:1})?.rgb,[2,99,255]);
    for(const channel of ["-1","256",'["/",1,0]'])assert.equal(result('Swatch("Bad",['+channel+',3,4])',"root"),undefined);
    assert.throws(()=>compile('Swatch("Short",[1,2])'));
  });

  test(protocol+" all new published examples are complete and use the same editable controls as chat",()=>{
    for(const id of ["packing","intervals","network","window","swatch"]){
      const example=gallery.find(item=>item.id===id)!;
      const presentation=project(compile(example.source));
      assert.ok(presentation.components.some(c=>c.editable?.length));
      assert.ok(!presentation.components.some(c=>c.type==="RenderError"));
    }
  });
}

test("SVG edge IDs map back to original switches even with a parallel edge and an incoming cycle",()=>{
  const colors={surface0:"#111111",surface1:"#222222",surface2:"#333333",foreground:"#eeeeee",
    foregroundMuted:"#cccccc",accent:"#338855",border:"#323232"};
  for(const width of [290,820]){
    const nodes=["a","b","c"].map(id=>({id,text:id}));
    const edges=[["a","b"],["b","a"],["a","b"],["c","a"]].map(([from,to])=>({from,to}));
    const {svg}=renderDiagram({nodes,edges,width,colors});
    assert.deepEqual([...svg.matchAll(/class="pele-edge" data-id="(.*?)"/g)].map(match=>match[1]).sort(),["e0","e1","e2","e3"]);
  }
});

test("hints and catalog groups describe opt-in actions, not unsupported gestures or disabled tools",()=>{
  for(const hint of [buildHint(true),buildHint(false),catalogHelp(),catalogHelp("full")]){
    for(const text of ['"order filter axis",sizes,limit,unit,notes',"[step,unit]","[h,w,marks]","Swatch(","source:","$gate"])assert.ok(hint.includes(text),text);
  }
  assert.match(catalogHelp("planning"),/insert\/swap\/apply \(no drag\)/);
  assert.match(catalogHelp("controls"),/Drag a rectangle or use arrows/);
  assert.match(catalogHelp("charts"),/Drag interval or ends/);
  assert.match(catalogHelp("planning"),/positive sizes\+limit/);
  assert.doesNotMatch(buildHint(true,true,["Kanban"]),/no drag/);
  for(const [group,term] of [["planning","order filter axis"],["controls","[h,w,marks]"],["charts","$spans"],["diagram","source:"],["links","Swatch("]])
    assert.ok(catalogHelp(group).includes(term),group);
  const disabled=["Grid","Track","Swatch","Kanban","Checkbox"];
  for(const hint of [buildHint(true,true,disabled),buildHint(false,true,disabled),catalogHelp(undefined,undefined,disabled),catalogHelp("full",undefined,disabled)])
    assert.doesNotMatch(hint,/\b(Swatch|Checkbox|Grid|Track|Kanban)\b|source:"id"|axis:true|order filter axis|\[h,w,marks\]|\$spans|\$checkbox/);
  assert.equal(disabledCall(paint,["Swatch"]),"Swatch");
});
