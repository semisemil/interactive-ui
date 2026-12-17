import type { ReactNode } from "react";
import type { EditInput, Json, Submission, SurfaceView } from "../shared/surface";
import type { Colors } from "./design";
import type { Destination } from "./form-delivery";
import type { Sort } from "./table";

export type Edit = Omit<EditInput, "agentId" | "surfaceId" | "operationId" | "expectedRevision">;
export type ViewAnchor = { componentId: string; field?: string };
export type TableFilters = { query: string; column?: number; filter: string; sort?: Sort };

export type Context = {
  inlineView?: { tabs?: Map<string, string>; tables: Map<string, TableFilters> };
  trailingAction?: ReactNode;
  hidden?: boolean;
  colorsFor?: (type: string) => Colors;
  colors: Colors;
  pending: boolean;
  selections?: SurfaceView["selections"];
  select?: (id: string, selection: Submission) => void;
  input?: (binding: string, value: Json, valid: boolean) => void;
  change: (edit: Edit) => Promise<boolean>;
  submit: (componentId: string, selection: Submission | undefined, destination: Destination) => Promise<boolean>;
  agentId?: string;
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
