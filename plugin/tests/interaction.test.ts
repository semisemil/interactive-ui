import assert from "node:assert/strict";
import test from "node:test";
import { applyProgram, changeValue, persist, project, readDeclarations } from "../shared/engine.ts";
import { linkedDisplay } from "../shared/links.ts";

for (const pane of [undefined,"sample"]) {
  const mode = pane ? "A2UI" : "OpenUI";
  test(mode + ": ordinary and $ formula names can be mixed without replacing unrelated data",()=>{
    const source=[
      '$x=3',
      '$net=["max",1,["-",$x,1]]',
      'twice=["*",$net,2]',
      'iuiFormula0=Text("$net")',
      'input=NumberInput("X",$x)',
      'metric=Metric("Net",twice)',
      'bars=Chart("Net",["Twice","Half"],[twice,["/",twice,4]])',
      'Column([iuiFormula0,input,metric,bars])',
    ].join("\n");
    const start=applyProgram(undefined,source,pane);
    const edited=persist(changeValue(start,"input","value",8));
    const components=new Map(project(edited).components.map(c=>[c.id,c]));
    assert.equal(components.get("iuiFormula0")?.props.text,"$net");
    assert.equal(linkedDisplay(components.get("metric")!,components)?.props.value,14);
    assert.deepEqual(linkedDisplay(components.get("bars")!,components)?.props.values,[14,3.5]);
    assert.match(readDeclarations(edited).source,/twice=\["\*",\$net,2\]/);
  });
  test(mode + ": formulas in named intermediates follow editing, saving and reading, not just their initial values", () => {
    const source = [
      '$qty=2',
      '$price=4',
      '$subtotal=["*",$qty,$price]',
      '$shipping=["if",[">=",$subtotal,20],0,3]',
      '$total=["+",$subtotal,$shipping]',
      'q=Slider("Qty",$qty,1,10)',
      'm=Metric("Total",$total)',
      'c=Chart("Breakdown",["Goods","Delivery"],[$subtotal,$shipping])',
      'Column([q,m,c])',
    ].join("\n");
    const start = applyProgram(undefined,source,pane);
    const map = new Map(project(start).components.map(c=>[c.id,c]));
    assert.equal(linkedDisplay(map.get("m")!,map)?.props.value,11);
    assert.equal(linkedDisplay(map.get("m")!,map,new Map([["q",5]]))?.props.value,20);
    const saved = persist(changeValue(start,"q","value",4));
    const restored = new Map(project(saved).components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(restored.get("c")!,restored)?.props.values,[16,3]);
    const read = readDeclarations(saved).source;
    assert.match(read,/\$subtotal\s*=\s*\["\*",\$qty,\$price\]/);
    const copy=applyProgram(undefined,read,pane);
    const adjusted=applyProgram(copy,'$price=5');
    const next = new Map(project(adjusted).components.map(c=>[c.id,c]));
    assert.equal(linkedDisplay(next.get("m")!,next)?.props.value,20);
    assert.deepEqual(linkedDisplay(next.get("c")!,next)?.props.values,[20,0]);
    assert.equal(readDeclarations(adjusted,["qty"]).source,'$qty=4');
  });
  test(mode + ": a conditional selects only one numeric result, but validates both branches", () => {
    const metric='Metric("Safe",["if",["==",$n,0],0,["/",12,$n]])';
    const input='$n=0\nColumn([NumberInput("N",$n),';
    const {components}=project(applyProgram(undefined,input+metric+'])',pane));
    const map=new Map(components.map(c=>[c.id,c]));
    assert.equal(linkedDisplay(components[2],map)?.props.value,0);
    assert.equal(linkedDisplay(components[2],map,new Map([[components[1].id,4]]))?.props.value,3);
    for (const invalid of ['["if",1,2]','["if",1,2,["eval",2,3]]','["if",1,2,{"$":"missing"}]','["+",1,2,3]'])
      assert.throws(()=>applyProgram(undefined,'Metric("Bad",'+invalid+')',pane));
  });
  test(mode + ": thresholds update a live total at the exact decimal boundary", () => {
    const start = applyProgram(undefined, [
      '$n=2',
      'quantity=Slider("수량",$n,1,10)',
      'total=Metric("배송비 포함",["+",["*",$n,4],["*",3,["<",["*",$n,4],20]]],"원")',
      'band=Chart("범위",["하한","상한","기준"],[["max",1,["-",$n,6]],["min",7,$n],[">=",["*",0.1,$n],0.5]])',
      'Column([quantity,total,band])',
    ].join("\n"), pane);
    for (const [n,total,values] of [[2,11,[1,2,0]],[4,19,[1,4,0]],[5,20,[1,5,1]],[10,40,[4,7,1]]] as const) {
      const map = new Map(project(changeValue(start,"quantity","value",n)).components.map(c=>[c.id,c]));
      assert.equal(linkedDisplay(map.get("total")!,map)?.props.value, total);
      assert.deepEqual(linkedDisplay(map.get("band")!,map)?.props.values, values);
      assert.equal(linkedDisplay(map.get("total")!,map,new Map([["quantity",5]]))?.props.value,20);
    }
  });
  test(mode + ": comparisons handle negative denominators and do not conceal invalid division", () => {
    const {components} = project(applyProgram(undefined,
      'Chart("Test",["a","b","c","d"],[["<=",["/",1,-2],-0.5],[">",["/",1,-2],0],["max",["/",1,-2],0],["min",0,["/",1,-2]]])',pane));
    assert.deepEqual(linkedDisplay(components[0],new Map())?.props.values,[1,0,0,-0.5]);
    const bad=project(applyProgram(undefined,'Metric("Limit",["max",1,["/",1,0]])',pane));
    assert.equal(linkedDisplay(bad.components[0],new Map()),undefined);
  });
  test(mode + ": decimal rounding uses the exact fraction and does not accept an unbounded exponent", () => {
    const chart=applyProgram(undefined,'Chart("Rounded",["a","b","c"],[["round",1.005,2],["round",["/",5,-2],0],["round",["/",1,3],4]])',pane);
    assert.deepEqual(linkedDisplay(project(chart).components[0],new Map())?.props.values,[1.01,-3,0.3333]);
    for(const places of [-1,0.5,1e20]){
      const invalid=applyProgram(undefined,'Metric("Bad",["round",1,'+places+'])',pane);
      assert.equal(linkedDisplay(project(invalid).components[0],new Map()),undefined);
    }
  });
}
