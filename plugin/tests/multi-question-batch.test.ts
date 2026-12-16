import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp as mkdtempAsync, rm as rmAsync } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import test, { type TestContext } from "node:test";
import ts from "typescript";
import * as design from "../client/design.ts";
import * as styles from "../client/form-styles.ts";
import * as theme from "../client/theme.ts";
import type { Result, SubmitInput, SurfaceView } from "../shared/surface";

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if ((error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".") ||
          !context.parentURL?.startsWith("file:") || !fileURLToPath(context.parentURL).startsWith(pluginRoot)) throw error;
      return nextResolve(specifier + ".ts", context);
    }
  },
});
const { SurfaceRepository } = await import("../server/repository");
const engine = await import("../shared/engine");
const { BATCH_SUBMIT_ID, evaluateBatch, submissionLayout, submissionMessage } = await import("../shared/choices");
const { buildHint } = await import("../server/session");
hooks.deregister();

const agentId = "multi-question-test";
const surfaceId = "interview";

async function fixture(t: TestContext) {
  const root = await mkdtempAsync(join(tmpdir(), "interactive-ui-batch-"));
  t.after(async () => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    await rmAsync(root, { recursive: true, force: true });
  });
  return { root, repo: new SurfaceRepository(root) };
}

function success(result: Result): SurfaceView {
  assert.equal(result.ok, true, result.error);
  assert.ok(result.surface);
  return result.surface;
}

function failure(result: Result) {
  assert.equal(result.ok, false, "invalid operation unexpectedly succeeded");
  assert.ok(result.error, "invalid operation must explain its failure");
}

function project(source: string) {
  return engine.project(engine.applyProgram(undefined, source)).components;
}

