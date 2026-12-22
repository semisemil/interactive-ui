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

export type Context = {
  /** The validated projection before inline inputs overlay individual bindings. */
  declarations?: SurfaceView["components"];
  inlineView?: {
    tabs?: Map<string, string>; tables: Map<string, TableFilters>;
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
  input?: (binding: string, value: Json, valid: boolean) => void;
  change: (edit: Edit, basis?: string) => Promise<boolean>;
  submit: (componentId: string, selection: Submission | undefined, destination: Destination) => Promise<boolean>;
  agentId?: string;
  blockNumber?: number;
  ask?: (question: string, destination: Destination) => Promise<boolean>;
  dirtyIds?: ReadonlySet<string>;
  navigate?: (direction: "undo" | "redo") => Promise<boolean>;
  ko?: boolean;
  dirty: (field: string, value: boolean) => void;
  anchor: (anchor: ViewAnchor) => void;
  focusField?: string;
  formDestination?: Destination;
  preview?: boolean;
};
