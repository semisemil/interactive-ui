import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { clientFactory, loadClient } from "./render-client.ts";

test("client code is reused across hosts, but exports and native bindings belong to one loader", () => {
  const file = fileURLToPath(new URL("../client/display-text.tsx", import.meta.url));
  const code = clientFactory(file);
  const first = loadClient({}, { Text:"First" }, () => {});
  const second = loadClient({}, { Text:"Second" }, () => {}, []);
  const a = first("./client/display-text"), b = second("./client/display-text");
  assert.equal(first("./client/display-text"), a);
  assert.notEqual(a, b);
  assert.equal(b.DisplayText({children:"B"}).type, "Second");
  assert.equal(a.DisplayText({children:"A"}).type, "First");
  assert.equal(clientFactory(file,true), code);
});

test("recording commits never replaces the plain SurfaceContent factory", () => {
  const file = fileURLToPath(new URL("../client/surface-content.tsx", import.meta.url));
  const recorded = clientFactory(file,true);
  const plain = clientFactory(file);
  assert.notEqual(recorded, plain);
  assert.equal(clientFactory(file,true), recorded);
  assert.equal(clientFactory(file), plain);
});
