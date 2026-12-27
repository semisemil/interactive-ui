import type { RenderNode } from "../shared/answer-tree";
import type { Picks } from "./batch-state";
import type { ReactNode } from "react";
import type { ValueEditInput, Json, Submission, SurfaceView } from "../shared/surface";
import type { SceneEventEdit } from "../shared/scene-wire";
import type { Values } from "../shared/scene";
import type { Colors } from "./design";
import type { Destination } from "./form-delivery";
import type { Sort } from "./table";

export type Edit = Omit<ValueEditInput, "agentId" | "surfaceId" | "operationId" | "expectedRevision"> | SceneEventEdit;
export type ViewAnchor = { componentId: string; field?: string };
export type TableFilters = { query: string; column?: number; filter: string; sort?: Sort };
export type SceneDraft = { basis: string; edit: SceneEventEdit; values: Values; failed?: boolean };

export type AnswerSurface = Omit<SurfaceView, "components" | "plan"> & { root: RenderNode };

export type Context = {
  streaming?: boolean;
  hostId?: string;
  events?: ReturnType<typeof import("./answer").useAnswerProjection>["events"];
  inlineView?: {
    tabs?: Map<string, string>;
    details?: Map<string, boolean>;
    steps?: Map<string, number>;
    tables: Map<string, TableFilters>;
    placements?: Map<string, { basis:string; selection?:unknown; undo?:{before:Json;after:Json;basis?:string} }>;
    scenes?: Map<string, SceneDraft>;
  };
  fitsSceneEdit?: (edit: SceneEventEdit) => boolean;
  sceneCopyHint?: string;
  sceneUndo?: { id: string; basis: string; restore: () => Promise<boolean> };
  trailingAction?: ReactNode;
  hidden?: boolean;
  colorsFor?: (type: string) => Colors;
  colors: Colors;
  pending: boolean;
  selections?: SurfaceView["selections"];
  select?: (id: string, selection: Submission) => void;
  syncSelections?: (picks: Picks) => void;
  input?: (component: RenderNode, value: Json, valid: boolean) => void;
  change: (edit: Edit, basis?: string) => Promise<boolean>;
  submit: (componentId: string, selection: Submission | undefined, destination: Destination) => Promise<boolean>;
  agentId?: string;
  blockNumber?: number;
  ask?: (question: string, destination: Destination) => Promise<boolean>;
  dirtyIds?: ReadonlySet<string>;
  inPane?: boolean;
  ko?: boolean;
  dirty: (field: string, value: boolean) => void;
  anchor: (anchor: ViewAnchor) => void;
  focusField?: string;
  formDestination?: Destination;
  preview?: boolean;
};

// UI-local effects are bound at render time, never deserialized from model input.
export type ControlBinding = {
  props: Record<string, unknown>;
  press?: () => void;
  change?: (value: Json) => void;
  drag?: (value?: number) => void;
  editing?: (active: boolean) => void;
};
