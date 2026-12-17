import assert from "node:assert/strict";
import test from "node:test";
import { submissionMessage } from "../shared/choices.ts";
import { applyProgram, project } from "../shared/engine.ts";
import type { Component } from "../shared/surface.ts";

for (const pane of [undefined, "work"]) {
  const engine = pane ? "A2UI" : "OpenUI";
  test(engine + ": formatted choices must remain distinguishable when delivered", () => {
    const decision = 'root=GuidedChoice("배송",[["fast","**무료**","오늘 도착"],["slow","무료","다음 주 도착"]])';
    assert.throws(() => applyProgram(undefined, decision, pane), /unique|duplicate/i);
    assert.throws(() => applyProgram(undefined, decision.replace('"slow","무료"', '"slow","무료."'), pane), /unique|duplicate/i);
    const weighted = 'root=WeightedChoice("배송",[["x","가격",1],["y","**가격**",2]],[["a","A","오늘",[2,3]],["b","B","내일",[1,3]]],"기록")';
    assert.throws(() => applyProgram(undefined, weighted, pane), /Criterion titles must be unique/);
    assert.throws(() => applyProgram(undefined, 'root=QuickQuestions(["<u>기간?</u>","기간?"])', pane), /unique|duplicate/i);
    const unique = decision.replace('"slow","무료"', '"slow","*일반*"');
    const { components } = project(applyProgram(undefined, unique, pane));
    assert.equal(submissionMessage(components, "root", {optionId: "fast"}), "배송: 무료.");
    assert.equal(submissionMessage(components, "root", {optionId: "slow"}), "배송: 일반.");
  });
  test(engine + ": option validation compares visible text but keeps raw answers", () => {
    for (const source of [
      '$v=""\nroot=Select("Pick",["A","**A**"],$v)',
      '$v=[]\nroot=MultiSelect("Pick",["A","**A**"],$v)',
      '$v=""\nroot=ChoiceForm("Pick",["A","**A**"],$v)',
      '$v={}\nroot=InputForm("Pick",[{id:"x",label:"Name",type:"select",options:["A","**A**"]}],$v)',
    ]) assert.throws(() => applyProgram(undefined, source, pane), /unique|duplicate|options/i);
  });
}

test("button delivery uses displayed labels and choices, not formatting or altered text inputs", () => {
  const typed = "**literal** src/**/file.ts `a` ~~keep~~ <u>raw</>";
  const components: Component[] = [
    { id: "send", type: "Button", props: { label: "**Submit**", fields: ["text", "one", "many"] } },
    { id: "text", type: "TextArea", props: { label: "*Notes*", value: typed } },
    { id: "one", type: "Select", props: { label: "***Plan***", options: ["~~Old~~"], value: "~~Old~~" } },
    { id: "many", type: "MultiSelect", props: { label: "`Hosts`", options: ["<u>A</>", "**B**"], value: ["<u>A</>", "**B**"] } },
  ];
  assert.equal(submissionMessage(components, "send"), "Submit\nNotes: " + typed + "\nPlan: Old\nHosts: A, B");
  assert.equal(components[2].props.value, "~~Old~~");
});

test("form delivery strips option formatting only after validating exact answer values", () => {
  const form = { id: "form", type: "InputForm", props: {
    title: "**Details**",
    fields: [
      { id: "text", type: "text", label: "*Name*", options: [] },
      { id: "one", type: "select", label: "<u>Region</u>", options: ["**West**"] },
      { id: "many", type: "multiselect", label: "`Flags`", options: ["~~Old~~", "***New***"] },
    ],
    answers: { text: "**West**", one: "**West**", many: ["~~Old~~", "***New***"] },
  } };
  assert.equal(submissionMessage([form], "form"), "Details\nName: **West**\nRegion: West\nFlags: Old, New");
  form.props.answers.one = "West";
  assert.throws(() => submissionMessage([form], "form"), /Invalid answer/);
  assert.equal(submissionMessage([{ id: "c", type: "ChoiceForm", props: {
    title: "**Pick**", options: ["*A*"], selected: "*A*",
  } }], "c"), "Pick: A");
});

test("decision delivery preserves identifiers and checks punctuation after formatting", () => {
  const prompts = { id: "ask", type: "QuickQuestions", props: { prompts: ["**Why?**"] } };
  assert.equal(submissionMessage([prompts], "ask", { promptIndex: 0 }), "Why?");
  const components: Component[] = [
    { id: "root", type: "Column", props: {}, children: ["choice", "ask"] },
    { id: "choice", type: "WeightedChoice", props: {
      topic: "***Plan***", fields: [], options: [{ id: "**a**", title: "**Go!**", detail: "Now" }],
      criteria: [{ id: "*time*", title: "<u>Time</>", weight: 1 }],
    } },
    prompts,
  ];
  assert.equal(submissionMessage(components, "choice", {
    optionId: "**a**", weights: { "*time*": 2 }, promptIndices: [0],
  }), "Plan: Go!\nTime: 2\nWhy?");
});
