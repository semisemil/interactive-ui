import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { registerAgentHooks } from "./server/agent.ts";
import { TimelineProjection } from "./server/projection.ts";
import { SurfaceRepository } from "./server/repository.ts";
import { registerClientRpc } from "./server/rpc.ts";

export default function contribute(server: PluginServerContext) {
  const root = join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "interactive-ui-data");
  const repository = new SurfaceRepository(root);
  const projection = new TimelineProjection(root);
  const stopAgents = registerAgentHooks(server, repository, projection);
  const stopClients = registerClientRpc(server, repository, projection);
  return () => {
    stopClients();
    stopAgents();
  };
}
