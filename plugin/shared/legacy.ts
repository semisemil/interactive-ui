import {z} from "zod";
import type {ASTNode} from "./vendor/lang-core/index.mjs";
import {reactive} from "./vendor/lang-core/runtime.mjs";
import {stateReference} from "./play.ts";
import {uniqueLabels} from "./markdown.ts";
import {decimalStep} from "./decimal.ts";
import type {State,UiNode,Binding} from "./program.ts";
import type {Json} from "./surface.ts";

// Historical compact calls own their old generated input IDs and readback
// positions. Keep the original control layout, even when a display expands.
export const legacyPreset = /\b(?:Calculator|CardPreview|CacheCost)\b/;
const shadowOptions=["None","Soft","Medium","Strong"];
const quote = JSON.stringify;
function reference(arg: ASTNode) {
  if (arg.k === "Str") return quote(arg.v);
  if (arg.k === "StateRef") return arg.n;
  throw Error("Expected a control reference");
}

export function legacyControls(name:string,args:ASTNode[],prefix:string,taken:Set<string>) {
  const title = args[0];
  if (title?.k !== "Str") return;
  const ko = args.some(a => a.k === "Str" && /[가-힣]/.test(a.v));

  const values = new Map<string, string | number>();
  const ids: string[] = [];
  const controls: string[] = [];
  function control(key: string, label: string, initial: string | number, range?: [number, number]) {
    let id = prefix + key;
    while (taken.has(id)) id += "_";
    taken.add(id);
    values.set(id, initial);
    ids.push(id);
    if (typeof initial === "string") controls.push("Select(" + quote(label) + "," + quote(shadowOptions) + "," + id + ")");
    else if (range) {
      const step = decimalStep(initial);
      controls.push("Slider(" + [quote(label), id, ...range, ...(step === 1 ? [] : [step])].join(",") + ")");
    } else controls.push("NumberInput(" + quote(label) + "," + id + ")");
  }

  let display: string, submit: ASTNode | undefined;
  const head = [quote(title.v)], tail: string[] = [];
  if (name === "Calculator") {
    const [, qty, price, unit] = args;
    if (qty?.k !== "Num" || price?.k !== "Num") return;
    if (args.length > 5 || unit && unit.k !== "Str") throw Error("Calculator expects quantity, price, optional unit and submit label");
    control("qty", ko ? "수량" : "Quantity", qty.v);
    control("price", ko ? "단가" : "Unit price", price.v);
    if (unit) tail.push(quote(unit.v));
    display = 'Metric(' + head[0] + ',["*",' + ids.join(",") + '],' + quote(unit?.v ?? "") + ')';
    submit = args[4];
  } else if (name === "CacheCost") {
    const [, count, hit, regular, cached, unit] = args;
    if (regular?.k !== "Num" || cached?.k !== "Num" || unit?.k !== "Str") return;
    if (count.k === "Num" && hit.k === "Num") {
      const max = Math.min(Number.MAX_SAFE_INTEGER, Math.max(100, 2 * count.v));
      control("requests", ko ? "요청 수" : "Requests", count.v, [0, max]);
      control("hit", ko ? "캐시 적중률 (%)" : "Hit rate (%)", hit.v, [0, 100]);
    } else if (args.length === 7) {
      ids.push(reference(count), reference(hit));
    } else return;
    if (args.length > 7) throw Error("Too many CacheCost arguments");
    tail.push(String(regular.v), String(cached.v), quote(unit.v));
    display = name + "(" + [...head, ...ids, ...tail].join(",") + ")";
    submit = args[6];
  } else {
    const [, body, settings] = args;
    if (body?.k !== "Str") return;
    head.push(quote(body.v));
    if (settings?.k === "Arr" && settings.els[0]?.k !== "Num") {
      if (args.length !== 4) return;
      ids.push(...settings.els.map(reference));
    } else {
      if (settings && settings.k !== "Arr" && settings.k !== "Str") return;
      const dimensions = settings?.k === "Arr" ? settings.els.map(item => item.k === "Num" || item.k === "Str" ? item.v : null)
        : [16, 12, 8, 14, 320, "Soft"];
      const [padding, radius, gap, font, width, shadow] = dimensions;
      if (dimensions.length !== 6 || typeof padding !== "number" || typeof radius !== "number" || typeof gap !== "number" ||
        typeof font !== "number" || typeof width !== "number" || typeof shadow !== "string") throw Error("Expected five dimensions and a shadow");
      control("padding", ko ? "안쪽 여백 (px)" : "Padding (px)", padding, [0, 64]);
      control("radius", ko ? "모서리 반경 (px)" : "Corner radius (px)", radius, [0, 64]);
      control("gap", ko ? "간격 (px)" : "Gap (px)", gap, [0, 64]);
      control("font", ko ? "글자 크기 (px)" : "Font size (px)", font, [8, 48]);
      control("width", ko ? "폭 (px)" : "Width (px)", width, [160, 1200]);
      control("shadow", ko ? "그림자" : "Shadow", shadow);
    }
    if (args.length > (settings?.k === "Str" ? 3 : 4)) throw Error("Too many CardPreview arguments");
    display = name + "(" + head.join(",") + ",[" + ids.join(",") + "])";
    submit = settings?.k === "Str" ? settings : args[3];
  }
  const children = [display];
  for (let i = 0; i < controls.length; i += 2) children.push("Row([" + controls.slice(i, i + 2).join(",") + "])");
  if (submit) {
    if (submit.k !== "Str" || !submit.v.trim()) throw Error("Expected a submit label");
    tail.push(quote(submit.v));
    children.push("Button(" + quote(submit.v) + ",[" + ids.join(",") + "])");
  }
  return {values,
    expanded: "Column([" + children.join(",") + "])",
    edited(live: State) {
      const entries = [...values];
      if (!entries.some(([key, value]) => Object.hasOwn(live, key) && live[key] !== value)) return;
      const current = entries.map(([key, value]) => quote(live[key] ?? value));
      const settings = name === "CardPreview" ? ["[" + current.join(",") + "]"] : current;
      return name + "(" + [...head, ...settings, ...tail].join(",") + ")";
    },
  };
}

