import {
  agentIdSchema, editInput, renderInput, submitInput, surfaceIdSchema,
  type EditInput, type RenderInput, type Result, type SubmitInput,
  type SurfaceEvent, type SurfaceSummary, type SurfaceView,
} from "../shared/surface.ts";
import { promoteInput, type PromoteInput } from "../shared/inline.ts";
import { checkEnabled, type UsageComponent } from "../shared/component-usage.ts";
import type { Backend } from "../shared/program.ts";
import { compileProgram, evaluate, normalizeStateName } from "../shared/engine.ts";
import { fingerprint, sha256 } from "./identity.ts";
import {PaneStore,type PaneChange} from "./pane-store.ts";
import { AgentQueue } from "./storage.ts";
import {
  archived, visibleProgram, checkSize, copySurface, createSurface, readSnapshot, view, type SurfaceRecord,
} from "./surface-record.ts";
import { acknowledgeDelivery, applyAgentChange, editSurface, prepareDelivery } from "./surface-changes.ts";

type Listener = (event: SurfaceEvent) => void;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function fail(error: unknown, surface?: SurfaceView): Result {
  return { ok: false, error: errorText(error), ...(surface ? { surface } : {}) };
}

function getRecord(record: SurfaceRecord|undefined, surfaceId: string) {
  if (!record || record.surfaceId!==surfaceId) throw Error("Surface not found: " + surfaceId);
  // Adapt one selected old record, without rewriting storage on a read.
  if(!record.deleted && !record.plan && !archived(record)){
    const {plan,initial}=compileProgram(record);
    record.plan={...plan,initial:{}};
    record.dataModel=initial;
  }
  return record;
}

function activeRecord(book: PaneChange, surfaceId: string) {
  const record = getRecord(book.record, surfaceId);
  if (record.deleted) throw Error("Surface has been deleted");
  if (archived(record)) throw Error("This document format is no longer supported.");
  return record;
}

function checkRevision(record: SurfaceRecord, expected: number) {
  if (record.revision !== expected) throw Error("Revision conflict: expected " + expected + ", current " + record.revision);
}

// Retries return the latest view, never a second change or an automatic resend.
function previousResult(book: PaneChange, operationId: string, signature: string): Result | undefined {
  const id=book.ledger.previous(operationId,signature);
  if(id)return {ok:true,surface:view(getRecord(book.record,id))};
}

const writes=new AgentQueue();
export class SurfaceRepository {
  private readonly store:PaneStore;
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(root:string){this.store=new PaneStore(root);}

  private publish(agentId: string, event: SurfaceEvent) {
    for (const listener of this.listeners.get(agentId) ?? []) {
      try { listener(event); }
      catch { /* A subscriber cannot roll back committed storage. */ }
    }
  }

  subscribe(agentId: string, listener: Listener): () => void {
    agentIdSchema.parse(agentId);
    const group = this.listeners.get(agentId) ?? new Set<Listener>();
    group.add(listener);
    this.listeners.set(agentId, group);
    return () => {
      group.delete(listener);
      if (!group.size) this.listeners.delete(agentId);
    };
  }

  async list(agentId: string): Promise<SurfaceSummary[]> {
    return writes.run(agentId,()=>this.store.list(agentId));
  }

  async get(agentId: string, surfaceId: string): Promise<Result> {
    return writes.run(agentId, async () => {
      try {
        surfaceIdSchema.parse(surfaceId);
        return { ok: true, surface: view(getRecord(await this.store.read(agentId,surfaceId),surfaceId)) };
      } catch (error) { return fail(error); }
    });
  }

  async read(agentId: string, surfaceId: string, declarations?: readonly string[]) {
    return writes.run(agentId, async () => {
      surfaceIdSchema.parse(surfaceId);
      const record = await this.store.read(agentId,surfaceId);
      return record && !record.deleted ? readSnapshot(record, declarations) : null;
    });
  }

  private async commit(book: PaneChange, record: SurfaceRecord, operationId: string, signature: string,
    disabled: readonly UsageComponent[] = [], open = false, frame?: ReturnType<typeof evaluate>): Promise<Result> {
    checkSize(record);
    if(disabled.length && !record.deleted)frame??=evaluate(visibleProgram(record));
    const surface = view(record, frame);
    // Inspect the complete merged declaration and actual live projection
    // inside the queue, before recording, saving or publishing this operation.
    if(disabled.length && frame)checkEnabled([...frame.nodes.values()],disabled,record.source);
    if (disabled.includes("Play") && surface.plan?.bindings.some(item => item.id.name === "tick"))
      throw Error("Component disabled for this conversation: Play");
    book.ledger.record(operationId,record.surfaceId,signature,"applied");
    await book.save(record);
    this.publish(book.agentId, { type: "changed", surface });
    if (open) this.publish(book.agentId, { type: "open", surface, requestId: operationId });
    return { ok: true, surface };
  }