test("multiple questions in Column, Card or Tabs form an implicit batch with display-ordered combined output", () => {
  const source = [
    'q1 = GuidedChoice("1. 인증 방식",[["jwt","JWT","무상태 토큰"],["session","세션","서버 저장"]],"jwt")',
    'q2 = WeightedChoice("2. 데이터베이스",[["speed","속도",3],["scale","확장성",4]],[["pg","PostgreSQL","관계형",[4,5]],["sqlite","SQLite","단일 파일",[5,2]]],"성능과 확장성 비교")',
    '$env = ""',
    'q3 = ChoiceForm("3. 배포 환경",["AWS","Vercel"],$env)',
    '$answers = {}',
    'q4 = InputForm("4. 추가 요구사항",[{id:"owner",label:"담당자",type:"text",required:true},{id:"note",label:"메모",type:"textarea"}],$answers)',
    'qq = QuickQuestions(["마이그레이션 비용은?","운영 난이도는?"])',
    'root = Column([q1,q2,q3,q4,qq])',
  ].join("\n");

  const components = project(source);
  const byId = new Map(components.map(c => [c.id, c]));
  const layout = submissionLayout(byId);
  assert.ok(layout.batch);
  assert.deepEqual(layout.batch.targets, ["q1", "q2", "q3", "q4"]);
  assert.equal(layout.batch.questions?.id, "qq");
  assert.ok(layout.attached.has("qq"));
  for (const id of ["q1", "q2", "q3", "q4"]) assert.ok(layout.bundled.has(id));

  // Partial answers: only q2 and q1 answered (supplied out of order), q3 and q4 untouched.
  const partialReadiness = evaluateBatch(byId, layout.groups, layout.batch.targets, layout.batch.fields, layout.batch.questions, {
    q1: { optionId: "jwt" },
    q2: { optionId: "pg", weights: { speed: 5, scale: 4 } },
    qq: { promptIndices: [1] },
  });
  assert.equal(partialReadiness.total, 4);
  assert.equal(partialReadiness.answeredCount, 2);
  assert.equal(partialReadiness.blocked, false);
  assert.deepEqual(partialReadiness.included, ["q1", "q2"]);

  const partialMessage = submissionMessage(components, BATCH_SUBMIT_ID, {
    included: ["q2", "q1"],
    answers: {
      q2: { optionId: "pg", weights: { speed: 5, scale: 4 } },
      q1: { optionId: "jwt" },
    },
    promptIndices: [1],
  });
  assert.equal(
    partialMessage,
    "1. 인증 방식: JWT.\n\n2. 데이터베이스: PostgreSQL.\n속도: 5\n확장성: 4\n\n운영 난이도는?",
  );

  // Starting q4 without its required field blocks submission until completed.
  const startedProgram = engine.changeValue(engine.applyProgram(undefined, source), "q4", "answers", { note: "보안 중요" });
  const startedComponents = engine.project(startedProgram).components;
  const startedById = new Map(startedComponents.map(c => [c.id, c]));
  const incompleteReadiness = evaluateBatch(startedById, layout.groups, layout.batch.targets, [], layout.batch.questions, {
    q1: { optionId: "jwt" },
  });
  assert.equal(incompleteReadiness.blocked, true);
  assert.deepEqual(incompleteReadiness.incompleteIds, ["q4"]);

  // Filling q3 and q4 allows full 4/4 submission.
  let fullProgram = engine.changeValue(startedProgram, "q3", "selected", "AWS");
  fullProgram = engine.changeValue(fullProgram, "q4", "answers", { owner: "민수", note: "보안 중요" });
  const fullComponents = engine.project(fullProgram).components;
  const fullById = new Map(fullComponents.map(c => [c.id, c]));
  const fullReadiness = evaluateBatch(fullById, layout.groups, layout.batch.targets, [], layout.batch.questions, {
    q1: { optionId: "session" },
    q2: { optionId: "sqlite" },
    qq: { promptIndices: [0, 1] },
  });
  assert.equal(fullReadiness.answeredCount, 4);
  assert.equal(fullReadiness.blocked, false);
  assert.equal(
    submissionMessage(fullComponents, BATCH_SUBMIT_ID, {
      included: fullReadiness.included,
      answers: fullReadiness.answers,
      promptIndices: fullReadiness.promptIndices,
    }),
    "1. 인증 방식: 세션.\n\n2. 데이터베이스: SQLite.\n\n3. 배포 환경: AWS\n\n4. 추가 요구사항\n담당자: 민수\n메모: 보안 중요\n\n마이그레이션 비용은?\n운영 난이도는?",
  );

  // Validation guards reject malformed batch payloads.
  assert.throws(() => submissionMessage(fullComponents, BATCH_SUBMIT_ID, { included: [] }));
  assert.throws(() => submissionMessage(fullComponents, BATCH_SUBMIT_ID, { included: ["q1", "q1"], answers: { q1: { optionId: "jwt" } } }));
  assert.throws(() => submissionMessage(fullComponents, BATCH_SUBMIT_ID, { included: ["unknown"] }));
  assert.throws(() => submissionMessage(fullComponents, BATCH_SUBMIT_ID, { included: ["q1"], answers: { q1: { optionId: "jwt" }, q2: { optionId: "pg", weights: { speed: 3, scale: 4 } } } }));
  assert.throws(() => submissionMessage(fullComponents, BATCH_SUBMIT_ID, { included: ["q1"], optionId: "jwt" }));
});

test("multiple questions in Tabs share a batch while single-question Tabs keep independent actions", () => {
  const tabbedQuestions = project([
    'q1 = GuidedChoice("인증",[["a","A","설명 A"],["b","B","설명 B"]])',
    'q2 = GuidedChoice("DB",[["c","C","설명 C"],["d","D","설명 D"]])',
    'root = Tabs("사전 질문",["1. 인증","2. DB"],[q1,q2])',
  ].join("\n"));
  const tabbedLayout = submissionLayout(new Map(tabbedQuestions.map(c => [c.id, c])));
  assert.deepEqual(tabbedLayout.batch?.targets, ["q1", "q2"]);
  assert.equal(
    submissionMessage(tabbedQuestions, BATCH_SUBMIT_ID, {
      answers: { q1: { optionId: "a" }, q2: { optionId: "d" } },
    }),
    "인증: A.\n\nDB: D.",
  );

  // A Button + InputForm across Tabs (like inline-actions.cjs) has only 1 question item -> no implicit batch.
  const mixedTabs = project([
    '$qty = 1',
    'qty = NumberInput("수량",$qty)',
    'btn = Button("수량 확인",["qty"])',
    '$a = {}',
    'form = InputForm("의견",[{id:"note",label:"메모",type:"text",required:true}],$a,"의견 확인")',
    'root = Tabs("도구",["수량","의견"],[Column([qty,btn]),form])',
  ].join("\n"));
  const mixedLayout = submissionLayout(new Map(mixedTabs.map(c => [c.id, c])));
  assert.equal(mixedLayout.batch, undefined);
});

