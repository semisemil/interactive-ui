import { join } from "node:path";
import { z } from "zod";
import {
  agentIdSchema, editInput, historyInput, renderInput, submitInput, surfaceIdSchema,
  type EditInput, type HistoryInput, type RenderInput, type Result, type SubmitInput,
  type SurfaceEvent, type SurfaceSummary, type SurfaceView,
} from "../shared/surface.ts";
import { promoteInput, type PromoteInput } from "../shared/inline.ts";
import { checkEnabled, type UsageComponent } from "../shared/component-usage.ts";
import type { Backend } from "../shared/program.ts";
import { compileProgram, normalizeStateName } from "../shared/engine.ts";
import { fingerprint, sha256 } from "./identity.ts";
import { AgentQueue, readJson, writeJson } from "./storage.ts";
import {
  archived, visibleNodes, checkSize, copySurface, createSurface, readSnapshot, recordSchema, summary, view, type SurfaceRecord,
} from "./surface-record.ts";
import { acknowledgeDelivery, applyAgentChange, editSurface, moveHistory, prepareDelivery } from "./surface-changes.ts";

const operationSchema = z.object({
  operationId: z.string(), surfaceId: surfaceIdSchema, fingerprint: z.string(),
  status: z.enum(["applied", "pending", "failed"]), error: z.string().optional(),
});
const bookSchema = z.object({
  schemaVersion: z.literal(1), agentId: agentIdSchema,
  surfaces: z.array(recordSchema), operations: z.array(operationSchema),
});
type Book = z.infer<typeof bookSchema>;
type Listener = (event: SurfaceEvent) => void;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function fail(error: unknown, surface?: SurfaceView): Result {
  return { ok: false, error: errorText(error), ...(surface ? { surface } : {}) };
}

function getRecord(book: Book, surfaceId: string) {
  const record = book.surfaces.find(surface => surface.surfaceId === surfaceId);
  if (!record) throw Error("Surface not found: " + surfaceId);
  // Adapt one selected old record, without rewriting storage on a read.
  if(!record.deleted && !record.plan && !archived(record)){
    const {plan,initial}=compileProgram(record);
    record.plan={...plan,initial:{}};
    record.dataModel=initial;
  }
  return record;
}

function activeRecord(book: Book, surfaceId: string) {
  const record = getRecord(book, surfaceId);
  if (record.deleted) throw Error("Surface has been deleted");
  if (archived(record)) throw Error("This document format is no longer supported.");
  return record;
}

function checkRevision(record: SurfaceRecord, expected: number) {
  if (record.revision !== expected) throw Error("Revision conflict: expected " + expected + ", current " + record.revision);
}

// Retries return the latest view, never a second change or an automatic resend.
function previousResult(book: Book, operationId: string, signature: string): Result | undefined {
  const existing = book.operations.find(op => op.operationId === operationId);
  if (!existing) return;
  if (existing.fingerprint !== signature) return fail("Operation ID has already been used for another request");
  if (existing.status === "pending") return fail("Submission delivery is uncertain; request was not resent");
  if (existing.status === "failed") return fail(existing.error ?? "Previous submission failed");
  return { ok: true, surface: view(getRecord(book, existing.surfaceId)) };
}

export class SurfaceRepository {
  private readonly queue = new AgentQueue();
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(private readonly root: string) {}

  private filename(agentId: string) {
    return join(this.root, sha256(agentId) + ".json");
  }

  private async load(agentId: string): Promise<Book> {
    agentIdSchema.parse(agentId);
    const data = await readJson(this.filename(agentId));
    if (data === undefined) return { schemaVersion: 1, agentId, surfaces: [], operations: [] };
    const book = bookSchema.parse(data);
    if (book.agentId !== agentId || book.surfaces.some(surface => surface.agentId !== agentId))
      throw Error("Surface storage ownership mismatch");
    if (new Set(book.surfaces.map(s => s.surfaceId)).size !== book.surfaces.length) throw Error("Duplicate surface identity in storage");
    if (new Set(book.operations.map(op => op.operationId)).size !== book.operations.length) throw Error("Duplicate operation identity in storage");
    return book;
  }