// Only the reader uses these positional signatures. None enter the public
// library, generated prompts or the schema offered to new authors.
const title=z.string().max(200);
const id=z.string().min(1).max(128);
const text=z.string().max(6000);
// Fixed display rows use the same order and constraints as the named form.
function displayRow<T extends Record<string,z.ZodType>>(shape:T) {
  const named=z.strictObject(shape);
  const keys=Object.keys(shape);
  const [first,...rest]=Object.values(shape);
  return z.union([named,z.tuple([first,...rest])]).overwrite(row=>
    Array.isArray(row)?Object.fromEntries(keys.map((key,i)=>[key,row[i]])) as z.infer<typeof named>:row) as z.ZodType<z.infer<typeof named>>;
}
const tone=z.enum(["neutral","info","good","warn","bad"]);
const liveNumber=z.union([z.array(z.json()).min(2).max(4),stateReference,z.strictObject({$:id})]);
const cell = z.union([z.string().max(3000),z.number().finite(),z.boolean(),z.null()]);
const lessonTitle=title.trim().min(1);
const option=z.tuple([lessonTitle,lessonTitle,text]);
export const historical={
  Step: z.object({title:lessonTitle,steps:z.array(z.tuple([lessonTitle,text,z.array(z.tuple([lessonTitle,cell,z.boolean().optional()])).max(24)])).min(1).max(40)}).strict(),
  Compare: z.object({title:lessonTitle,options:z.array(lessonTitle).min(2).max(6),rows:z.array(z.tuple([lessonTitle,z.array(cell).min(2).max(6)])).max(100),baseline:z.number().int().nonnegative().default(0)}).strict().superRefine((value,ctx) => {
    if (new Set(value.options).size !== value.options.length) ctx.addIssue({code:"custom",message:"Compare options must be unique"});
    if (value.baseline >= value.options.length) ctx.addIssue({code:"custom",message:"Compare baseline must name an option index"});
    if (value.rows.some(row => row[1].length !== value.options.length)) ctx.addIssue({code:"custom",message:"Compare needs one value per option in each row"});
  }),
  KnowledgeCheck: z.object({question:lessonTitle,options:z.array(option).min(2).max(8),correctId:lessonTitle,hint:text,explanation:text.default("")}).strict().superRefine((value,ctx) => {
    const ids=value.options.map(option => option[0]);
    if (new Set(ids).size !== ids.length || !ids.includes(value.correctId)) ctx.addIssue({code:"custom",message:"KnowledgeCheck needs unique option IDs and an existing correctId"});
  }),

  Badge: z.object({text:text.max(3000),tone}).strict(),
  Callout: z.object({title,text:text.max(3000),tone}).strict(),
  Progress: z.object({title,value:z.union([z.number().min(0),liveNumber]),max:z.union([z.number().positive(),liveNumber])}).strict(),
  Timeline: z.object({title,items:z.array(displayRow({time:z.string(),title,text:text.max(3000)}))}).strict(),
  Board: z.object({title,columns:z.array(displayRow({title,items:z.array(z.string())})).min(1).max(12)}).strict(),
  Calendar: z.object({title,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),events:z.array(displayRow({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),title}))}).strict(),
  Calculator:z.strictObject({title,quantity:reactive(z.number()),unitPrice:z.number()}),
  CacheCost:z.strictObject({title,requestsId:id,hitPctId:id,regularPerRequest:z.number().nonnegative(),
    cachedPerRequest:z.number().nonnegative(),unit:title}),
  CardPreview:z.strictObject({title,body:z.string().max(3000),inputs:z.array(id).length(6)}),
  Comparison:z.strictObject({title,rows:z.array(z.union([z.tuple([z.string(),z.number()]),z.strictObject({name:z.string(),value:z.number()})]))}),
  RichText:z.strictObject({markdown:z.string().max(12000)}),
  InlineExploration:z.strictObject({title,items:z.array(z.tuple([title,text,text])).min(1).max(40)}),
  AnnotatedVisual:z.object({title:z.unknown(),path:z.unknown(),points:z.unknown(),alt:z.unknown().optional()}),
};

