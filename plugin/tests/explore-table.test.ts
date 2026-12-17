import assert from "node:assert/strict";
import { loadNative } from "./render-client.ts";
import test from "node:test";
import * as design from "../client/design.ts";
import { compareDecimalText } from "../shared/decimal.ts";

type Node = {type:string; props:Record<string,any>; children:(Node|string)[]};
function descendants(node:Node):Node[] {
  return [node,...node.children.flatMap(child=>typeof child==="object"?descendants(child):[])];
}

for (const type of ["Table","DataView"]) test(type+" keeps a compact disclosure and independent exploration state",()=>{
  const state:unknown[]=[];
  let cursor=0;
  const react={
    useState(initial:unknown) {
      const index=cursor++;
      if (!(index in state)) state[index]=initial;
      return [state[index],(next:unknown)=>{state[index]=typeof next==="function"?next(state[index]):next;}];
    },
    useMemo:(fn:()=>unknown)=>fn(), useEffect:()=>{},
  };
  const modules:Record<string,unknown>={
    react,"react-native":{Text:"Text",View:"View",TextInput:"TextInput",Platform:{OS:"web"}},
    "./design":design,"../shared/decimal":{compareDecimalText},
    "./motion":{MotionPressable:"Pressable"},"./presentation":{Action:"Action",controlBoxFor:()=>({minHeight:32})},
    "@getpaseo/plugin/client/ui":{Select:"Select",Icon:"Icon"},"./table":{Table:"Table"},"./data-question":{},
  };
  const { ExploreTable, useExplore } = loadNative(
    (type: string, props: object, ...children: unknown[]) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter(Boolean) }),
    "explore-table", modules,
  );
  const data={columns:["Region","Fruit","Units"],rows:[["East","Pear",10],["West","Pear",2],["East","Plum",1]]};
  function render(){
    cursor=0;
    const explore=useExplore(data);
    const root=ExploreTable({component:{type,props:{title:"Orders"}},context:{ko:false,colors:{}},
      data,explore,plot:type==="DataView"?"Chart":undefined});
    const nodes=descendants(root);
    function get(name:string){
      const found=nodes.find(n=>(n.props.accessibilityLabel??n.props.title??n.props.label)===name);
      assert.ok(found,name);
      return found;
    }
    return {root,nodes,get,explore};
  }
  let view=render();
  const toggle=view.get("Explore ▾");
  const header=descendants(view.root.children[0].children[0]);
  assert.ok(header.includes(toggle) && header.some(n=>n.children.includes("Orders")) && header.some(n=>n.children.includes("3 of 3 rows")));
  assert.equal(toggle.props.accessibilityState.expanded,false);
  assert.equal(toggle.props["aria-expanded"],false);
  toggle.props.onPress();
  view=render();
  const close=view.get("Collapse ▴");
  assert.equal(close.type,"Pressable");
  assert.equal(close.props.accessibilityState.expanded,true);
  assert.equal(close.props["aria-expanded"],true);
  assert.doesNotMatch(JSON.stringify(close),/✓|selected/);
  const selector=view.get("Filter column");
  assert.equal(selector.type,"Select");
  assert.ok(!view.nodes.some(n=>n.type==="Text"&&n.children.includes("Filter column")));
  assert.equal(selector.props.value,"");
  assert.equal(view.nodes.filter(n=>n.type==="TextInput").length,1);
  view.get("Search all columns").props.onChangeText("East");
  selector.props.onValueChange({value:"1"});
  render().get("Filter Fruit").props.onChangeText("Pear");
  view=render();
  assert.equal(view.explore.rows.length,1);
  assert.equal(view.explore.rows[0].values[2],10);
  view.get("Collapse ▴").props.onPress();
  view=render();
  assert.ok(!view.nodes.some(n=>n.type==="TextInput"));
  assert.equal(view.get("Explore ▾").props["aria-expanded"],false);
  view.get("Explore ▾").props.onPress();
  view=render();
  assert.equal(view.get("Search all columns").props.value,"East");
  assert.equal(view.get("Filter column").props.value,"1");
  assert.equal(view.get("Filter Fruit").props.value,"Pear");
  view.get("Filter column").props.onValueChange({value:""});
  view=render();
  assert.equal(view.explore.rows.length,2);
  assert.equal(view.get("Search all columns").props.value,"East");
  assert.equal(view.nodes.filter(n=>n.type==="TextInput").length,1);
  view.get("Clear filters").props.onPress();
  for(const [value,first] of [["2:asc",1],["2:desc",10],["",10]] as const){
    render().get("Sort").props.onValueChange({value});
    assert.equal(render().explore.rows[0].values[2],first);
    assert.equal(render().get("Sort").props.value,value);
  }
});
