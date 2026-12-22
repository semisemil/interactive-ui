import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import {act,createElement as h} from "react";
import {projectInline} from "../server/inline.ts";
import {frameFields} from "../shared/coordinates.ts";
import {applyProgram,project} from "../shared/engine.ts";
import {collectDisplayInputs,linkedDisplay} from "../shared/links.ts";
import {textLimit} from "../shared/markdown.ts";
import {playFrames} from "../shared/play.ts";
import type {Json} from "../shared/surface.ts";
import {colors,loadClient,renderer} from "./render-client.ts";

// Verbatim installed comparison blocks from paseo-terra-20261221-evidence.zip,
// runs.json sessions 4, 11, 20, 27 and 36. The authored totals include cloud spend.
const comparisons=[
  'Column([Slider("Additional seats",$n=0,0,200,1),Metric("Estimated annual cost","$"+(21840+$n*288),"Assumes $1,820 per month plus $24 per additional seat per month")])',
  'Column([Plot("Monthly cloud spend by quarter","bar",["Q1","Q2","Q3","Q4"],[1200,1450,1380,1820],"$"),Slider("Additional seats",$n=0,0,100,1),Metric("Estimated annual cost","$"+(21840+288*$n),"Assumes Q4 monthly spend continues and each additional seat costs $24 per month.")])',
  'Column([Plot("Monthly cloud spend by quarter","bar",["Q1","Q2","Q3","Q4"],[1200,1450,1380,1820],"$"),Slider("Additional seats",$n=0,0,100,1),Metric("Estimated annual cost","$"+(21840+$n*288),"Assumes Q4’s $1,820 monthly spend continues, plus $24 per additional seat per month.")])',
  'Column([Slider("Additional seats",$seats=0,0,100,1),Metric("Estimated annual cost","$"+(17550+$seats*24*12),"Includes $288 per additional seat per year")])',
  'Column([Plot("Monthly cloud spend by quarter","bar",["Q1","Q2","Q3","Q4"],[1200,1450,1380,1820],"$"),Slider("Additional seats",$n=0,0,100,1),Metric("Estimated monthly cost","$"+(1820+24*$n),"Q4 baseline plus additional seats"),Metric("Estimated annual cost","$"+(12*(1820+24*$n)),"Assumes the same cost each month")])',
];
const annual=["$21,840","$43,440","$21,840","$23,856"];
const quarterly=["$17,550","$39,150","$17,550","$19,566"];
const monthly=["$1,820","$3,620","$1,820","$1,988"];

const displaySlots=(expr:string)=>['Text('+expr+')','Table("Costs",["Amount"],[['+expr+']])','Metric("Cost",'+expr+')'];
const displays=(expr:string)=>displaySlots(expr).join(",");
const arithmeticError=/Use numbers for arithmetic, or compare labels for equality/;

async function mount(t:TestContext,components:ReturnType<typeof projectInline>["components"]){
  const host={defineTranslations:()=>({}),useSettings:()=>({status:"ready",values:{language:"en",theme:"fieldwork"}}),useTranslation:()=>({locale:"en"})};
  const native={View:"View",Text:"Text",TextInput:"TextInput",ScrollView:"ScrollView",Pressable:"Pressable",
    Platform:{OS:"web"},useWindowDimensions:()=>({width:900,height:600})};
  const {SurfaceContent}=loadClient(host,native,()=>{})("./client/surface-content");
  const surface={agentId:"a",surfaceId:"cost",title:"Cost",revision:1,presentation:"inline",components,conflicts:[]};
  const context={colors,pending:false,anchor:()=>{},dirty:()=>{},change:async()=>true,submit:async()=>true};
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    try {if(tree)await act(async()=>tree.unmount());}
    finally {if(previous===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=previous;}
  });
  await act(async()=>{tree=renderer.create(h(SurfaceContent,{surface,context}));});
  return tree;
}

