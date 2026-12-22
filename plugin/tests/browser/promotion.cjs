const assert = require("node:assert/strict");

// Use a fresh Korean conversation with panels enabled and the default Explorer placement.
exports.message = [
  "```openui-lang",
  '$tasks=[["a","배포 확인"],["b","통합 테스트"]]',
  '$n=3',
  'todo=Table("출시 점검",{edit:["done"]},$tasks)',
  'qty=NumberInput("인원",$n)',
  'pick=GuidedChoice("방식",[["a","기본","간단한 확인"],["b","전체","모든 항목 확인"]])',
  'ask=Button(["언제 시작할까요?","무엇이 빠졌나요?"])',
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

// Native JSON is ordinary Markdown, even in a session pinned to A2UI.
// The adjacent compact fence is the only interactive and promotable card.
exports.native=["```a2ui",JSON.stringify([{version:"1.0",createSurface:{
  surfaceId:"work",components:[{id:"root",component:"TextField",label:"Raw editor",value:{"@path":"/note"}}],dataModel:{note:"private"},
}}]),"```","",exports.message].join("\n");
exports.checkNative=async page=>{
  await page.getByRole("textbox",{name:"인원",exact:true}).waitFor();
  assert.equal(await page.getByRole("textbox",{name:"Raw editor",exact:true}).count(),0);
  assert.equal(await page.getByRole("button",{name:"작업 패널에 복사",exact:true}).count(),1);
  await exports.check(page);
};
