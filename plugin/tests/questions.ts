// New question fixtures derived from DESIGN-0009 rev3 public outcomes.
export const car = `
const state = {km:5000};
const a = 1000000 + state.km * 200;
const b = 2000000 + state.km * 100;
const difference = Math.abs(a-b);
const conclusion = a===b ? "같다" : a<b ? "A가 저렴" : "B가 저렴";
<box><slider id="distance" min={0} max={20000} step={1000} value={state.km} onChange={km=>({km})}/>
<text id="conclusion" color={a===b ? "gray" : a<b ? "blue" : "green"}>{conclusion}:{difference}</text>
<bar id="a" value={a}/><bar id="b" value={b}/><text id="crossing">{state.km-10000}</text></box>`;

export const retry = `
const state = {second:0,backlog:0,multiplier:1};
const tick = dt=>({second:state.second+1,backlog:Math.min(100000,Math.max(0,state.backlog+80-(state.second<4 ? 20 : 100))*state.multiplier)});
<box><slider id="multiplier" min={1} max={2} value={state.multiplier} onChange={multiplier=>({multiplier,second:0,backlog:0})}/>
<bar id="backlog" value={state.backlog}/><text id="status">{state.backlog===0 ? "정상" : state.backlog===100000 ? "상한" : "적체"}</text></box>`;

export const business = `
const state = {month:0,users:1000,cash:10000,cost:18,exhausted:0};
const profit = state.users*(20000-1200*state.cost)/10000-1500;
const nextCash = Math.round(state.cash+profit);
const tick = dt=>state.month>=24 ? {} : ({month:state.month+1,users:Math.round(state.users*1.2),cash:nextCash,exhausted:state.exhausted===0 && nextCash<=0 ? state.month+1 : state.exhausted});
<box><slider id="cost" value={state.cost} min={8} max={18} onChange={cost=>({cost,month:0,users:1000,cash:10000,exhausted:0})}/>
<text id="cash">{state.cash}</text><text id="profit" color={profit>=0 ? "green" : "red"}>{profit>=0 ? "흑자" : "적자"}</text>
<text id="breakEven">{20000-1200*state.cost>0 ? Math.ceil(15000000/(20000-1200*state.cost)) : "불가능"}</text></box>`;

export const mirror = `
const state = {source:60,target:300,reflection:220};
const length = Math.sqrt((state.reflection-state.source)**2+140**2)+Math.sqrt((state.target-state.reflection)**2+70**2);
<box><drawing width={360} height={200}>
<circle id="source" cx={state.source} cy={30} r={6} onDrag={x=>({source:Math.max(24,Math.min(150,Math.round(x)))})}/>
<circle id="target" cx={state.target} cy={100} r={6} onDrag={x=>({target:Math.max(210,Math.min(336,Math.round(x)))})}/>
<circle id="reflection" cx={state.reflection} cy={170} r={6} onDrag={x=>({reflection:Math.max(24,Math.min(336,Math.round(x)))})}/></drawing>
<text id="length">{length}</text><math id="formula" tex={"d="+length}/>
<button id="answer" onClick={()=>({reflection:Math.round((state.source+2*state.target)/3)})}>정답</button>
<button id="reset" onClick={()=>({source:60,target:300,reflection:220})}>초기화</button></box>`;

export const particles = `
const state = {bodies:[{id:1,x:-1,v:0,held:false},{id:2,x:1,v:0,held:false}],links:[{from:1,to:2}],sign:1,visible:true};
const tick = dt=>({bodies:state.bodies.map(body=>{
const acceleration = state.bodies.reduce((sum,other)=>other.id===body.id ? sum : sum+state.sign*(body.x-other.x),0);
return body.held ? body : {...body,x:body.x+body.v*dt,v:body.v+acceleration*dt};
})});
<box><text id="count">{state.bodies.length}</text>
<drawing width={400} height={100}>{state.visible && state.bodies.map(body=><circle id={body.id} cx={100+body.x} cy={50} r={6} onDrag={x=>({bodies:state.bodies.map(other=>other.id===body.id ? {...other,x:x-100,held:true} : other)})} onDrop={x=>({bodies:state.bodies.map(other=>other.id===body.id ? {...other,x:x-100,v:2,held:false} : other)})}/>)}</drawing>
<button id="create" onClick={()=>({bodies:[...state.bodies,{id:serial+1000,x:3,v:1,held:false}]})}>追加</button>
<button id="delete" onClick={()=>({bodies:state.bodies.filter(body=>body.id<=2),links:state.links.filter(link=>link.from<=2 && link.to<=2)})}>削除</button>
<button id="hide" onClick={()=>({visible:!state.visible})}>表示</button>
<button id="reverse" onClick={()=>({sign:-state.sign})}>反転</button></box>`;
