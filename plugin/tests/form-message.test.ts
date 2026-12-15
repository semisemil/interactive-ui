import assert from "node:assert/strict";
import test from "node:test";
import { appendFormMessage } from "../client/form-message.ts";
import { answerErrors, formFields, formMessage } from "../shared/forms.ts";

test("input field validation covers dates, numbers, required checkboxes and option membership",()=>{
  const fields=formFields.parse([{id:"date",label:"Date",type:"date"},{id:"count",label:"Count",type:"number"},{id:"agree",label:"Agree",type:"checkbox",required:true},{id:"pick",label:"Pick",type:"select",options:["A","B"]}]);
  assert.deepEqual(answerErrors(fields,{date:"2026-12-10",count:0,agree:true,pick:"A"}),{});
  const errors=answerErrors(fields,{date:"2026-02-30",count:"3",agree:false,pick:"C"});
  assert.deepEqual(Object.keys(errors).sort(),["agree","count","date","pick"]);
  assert.deepEqual(answerErrors(fields,{},false),{});
  assert.throws(()=>formMessage({id:"f",type:"InputForm",props:{title:"Test",fields,answers:{agree:false}}}),/must be checked/);
  assert.throws(()=>formFields.parse([{id:"a",label:"A",type:"text"},{id:"a",label:"B",type:"text"}]),/unique/);
});

test("formMessage formats InputForm and ChoiceForm as plain text without JSON metadata",()=>{
  const fields=formFields.parse([
    {id:"show",label:"핀 표시 방식",type:"select",options:["항상","호버 시"],required:true},
    {id:"tags",label:"태그",type:"multiselect",options:["A","B"]},
    {id:"count",label:"수량",type:"number"},
    {id:"ready",label:"확인",type:"checkbox"},
  ]);
  const message=formMessage({
    id:"root",
    type:"InputForm",
    props:{title:"헤더 핀 세부 동작",fields,answers:{show:"항상",tags:[],count:0,ready:false}},
  });
  assert.equal(message,"헤더 핀 세부 동작\n핀 표시 방식: 항상\n태그: (empty)\n수량: 0\n확인: false");
  assert.doesNotMatch(message,/sourceComponentId|\{"/);
  assert.equal(formMessage({id:"root",type:"InputForm",props:{title:"",fields:[fields[0]],answers:{show:"항상"}}}),"핀 표시 방식: 항상");
  assert.equal(formMessage({id:"root",type:"ChoiceForm",props:{title:"다음 단계",options:["비교","설계"],selected:"설계"}}),"다음 단계: 설계");
  assert.equal(formMessage({id:"root",type:"Form",props:{title:"",options:["비교","설계"],selected:"설계"}}),"설계");
});

test("composer delivery appends without replacing a draft or sending, and focuses the appended end",async()=>{
  let draft="Existing message 한글";
  let selection:unknown;
  const composer={get prompt(){return draft;},setPrompt(text:string){draft=text;},async focus(options:unknown){selection=options;}};
  assert.equal(await appendFormMessage(composer,"Answer one\nAnswer two"),undefined);
  assert.equal(draft,"Existing message 한글\n\nAnswer one\nAnswer two");
  assert.deepEqual(selection,{selection:{start:draft.length,end:draft.length}});
});

test("focus failure after a successful append is not a failed delivery, preventing duplicate retries",async()=>{
  let draft="";
  const warning=await appendFormMessage({prompt:draft,setPrompt(text){draft=text;},async focus(){throw Error("Input hidden");}},"Answers");
  assert.equal(draft,"Answers");assert.match(warning!,/Answers added/);
});

test("a refused draft write is reported as failure before focus",async()=>{
  await assert.rejects(appendFormMessage({prompt:"Keep",setPrompt(){throw Error("locked");},async focus(){assert.fail("must not focus");}},"Answers"),/locked/);
});
