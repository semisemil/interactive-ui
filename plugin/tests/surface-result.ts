import assert from "node:assert/strict";
import type { Result, SurfaceView } from "../shared/surface.ts";

export function savedSurface(result: Result): SurfaceView {
  assert.equal(result.ok, true, result.error);
  assert.ok(result.surface, "successful operation must return a Surface");
  return result.surface;
}
