import { z } from "zod";
import {
  autoClose, createLibrary, createParser, createStore, defineComponent,
  evaluateRoot, generateSystemPrompt, isElementNode, isReactiveAssign,
  mergeStatements, resolveStateField, split, tokenize,
} from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";

const todoItem = z.object({ id: z.string(), text: z.string(), done: z.boolean() }).strict();
const planItem = z.object({ id: z.string(), text: z.string(), date: z.string(), status: z.string() }).strict();
const comparisonRow = z.object({ name: z.string(), value: z.number() }).strict();

const schemas = {
  Chart: z.object({ title: z.string(), labels: z.array(z.string()), values: z.array(z.number()) }).strict(),
  Comparison: z.object({ title: z.string(), rows: z.array(comparisonRow) }).strict(),
  ChoiceForm: z.object({ title: z.string(), options: z.array(z.string()), selected: reactive(z.string()) }).strict(),
  Todo: z.object({ title: z.string(), items: reactive(z.array(todoItem)) }).strict(),
  Plan: z.object({ title: z.string(), items: reactive(z.array(planItem)) }).strict(),
  Calculator: z.object({ title: z.string(), quantity: reactive(z.number()), unitPrice: z.number() }).strict(),
};

const editableProps = {
  ChoiceForm: "selected", Todo: "items", Plan: "items", Calculator: "quantity",
};

const semanticComponents = Object.entries(schemas).map(([name, props]) =>
  defineComponent({ name, props, description: name, component: null }));
const column = defineComponent({
  name: "Column",
  props: z.object({
    children: z.array(z.union(semanticComponents.map(component => component.ref))),
  }).strict(),
  description: "A vertical list of components.",
  component: null,
});
const library = createLibrary({ components: [...semanticComponents, column], root: "Column" });
const parser = createParser(library.toJSONSchema());

const prompt = generateSystemPrompt({
  library: library.toSpec(),
  promptOptions: {
    bindings: true,
    toolCalls: false,
    editMode: true,
    inlineMode: false,
    builtinFunctions: false,
    additionalRules: [
      "Use Column only when multiple semantic components are needed; root can be a single semantic component.",
      "Use explicit statement IDs for independently edited components. Bind ChoiceForm.selected, Todo.items, Plan.items and Calculator.quantity to declared mutable $variables. When editing an existing surface, patch only changed statements or state variables and preserve existing component IDs.",
      'A data-only patch is valid without a root assignment, for example: $example = "new". Do not recreate the surface.',
    ],
  },
});

function failure(...errors) {
  return { ok: false, errors: errors.map(error => String(error)) };
}