for(const protocol of ["openui","a2ui"] as const){
  const compile=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"costs":undefined);
  function views(source:string){
    const {components}=project(compile(source));
    const controls=new Map(components.map(c=>[c.id,c]));
    const output=components.filter(c=>["Text","Table","Metric"].includes(c.type));
    function values(drafts?:Map<string,Json>,frame?:Record<string,Json>){
      return output.map(c=>{
        const props=linkedDisplay(c,controls,drafts,frame)?.props;
        if(!props)return;
        return c.type==="Table"?(props.rows as Json[][])[0][0]:c.type==="Metric"?props.value:props.text;
      });
    }
    return {controls,output,values};
  }

  for(const [index,source] of comparisons.entries()){
    test(protocol+": Terra comparison "+(index+1)+" renders and follows the slider before release",async t=>{
      let snapshot=projectInline({source,protocol});
      const {components}=snapshot;
      const componentId=components.find(c=>c.type==="Slider")!.id;
      assert.ok(!components.some(c=>c.type==="RenderError"));
      const charts=components.filter(c=>c.type==="Chart");
      assert.deepEqual(charts.map(c=>c.props.values),[1,2,4].includes(index)?[[1200,1450,1380,1820]]:[]);
      const tree=await mount(t,components);
      const slider=()=>tree.root.findAllByType("View").find((v:any)=>v.props.accessibilityLabel==="Additional seats").props;
      const width=slider().accessibilityValue.max*4;
      slider().onLayout({nativeEvent:{layout:{width,height:40}}});
      const point=(x:number)=>({nativeEvent:{pageX:x*4,pageY:0,locationX:x*4,locationY:0}});
      for(const [tick,seats] of [0,75,0,7].entries()){
        if(tick)await act(async()=>{slider().onResponderMove(point(seats));});
        assert.equal(slider().accessibilityValue.now,seats);
        const text=tree.root.findAllByType("Text").map((n:any)=>String(n.props.children));
        const expected=[(index===3?quarterly:annual)[tick]];
        if(index===4)expected.unshift(monthly[tick]);
        for(const amount of expected)assert.ok(text.includes(amount),text.join(" | "));
        if(!tick){
          if(charts.length)for(const label of ["Q1","Q2","Q3","Q4","1,200","1,450","1,380","1,820"])
            assert.ok(text.includes(label),text.join(" | "));
          await act(async()=>{slider().onResponderGrant(point(0));});
        }else{
          // The committed inline edit must agree with the still-held thumb.
          snapshot=projectInline({source,protocol,dataModel:snapshot.dataModel,edit:{componentId,prop:"value",value:seats}});
          const byId=new Map(snapshot.components.map(c=>[c.id,c]));
          const amounts=snapshot.components.filter(c=>c.type==="Metric").map(c=>linkedDisplay(c,byId)?.props.value);
          assert.deepEqual(amounts,expected);
        }
      }
      await act(async()=>{slider().onResponderTerminate();});
      assert.equal(slider().accessibilityValue.now,0);
    });
  }

  for(const [expr,initial,zero] of [
    ['($n?"$"+$n:"Zero")=="$5"',"1","0"],
    ['($n?"$"+(1/$n):"Zero")=="Zero"',"0","1"],
  ]){
    test(protocol+": clearing and retyping a number keeps the client mounted for "+expr,async t=>{
      const source='Column([NumberInput("N",$n=5),Text('+expr+')])';
      const tree=await mount(t,projectInline({source,protocol}).components);
      const field=tree.root.findByType("TextInput");
      const text=()=>tree.root.findAllByType("Text").flatMap((node:any)=>node.props.children);
      assert.ok(text().includes(initial));
      for(const [draft,result] of [["","Check inputs and division by zero."],["0",zero],["5",initial]]){
        await act(async()=>{field.props.onChangeText(draft);});
        assert.equal(tree.root.findByType("TextInput"),field);
        assert.equal(field.props.value,draft);
        assert.ok(text().includes(result),text().join(" | "));
        assert.doesNotMatch(text().join(" "),/NaN|missing-text/);
      }
    });
  }

  test(protocol+": chained display sums format only finished decimal subtrees and track every read",()=>{
    const {controls,output,values}=views('Column([Slider("Seats",$seats=7,0,100),'+displays('"$"+($seats*24*12)+"/year"')+'])');
    const slider=[...controls.values()].find(c=>c.type==="Slider")!;
    assert.deepEqual(values(),Array(3).fill("$2,016/year"));
    for(const display of output){
      const reads=new Set<string>();
      collectDisplayInputs(display,controls,reads);
      assert.deepEqual([...reads],[slider.id]);
    }
    assert.deepEqual(values(new Map([[slider.id,75]])),Array(3).fill("$21,600/year"));
    assert.deepEqual(views('Column(['+displays('((0.1/3)*3+0.2)+" USD"')+'])').values(),Array(3).fill("0.3 USD"));
    assert.deepEqual(views('Column(['+displays('1+"word"')+'])').values(),Array(3).fill("1word"));
  });

  test(protocol+": explicit Select and TextInput references remain live labels, not numeric editor IDs",()=>{
    const {controls,output,values}=views('m=Select("Mode",["Free","Pro"],$mode="Pro");n=TextInput("Name",$name="Ada");Column([m,n,'+displays('"Plan: "+$mode+" / "+$name')+'])');
    assert.deepEqual(values(),Array(3).fill("Plan: Pro / Ada"));
    for(const display of output){
      const reads=new Set<string>();
      collectDisplayInputs(display,controls,reads);
      assert.deepEqual(reads,new Set(["m","n"]));
    }
    assert.deepEqual(values(new Map([["m","Free"],["n","@step"]])),Array(3).fill("Plan: Free / @step"));
  });

  test(protocol+": conditional amounts allow label and mixed numeric alternatives",()=>{
    for(const other of ['"Free"','0']){
      const {values}=views('n=NumberInput("Seats",$n=7);Column([n,'+displays('$n>0?"$"+($n*288):'+other)+'])');
      assert.deepEqual(values(),Array(3).fill("$2,016"));
      assert.deepEqual(values(new Map([["n",0]])),other==="0"?["0",0,0]:Array(3).fill("Free"));
    }
    const nested=views('n=NumberInput("Seats",$n=7);Column([n,'+displays('"Cost: "+($n>0?$n*288:"Free")')+'])');
    assert.deepEqual(nested.values(),Array(3).fill("Cost: 2,016"));
    assert.deepEqual(nested.values(new Map([["n",0]])),Array(3).fill("Cost: Free"));
  });

  test(protocol+": Play frame displays read @step and string fields without changing transition math",()=>{
    const {controls,values}=views('Play("Labels",{mode:"Free"},[{mode:"Pro"}],[Text("Step "+@step+": "+@mode),Metric("Step","Step "+@step+": "+@mode)])');
    const play=controls.get("root")!.props;
    const frames=playFrames(play.initial as Record<string,Json>,play.next);
    // Table is not a legal Play child in the catalog. Exercise its frame
    // projection separately against the very same step and state fields.
    const table=views('Table("Steps",["Stage"],[["Step "+"@step"+": "+"@mode"]])');
    for(const [index,frame] of frames.entries()){
      const fields=frameFields(frame);
      const label=index?"Step 1: Pro":"Step 0: Free";
      assert.deepEqual(values(undefined,fields),[label,label]);
      assert.deepEqual(table.values(undefined,fields),[label]);
    }
    assert.throws(()=>playFrames({n:0},[{n:["+","Step ","@step"]}]),/finite number/);
  });

  test(protocol+": empty number drafts and nonfinite amounts stay unavailable throughout a chain",()=>{
    for(const expr of ['"$"+(1/0)','"$"+(1/0)+"/yr"','(1e308*10)+" USD"',
      '("$"+(1/0))=="$1"','"$1"!=("$"+(1/0))','("$"+(1/0))==("$"+(1/0))'])
      assert.deepEqual(views('Column(['+displays(expr)+'])').values(),[undefined,undefined,undefined]);
    const {values,controls,output}=views('n=NumberInput("Seats",$seats=7);Column([n,'+displays('"$"+($seats*288)')+'])');
    for(const display of output){
      const reads=new Set<string>();
      collectDisplayInputs(display,controls,reads);
      assert.deepEqual([...reads],["n"]);
    }
    assert.deepEqual(values(new Map([["n",""]])),[undefined,undefined,undefined]);
    assert.deepEqual(values(new Map([["n",0]])),Array(3).fill("$0"));
    assert.deepEqual(values(new Map([["n",7]])),Array(3).fill("$2,016"));
  });

  test(protocol+": bound alias doubling before even an intermediate string exceeds the text limit",()=>{
    const seed='s1="'+ "x".repeat(textLimit/8) +'";s2=s1+s1;s3=s2+s2;s4=s3+s3;';
    for(const body of ['Text(s4)','Table("T",["C"],[[s4]])','Metric("M",s4)']){
      assert.equal((views(seed+body).values()[0] as string).length,textLimit);
      assert.throws(()=>compile(seed+'s5=s4+s4;'+body.replace("s4",'s5=="x"')),/Text exceeds 12000 characters/);
    }
    const {values}=views('n=TextInput("Name",$name="Ada");Column([n,'+displays('"Hi "+$name')+'])');
    assert.deepEqual(values(new Map([["n","x".repeat(textLimit)]])),[undefined,undefined,undefined]);
    assert.deepEqual(values(new Map([["n","Jo"]])),Array(3).fill("Hi Jo"));
  });

  test(protocol+": only + and label equality accept strings",()=>{
    for(const expr of ['("$"+$n)-1','"$"*2','1/"x"','mod("x",2)','round("x")','min(1,"x")','max("x",1)',
      '"x"<1','1<="x"','"x">1','1>="x"','"x"&&1','1||"x"','abs("x")','floor("x")','ceil("x")','!"x"']){
      assert.throws(()=>compile('Column([NumberInput("N",$n=1),Text('+expr+')])'),arithmeticError,expr);
    }
    assert.deepEqual(views('Column(['+displays('("A"+"B")=="AB"')+'])').values(),["1",1,1]);
  });

  test(protocol+": unavailable labels cannot hide invalid operators in inactive branches",()=>{
    const label='("$"+(1/$n))';
    for(const invalid of [
      label+'-1',label+'*2','1/'+label,'mod('+label+',2)','round('+label+')','min(1,'+label+')','max('+label+',1)',
      label+'<1','1<='+label,label+'>1','1>='+label,label+'&&1','1||'+label,
      'abs('+label+')','floor('+label+')','ceil('+label+')','!'+label,label+'==1','1!='+label,
      // A missing comparison is a number, not another label.
      '('+label+'=="$1")=="x"','"x"!=('+label+'!="$1")',
    ]){
      for(const slot of displaySlots('$n?'+invalid+':"Free"')){
        const source='Column([Slider("N",$n=0,0,5),'+slot+'])';
        assert.throws(()=>compile(source),arithmeticError,source);
      }
    }
  });

  test(protocol+": numeric slots reject text controls but Sample accepts direct CSS strings",()=>{
    const source=(slot:string)=>'t=TextInput("Tag",$tag="x");Column([t,'+slot+'])';
    for(const slot of ['Swatch("RGB",[$tag+1,0,0])','Progress("Counter",$tag+1,10)','Progress("Counter",1,$tag+1)',
      'Drawing(100,100,[circle($tag+1,2,1)])','Sample("<button>OK</button>",{padding:$tag+1})'])
      assert.throws(()=>compile(source(slot)),arithmeticError,slot);
    for(const slot of ['Chart("Count",["N"],[$tag+1])','Track("Index",0,10,{at:$tag+1})'])
      assert.throws(()=>compile(source(slot)),/expects Slider\/NumberInput\/Checkbox ID/,slot);
    assert.throws(()=>compile(source('Swatch("RGB",[$tag,0,0])')),/numeric operand/);
    for(const control of ['TextArea("Tag",$tag="x")','DatePicker("Tag",$tag="2026-01-01")','Select("Tag",["x","y"],$tag="x")'])
      assert.throws(()=>compile('Column(['+control+',Swatch("RGB",[$tag+1,0,0])])'),arithmeticError,control);
    const {controls}=views('t=TextInput("Color",$c="red");s=Sample("<button>OK</button>",{color:$c});Column([t,s])');
    assert.deepEqual(linkedDisplay(controls.get("s")!,controls,new Map([["t","blue"]]))?.props.styles,{color:"blue"});
  });

  test(protocol+": numeric, style and literal-title slots never concatenate",()=>{
    for(const source of [
      'Chart("X",["A"],["$"+1])','Plot("X","line",["A","B"],["$"+1,2])',
      'Play("P",{n:1},[{n:2}],[Plot("X","line",@step,[["N","$"+@n]])])',
      'Play("P",{n:1},[{n:2}],[Plot("X","units",@step,[["N",@n]],"",{flows:[["N","N","$"+@n]]})])',
      'Drawing(100,100,[circle("$"+2,3,1)])','Swatch("RGB",["$"+1,0,0])',
      'Track("X","$"+0,10,{at:5})','Track("X",0,10,{at:"$"+5})','Track("X",0,10,{marks:[{label:"X",at:"$"+5}]})',
      'Track(1?"OK":"$"+"no",0,10,{at:5})','Track(("$"+"b")=="b"?"A":"B",0,10,{at:5})',
      'Scene("X",$s={n:[1,0,3]},[Metric("N",@n)],[action("up","Up",{n:"$"+@n})])',
      'Scene("X",$s={n:["$"+1,0,3]},[Metric("N",@n)],[action("up","Up",{n:2})])',
      'Progress("X","$"+2,10)','Progress("X",2,"$"+10)',
      'Sample("<button>OK</button>",{color:"$"+"red"})',
    ]){
      assert.doesNotThrow(()=>compile(source.replace('"$"+',"")),source);
      assert.throws(()=>compile(source),source);
    }
  });
}
