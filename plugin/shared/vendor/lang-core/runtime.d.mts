import { C as Store, N as Library, T as EvaluationContext, ct as ActionPlan, dt as ElementNode, l as QueryManager, m as McpClientLike, mt as OpenUIError, st as ActionEvent, t as ParsedRule, vt as ParseResult, y as reactive } from "./validation-BJ_gm9kL.mjs";

//#region src/runtime/renderer/actions.d.ts
/** A v0.1 action config: `{ type?, params? }`. */
interface ActionConfig {
  type?: string;
  params?: Record<string, any>;
}
/**
 * Trigger an action. Accepts either:
 * - ActionPlan (v0.5): runs steps sequentially (Run, Set, ToAssistant, OpenUrl, Reset, custom)
 * - Legacy action config (v0.1): { type?: string, params?: Record<string, any> }
 * - Nothing: fires ContinueConversation with the label
 */
type TriggerAction = (userMessage: string, formName?: string, action?: ActionPlan | ActionConfig) => Promise<void>;
//#endregion
//#region src/runtime/renderer/errors.d.ts
/** A component that failed to render, as an element boundary reports it. */
interface RenderFailure {
  component: string;
  error: unknown;
}
//#endregion
//#region src/runtime/renderer/state.d.ts
/** A component's default value, persisted once streaming finishes unless the user set one. */
interface DefaultValueRequest {
  formName?: string;
  componentType?: string;
  name: string;
  existingValue: unknown;
  defaultValue: unknown;
  /** Defaults to `false` (only local state, no message persistence). */
  shouldTriggerSaveCallback?: boolean;
}
//#endregion
//#region src/runtime/renderer/tools.d.ts
/**
 * What an app passes as a message's tool provider:
 * - a function map: `{ tool_name: async (args) => result }`
 * - an MCP client: any object with `callTool({ name, arguments })`
 * - null or undefined: no tools
 */
type ToolProviderInput = Record<string, (args: Record<string, unknown>) => Promise<unknown>> | McpClientLike | null;
//#endregion
//#region src/runtime/renderer/types.d.ts
/** What one message's runtime is created with. Getters are read live. */
interface RendererOptions {
  /** Fixed for the runtime's life: a new library needs a new runtime. */
  library: Library<any, any>;
  /** Restored state (`$`-keys are bindings, other keys forms); re-applied when its content changes. */
  initialState?: () => Record<string, unknown> | undefined;
  /** The app's tool provider; switching to or from null builds a new query manager. */
  toolProvider?: () => ToolProviderInput | undefined;
  /** The app's callbacks, read on every call. */
  callbacks?: () => RendererCallbacks;
}
interface RendererCallbacks {
  onAction?(event: ActionEvent): void;
  onStateUpdate?(state: Record<string, unknown>): void;
  /** Current errors; `[]` once they clear. Without it, one console.error. */
  onError?(errors: OpenUIError[]): void;
  /** The raw (unevaluated) parse result, once per new result. */
  onParseResult?(result: ParseResult | null): void;
}
/** What components read. Keeps its identity while text streams in. */
interface RendererView {
  /** Streaming, or a framed response not complete yet: components disable interactions. */
  readonly isStreaming: boolean;
  readonly store: Store;
  readonly queryManager: QueryManager;
  readonly evaluationContext: EvaluationContext;
  readonly triggerAction: TriggerAction;
  readonly getFieldValue: (formName: string | undefined, name: string) => unknown;
  readonly setFieldValue: (formName: string | undefined, componentType: string | undefined, name: string, value: unknown, shouldTriggerSaveCallback?: boolean) => void;
  /** Persist a component's default (call from an effect when its inputs change); gated inside. */
  readonly applyDefault: (request: DefaultValueRequest) => void;
}
/** What the renderer draws. */
interface RendererTree {
  readonly root: ElementNode | null;
  /** A query is waiting for generation or fetching. */
  readonly isQueryLoading: boolean;
  /** Failed queries: their fallback values must not be shown as current data. */
  readonly queryErrors: OpenUIError[];
}
interface RendererRuntime {
  /**
   * Memoized: returns the same objects while nothing changed; commit() acts on the latest render.
   * Read in a tracked scope.
   */
  render(response: string | null, isStreaming: boolean): {
    view: RendererView;
    tree: RendererTree;
  };
  /**
   * Client only: attach queries, listen to the store, commit. Before the first render it commits
   * nothing; the first commit() after render does, and only then listens for onStateUpdate.
   */
  mount(): void;
  /** After each render: sync state, queries, mutations, errors, parse result. Keyed; repeats are no-ops. */
  commit(): void;
  /** Release the store listeners and the query manager. */
  unmount(): void;
  /** Store and query notifications: render again. */
  subscribe(listener: () => void): () => void;
  /** Refetch the failed queries. */
  retry(): void;
  /** The current raw parse result (for action handlers). */
  getParseResult(): ParseResult | null;
  /** A boundary's render failure, or null when it rendered. Ignored while streaming. */
  setRenderError(owner: object, failure: RenderFailure | null): void;
  /** Server render only: deliver onParseResult and onError for the last render. */
  reportOnServer(): void;
}
//#endregion
//#region src/runtime/renderer/runtime.d.ts
declare function createRendererRuntime(options: RendererOptions): RendererRuntime;
//#endregion
//#region src/runtime/field-validator.d.ts
/** A form's field errors by field name. */
type FieldErrors = Record<string, string | undefined>;
/** Where a framework keeps the errors: read the current value, replace it (or update it). */
interface FieldErrorsCell {
  get(): FieldErrors;
  update(next: FieldErrors | ((prev: FieldErrors) => FieldErrors)): void;
}
/** Validation for one form; the errors live in the framework's own cell. */
interface FieldValidator {
  getFieldError(name: string): string | undefined;
  validateField(name: string, value: unknown, rules: ParsedRule[]): boolean;
  registerField(name: string, rules: ParsedRule[], getValue: () => unknown): void;
  unregisterField(name: string): void;
  validateForm(): boolean;
  clearFieldError(name: string): void;
}
declare function createFieldValidator(cell: FieldErrorsCell): FieldValidator;
//#endregion
//#region src/runtime/renders-same.d.ts
/**
 * True when two values render the same: equal plain data, with elements compared on what a
 * renderer reads (typeName, statementId, componentId, props). `partial` is skipped: the parser sets it on
 * every element of a pass, so it flips for finished elements while later ones stream.
 */
declare function rendersSame(a: unknown, b: unknown, depth?: number): boolean;
//#endregion
export { type ActionConfig, type DefaultValueRequest, type FieldErrors, type FieldErrorsCell, type FieldValidator, type RenderFailure, type RendererCallbacks, type RendererOptions, type RendererRuntime, type RendererTree, type RendererView, type ToolProviderInput, type TriggerAction, createFieldValidator, createRendererRuntime, reactive, rendersSame };