function outputSource(raw) {
  // The generated prompt requests raw OpenUI Lang. For completeness, recognize
  // the official merge parser's optional fenced input when it contains only code.
  const stripped = raw.trim();
  const fenced = stripped.match(/^```(?:openui-lang)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  if (fenced) return fenced[1];
  return stripped;
}

function parseStatementIds(source) {
  return split(tokenize(source)).map(statement => statement.id);
}

function evaluateSnapshot(parsed, persistedState) {
  const errors = [];
  const store = createStore();
  store.initialize(parsed.stateDeclarations, persistedState);
  const ctx = {
    getState: name => store.get(name),
    resolveRef: () => undefined,
    reportError: message => errors.push(message),
  };
  const evaluated = evaluateRoot(parsed, { ctx, library, store, errors });
  const components = [];
  const bindings = new Map();
  const visited = new Set();

  function visit(node) {
    if (!isElementNode(node)) {
      errors.push("Invalid reachable component");
      return;
    }
    const id = node.componentId ?? node.statementId;
    if (!id || visited.has(id)) {
      errors.push("Missing or duplicate reachable component ID");
      return;
    }
    visited.add(id);
    if (node.typeName === "Column") {
      if (!Array.isArray(node.props.children) || !node.props.children.length) {
        errors.push("Column children must be nonempty");
        return;
      }
      for (const child of node.props.children) visit(child);
      return;
    }
    const schema = schemas[node.typeName];
    if (!schema) {
      errors.push("Unexpected component type " + node.typeName);
      return;
    }
    const props = {};
    for (const [key, value] of Object.entries(node.props)) {
      if (!isReactiveAssign(value)) {
        props[key] = value;
        continue;
      }
      const field = resolveStateField(
        key, value, store, ctx, () => undefined, () => {},
      );
      props[key] = field.value;
      bindings.set(JSON.stringify([id, key]), { field, target: value.target });
    }
    const mutable = editableProps[node.typeName];
    if (mutable && !bindings.has(JSON.stringify([id, mutable]))) {
      errors.push(`${node.typeName}.${mutable} must bind a declared mutable variable`);
    }
    const checked = schema.safeParse(props);
    if (!checked.success) {
      errors.push(`${node.typeName} ${id}: ${checked.error.message}`);
      return;
    }
    if (node.typeName === "Calculator") props.total = props.quantity * props.unitPrice;
    components.push({ id, type: node.typeName, props });
  }

  if (!evaluated) errors.push("No evaluated root");
  else visit(evaluated);

  return {
    errors: errors.map(error => typeof error === "string" ? error : error.message),
    snapshot: { components, state: structuredClone(store.getSnapshot()) },
    bindings, store,
  };
}

function parseProgram(source, state) {
  const parsed = parser.parse(source);
  const { incomplete, unresolved, orphaned, errors } = parsed.meta;
  const problems = errors.map(error => error.message);
  if (incomplete) problems.push("Incomplete OpenUI source");
  if (unresolved.length) problems.push("Unresolved references: " + unresolved.join(", "));
  if (orphaned.length) problems.push("Unreachable statements: " + orphaned.join(", "));
  if (parsed.queryStatements.length || parsed.mutationStatements.length) {
    problems.push("Tool calls are not in the benchmark catalog");
  }
  if (problems.length) return failure(...problems);
  const evaluated = evaluateSnapshot(parsed, state);
  if (evaluated.errors.length) return failure(...evaluated.errors);
  return { ok: true, parsed, evaluated, errors: [], snapshot: evaluated.snapshot };
}

export function createSession() {
  let source = "";
  let current = null;

  function apply(raw) {
    try {
      const patch = outputSource(raw);
      if (!patch || autoClose(patch).wasIncomplete) return failure("Empty or incomplete response");
      const patchStatements = split(tokenize(patch));
      const patchIds = patchStatements.map(statement => statement.id);
      let end = 0;
      for (const statement of patchStatements) {
        if (patch.slice(end, statement.start).trim()) return failure("Unparsed text outside OpenUI statements");
        end = statement.end;
      }
      if (patch.slice(end).trim()) return failure("Unparsed text outside OpenUI statements");
      if (!patchIds.length) return failure("No OpenUI statements in response");
      const nextSource = mergeStatements(source, patch);
      if (!nextSource) return failure("Empty OpenUI program");
      // Official merge may garbage-collect unused statements. A declared new
      // component that did not survive the merge must not silently score as success.
      const nextIds = new Set(parseStatementIds(nextSource));
      const previousIds = new Set(parseStatementIds(source));
      for (const id of patchIds) {
        if (!nextIds.has(id) && !previousIds.has(id)) {
          return failure("Unreachable new statement: " + id);
        }
      }
      const preserved = structuredClone(current?.snapshot.state ?? {});
      // A patch explicitly changing a variable definition updates that variable.
      // User edits to all other variables survive the merge.
      for (const id of patchIds) if (id.startsWith("$")) delete preserved[id];
      const result = parseProgram(nextSource, preserved);
      if (!result.ok) return result;
      if (nextSource === source && JSON.stringify(result.snapshot) === JSON.stringify(current?.snapshot)) {
        return failure("No change to OpenUI surface");
      }
      source = nextSource;
      current = result;
      return { ok: true, errors: [], snapshot: structuredClone(current.snapshot) };
    } catch (error) {
      return failure(error.message);
    }
  }

  function edit(componentId, prop, value) {
    try {
      if (!current) return failure("No active surface");
      const key = JSON.stringify([componentId, prop]);
      if (!current.evaluated.bindings.has(key)) return failure("No reactive binding for " + componentId + "." + prop);
      const candidate = parseProgram(source, current.snapshot.state);
      if (!candidate.ok) return candidate;
      const binding = candidate.evaluated.bindings.get(key);
      binding.field.setValue(value);
      const result = parseProgram(source, candidate.evaluated.store.getSnapshot());
      if (!result.ok) return result;
      current = result;
      return { ok: true, errors: [], snapshot: structuredClone(current.snapshot) };
    } catch (error) {
      return failure(error.message);
    }
  }

  return {
    prompt, apply, edit,
    snapshot: () => current ? structuredClone(current.snapshot) : null,
    context: () => current ? JSON.stringify(current.snapshot.state) : "",
  };
}

export const diagnostics = {
  sdk: "@openuidev/lang-core 1.3.0",
  parser: "createParser + mergeStatements + evaluateRoot + createStore + resolveStateField",
  format: "raw OpenUI Lang, editMode=true, bindings=true",
};



