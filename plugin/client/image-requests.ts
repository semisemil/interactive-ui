import type { ImageData } from "../shared/image.ts";

export type ImageKey = {
  hostId?: string;
  agentId?: string;
  path: string;
  preview: boolean;
  streaming?: boolean;
  hidden: boolean;
};
type Load = (input: { agentId: string; path: string }) => Promise<ImageData>;
export type ImageSettings = {mode:"explicit" | "auto"; ready:boolean; saving:boolean};
type Generation = { key: ImageKey; auto: boolean; load: Load; id: number };
type Blocked = "hidden" | "preview" | "no-agent";
type Status = {phase:"blocked"; reason:Blocked} | {phase:"gate" | "loading" | "error" | "decoding" | "ready"};
export type ImageState = Status & { key: ImageKey; id: number; data?: ImageData };

function sameKey(a:ImageKey,b:ImageKey) {
  return a.hostId === b.hostId && a.agentId === b.agentId && a.path === b.path &&
    a.preview === b.preview && a.streaming === b.streaming && a.hidden === b.hidden;
}

function blocked(key: ImageKey): Blocked | undefined {
  if (key.hidden) return "hidden";
  if (key.preview || key.streaming) return "preview";
  if (!key.agentId || key.agentId === "gallery-preview") return "no-agent";
}

// One queue per display position. A change invalidates both the decoder and
// the waiting slot, but cannot interrupt a read already running on the host.
export class ImageRequests {
  private current?: Generation;
  private running?: Generation;
  private waiting?: Generation;
  private approvals = new Set<string>();
  private serial = 0;
  private phase: Status["phase"] = "gate";
  private publish: (state: ImageState) => void;

  constructor(publish: (state: ImageState) => void) { this.publish = publish; }

  change(key: ImageKey, settings: ImageSettings, load: Load) {
    const previous = this.current;
    // Only a confirmed auto setting on the same host survives a pending save.
    const auto = settings.ready && (settings.saving
      ? !!previous?.auto && previous.key.hostId === key.hostId
      : settings.mode === "auto");
    if (previous && auto === previous.auto && sameKey(previous.key,key)) {
      previous.load = load;
      return;
    }
    if (previous?.key.agentId !== key.agentId || previous?.key.hostId !== key.hostId) this.approvals.clear();
    this.waiting = undefined;
    this.current = { key, auto, load, id: ++this.serial };
    void this.schedule(this.current);
  }

  matches(state: ImageState, key: ImageKey) {
    return sameKey(state.key,key);
  }

  dispose() {
    this.current = this.waiting = undefined;
    this.approvals.clear();
  }

  approve(key: ImageKey) {
    if (!this.current || !sameKey(this.current.key,key) || !["gate","error"].includes(this.phase)) return;
    this.approvals.add(key.path);
    this.current = { ...this.current, id: ++this.serial };
    this.schedule(this.current);
  }

  decoded(id: number, success: boolean, data: ImageData) {
    if (this.current?.id !== id || this.phase !== "decoding") return;
    this.show(this.current, {phase:success ? "ready" : "error"}, success ? data : undefined);
  }

  private show(request: Generation, status: Status, data?: ImageData) {
    if (request !== this.current) return;
    this.phase = status.phase;
    this.publish({ key: request.key, id: request.id, ...status, data });
  }

  private async schedule(request: Generation) {
    const { key, load } = request;
    if (request !== this.current) return;
    const reason = blocked(key);
    if (reason) {
      this.show(request, {phase:"blocked",reason});
      return;
    }
    if (!request.auto && !this.approvals.has(key.path)) {
      this.show(request, {phase:"gate"});
      return;
    }
    this.show(request, {phase:"loading"});
    if (this.running) {
      this.waiting = request;
      return;
    }
    this.running = request;
    try {
      const data = await load({ agentId: key.agentId!, path: key.path });
      this.show(request, {phase:"decoding"}, data);
    } catch {
      this.show(request, {phase:"error"});
    } finally {
      if (this.running === request) {
        this.running = undefined;
        const next = this.waiting;
        this.waiting = undefined;
        if (next) void this.schedule(next);
      }
    }
  }
}