test("explicit Button binds multiple decisions, nested Cards, inputs and follow-ups cleanly in OpenUI and A2UI", () => {
  const source = [
    '$note = "초안 반영"',
    'q1 = GuidedChoice("인증",[["jwt","JWT","토큰"],["session","세션","쿠키"]])',
    'q2 = GuidedChoice("DB",[["pg","PostgreSQL","관계형"],["sqlite","SQLite","로컬"]])',
    'note = TextArea("추가 메모",$note)',
    'qq = QuickQuestions(["예상 일정은?"])',
    'send = Button("답변 전달",["q1","q2","note","qq"])',
    'root = Column([Card("1단계",[q1]),Card("2단계",[q2]),note,qq,send])',
  ].join("\n");

  for (const backend of ["openui", "a2ui"] as const) {
    const program = engine.createProgram(source, backend, "explicit-batch");
    const components = engine.project(program).components;
    const layout = submissionLayout(new Map(components.map(c => [c.id, c])));
    assert.equal(layout.batch, undefined);
    assert.deepEqual(layout.groups.get("send")?.targets, ["q1", "q2"]);
    assert.deepEqual(layout.groups.get("send")?.fields, ["note"]);
    assert.equal(layout.groups.get("send")?.questions?.id, "qq");
    assert.equal(
      submissionMessage(components, "send", {
        answers: { q1: { optionId: "jwt" }, q2: { optionId: "pg" } },
        promptIndices: [0],
      }),
      "인증: JWT.\n\nDB: PostgreSQL.\n\n추가 메모: 초안 반영\n예상 일정은?",
    );
    assert.equal(
      submissionMessage(components, "send", {
        included: ["q2"],
        answers: { q2: { optionId: "sqlite" } },
      }),
      "DB: SQLite.\n\n추가 메모: 초안 반영",
    );
  }
});

