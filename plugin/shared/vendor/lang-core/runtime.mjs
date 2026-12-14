import { C as evaluate, N as ACTION_STEPS, a as createStore, d as evaluateRoot, f as enrichErrors, h as createStreamingParser, i as validate, j as parseMessage, k as isElementNode, l as extractToolResult, nt as reactive, o as createQueryManager, s as ToolNotFoundError } from "./validation-DR80_YwZ.mjs";
//#region src/runtime/renderer/actions.ts
/**
* Ported from react-lang 1.2.0 hooks/useOpenUIState.ts.
*/
function createTriggerAction({ bundleBlocked, queryManager, evaluationContext, store, actions, getFormPayload, onAction, getParseResult }) {
	return async (userMessage, formName, action) => {
		if (bundleBlocked) return;
		const handler = onAction();
		if (action && !("steps" in action)) {
			const formPayload = getFormPayload(formName);
			const actionType = action.type || "continue_conversation";
			if (actions && Object.prototype.hasOwnProperty.call(actions, actionType)) return;
			const params = { ...action.params || {} };
			if (action.url) params.url = action.url;
			if (action.context) params.context = action.context;
			handler?.({
				type: actionType,
				params,
				humanFriendlyMessage: userMessage,
				formState: formPayload,
				formName
			});
			return;
		}
		const actionPlan = action;
		if (actionPlan?.steps) {
			for (const step of actionPlan.steps) switch (step.type) {
				case ACTION_STEPS.Run:
					if (step.refType === "mutation") {
						const mn = getParseResult()?.mutationStatements?.find((m) => m.statementId === step.statementId);
						const evaluatedArgs = mn?.argsAST ? evaluate(mn.argsAST, evaluationContext) : {};
						if (!await queryManager.fireMutation(step.statementId, evaluatedArgs)) return;
					} else queryManager.invalidate([step.statementId]);
					break;
				case ACTION_STEPS.ToAssistant:
					handler?.({
						type: "continue_conversation",
						params: step.context !== void 0 ? { context: step.context } : {},
						humanFriendlyMessage: step.message,
						formState: getFormPayload(formName),
						formName
					});
					break;
				case ACTION_STEPS.OpenUrl:
					handler?.({
						type: "open_url",
						params: { url: step.url },
						humanFriendlyMessage: "",
						formState: getFormPayload(formName),
						formName
					});
					break;
				case "custom_action":
					handler?.({
						type: step.name,
						params: step.params,
						humanFriendlyMessage: "",
						formState: getFormPayload(formName),
						formName
					});
					break;
				case ACTION_STEPS.Set: {
					if (!step.valueAST) {
						console.warn(`[openui] Set action for ${step.target} has no valueAST — skipping`);
						break;
					}
					const value = evaluate(step.valueAST, evaluationContext);
					store.set(step.target, value);
					break;
				}
				case ACTION_STEPS.Reset: {
					const decls = getParseResult()?.stateDeclarations ?? {};
					for (const target of step.targets) store.set(target, decls[target] ?? null, { pristine: true });
					break;
				}
			}
			return;
		}
		handler?.({
			type: "continue_conversation",
			params: {},
			humanFriendlyMessage: userMessage,
			formState: getFormPayload(formName),
			formName
		});
	};
}
//#endregion
//#region src/runtime/renderer/errors.ts
function renderErrorOf({ component, error }) {
	return {
		source: "runtime",
		code: "render-error",
		component,
		message: `Component ${component} render failed: ${error instanceof Error ? error.message : String(error)}`
	};
}
const RELIABILITY_DOCS_URL = "https://www.openui.com/docs/openui-lang/reliability";
function formatErrorsMessage(errors) {
	const lines = errors.map((error) => `  - ${error.source}/${error.code}: ${error.message}`);
	return [
		`[openui] Rendered with ${errors.length} error${errors.length === 1 ? "" : "s"}:`,
		...lines,
		`See ${RELIABILITY_DOCS_URL} for how to fix and prevent these errors.`
	].join("\n");
}
function createErrorReporter() {
	let lastErrorKey = "";
	const renderErrors = /* @__PURE__ */ new Map();
	const failedWhileStreaming = /* @__PURE__ */ new Set();
	const afterStream = /* @__PURE__ */ new Set();
	return {
		report(input, onError) {
			if (input.isStreaming) {
				if (lastErrorKey !== "") {
					lastErrorKey = "";
					onError?.([]);
				}
				return;
			}
			const errors = [];
			const { parseError, result, library, response } = input;
			if (parseError) errors.push(parseError);
			if (response && !result?.meta.statementCount && !parseError) errors.push({
				source: "parser",
				code: "parse-failed",
				message: "Response could not be parsed as valid openui-lang",
				hint: `The entire response must be valid openui-lang code starting with root = ${library.root ?? "Root"}(...)`
			});
			if (result?.meta.errors.length) errors.push(...enrichErrors(result.meta.errors, library.toJSONSchema(), Object.keys(library.components)));
			errors.push(...input.runtimeErrors);
			for (const [owner, error] of renderErrors) if (input.settled || !afterStream.has(owner)) errors.push(error);
			if (input.settled) afterStream.clear();
			errors.push(...input.queryErrors ?? []);
			const errorKey = JSON.stringify(errors);
			if (errorKey === lastErrorKey) return;
			lastErrorKey = errorKey;
			if (onError) onError(errors);
			else if (errors.length > 0) console.error(formatErrorsMessage(errors));
		},
		setRenderError(owner, failure, isStreaming) {
			if (!failure) {
				failedWhileStreaming.delete(owner);
				afterStream.delete(owner);
				return renderErrors.delete(owner);
			}
			if (isStreaming) {
				failedWhileStreaming.add(owner);
				afterStream.delete(owner);
				return renderErrors.delete(owner);
			}
			if (failedWhileStreaming.delete(owner)) afterStream.add(owner);
			const error = renderErrorOf(failure);
			if (renderErrors.get(owner)?.message === error.message) return false;
			renderErrors.set(owner, error);
			return true;
		},
		clearRenderErrors() {
			renderErrors.clear();
			failedWhileStreaming.clear();
			afterStream.clear();
		}
	};
}
//#endregion
//#region src/runtime/renderer/functions.ts
/** Library functions: the schema's entries plus each `fn`, for the evaluator. */
function libraryFunctions(schema, functions) {
	return Object.fromEntries(Object.entries(schema.functions ?? {}).flatMap(([name, s]) => {
		const fn = functions?.[name]?.fn;
		return fn ? [[name, {
			...s,
			fn
		}]] : [];
	}));
}
//#endregion
//#region src/runtime/renderer/memo.ts
function sameDeps(a, b) {
	if (!a || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
	return true;
}
/** One memo slot: `compute` runs again only when a dependency changed. */
function slot() {
	let deps = null;
	let value;
	return (next, compute) => {
		if (sameDeps(deps, next)) return value;
		value = compute();
		deps = next;
		return value;
	};
}
/**
* One commit step: runs `run` when its key changed. Unlike `slot`, it holds no value and records
* the key before running, so a step that throws is not retried with the same key.
*/
function step() {
	let key = null;
	return (next, run) => {
		if (sameDeps(key, next)) return;
		key = next;
		run();
	};
}
//#endregion
//#region src/runtime/renderer/response.ts
/** Ported from react-lang 1.2.0 responseBundle.ts. */
const SCRIPTS = "]]>openui:scripts";
const CONTENT_LINE = /^\]\]>openui:content(?:\?.*)?\r?$(\n?)/m;
const BARE_SCRIPTS = /^\]\]>openui:scripts(?=\?|\r?$)/gm;
function markerIndex(text) {
	if (!text.includes("]]>")) return -1;
	let quote = "";
	let escaped = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quote) {
			if (escaped) escaped = false;
			else if (c === "\\") escaped = true;
			else if (c === quote) quote = "";
		} else if (c === "#" || c === "/" && text[i + 1] === "/") {
			const newline = text.indexOf("\n", i);
			if (newline < 0) return -1;
			i = newline;
		} else if (c === "\"" || c === "'") quote = c;
		else if (text.startsWith("]]>", i)) return i;
	}
	return -1;
}
function readScripts(header, payload) {
	try {
		const { count } = JSON.parse(header);
		const values = JSON.parse(payload);
		if (!Array.isArray(values) || !Number.isSafeInteger(count) || count !== values.length) return null;
		const names = /* @__PURE__ */ new Set();
		for (const script of values) {
			if (!script || typeof script.name !== "string" || !script.name || typeof script.code !== "string" || names.has(script.name)) return null;
			names.add(script.name);
		}
		return {
			names,
			revision: JSON.stringify(values.map((script) => ({
				name: script.name,
				code: script.code
			})).sort((a, b) => a.name.localeCompare(b.name)))
		};
	} catch {
		return null;
	}
}
/** Reads an OpenUI Cloud response: a stored message (see parseMessage) plus its scripts section. */
function parseResponseBundle(response, streaming) {
	const text = response ?? "";
	const line = CONTENT_LINE.exec(text);
	const framed = !!line && (!streaming || line[1] === "\n");
	const { content, end } = parseMessage(text.replace(BARE_SCRIPTS, "$& "), { streaming });
	let program = content;
	let section = false;
	let scripts = null;
	const at = markerIndex(program);
	if (at >= 0 && program.startsWith(SCRIPTS, at)) {
		section = true;
		const newline = program.indexOf("\n", at);
		let to = program.length;
		if (newline >= 0) {
			const next = markerIndex(program.slice(newline + 1));
			if (next >= 0) to = newline + 1 + next;
			scripts = readScripts(program.slice(at + 17, newline), program.slice(newline + 1, to));
		}
		const before = at > 0 ? program.slice(0, at).replace(/\r?\n$/, "") : "";
		const after = program.slice(to);
		program = after ? `${before}\n${after}` : before;
	}
	if (!framed && !section && !end) return {
		program,
		scripts: /* @__PURE__ */ new Set(),
		complete: true,
		isBundle: false,
		error: void 0
	};
	const error = section && !scripts ? "Invalid scripts bundle" : void 0;
	return {
		program,
		scripts: scripts?.names ?? /* @__PURE__ */ new Set(),
		complete: !error && (end || !streaming || !framed),
		isBundle: true,
		error: streaming ? void 0 : error,
		...scripts?.names.size ? { scriptRevision: scripts.revision } : {}
	};
}
//#endregion
//#region src/runtime/renderer/state.ts
/** Unwrap { value, componentType } wrapper from form field entries. Returns raw value. */
function unwrapFieldValue(v) {
	if (v && typeof v === "object" && !Array.isArray(v) && "value" in v) return v.value;
	return v;
}
/** Field reads and writes over the store. `onStateUpdate` is read live on every write. */
function createFieldAccess(store, onStateUpdate) {
	return {
		getFieldValue(formName, name) {
			if (!formName) return unwrapFieldValue(store.get(name));
			const formData = store.get(formName);
			if (!formData || typeof formData !== "object" || Array.isArray(formData)) return void 0;
			return unwrapFieldValue(formData[name]);
		},
		setFieldValue(formName, componentType, name, value, shouldTriggerSaveCallback = true) {
			const wrapped = {
				value,
				componentType
			};
			if (!formName) store.set(name, wrapped);
			else {
				const raw = store.get(formName);
				const formData = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
				store.set(formName, {
					...formData,
					[name]: wrapped
				});
			}
			if (shouldTriggerSaveCallback) onStateUpdate()?.(store.getSnapshot());
		},
		getFormPayload(formName) {
			if (formName) {
				const raw = store.get(formName);
				if (raw && typeof raw === "object" && !Array.isArray(raw)) return { [formName]: raw };
			}
			return store.getSnapshot();
		}
	};
}
/** The set-default rule, gated on what components see as streaming (`blocked`). */
function createApplyDefault(blocked, setFieldValue) {
	return ({ formName, componentType, name, existingValue, defaultValue, shouldTriggerSaveCallback = false }) => {
		if (!blocked && existingValue === void 0 && defaultValue !== void 0) setFieldValue(formName, componentType, name, defaultValue, shouldTriggerSaveCallback);
	};
}
function createStoreLifecycle() {
	let initializing = false;
	let initKey = Symbol();
	let lastInitSnapshot = null;
	return {
		initialize(store, stateDeclarations, initialState) {
			if (!stateDeclarations && !initialState) return;
			const key = `${JSON.stringify(stateDeclarations)}::${JSON.stringify(initialState)}`;
			if (initKey === key) return;
			initKey = key;
			initializing = true;
			const bindingDefaults = {};
			if (initialState) for (const [key, value] of Object.entries(initialState)) if (key.startsWith("$")) bindingDefaults[key] = value;
			else store.set(key, value);
			store.initialize(stateDeclarations ?? {}, bindingDefaults);
			initializing = false;
		},
		listen(store, onStateUpdate) {
			lastInitSnapshot = store.getSnapshot();
			return store.subscribe(() => {
				const currentSnapshot = store.getSnapshot();
				if (initializing || currentSnapshot === lastInitSnapshot) return;
				lastInitSnapshot = null;
				onStateUpdate()?.(currentSnapshot);
			});
		}
	};
}
//#endregion
//#region src/runtime/renderer/tools.ts
/** Ported from react-lang 1.2.0 Renderer.tsx. */
/**
* One tool provider per message: its identity never changes, so the query manager keeps its cached
* results. Each call reads the app's provider through `read`, so a function map updated in place, a
* new closure or a different provider object is used by the next fetch without a refetch.
*/
function createToolProvider(read) {
	return { async callTool(toolName, args) {
		const input = read();
		if (input == null) throw new Error("[openui] toolProvider is null");
		if (typeof input.callTool === "function") return extractToolResult(await input.callTool({
			name: toolName,
			arguments: args
		}));
		const map = input;
		const fn = map[toolName];
		if (!fn) throw new ToolNotFoundError(toolName, Object.keys(map));
		return fn(args);
	} };
}
//#endregion
//#region src/runtime/renderer/runtime.ts
/**
* Ported from react-lang 1.2.0 hooks/useOpenUIState.ts and Renderer.tsx.
*
* One runtime per message. It owns every gate (blocked, bundle, streaming) and every lifetime
* (store, query manager, error list). Views call it; they never branch on its state.
* `__tests__/headless.ts` is the reference driver.
*/
/** The response's parse: the result, and the parser failure when it crashed. */
function parse(parser, bundle, isStreaming) {
	let parseError = bundle.error ? {
		source: "parser",
		code: "parse-failed",
		message: bundle.error
	} : null;
	if (!bundle.program) return {
		result: null,
		parseError
	};
	try {
		return {
			result: parser.set(bundle.program, !isStreaming),
			parseError
		};
	} catch (e) {
		parseError = {
			source: "parser",
			code: "parse-exception",
			message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}`,
			hint: "The response may contain syntax the parser cannot handle"
		};
		return {
			result: null,
			parseError
		};
	}
}
const queryErrorsOf = (snapshot) => snapshot.__openui_errors.filter((error) => error.source === "query");
function createRendererRuntime(options) {
	const { library } = options;
	const callbacks = () => options.callbacks?.() ?? {};
	const onStateUpdate = () => callbacks().onStateUpdate;
	const schema = library.toJSONSchema();
	const parser = createStreamingParser(schema, library.root);
	const functions = libraryFunctions(schema, library.functions);
	const store = createStore();
	const fields = createFieldAccess(store, onStateUpdate);
	const toolProvider = createToolProvider(() => options.toolProvider?.());
	const lifecycle = createStoreLifecycle();
	const reporter = createErrorReporter();
	let settled = {
		revision: null,
		names: /* @__PURE__ */ new Set()
	};
	let runtimeErrors = [];
	let last = null;
	let lastOut = null;
	let committedOut = null;
	const memo = {
		bundle: slot(),
		parsed: slot(),
		queryManager: slot(),
		context: slot(),
		scriptDeps: slot(),
		trigger: slot(),
		applyDefault: slot(),
		view: slot(),
		evaluated: slot(),
		queryErrors: slot(),
		tree: slot(),
		out: slot()
	};
	/** Unmemoized prop evaluation. */
	function evaluateTree(frame) {
		const { result } = frame;
		if (!result?.root && !result?.rootExpression) return {
			root: result?.root ?? null,
			result,
			runtimeErrors
		};
		const errors = [];
		const evalCtx = {
			ctx: frame.view.evaluationContext,
			library,
			store,
			errors
		};
		try {
			const evaluatedRoot = evaluateRoot(result, evalCtx);
			runtimeErrors = errors;
			return {
				root: evaluatedRoot,
				result: {
					...result,
					root: evaluatedRoot
				},
				runtimeErrors
			};
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			errors.push({
				source: "runtime",
				code: "runtime-error",
				message: `Prop evaluation failed: ${msg}`
			});
			runtimeErrors = errors;
			return {
				root: result.root,
				result,
				runtimeErrors
			};
		}
	}
	let evaluatedSnapshots = null;
	function evaluateFrame(frame) {
		const { queryManager, evaluationContext } = frame.view;
		const snapshot = queryManager.getSnapshot();
		evaluatedSnapshots = {
			store: store.getSnapshot(),
			queries: snapshot
		};
		const evaluated = memo.evaluated([
			frame.result,
			evaluationContext,
			store.getSnapshot(),
			snapshot
		], () => evaluateTree(frame));
		const isQueryLoading = snapshot.__openui_loading.length > 0 || frame.inputStreaming && frame.bundleBlocked && (frame.result?.queryStatements.length ?? 0) > 0;
		const queryErrors = memo.queryErrors([snapshot], () => queryErrorsOf(snapshot));
		return {
			evaluated,
			tree: memo.tree([
				evaluated,
				isQueryLoading,
				queryErrors
			], () => ({
				root: evaluated.root,
				isQueryLoading,
				queryErrors
			})),
			snapshot
		};
	}
	function render(response, isStreaming) {
		const bundle = memo.bundle([response, isStreaming], () => parseResponseBundle(response, isStreaming));
		const blocked = isStreaming || !bundle.complete || !!bundle.error;
		const bundleBlocked = bundle.isBundle && blocked;
		if (!blocked) settled = {
			revision: "scriptRevision" in bundle ? bundle.scriptRevision ?? null : null,
			names: bundle.scripts
		};
		const scripts = settled;
		const parsed = memo.parsed([
			bundle.program,
			bundle.error,
			isStreaming
		], () => parse(parser, bundle, isStreaming));
		const provider = options.toolProvider?.() != null ? toolProvider : null;
		const queryManager = memo.queryManager([provider], () => createQueryManager(provider));
		const evaluationContext = memo.context([queryManager], () => ({
			getState: (name) => unwrapFieldValue(store.get(name)),
			resolveRef: (name) => {
				const mutResult = queryManager.getMutationResult(name);
				if (mutResult) return mutResult;
				return queryManager.getResult(name);
			},
			functions,
			actions: schema.actions
		}));
		const scriptDeps = memo.scriptDeps([scripts.revision, scripts.names], () => {
			const { revision, names } = scripts;
			return (toolName) => names.has(toolName) ? { __openuiScriptRevision: revision } : void 0;
		});
		const triggerAction = memo.trigger([
			bundleBlocked,
			queryManager,
			evaluationContext
		], () => createTriggerAction({
			bundleBlocked,
			queryManager,
			evaluationContext,
			store,
			actions: schema.actions,
			getFormPayload: fields.getFormPayload,
			onAction: () => callbacks().onAction,
			getParseResult: () => last?.result ?? null
		}));
		const applyDefault = memo.applyDefault([blocked], () => createApplyDefault(blocked, fields.setFieldValue));
		const view = {
			isStreaming: blocked,
			store,
			queryManager,
			evaluationContext,
			triggerAction,
			getFieldValue: fields.getFieldValue,
			setFieldValue: fields.setFieldValue,
			applyDefault
		};
		const inputs = {
			view: memo.view(Object.values(view), () => view),
			program: bundle.program,
			result: parsed.result,
			parseError: parsed.parseError,
			inputStreaming: isStreaming,
			bundleBlocked,
			scriptDeps,
			initialState: options.initialState?.()
		};
		const { evaluated, tree, snapshot } = evaluateFrame(inputs);
		const frame = {
			...inputs,
			evaluated,
			querySnapshot: snapshot
		};
		last = frame;
		lastOut = memo.out([tree, ...Object.values(frame)], () => ({
			view: frame.view,
			tree
		}));
		return lastOut;
	}
	let mounted = false;
	const listeners = /* @__PURE__ */ new Set();
	const notify = () => {
		for (const listener of [...listeners]) listener();
	};
	let attached = null;
	let releaseStore = null;
	let stopListening = null;
	const steps = {
		initState: step(),
		syncQueries: step(),
		syncMutations: step(),
		errors: step(),
		parseResult: step()
	};
	function reconcileQueries(queryManager) {
		if (attached?.queryManager === queryManager) return;
		attached?.release();
		queryManager.activate();
		const unsubscribe = queryManager.subscribe(notify);
		attached = {
			queryManager,
			release: () => {
				unsubscribe();
				queryManager.dispose();
			}
		};
	}
	const deliverParseResult = (frame) => callbacks().onParseResult?.(frame.result);
	function commit() {
		const frame = last;
		if (!mounted || !frame) return;
		try {
			commitFrame(frame);
		} finally {
			if (mounted && !stopListening) stopListening = lifecycle.listen(store, onStateUpdate);
		}
	}
	function commitFrame(frame) {
		const { view, result } = frame;
		reconcileQueries(view.queryManager);
		steps.initState([result?.stateDeclarations, frame.initialState], () => lifecycle.initialize(store, result?.stateDeclarations, frame.initialState));
		steps.syncQueries([
			view.isStreaming,
			result?.queryStatements,
			view.queryManager,
			view.evaluationContext,
			frame.scriptDeps,
			store.getSnapshot()
		], () => {
			if (view.isStreaming) return;
			view.queryManager.evaluateStatements(result?.queryStatements ?? [], view.evaluationContext, { extraDeps: frame.scriptDeps });
		});
		steps.syncMutations([
			view.isStreaming,
			result?.mutationStatements,
			view.evaluationContext,
			view.queryManager
		], () => {
			if (view.isStreaming) return;
			const nodes = (result?.mutationStatements ?? []).map((mn) => ({
				statementId: mn.statementId,
				toolName: mn.toolAST ? evaluate(mn.toolAST, view.evaluationContext) : ""
			}));
			view.queryManager.registerMutations(nodes);
		});
		committed = frame;
		committedOut = lastOut;
		steps.errors([
			frame.inputStreaming,
			frame.program,
			result,
			frame.evaluated.result,
			frame.querySnapshot
		], () => reportFor(frame));
		if (reportSkipped) {
			reportSkipped = false;
			reportFor(frame);
		}
		steps.parseResult([result], () => deliverParseResult(frame));
	}
	/** A query the render read before it was registered (its reference read null) is registered now. */
	function registeredSinceRender(frame) {
		const read = frame.querySnapshot;
		const now = frame.view.queryManager.getSnapshot();
		if (now === read) return false;
		return (frame.result?.queryStatements ?? []).some(({ statementId }) => !(statementId in read) && statementId in now);
	}
	/** The commit's error report for `frame`, also re-run when render errors change. */
	function reportFor(frame) {
		reporter.report({
			response: frame.program,
			isStreaming: frame.inputStreaming,
			result: frame.result,
			library,
			parseError: frame.parseError,
			runtimeErrors: frame.evaluated.runtimeErrors,
			queryErrors: frame.querySnapshot.__openui_errors,
			settled: !registeredSinceRender(frame)
		}, callbacks().onError);
	}
	let committed = null;
	let reportQueued = false;
	let reportSkipped = false;
	function renderErrorsChanged() {
		if (!mounted || reportQueued) return;
		reportQueued = true;
		queueMicrotask(() => {
			reportQueued = false;
			if (!mounted || !committed) return;
			if (lastOut !== committedOut) reportSkipped = true;
			else reportFor(committed);
		});
	}
	function mount() {
		if (mounted) return;
		mounted = true;
		releaseStore = store.subscribe(notify);
		if (last && evaluatedSnapshots && (evaluatedSnapshots.store !== store.getSnapshot() || evaluatedSnapshots.queries !== last.view.queryManager.getSnapshot())) notify();
		commit();
	}
	function unmount() {
		if (!mounted) return;
		mounted = false;
		attached?.release();
		attached = null;
		steps.syncQueries = step();
		steps.syncMutations = step();
		stopListening?.();
		stopListening = null;
		releaseStore?.();
		releaseStore = null;
		committed = null;
		committedOut = null;
		reportSkipped = false;
		reporter.clearRenderErrors();
	}
	return {
		render,
		mount,
		commit,
		unmount,
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		retry() {
			if (!last || last.bundleBlocked) return;
			const { queryManager } = last.view;
			queryManager.invalidate(queryErrorsOf(queryManager.getSnapshot()).map((e) => e.statementId));
		},
		getParseResult: () => last?.result ?? null,
		setRenderError(owner, failure) {
			if (reporter.setRenderError(owner, failure, !!last?.inputStreaming)) renderErrorsChanged();
		},
		reportOnServer() {
			if (!last) return;
			deliverParseResult(last);
			reportFor(last);
		}
	};
}
//#endregion
//#region src/runtime/field-validator.ts
/** Ported from react-lang 1.2.0 hooks/useFormValidation.ts. */
function createFieldValidator(cell) {
	const fields = {};
	return {
		getFieldError: (name) => cell.get()[name],
		validateField(name, value, rules) {
			const error = validate(value, rules);
			cell.update((prev) => {
				if (prev[name] === error) return prev;
				return {
					...prev,
					[name]: error
				};
			});
			return !error;
		},
		registerField(name, rules, getValue) {
			fields[name] = {
				rules,
				getValue
			};
		},
		unregisterField(name) {
			delete fields[name];
		},
		validateForm() {
			let allValid = true;
			const newErrors = {};
			for (const [name, reg] of Object.entries(fields)) {
				let value = reg.getValue();
				if (value != null && typeof value === "object" && "value" in value && "componentType" in value) value = value.value;
				const error = validate(value, reg.rules);
				newErrors[name] = error;
				if (error) allValid = false;
			}
			cell.update(newErrors);
			return allValid;
		},
		clearFieldError(name) {
			cell.update((prev) => {
				if (prev[name] === void 0) return prev;
				return {
					...prev,
					[name]: void 0
				};
			});
		}
	};
}
//#endregion
//#region src/runtime/renders-same.ts
/** Ported from react-lang 1.2.0 Renderer.tsx. */
/**
* True when two values render the same: equal plain data, with elements compared on what a
* renderer reads (typeName, statementId, componentId, props). `partial` is skipped: the parser sets it on
* every element of a pass, so it flips for finished elements while later ones stream.
*/
function rendersSame(a, b, depth = 0) {
	if (Object.is(a, b)) return true;
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	if (depth > 64) return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		for (let i = 0; i < a.length; i++) if (!rendersSame(a[i], b[i], depth + 1)) return false;
		return true;
	}
	if (Array.isArray(b)) return false;
	if (isElementNode(a) || isElementNode(b)) return isElementNode(a) && isElementNode(b) && a.typeName === b.typeName && a.statementId === b.statementId && a.componentId === b.componentId && rendersSame(a.props, b.props, depth + 1);
	const proto = Object.getPrototypeOf(a);
	if (proto !== Object.getPrototypeOf(b) || proto !== Object.prototype && proto !== null) return false;
	const keys = Object.keys(a);
	const keysB = Object.keys(b);
	if (keys.length !== keysB.length) return false;
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i];
		if (k !== keysB[i]) return false;
		if (!rendersSame(a[k], b[k], depth + 1)) return false;
	}
	return true;
}
//#endregion
export { createFieldValidator, createRendererRuntime, reactive, rendersSame };
