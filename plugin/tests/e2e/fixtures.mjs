// New public scenarios derived from DESIGN-0009 revision 3, not previous test cases.
export const fence = (language, source) => '```' + language + '\n' + source + '\n```';

export const compact = 'Card("Trip budget",[Slider("Distance",$km=5000,0,20000,5000),TextInput("Driver",$driver="Mina"),Text($km<10000?"A saves 500000 won":$km>10000?"B saves 500000 won":"Equal annual cost"),Metric("A annual cost",1000000+200*$km),Metric("B annual cost",2000000+100*$km)])';
export const comparison = `const state={km:5000,driver:"Mina"};
const a=1000000+200*state.km; const b=2000000+100*state.km;
<box title="Trip budget"><slider label="Distance" value={state.km} min={0} max={20000} step={5000} onChange={km=>({km})}/><input label="Driver" value={state.driver} onChange={driver=>({driver})}/><text>{a<b?"A saves 500000 won":a>b?"B saves 500000 won":"Equal annual cost"}</text><text>A annual cost {a}</text><text>B annual cost {b}</text></box>`;

export const formula = String.raw`const state={ratio:100,speed:20,domain:4};
const db=10*Math.log10(state.ratio); const energy=10*state.speed*state.speed/2; const root=Math.sqrt(state.domain);
<box title="Measurements"><slider label="Intensity ratio" value={state.ratio} min={100} max={1000} step={900} onChange={ratio=>({ratio})}/><slider label="Speed" value={state.speed} min={20} max={40} step={20} onChange={speed=>({speed})}/><slider label="Square root input" value={state.domain} min={-1} max={4} step={1} onChange={domain=>({domain})}/><text>Sound level {db} dB</text>{db>=25?<text>Hearing comparison available</text>:null}<text>Energy {energy} J</text><math tex="E=\frac{mv^2}{2}"/><math tex={"E=\\frac{10\\times "+state.speed+"^2}{2}="+energy}/><text>Root {root}</text><text>Unaffected observation</text><math tex="\notARealMathCommand{"/></box>`;

export const clockOnly = `const state={n:0}; const tick=dt=>state.n<8?({n:state.n+1}):({}); <box title="Elapsed observation"><text>Tick {state.n}</text></box>`;
export const oneButton = `const state={n:0}; const autoplay=false; const tick=dt=>state.n<8?({n:state.n+1}):({}); <box title="One requested control"><text>Progress {state.n}</text><button onClick={()=>({$play:!clock.running})}>Advance observation</button></box>`;

export const motion = `const state={x:40,other:10}; const autoplay=false;
const tick=dt=>state.other<200?({other:state.other+1}):({});
<box title="Motion desk"><drawing width={300} height={160} label="Space"><circle label="Ball" cx={state.x} cy={60} r={8} onDrag={(x,y)=>({x:Math.round(x)})}/><circle label="Companion" cx={state.other} cy={110} r={6}/></drawing><text>Ball x {state.x}</text><text>Companion x {state.other}</text><text>Cursor {clock.position}</text><button onClick={()=>({$play:!clock.running})}>{clock.running?"Pause motion":"Start motion"}</button><button onClick={()=>({$seek:0})}>Return to origin</button><button onClick={()=>({$step:1})}>Next record</button><button onClick={()=>({$step:-1})}>Previous record</button></box>`;

export const streamSource = `const state={n:3}; <box title="Live shipment"><slider label="Crates" value={state.n} min={1} max={9} step={1} onChange={n=>({n})}/><text>Capacity {state.n*7} liters</text></box>`;
export const sources = {
  RejectedEdit:fence('answer',`const state={n:1,data:""};
    <box title="Saved counter"><text>Count {state.n}</text>
      <button onClick={()=>({n:state.n+1,data:"가".repeat(22000)})}>Add large entry</button>
      <button onClick={()=>({n:state.n+1})}>Add one</button></box>`),
  OpenTrip:fence('openui-lang',compact),
  ATrip:fence('openui-lang',compact),
  AnswerTrip:fence('answer',comparison),
  Math:fence('answer',formula),
  Clock:fence('answer',clockOnly),
  Toggle:fence('answer',oneButton),
  Motion:fence('answer',motion),
  Seed:'Ready for a new observation.',
  ClosedStream:[fence('answer',streamSource),'\nShipment explanation finished.'],
  OpenStream:['```answer\n'+streamSource,'\n```\nShipment explanation finished.'],
};
