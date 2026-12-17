const assert = require("node:assert/strict");

const layout = ["layout","plan","notes"];
const names = [...layout,"form","pick","send"];
exports.native = ["```a2ui",JSON.stringify([{version:"1.0",createSurface:{
  surfaceId:"work",dataModel:{layout,names,plan:"Basic",notes:"Private",selection:["plan"],answers:{}},
  components:[
    {id:"root",component:"Column",children:{"@path":"/layout"}},
    {id:"layout",component:"MultiSelect",label:"화면",options:{"@path":"/names"},value:{"@path":"/layout"}},
    {id:"unused",component:"MultiSelect",label:"별도 화면",options:[...names,"later"],value:{"@path":"/layout"}},
    {id:"later",component:"ChoiceForm",title:"다른 요금제",options:["Basic","Pro"],selected:{"@path":"/plan"}},
    {id:"plan",component:"TextInput",label:"요금제",value:{"@path":"/plan"}},
    {id:"notes",component:"TextInput",label:"메모",value:{"@path":"/notes"}},
    {id:"form",component:"InputForm",title:"세부 정보",fields:[{id:"note",type:"text",label:"비공개 답변"}],answers:{"@path":"/answers"}},
    {id:"pick",component:"MultiSelect",label:"선택",options:["plan","notes"],value:{"@path":"/selection"}},
    {id:"send",component:"Button",label:"선택 전송",fields:{"@path":"/selection"}},
  ],
}}]),"```"].join("\n");

exports.checkNative = async page => {
  const role = (type,name) => page.getByRole(type,{name,exact:true});
  const show = id => role("checkbox","화면: "+id);
  const note = role("textbox","비공개 답변");
  const plan = role("textbox","요금제");
  await plan.fill("Pro");
  await show("form").click();
  await note.fill("아직 보내지 않음");
  await show("form").click();
  await note.waitFor({state:"hidden"});
  await role("button","작업 패널에 복사").click();
  await plan.nth(1).waitFor();
  assert.equal(await plan.nth(1).inputValue(),"Pro");
  await show("form").nth(1).click();
  await note.waitFor();
  assert.equal(await note.inputValue(),"아직 보내지 않음");
  await show("pick").first().click();
  const pick = role("checkbox","선택: notes");
  await pick.click();
  await show("pick").first().click();
  await pick.waitFor({state:"hidden"});
  await show("send").first().click();
  await page.getByText(/Editable data cannot select fields/).first().waitFor();
  assert.equal(await role("button","선택 전송").count(),0);
};

// Use a fresh Korean conversation with panels enabled and the default Explorer placement.
exports.message = [
  "```openui-lang",
  '$tasks=[["a","배포 확인"],["b","통합 테스트"]]',
  '$n=3',
  'todo=Todo("출시 점검",$tasks)',
  'qty=NumberInput("인원",$n)',
  'pick=GuidedChoice("방식",[["a","기본","간단한 확인"],["b","전체","모든 항목 확인"]])',
  'ask=QuickQuestions(["언제 시작할까요?","무엇이 빠졌나요?"])',
  'root=Column([todo,qty,pick,ask])',
  "```",
].join("\n");

exports.check = async page => {
  const role = (type,name) => page.getByRole(type,{name,exact:true});
  const copy = role("button","작업 패널에 복사");
  const number = role("textbox","인원");
  const task = role("checkbox","배포 확인");
  const choice = role("radio","전체. 모든 항목 확인");
  const question = role("checkbox","무엇이 빠졌나요?");
  const references = role("button","패널 열기");
  const initial = await references.count();
  await task.first().click();
  await choice.first().click();
  await question.first().click();
  await number.first().fill("9007199254740993");
  assert(await copy.isDisabled());
  await number.first().fill("45");
  await copy.click();
  await number.nth(1).waitFor();
  assert.equal(await number.last().inputValue(),"45");
  for(const field of [task,choice,question])assert(await field.last().isChecked());
  await references.nth(initial).waitFor();
  await copy.click();
  assert.equal(await references.count(),initial+1);
  const second = role("checkbox","통합 테스트");
  await second.last().click();
  await page.getByRole("checkbox",{name:"통합 테스트",checked:true}).waitFor();
  assert(!(await second.first().isChecked()));
};
