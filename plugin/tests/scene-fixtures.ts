// Authored inputs only. The acceptance tests and web run use no production compiler to build fixtures.
export const formats=["OpenUI","A2UI","native"] as const;
export type Format=typeof formats[number];
export type Values=Record<string,number>;
export type Event={on:"move"|"start"|"end",target:string,proposal:Values}|{on:"pick"|"action",target:string};
export type Example={
  title:string, values:Values, ranges:Record<string,number[]>,
  views:([kind:"Metric",title:string,value:unknown]|[kind:"Text",text:unknown]|
    [kind:"Drawing",width:number,height:number,parts:unknown[]]|[kind:"Track",title:string,min:number,max:number,mark:unknown])[],
  mode:"live"|"apply", rules:Record<string,unknown>[], withForm?:boolean,
};

export function fixture(format:Format,example:Example){
  const {title,values,ranges,views,mode,rules,withForm}=example;
  const protocol=format==="OpenUI"?"openui" as const:"a2ui" as const;
  const componentId=withForm?"dock":"root";
  let source:string;
  if(format==="native"){
    const children=views.map(([component,...args],i)=>{
      const fields={Track:["title","min","max","mark"],Metric:["title","value"],Text:["text"],Drawing:["width","height","parts"]};
      return {id:"view"+i,component,...Object.fromEntries(fields[component].map((field,i)=>[field,args[i]]))};
    });
    const components=[
      ...withForm?[{id:"root",component:"Column",children:["dock","form"]},
        {id:"form",component:"InputForm",title:"Notes",fields:[{id:"note",label:"Details",type:"text"}],answers:{"@path":"/answers"}}]:[],
      {id:componentId,component:"Scene",title,values:{"@path":"/s"},ranges,children:children.map(view=>view.id),mode,rules},
      ...children,
    ];
    source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"inline",components,dataModel:{s:values,...withForm?{answers:{}}:{}}}}]);
  }else{
    const json=(v:unknown)=>JSON.stringify(v);
    const children=views.map(([kind,...args])=>kind+"("+args.map(json).join(",")+")");
    source="$s="+json(values)+"\n"+componentId+"=Scene("+[json(title),"$s",json(ranges),"["+children+"]",json(mode),json(rules)].join(",")+")";
    if(withForm)source+='\n$answers={}\nform=InputForm("Notes",[["note","Details"]],$answers)\nroot=Column([dock,form])';
  }
  return {source,protocol,componentId};
}

const inside=["and",[">=","@next.x",70],["<=","@next.x",90]];
export const liveDock:Example={
  title:"부품 위치", values:{x:20,locked:0}, ranges:{x:[10,110,5],locked:[0,1]},
  views:[["Track","",0,120,{marks:[{label:"홈",from:70,to:90},{id:"part",label:"부품",at:"@x",drag:"move"}]}],
    ["Metric","위치","@x"],["Text",["if",["==","@locked",1],"고정됨","이동 가능"]]],
  mode:"live", rules:[
    {on:"move",target:"part",when:["==","@locked",0],reason:"먼저 고정을 푸세요.",
      set:{x:["if",inside,80,"@next.x"],locked:["if",inside,1,0]}},
    {on:"action",target:"release",label:"고정 풀기",when:["==","@locked",1],reason:"이미 풀려 있습니다.",set:{locked:0}},
  ],
};
export const applyDock:Example={...liveDock,mode:"apply",withForm:true};
export const move=(x:number):Event=>({on:"move",target:"part",proposal:{x}});
export const release:Event={on:"action",target:"release"};

export const lighting:Example={
  title:"Stage Lighting", values:{x:20,y:30,armed:0,priorX:0,cues:0},
  ranges:{x:[10,90,10],y:[10,70,10],armed:[0,1],priorX:[0,90,10],cues:[0,2]},
  views:[
    ["Drawing",100,80,[["box",70,0,30,80,"muted"],["circle","@x","@y",6,"accent"],
      ["target","spot","Spotlight",["handle","@x","@y","xy","Spotlight"]]]],
    ["Text",["if",["==","@armed",1],"Armed","Disarmed"]],
    ["Metric","Previous X","@priorX"],["Metric","Cues","@cues"],
  ],
  mode:"live", rules:[
    {on:"pick",target:"spot",set:{armed:["-",1,"@armed"]}},
    {on:"move",target:"spot",when:["and",["==","@armed",1],["<","@next.x",70]],reason:"Arm and stay outside the wings",
      set:{armed:0,priorX:"@x",cues:["+","@cues",1]}},
  ],
};
export const rehearsal:Example={
  title:"Rehearsal Scheduling", values:{a:8,b:10,chosen:0,last:8,cost:0},
  ranges:{a:[8,16],b:[10,18],chosen:[0,1],last:[8,16],cost:[0,6]},
  views:[["Track","",8,18,{marks:[{label:"Break",from:12,to:14},{id:"slot",label:"Rehearsal",from:"@a",to:"@b",drag:"move"}]}],
    ["Text",["if",["==","@chosen",1],"Selected","Not selected"]],["Metric","Previous start","@last"],["Metric","Cost","@cost"]],
  mode:"apply",rules:[
    {on:"pick",target:"slot",set:{chosen:["-",1,"@chosen"]}},
    {on:"move",target:"slot",when:["and",["==","@chosen",1],["or",["<=","@next.b",12],[">=","@next.a",14]]],
      reason:"Select a rehearsal outside the break",set:{last:"@a",cost:["+","@cost",["abs",["-","@next.a","@a"]]]}},
  ],
};

export const counter:Example={
  title:"Cue list",values:{count:0},ranges:{count:[0,100]},mode:"apply",
  views:[["Metric","Count","@count"]],
  rules:[{on:"action",target:"add",label:"Add cue",set:{count:["+","@count",1]}}],
};
export const addCue:Event={on:"action",target:"add"};

// Grow the post-edit snapshot by 336 bytes, more than the event envelope.
const keys=Array.from({length:24},(_,i)=>"k"+i);
export const grown=Object.fromEntries(keys.map(k=>[k,123456789012345]));
export const growth:Example={
  title:"Snapshot",mode:"apply",values:Object.fromEntries(keys.map(k=>[k,0])),
  ranges:Object.fromEntries(keys.map(k=>[k,[0,999999999999999]])),views:[["Metric","Quantity","@k0"]],
  rules:[{on:"action",target:"grow",label:"Expand",set:grown}],
};
export const growEvent:Event={on:"action",target:"grow"};

export function boundary(limit:61440|61441,after:boolean){
  const base=fixture("OpenUI",after?growth:counter);
  const edit={componentId:"root",prop:"values",events:[addCue]};
  const dataModel={$s:after?grown:counter.values};
  const body=JSON.stringify({source:base.source,dataModel,edit:after?undefined:edit});
  // Trailing spaces are stripped by the timeline. Pad inside the declaration instead.
  const bytes=limit-Buffer.byteLength(body,"utf8");
  const padding="　".repeat(Math.floor(bytes/3))+" ".repeat(bytes%3);
  return {...base,source:base.source.replace("Scene(","Scene("+padding)};
}

export function legacy(format:Format){
  const example:Example={title:"Legacy",values:{x:20},ranges:{x:[10,110,5]},mode:"live",rules:[],
    views:[["Track","",0,120,{marks:[{label:"Reference",at:80},{label:"Part",at:"@x",drag:"move"}]}],["Metric","Position","@x"]]};
  const base=fixture(format,example);
  const source=format==="native"?base.source.replace(',"rules":[]',''):base.source.replace(',"live",[])',',"live")');
  return {...base,source};
}