  async promote(input: PromoteInput, protocol?: Backend, disabled?: readonly UsageComponent[]): Promise<Result> {
    return writes.run(input.agentId, async () => {
      try {
        const parsed = promoteInput.parse(input);
        const { agentId, operationId } = parsed;
        const surfaceId = "chat-" + sha256(operationId).slice(0, 16);
        const book = await this.store.change(agentId,surfaceId);
        const signature = fingerprint("promote", input);
        const prior = previousResult(book, operationId, signature);
        if (prior) return prior;
        const record = copySurface(parsed, surfaceId, protocol);
        if (book.record) throw Error("Surface ID already exists");
        return await this.commit(book, record, operationId, signature, disabled);
      } catch (error) { return fail(error); }
    });
  }

  async mutate(agentId: string, input: RenderInput, protocol?: Backend, disabled?: readonly UsageComponent[]): Promise<Result> {
    return writes.run(agentId, async () => {
      try {
        input = renderInput.parse(input);
        for (const edit of input.stateEdits ?? []) edit.state = normalizeStateName(edit.state);
        const book = await this.store.change(agentId,input.surfaceId);
        const signature = fingerprint("render", input);
        const prior = previousResult(book, input.operationId, signature);
        if (prior) return prior;
        if (input.operation === "create") {
          if (book.record) throw Error("Surface ID already exists");
          const record = createSurface(agentId, input, protocol);
          return await this.commit(book, record, input.operationId, signature, disabled, record.presentation === "pane");
        }
        const record = activeRecord(book, input.surfaceId);
        if (record.revision !== input.expectedRevision)
          return { ...fail("Revision conflict; reapply intent to current state"), snapshot: readSnapshot(record) };
        applyAgentChange(record, input);
        return await this.commit(book, record, input.operationId, signature, disabled);
      } catch (error) { return fail(error); }
    });
  }

  edit(input: EditInput, disabled?: readonly UsageComponent[]) {
    return writes.run(input.agentId, async () => {
      let current: SurfaceView | undefined;
      try {
        const request = editInput.parse(input);
        const book = await this.store.change(request.agentId,request.surfaceId);
        const signature = fingerprint("edit", request);
        const prior = previousResult(book, request.operationId, signature);
        if (prior) return prior;
        const record = activeRecord(book, request.surfaceId);
        const frame = evaluate(visibleProgram(record));
        current = view(record, frame);
        checkRevision(record, request.expectedRevision);
        const changed = editSurface(record, frame, request);
        if (!changed) return { ok: true, surface: current };
        return await this.commit(book, record, request.operationId, signature, disabled, false, changed.frame);
      } catch (error) { return fail(error, current); }
    });
  }

  async submit(input: SubmitInput, send: (message: string) => Promise<void>): Promise<Result> {
    let signature: string;
    try {
      input = submitInput.parse(input);
      signature = fingerprint("submit", input);
    } catch (error) { return fail(error); }
    const { agentId, operationId, surfaceId } = input;
    const prepared = await writes.run(agentId, async (): Promise<ReturnType<typeof prepareDelivery> | Result> => {
      let current: SurfaceView | undefined;
      try {
        const book = await this.store.change(agentId,surfaceId);
        const prior = previousResult(book, operationId, signature);
        if (prior) return prior;
        const record = activeRecord(book, surfaceId);
        const frame = evaluate(visibleProgram(record));
        current = view(record, frame);
        checkRevision(record, input.expectedRevision);
        const delivery = prepareDelivery(record, [...frame.nodes.values()], input);
        if (input.destination === "composer") return { ok: true, surface: current, message: delivery.message };
        book.ledger.record(operationId,surfaceId,signature,"pending");
        await book.save(record);
        return delivery;
      } catch (error) { return fail(error, current); }
    });
    if ("ok" in prepared) return prepared;

    // Never hold the agent queue across transport. A new edit may arrive before the acknowledgement.
    let deliveryError: string | undefined;
    try { await send(prepared.message); }
    catch (error) { deliveryError = errorText(error); }

    return writes.run(agentId, async () => {
      try {
        const book = await this.store.change(agentId,surfaceId);
        const record = getRecord(book.record, surfaceId);
        const failure=book.ledger.finish(operationId,deliveryError);
        if(failure){
          await book.save(record);
          return fail(failure,view(record));
        }
        const changed = acknowledgeDelivery(record, prepared.drafts);
        checkSize(record);
        const surface = view(record);
        await book.save(record);
        if (changed) this.publish(agentId, { type: "changed", surface });
        return { ok: true, surface };
      } catch (error) { return fail(error); }
    });
  }
}