test("work pane promote and submit preserve multi-question selections, commit all form drafts and enforce conflicts", async t => {
  const { repo } = await fixture(t);
  const source = [
    'q1 = GuidedChoice("인증",[["jwt","JWT","토큰"],["session","세션","쿠키"]])',
    '$env = ""',
    'q2 = ChoiceForm("배포",["AWS","Vercel"],$env)',
    '$a = {}',
    'q3 = InputForm("상세",[{id:"memo",label:"메모",type:"text",required:true}],$a)',
    'qq = QuickQuestions(["비용은?"])',
    'root = Column([q1,q2,q3,qq])',
  ].join("\n");

  const promoted = success(await repo.promote({
    agentId,
    operationId: "promote-multi",
    source,
    dataModel: { $env: "Vercel", $a: { memo: "초기 메모" } },
    selections: { q1: { optionId: "jwt" }, qq: { promptIndices: [0] } },
  }));
  assert.deepEqual(promoted.selections, { q1: { optionId: "jwt" }, qq: { promptIndices: [0] } });

  // Edit q3 draft in pane and test composer preview + direct send.
  let current = success(await repo.edit({
    agentId, surfaceId: promoted.surfaceId, componentId: "q3", prop: "answers",
    value: { memo: "확정 메모" }, expectedRevision: promoted.revision, operationId: "edit-q3",
  }));

  const sent: string[] = [];
  const send = async (message: string) => { sent.push(message); };
  const batchRequest: SubmitInput = {
    agentId,
    surfaceId: promoted.surfaceId,
    expectedRevision: current.revision,
    componentId: BATCH_SUBMIT_ID,
    operationId: "submit-all",
    included: ["q1", "q2", "q3"],
    answers: { q1: { optionId: "jwt" } },
    promptIndices: [0],
  };

  const preview = await repo.submit({ ...batchRequest, operationId: "preview-all", destination: "composer" }, send);
  assert.equal(preview.ok, true, preview.error);
  assert.equal(preview.message, "인증: JWT.\n\n배포: Vercel\n\n상세\n메모: 확정 메모\n\n비용은?");
  assert.deepEqual(sent, []);

  // Introduce a conflict on q3 and ensure batch submit refuses to send while q3 is included.
  const conflicted = success(await repo.mutate(agentId, {
    operation: "update", surfaceId: promoted.surfaceId, expectedRevision: current.revision,
    operationId: "agent-conflict", source: '$a = {memo:"에이전트 수정"}',
  }));
  assert.equal(conflicted.conflicts.length, 1);
  failure(await repo.submit({ ...batchRequest, expectedRevision: conflicted.revision, operationId: "blocked-conflict" }, send));
  assert.deepEqual(sent, []);

  // Resolve conflict keeping user's memo and deliver once (idempotent on retry).
  current = success(await repo.edit({
    agentId, surfaceId: promoted.surfaceId, componentId: "q3", prop: "answers",
    value: { memo: "확정 메모" }, expectedRevision: conflicted.revision, operationId: "resolve-q3", resolve: "user",
  }));
  const delivered = success(await repo.submit({ ...batchRequest, expectedRevision: current.revision }, send));
  success(await repo.submit({ ...batchRequest, expectedRevision: current.revision }, send));
  assert.deepEqual(sent, ["인증: JWT.\n\n배포: Vercel\n\n상세\n메모: 확정 메모\n\n비용은?"]);
  // Submitting committed both form drafts cleanly.
  assert.equal(delivered.revision, current.revision + 1);
  const read = await repo.read(agentId, promoted.surfaceId);
  assert.match(read!.source, /확정 메모/);
});