export const historicalViews=new Set(["Badge","Callout","Progress"]);

// Compact state declarations cannot contain a hyphen. These keys belong
// to projected controls, not to the author or the preset index.
export const readerState=/^\$iui_(?:step|quiz|base|diff|date|details)-([a-f0-9-]+)(?:_\d+)?$/;
export const readerId=(id:string)=>Array.from(id,c=>c.codePointAt(0)!.toString(16)).join("-");

// A leading @ in saved prose must not be interpreted as a state path.
const literal=(s:string)=>s.startsWith("@")?"\u200b"+s:s;

// Expand after resolving references, before ordinary component validation.
// This works for both old flat A2UI graphs and reparsed compact declarations.
export function historicalReader(root:UiNode,model:State,set:(key:string,value:Json)=>void) {
  const nodes=new Map<string,UiNode>();
  function collect(node:UiNode){
    nodes.set(node.id,node);
    if(Array.isArray(node.props.children))for(const child of node.props.children)collect(child);
  }
  return (node:UiNode):UiNode=>{
    if(!nodes.size)collect(root);
    const {id,typeName,props}=node;
    function part(typeName:string,props:UiNode["props"],key=id,bindings?:Map<string,Binding>):UiNode{
      return {id:key,typeName,props,bindings};
    }
    function child(suffix:string) {
      let key=id.slice(0,100)+"~"+suffix;
      while(nodes.has(key))key+="_";
      nodes.set(key,node);
      return key;
    }
    function slider(key:string,min:number,max:number) {
      const input=nodes.get(key);
      if(input?.typeName!=="Slider" || Number(input.props.min)<min || Number(input.props.max)>max)
        throw Error("Expected Slider in "+min+".."+max+": "+key);
      return input.props;
    }
    // Keep these private bindings stable across reprojection, independent of
    // the preset counter used by already saved players and calculators.
    function editor(type:string,key:string,props:UiNode["props"],prop:string,initial:Json,slot:string,suffix=""){
      const target="$iui_"+slot+"-"+readerId(id)+suffix;
      const value=Object.hasOwn(model,target)?model[target]:initial;
      if(!Object.hasOwn(model,target))set(target,initial);
      const binding={target,field:{value,setValue:(next:Json)=>set(target,next)}};
      return part(type,{...props,[prop]:value},key,new Map([[prop,binding]]));
    }
    function tables(columns:string[],rows:string[][],filter?:string[]){
      const chunks:UiNode[]=[];
      for(let i=0;i<rows.length;i+=200)chunks.push(part("Table",{title:"",columns,rows:rows.slice(i,i+200),
        ...(filter?{filter}:{})},child("table"+i)));
      return chunks;
    }
    const ko=/[가-힣]/.test(String(props.title??props.question??""));
    switch(typeName){
      case "Step":{
        const {title,steps}=historical.Step.parse(props);
        const [initial,...next]=steps.map(([name,body,values])=>({
          heading:"**"+name+"**",
          detail:literal(body),
          values:values.map(([label,value,highlight])=>{
            const line=label+": "+String(value);
            return highlight?"→ **"+line+"**":literal(line);
          }).join("\n"),
        }));
        return editor("Play",id,{title,initial,next:next.length?next:initial,children:[
          part("Text",{text:"@heading"},child("heading")),part("Text",{text:"@detail"},child("detail")),
          part("Text",{text:"@values"},child("values")),
        ]},"playback",{},"step");
      }
      case "Compare":{
        const {title,options,rows,baseline}=historical.Compare.parse(props);
        const labels=uniqueLabels(options)?options:options.map((option,i)=>(i+1)+". "+option);
        const base=editor("Select",child("base"),{label:ko?"기준":"Baseline",options:labels},"value",labels[baseline],"base");
        const toggle=editor("Checkbox",child("diff"),{label:ko?"차이만 표시":"Differences only"},"value",false,"diff");
        const children=[base,toggle];
        const columns=[ko?"항목":"Criterion",...labels];
        let changed=false;
        // Keep strict scalar comparisons (false differs from 0). Each table
        // has its own formula budget, including unselected branches.
        const limit=Math.floor(512/(7*labels.length**2));
        const same=([,values]:typeof rows[number])=>values.every(v=>v===values[0]);
        for(let i=0;i<rows.length;){
          const shared=same(rows[i]);
          const cells:Json[][]=[];
          const first=i;
          while(i<rows.length && i-first<limit && same(rows[i])===shared){
            const [label,values]=rows[i++];
            cells.push([label,...values]);
            if(values.filter(v=>typeof v==="number").length<2)continue;
            cells.push(["Δ",...values.map((value,column)=>labels.reduceRight<Json>((rest,label,j)=>{
              const ref=values[j];
              if(column===j || typeof value!=="number" || typeof ref!=="number")return rest;
              const delta=Number.isFinite(value-ref)?["-",value,ref]:ko?"숫자 범위 초과":"Outside numeric range";
              return ["if",["==",{$:base.id},label],delta,rest];
            },""))]);
          }
          const table=part("Table",{title:"",columns,rows:cells},child("table"+first));
          if(!shared)changed=true;
          children.push(shared?part("Reveal",{inputId:toggle.id,equals:false,children:[table]},child("common"+first)):table);
        }
        if(!changed){
          const empty=part("Text",{text:ko?"차이 없음":"No differences"},child("empty"));
          children.push(rows.length?part("Reveal",{inputId:toggle.id,equals:true,children:[empty]},child("none")):empty);
        }
        return part("Card",{title,children});
      }
      case "KnowledgeCheck":{
        const {question,options,correctId,hint,explanation}=historical.KnowledgeCheck.parse(props);
        const initial={answer:0,checked:0,hint:0};
        const locked=ko?"다시 풀기를 누르세요.":"Retry to change your answer.";
        const rules=[
          ...options.map(([,label],i)=>({on:"action",target:"choice"+(i+1),label,when:["not","@checked"],reason:locked,set:{answer:i+1}})),
          {on:"action",target:"hint",label:ko?"힌트":"Hint",set:{hint:["not","@hint"]}},
          {on:"action",target:"check",label:ko?"정답 확인":"Check answer",when:["and","@answer",["not","@checked"]],
            reason:ko?"먼저 답을 선택하세요.":"Select an unchecked answer first.",set:{checked:1}},
          {on:"action",target:"retry",label:ko?"다시 풀기":"Retry",when:"@checked",
            reason:ko?"먼저 정답을 확인하세요.":"Check your answer first.",set:initial},
        ];
        const selected=(column:1|2)=>options.reduceRight<Json>((rest,option,i)=>
          ["if",["==","@answer",i+1],literal(option[column]),rest],"");
        const correct=["==","@answer",1+options.findIndex(([key])=>key===correctId)];
        const verdict=["if",correct,ko?"정답":"Correct",ko?"정답이 아닙니다. 다시 풀어 보세요.":"Not quite. Try again."];
        const children=[
          part("Text",{text:selected(1)},child("answer")),
          part("Text",{text:["if","@hint",literal(hint),""]},child("hint")),
          part("Text",{text:["if","@checked",verdict,""]},child("verdict")),
          part("Text",{text:["if","@checked",selected(2),""]},child("feedback")),
        ];
        if(explanation)children.push(part("Text",{text:["if",["and","@checked",correct],literal(explanation),""]},child("explanation")));
        return editor("Scene",id,{title:question,ranges:{answer:[0,options.length],checked:[0,1],hint:[0,1]},
          children,mode:"live",rules},"values",initial,"quiz");
      }
      case "Timeline":{
        const {title,items}=historical.Timeline.parse(props);
        const columns=ko?["시간","제목","설명"]:["Time","Title","Description"];
        const rows=items.map(({time,title,text})=>[time,title,text]);
        return rows.length<=200?part("Table",{title,columns,rows}):part("Card",{title,children:tables(columns,rows)});
      }
      case "Board":{
        const {title,columns}=historical.Board.parse(props);
        const children=columns.map(({title,items},i)=>part("Card",{title,children:[
          part("Text",{text:items.length?String(items.length):ko?"0 (비어 있음)":"0 (Empty)"},child("count"+i)),
          ...items.flatMap((text,j)=>(text.match(/[\s\S]{1,12000}/g)??[""]).map((chunk,k)=>part("Text",{text:chunk},child("item"+i+"_"+j+"_"+k)))),
        ]},child("group"+i)));
        const row=part("Row",{children});
        return title?part("Column",{children:[part("Text",{text:title},child("title")),row]},child("board")):row;
      }
      case "Calendar":{
        const {title,month,events}=historical.Calendar.parse(props);
        const dates=[...new Set(events.map(event=>event.date))].sort();
        if(!dates.length)return part("Card",{title,children:[part("Text",{text:month+(ko?" 일정이 없습니다.":" No events scheduled.")},child("empty"))]});
        const all=ko?"전체 날짜":"All dates";
        const select=editor("Select",child("date"),{label:month,options:[all,...dates]},"value",all,"date");
        const columns=ko?["날짜","제목"]:["Date","Title"];
        const rows=events.map(({date,title})=>[date,title]);
        return part("Card",{title,children:[select,...tables(columns,rows,[select.id,columns[0]]).map(table=>({...table,filterAll:all}))]});
      }
      case "Badge":case "Callout":{
        const info=historical[typeName].parse(props);
        const bindings=new Map(node.bindings);
        if(bindings.has("text")){
          bindings.set("value",bindings.get("text")!);
          bindings.delete("text");
        }
        const metric=part("Metric",{title:"title" in info?info.title:"",value:info.text,tone:info.tone},id,bindings);
        if(node.readTargets)metric.readTargets=Object.fromEntries(Object.entries(node.readTargets).map(([key,path])=>[key==="text"?"value":key,path]));
        return metric;
      }
      case "Progress":
        return {...node,typeName:"Metric",props:historical.Progress.parse(props)};
      case "AnnotatedVisual":return part("Unsupported",{title:"Unsupported view"});
      case "RichText":return part("Text",{text:historical.RichText.parse(props).markdown});
      case "Comparison":{
        const {title,rows}=historical.Comparison.parse(props);
        return part("Chart",{title,labels:rows.map(row=>Array.isArray(row)?row[0]:row.name),values:rows.map(row=>Array.isArray(row)?row[1]:row.value)});
      }
      case "Calculator":{
        const {title,quantity,unitPrice}=historical.Calculator.parse(props);
        const binding=node.bindings?.get("quantity");
        if(!binding)throw Error("Expected a quantity binding");
        // Keep the original ID on the editor: formulas, saved edits and
        // Scene rules refer to quantity by that ID rather than to the total.
        return part("Column",{children:[
          part("NumberInput",{label:ko?"수량":"Quantity",value:quantity},id,new Map([["value",binding],["quantity",binding]])),
          part("Metric",{title,value:["*",{$:id},unitPrice],note:(ko?"단가: ":"Unit price: ")+unitPrice},child("total")),
        ]},child("group"));
      }
      case "CacheCost":{
        const {title,requestsId:n,hitPctId:h,regularPerRequest:regular,cachedPerRequest:cached,unit}=historical.CacheCost.parse(props);
        const count=slider(n,0,Number.MAX_SAFE_INTEGER);
        slider(h,0,100);
        if(![count.min,count.step??1,count.value].every(Number.isSafeInteger)||cached>regular||!Number.isFinite(Number(count.max)*regular))
          throw Error("Expected whole requests and finite prices with cached <= regular");
        const baseline=["*",{$:n},regular];
        const savings=["*",["/",["*",{$:n},{$:h}],100],["-",regular,cached]];
        return part("Column",{children:[
          part("Metric",{title,value:["-",baseline,savings],note:unit},id),
          part("Metric",{title:ko?"캐시 미사용":"Without cache",value:baseline,note:unit},child("baseline")),
          part("Metric",{title:ko?"예상 절감액":"Estimated savings",value:savings,note:unit},child("savings")),
          part("Text",{text:(ko?"요청당 일반 / 캐시: ":"Regular / cached per request: ")+regular+" / "+cached+" "+unit},child("rates")),
        ]},child("group"));
      }
      case "CardPreview":{
        const {title,body,inputs:[padding,radius,gap,font,width,shadow]}=historical.CardPreview.parse(props);
        slider(padding,0,64);slider(radius,0,64);slider(gap,0,64);slider(font,8,48);slider(width,160,1200);
        const select=nodes.get(shadow);
        if(select?.typeName!=="Select"||!Array.isArray(select.props.options)||!select.props.options.every(item=>shadowOptions.includes(item)))
          throw Error("Expected a shadow Select");
        const boxShadow=shadowOptions.slice(1).reduce<Json>((fallback,option,i)=>["if",["==",{$:shadow},option],
          "0 "+(i+1)*2+"px "+(i+1)*6+"px rgba(0,0,0,"+(i+2)*8/100+")",fallback],"none");
        const escape=(value:string)=>value.replaceAll("&","&amp;").replaceAll("<","&lt;");
        const markup='<article style="display:flex;flex-direction:column;max-width:100%;box-sizing:border-box;border:1px solid currentColor"><strong>'+
          escape(title)+'</strong><div>'+escape(body)+'</div></article>';
        return part("Sample",{markup,styles:{padding:{$:padding},borderRadius:{$:radius},gap:{$:gap},fontSize:{$:font},width:{$:width},boxShadow}});
      }
      case "InlineExploration":{
        const {title,items}=historical.InlineExploration.parse(props);
        const children=items.flatMap(([label,summary,detail],i)=>{
          const key=child("show"+i);
          return [editor("Checkbox",key,{label},"value",false,"details","_"+i),
            part("Text",{text:summary},child("summary"+i)),
            part("Reveal",{inputId:key,equals:true,children:[part("Text",{text:detail},child("detail"+i))]},child("reveal"+i))];
        });
        return part("Card",{title,children});
      }
      default:throw Error("Unknown historical component");
    }
  };
}