  private save(book: Book) {
    return writeJson(this.filename(book.agentId), book);
  }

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
    return this.queue.run(agentId, async () => (await this.load(agentId)).surfaces.filter(s => !s.deleted).map(summary));
  }

  async get(agentId: string, surfaceId: string): Promise<Result> {
    return this.queue.run(agentId, async () => {
      try {
        surfaceIdSchema.parse(surfaceId);
        return { ok: true, surface: view(getRecord(await this.load(agentId), surfaceId)) };
      } catch (error) { return fail(error); }
    });
  }

  async read(agentId: string, surfaceId: string, declarations?: readonly string[]) {
    return this.queue.run(agentId, async () => {
      surfaceIdSchema.parse(surfaceId);
      const record = (await this.load(agentId)).surfaces.find(s => s.surfaceId === surfaceId && !s.deleted);
      return record ? readSnapshot(record, declarations) : null;
    });
  }

  private async commit(book: Book, record: SurfaceRecord, operationId: string, signature: string, disabled: readonly UsageComponent[] = [], open = false): Promise<Result> {
    checkSize(record);
    const surface = view(record);
    // Inspect the complete merged declaration and actual live projection
    // inside the queue, before recording, saving or publishing this operation.
    if(disabled.length && !record.deleted)checkEnabled(visibleNodes(record),disabled,record.source);
    if (disabled.includes("Play") && surface.plan?.bindings.some(item => item.id.name === "tick"))
      throw Error("Component disabled for this conversation: Play");
    book.operations.push({ operationId, surfaceId: record.surfaceId, fingerprint: signature, status: "applied" });
    await this.save(book);
    this.publish(book.agentId, { type: "changed", surface });
    if (open) this.publish(book.agentId, { type: "open", surface, requestId: operationId });
    return { ok: true, surface };
  }

  async promote(input: PromoteInput, protocol?: Backend, disabled?: readonly UsageComponent[]): Promise<Result> {
    return this.queue.run(input.agentId, async () => {
      try {
        const parsed = promoteInput.parse(input);
        const { agentId, operationId } = parsed;
        const book = await this.load(agentId);
        const signature = fingerprint("promote", input);
        const prior = previousResult(book, operationId, signature);
        if (prior) return prior;
        const surfaceId = "chat-" + sha256(operationId).slice(0, 16);
        const record = copySurface(parsed, surfaceId, protocol);
        if (book.surfaces.some(s => s.surfaceId === surfaceId)) throw Error("Surface ID already exists");
        book.surfaces.push(record);
        return await this.commit(book, record, operationId, signature, disabled);
      } catch (error) { return fail(error); }
    });
  }

  async mutate(agentId: string, input: RenderInput, protocol?: Backend, disabled?: readonly UsageComponent[]): Promise<Result> {
    return this.queue.run(agentId, async () => {
      try {
        input = renderInput.parse(input);
        for (const edit of input.stateEdits ?? []) edit.state = normalizeStateName(edit.state);
        const book = await this.load(agentId);
        const signature = fingerprint("render", input);
        const prior = previousResult(book, input.operationId, signature);
        if (prior) return prior;
        if (input.operation === "create") {
          if (book.surfaces.some(s => s.surfaceId === input.surfaceId)) throw Error("Surface ID already exists");
          const record = createSurface(agentId, input, protocol);
          book.surfaces.push(record);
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
    return this.change("edit", input, disabled);
  }

  history(input: HistoryInput, disabled?: readonly UsageComponent[]) {
    return this.change("history", input, disabled);
  }

  private change(action: "edit" | "history", input: EditInput | HistoryInput, disabled?: readonly UsageComponent[]): Promise<Result> {
    return this.queue.run(input.agentId, async () => {
      let current: SurfaceView | undefined;
      try {
        const request = action === "edit" ? editInput.parse(input) : historyInput.parse(input);
        const book = await this.load(request.agentId);
        const signature = fingerprint(action, request);
        const prior = previousResult(book, request.operationId, signature);
        if (prior) return prior;
        const record = activeRecord(book, request.surfaceId);
        current = view(record);
        checkRevision(record, request.expectedRevision);
        if ("direction" in request) moveHistory(record, request.direction);
        else if (!editSurface(record, current, request)) return { ok: true, surface: current };
        return await this.commit(book, record, request.operationId, signature, disabled);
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
    const prepared = await this.queue.run(agentId, async (): Promise<ReturnType<typeof prepareDelivery> | Result> => {
      let current: SurfaceView | undefined;
      try {
        const book = await this.load(agentId);
        const prior = previousResult(book, operationId, signature);
        if (prior) return prior;
        const record = activeRecord(book, surfaceId);
        current = view(record);
        checkRevision(record, input.expectedRevision);
        const delivery = prepareDelivery(record, visibleNodes(record), input);
        if (input.destination === "composer") return { ok: true, surface: current, message: delivery.message };
        book.operations.push({ operationId, surfaceId, fingerprint: signature, status: "pending" });
        await this.save(book);
        return delivery;
      } catch (error) { return fail(error, current); }
    });
    if ("ok" in prepared) return prepared;

    // Never hold the agent queue across transport. A new edit may arrive before the acknowledgement.
    let deliveryError: string | undefined;
    try { await send(prepared.message); }
    catch (error) { deliveryError = errorText(error); }

    return this.queue.run(agentId, async () => {
      try {
        const book = await this.load(agentId);
        const record = getRecord(book, surfaceId);
        const operation = book.operations.find(op => op.operationId === operationId);
        if (operation?.status !== "pending") throw Error("Submission record unavailable");
        if (deliveryError) {
          operation.status = "failed";
          operation.error = "Submission failed; original input was retained: " + deliveryError;
          await this.save(book);
          return fail(operation.error, view(record));
        }
        operation.status = "applied";
        const changed = acknowledgeDelivery(record, prepared.drafts);
        checkSize(record);
        const surface = view(record);
        await this.save(book);
        if (changed) this.publish(agentId, { type: "changed", surface });
        return { ok: true, surface };
      } catch (error) { return fail(error); }
    });
  }
}