test("UI hides individual footers for multi-question surfaces and coordinates cross-block message batches", async () => {
  type Node = { type: string; children: Node[]; [key: string]: any };
  const native = { View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", Platform: { OS: "web" }, useWindowDimensions: () => ({ width: 500 }) };
  function element(type: string | Function, props: object | null, ...children: Node[]): Node {
    if (typeof type === "function") return type({ ...props, children: children.length === 1 ? children[0] : children });
    const items = children.length ? children : [(props as Node)?.children];
    return { type, ...props, children: items.flat(Infinity).filter(Boolean) as Node[] };
  }
  function load(name: string, modules: Record<string, unknown>, expose = "") {
    const source = readFileSync(new URL("../client/" + name + ".tsx", import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
      fileName: name + ".tsx",
      compilerOptions: {
        target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
        jsxFactory: "element", jsxFragmentFactory: "fragment",
      },
    });
    return runInNewContext(outputText + "\n" + expose + "\nexports", {
      exports: {}, element, fragment: "Fragment", require: (id: string) => modules[id],
    });
  }
  function nodes(root: Node): Node[] {
    return root?.children ? [root, ...root.children.flatMap(nodes)] : [];
  }
  function textOf(node: Node | string): string {
    return typeof node === "string" ? node : node.children.map(textOf).join("");
  }
  function texts(root: Node): string[] {
    return nodes(root).filter(n => n.type === "Text").map(textOf);
  }

  const host: design.Colors = {
    surface0: "#14171A", surface1: "#202427", surface2: "#303539", foreground: "#F0F2F4", foregroundMuted: "#9AA4AE",
    border: "#404648", accent: "#60A5FA", accentForeground: "#101418", statusSuccess: "#34D399", statusWarning: "#F59E0B", statusDanger: "#EF4444",
  };
  const values = { language: "ko", theme: "fieldwork", formDestination: "send" };
  const effects: (() => void)[] = [];
  const states: unknown[] = [];
  let cursor = 0;
  const resetHookCursor = () => { cursor = 0; };
  let activeContextValue: unknown = null;
  const delivered: [string, string][] = [];

  const choicesModule = await import("../shared/choices.ts");
  const formsModule = await import("../shared/forms.ts");
  const controlsModule = await import("../shared/controls.ts");

  const modules: Record<string, unknown> = {
    react: {
      memo: (c: Function) => c,
      createContext: (fallback: unknown) => ({
        Provider: ({ value, children }: any) => { activeContextValue = value; return element("Provider", null, children); },
        _default: fallback,
      }),
      useContext: () => activeContextValue,
      useCallback: (fn: Function) => fn,
      useState: (initial: unknown) => {
        const index = cursor++;
        if (index >= states.length) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (next: unknown) => {
          states[index] = typeof next === "function" ? (next as (prev: unknown) => unknown)(states[index]) : next;
        }];
      },
      useMemo: (init: Function) => init(),
      useRef: (initial: unknown) => {
        const index = cursor++;
        if (index >= states.length) states[index] = { current: initial };
        return states[index];
      },
      useEffect: (effect: () => void) => { effects.push(effect); },
    },
    "react-native": native,
    "./design": design,
    "./theme": theme,
    "./form-styles": styles,
    "@getpaseo/plugin/client": {
      useWorkspaceLayout: () => ({}),
      useSettings: () => ({ status: "ready", values }),
      useTranslation: () => ({ locale: "ko" }),
    },
    "@getpaseo/plugin/client/ui": { Select: "Select", Icon: "Icon" },
    "./appearance-settings": { usePluginPreferences: () => ({ settings: { status: "ready", values }, values, uiLang: "ko" }) },
    "./i18n": { settingsCopy: { en: { formSend: "Send", formComposer: "Add" }, ko: { formSend: "바로 전송", formComposer: "입력창에 추가" } } },
    "./surface-controller": { record: (value: object) => value, errorText: (e: unknown) => String(e) },
    "./form-delivery": {
      useFormDelivery: () => ({
        ready: true,
        destination: "send",
        async deliver(message: string, destination: string) { delivered.push([message, destination]); },
      }),
    },
    "./visuals": { Visual: ({ component }: any) => element("Text", null, component.props.text) },
    "./feedback": { HistoryBar: "HistoryBar" },
    "./field-controls": { ChoiceIndicator: "Indicator", ChoiceControl: "Choice", ValueTrack: "ValueTrack", FieldControl: "Field" },
    "./responsive": { bareControls: new Set(), groupSiblings: (items: string[]) => items.map(id => [id]) },
    "./field-draft": { useInputDraft: ({ remote }: any) => ({ value: remote, change: () => {}, dirty: false, conflict: false, error: "" }) },
    "../shared/forms": formsModule,
    "../shared/controls": controlsModule,
    "../shared/choices": choicesModule,
  };
  for (const id of ["motion", "presentation", "delivery-picker"]) modules["./" + id] = load(id, modules);
  const surfaceExports: Record<string, unknown> = {};
  modules["./surface-content"] = surfaceExports;
  modules["./batch-submit"] = load("batch-submit", modules);
  modules["./decisions"] = load("decisions", modules);
  modules["./form-controls"] = load("form-controls", modules);
  Object.assign(surfaceExports, load("surface-content", modules));

  // 1. Single surface with two GuidedChoice components renders ONE shared BatchActionFooter and suppresses individual buttons.
  const twoChoiceComponents = project([
    'q1 = GuidedChoice("1. 인증",[["jwt","JWT","토큰"],["session","세션","쿠키"]])',
    'q2 = GuidedChoice("2. DB",[["pg","PostgreSQL","관계형"],["sqlite","SQLite","파일"]])',
    'root = Column([q1,q2])',
  ].join("\n"));
  const submitted: [string, unknown, string][] = [];
  const renderTwo = (selections?: Record<string, unknown>, disableBatch = false) => {
    resetHookCursor();
    states.length = 0;
    effects.length = 0;
    return (surfaceExports.SurfaceContent as Function)({
      surface: { agentId, surfaceId, title: "Q", revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components: twoChoiceComponents, selections },
      trailingAction: element("Copy", null),
      disableBatch,
      context: {
        colors: host, pending: false, dirty: () => {}, anchor: () => {}, change: async () => true,
        submit: async (id: string, sel: unknown, dest: string) => { submitted.push([id, sel, dest]); return true; },
      },
    });
  };

  const emptyTree = renderTwo();
  assert.equal(nodes(emptyTree).filter(n => n.type === "Select").length, 1, "only the shared batch footer has a delivery picker");
  assert.equal(nodes(emptyTree).filter(n => n.type === "Copy").length, 1, "copy action sits once in the shared batch footer");
  assert.ok(texts(emptyTree).includes("0 / 2 답변됨"));
  assert.ok(texts(emptyTree).includes("모두 전달"));
  assert.ok(!texts(emptyTree).includes("선택 전달"), "individual submit buttons are hidden");

  const partialTree = renderTwo({ q1: { optionId: "jwt" } });
  assert.ok(texts(partialTree).includes("1 / 2 답변됨"));
  assert.ok(texts(partialTree).includes("선택한 1개 전달"));
  assert.ok(texts(partialTree).some(t => t.includes("1. 인증:") && t.includes("JWT")), "compact summary shows answered item");
  // Consecutive bundled questions inside Column get a subtle top hairline divider.
  assert.ok(nodes(partialTree).some(n => n.type === "View" && n.style?.borderTopWidth === 1 && n.style?.paddingTop >= 14));

  const fullTree = renderTwo({ q1: { optionId: "jwt" }, q2: { optionId: "pg" } });
  assert.ok(texts(fullTree).includes("2 / 2 답변 완료"));
  assert.ok(texts(fullTree).some(t => t.includes("2. DB:") && t.includes("PostgreSQL")));
  const sendButton = nodes(fullTree).find(n => n.accessibilityRole === "button" && n.accessibilityLabel === "모두 전달");
  assert.ok(sendButton && !sendButton.disabled);
  await sendButton.onPress();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0][0], BATCH_SUBMIT_ID);
  assert.deepEqual(JSON.parse(JSON.stringify(submitted[0][1])), { included: ["q1", "q2"], answers: { q1: { optionId: "jwt" }, q2: { optionId: "pg" } } });

  // Multi-question Tabs mark answered tabs with a checkmark while leaving unanswered tabs plain.
  const tabComponents = project([
    'q1 = GuidedChoice("인증",[["jwt","JWT","토큰"],["session","세션","쿠키"]])',
    'q2 = GuidedChoice("DB",[["pg","PostgreSQL","관계형"],["sqlite","SQLite","파일"]])',
    'root = Tabs("사전 질문",["1. 인증","2. DB"],[q1,q2])',
  ].join("\n"));
  resetHookCursor();
  states.length = 0;
  effects.length = 0;
  const tabTree = (surfaceExports.SurfaceContent as Function)({
    surface: { agentId, surfaceId, title: "Tabs", revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components: tabComponents, selections: { q1: { optionId: "jwt" } } },
    context: { colors: host, pending: false, dirty: () => {}, anchor: () => {}, change: async () => true, submit: async () => true },
  });
  const tabNodes = nodes(tabTree).filter(n => n.accessibilityRole === "tab");
  assert.equal(tabNodes.length, 2);
  assert.equal(tabNodes[0].accessibilityLabel, "1. 인증, 답변 완료");
  assert.equal(tabNodes[1].accessibilityLabel, "2. DB");
  assert.ok(texts(tabNodes[0]).includes("✓ 1. 인증"));
  assert.ok(texts(tabNodes[1]).includes("2. DB"));
  // Tabs frame their tab strip and panel content clearly so sibling questions outside Tabs cannot look nested inside.
  assert.ok(nodes(tabTree).some(n => {
    const flat = Array.isArray(n.style) ? Object.assign({}, ...n.style.flat(Infinity)) : n.style;
    return n.type === "View" && flat?.borderWidth === 1 && flat?.borderColor === host.border;
  }));

  // Settings theme preview with disableBatch keeps individual submit buttons.
  const previewTree = renderTwo(undefined, true);
  assert.equal(nodes(previewTree).filter(n => n.type === "Select").length, 2);
  assert.ok(!texts(previewTree).includes("0 / 2 답변됨"));

  // 2. Cross-block MessageBatchCoordinator combines answers from separate blocks in one AI reply.
  const block1 = project('root = GuidedChoice("1. 프레임워크",[["next","Next.js","SSR"],["vite","Vite","SPA"]])');
  const block2 = project('root = GuidedChoice("2. DB",[["pg","PostgreSQL","관계형"],["sqlite","SQLite","로컬"]])');
  const { MessageBatchCoordinator } = modules["./batch-submit"] as { MessageBatchCoordinator: Function };

  const reports = new Map<number, any>();
  const collectBlock = (components: SurfaceView["components"], selections: Record<string, unknown>, id: number) => {
    resetHookCursor();
    states.length = 0;
    effects.length = 0;
    (surfaceExports.SurfaceContent as Function)({
      surface: { agentId, surfaceId: "seg-" + id, title: "S", revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components, selections },
      externalBatch: true,
      trailingAction: element("Copy", null),
      onBatchReport: (state: unknown) => { reports.set(id, state); },
      context: { colors: host, pending: false, dirty: () => {}, anchor: () => {}, change: async () => true, submit: async () => true },
    });
    for (const run of effects) run();
  };

  collectBlock(block1, { root: { optionId: "next" } }, 0);
  collectBlock(block2, { root: { optionId: "pg" } }, 1);
  assert.equal(reports.get(0)?.unitCount, 1);
  assert.equal(reports.get(1)?.unitCount, 1);

  // Mount MessageBatchCoordinator, feed both segment reports, re-render and trigger its bottom submit action.
  states.length = 0;
  effects.length = 0;
  resetHookCursor();
  MessageBatchCoordinator({ agentId, colors: host, children: element("View", null) });
  const bridge = activeContextValue as { active: boolean; report: (id: number, state: unknown) => void };
  assert.equal(bridge.active, false);
  bridge.report(0, reports.get(0));
  // Single block must NOT activate cross-block bar.
  resetHookCursor();
  const oneBlockTree = MessageBatchCoordinator({ agentId, colors: host, children: element("View", null) });
  assert.equal((activeContextValue as { active: boolean }).active, false);
  assert.ok(!texts(oneBlockTree).includes("모두 전달"));

  // Second question block activates cross-block bar and combines both blocks on submit.
  Object.assign(values, {componentThemes:{byType:{InputForm:"glass"}}, componentSizes:{InputForm:"large"}});
  bridge.report(1, reports.get(1));
  resetHookCursor();
  const twoBlockTree = MessageBatchCoordinator({ agentId, colors: host, children: element("View", null) });
  assert.equal((activeContextValue as { active: boolean }).active, true);
  assert.ok(texts(twoBlockTree).includes("2 / 2 답변 완료"));
  assert.ok(texts(twoBlockTree).some(t => t.includes("1. 프레임워크:") && t.includes("Next.js")));
  assert.ok(texts(twoBlockTree).some(t => t.includes("2. DB:") && t.includes("PostgreSQL")));
  const combinedButton = nodes(twoBlockTree).find(n => n.accessibilityRole === "button" && n.accessibilityLabel === "모두 전달");
  assert.ok(combinedButton && !combinedButton.disabled);
  const buttonStyle = Object.assign({}, ...[combinedButton.style].flat(Infinity));
  assert.match(buttonStyle.backdropFilter, /blur/);
  assert.equal(buttonStyle.borderRadius, 999);
  assert.equal(buttonStyle.paddingVertical, design.sizeSpace({size:"large"}, 9));
  await combinedButton.onPress();
  assert.deepEqual(delivered, [["1. 프레임워크: Next.js.\n\n2. DB: PostgreSQL.", "send"]]);
});

test("system prompt and decision catalog guide agents to group multiple questions", () => {
  for (const hint of [buildHint(false), buildHint(true)]) {
    assert.match(hint, /multiple questions in one openui-lang block/i);
  }
  assert.match(engine.catalogHelp("decisions"), /share one combined submit/i);
});
