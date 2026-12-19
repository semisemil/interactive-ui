// Emit matched text only after both runtimes have reproduced the same state and UI.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {applyProgram, persist, project} from "../../plugin/shared/engine.ts";
import {inlineMessages} from "../../plugin/shared/inline.ts";
import {paneCommand} from "../../plugin/server/declarative.ts";
import {applyAgentChange} from "../../plugin/server/surface-changes.ts";
import {createSurface, readSnapshot} from "../../plugin/server/surface-record.ts";
import {data, sessionHash, stop} from "./session.mjs";

const recorded = name => JSON.parse(readFileSync(new URL(name+"-field.json",import.meta.url)));
const codex = recorded("codex"), gemini = recorded("gemini");
assert.equal(codex.hint,gemini.hint);
assert.equal(sessionHash({...data.panels,hint:codex.hint}),codex.session,"Tool contract changed");
assert.equal(codex.session,gemini.session);
// The recorded sessions used panels. Only this final line differs in chat-only mode at 8bff364.
const inlineEnd = "Chat only. ChoiceForm(title,options,$v) Badge(text,tone) Callout(title,text,tone) Progress(title,value,max) Comparison(title,[{name,value}]) Timeline(title,[{time,title,text}]) Board(title,[{title,items}]) Calendar(title,month,[{date,title}]) Kanban(title,columns,$items)[{id,text,status}] Schedule(title,month,$items)[{id,text,date}]";
const input = {
  inline:[codex.hint.split("Temporary chat.")[0]+inlineEnd,data.inline.hint],
  panels:[codex.hint,data.panels.hint],
  tools:JSON.stringify(data.panels.schemas.compact),
};
stop?.();

const backendIds = [undefined,"bench"];
const chat = source => "```openui-lang\n"+source+"\n```";
function compare(...sources) {
  const expected = project(applyProgram(undefined,sources[0]));
  for (const id of backendIds) for (const source of sources)
    assert.deepEqual(project(persist(applyProgram(undefined,source,id))),expected,source);
  return sources.map(chat);
}

export const replay = {};
for (const {model,runs} of [codex,gemini]) {
  replay[model] = {};
  for (const {id,turns} of runs) {
    const blocks = inlineMessages(turns.at(-1).text);
    assert.equal(blocks.length,id<=2?0:1);
    if (!blocks.length) continue;
    const {source} = blocks[0];
    assert.equal(turns.at(-1).text.trim(),chat(source));
    // Only the recorded fixtures: keep strings verbatim and declaration boundaries intact.
    const compact = source.replace(/"(?:[^"\\]|\\.)*"|\s+/g,(s,i) => {
      if (s.startsWith('"')) return s;
      return s.includes("\n") && /^(?:\$\w+|root)\s*=/.test(source.slice(i+s.length)) ? "\n" : "";
    });
    const minimal = id===8 ? compact.replaceAll(",false]","]") : compact;
    replay[model][id] = compare(source,compact,minimal,minimal.replace(/^root=/m,""));
  }
  assert.equal(Object.keys(replay[model]).length,10);
}

function shortRows(before,after) {
  return compare(before,before.replace(/^root=/m,""),after);
}
const rows = {
  InputForm:shortRows(
    '$a={}\nroot=InputForm("신청",[{id:"name",label:"이름",type:"text"},{id:"team",label:"팀",type:"text"},{id:"level",label:"단계",type:"select",required:true,options:["A","B"]},{id:"date",label:"시작일",type:"date"}],$a)',
    '$a={}\nInputForm("신청",[["name","이름"],["team","팀"],["level","단계","select",true,["A","B"]],["date","시작일","date"]],$a)'),
  Comparison:shortRows('root=Comparison("Speed",[{name:"A",value:5},{name:"B",value:8}])',
    'Comparison("Speed",[["A",5],["B",8]])'),
  Timeline:shortRows('root=Timeline("일정",[{time:"09:00",title:"준비",text:"설계"},{time:"10:00",title:"검토",text:"테스트"}])',
    'Timeline("일정",[["09:00","준비","설계"],["10:00","검토","테스트"]])'),
  Board:shortRows('root=Board("Review",[{title:"New",items:["A","B"]},{title:"Done",items:["C"]}])',
    'Board("Review",[["New",["A","B"]],["Done",["C"]]])'),
  Calendar:shortRows('root=Calendar("출시","2027-01",[{date:"2027-01-06",title:"검토"},{date:"2027-01-09",title:"배포"}])',
    'Calendar("출시","2027-01",[["2027-01-06","검토"],["2027-01-09","배포"]])'),
  Kanban:shortRows('$k=[{id:"a",text:"Review",status:"New"},{id:"b",text:"Ship",status:"Done"}]\nroot=Kanban("Work",["New","Done"],$k)',
    '$k=[["a","Review","New"],["b","Ship","Done"]]\nKanban("Work",["New","Done"],$k)'),
  Schedule:shortRows('$s=[{id:"a",text:"검토",date:"2027-01-06"},{id:"b",text:"배포",date:"2027-01-09"}]\nroot=Schedule("출시","2027-01",$s)',
    '$s=[["a","검토","2027-01-06"],["b","배포","2027-01-09"]]\nSchedule("출시","2027-01",$s)'),
};

// The baseline already supported positional Todo rows, but returned named fields on read.
const pane = body => "```openui-pane\n"+body+"\n```";
const create = ["root=",""].map(prefix=>pane('["bench","Release"]\n$t=[["a","Review"],["b","Build"],["c","Test"],["d","Ship"]]\n'+prefix+'Todo("Tasks",$t)'));
const update = pane('["bench",1,["t","a","done",true],["t","c","text","Retest"]]');
const reads = backendIds.map(id => create.map(block=>{
  const edited = createSurface("owner",paneCommand(block,"start"),id?"a2ui":"openui");
  applyAgentChange(edited,paneCommand(update,"patch"));
  const snapshot = readSnapshot(edited);
  assert.equal(snapshot.revision,2);
  assert.deepEqual(project(applyProgram(undefined,snapshot.source,id)),project(edited));
  assert.deepEqual(edited.dataModel.$t.map(({id,text,done})=>[id,text,done]),
    [["a","Review",true],["b","Build",false],["c","Retest",false],["d","Ship",false]]);
  return JSON.stringify(snapshot);
}));
assert.deepEqual(reads[0],reads[1]);
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify({input,replay,rows,pane:{create,update:[update,update],read:reads[0]}}));
