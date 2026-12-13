import { useComposers, usePaseo, useSettings } from "@getpaseo/plugin/client";
import { useRef } from "react";
import { appearance } from "./theme";
import { appendFormMessage } from "./form-message";

export type Destination = "send" | "composer";

export function useFormDelivery(agentId: string) {
  const paseo = usePaseo();
  const settings = useSettings(appearance);
  const composers = useComposers({ agentId });
  const latest = useRef(composers);
  latest.current = composers;
  return {
    ready: settings.status === "ready" && !settings.saving,
    destination: settings.status === "ready" && !settings.saving ? settings.values.formDestination : undefined,
    async deliver(message: string, destination: Destination) {
      if (settings.status !== "ready" || settings.saving) throw Error("Delivery settings are not ready yet.");
      if (destination === "send") {
        await paseo.agents.ref(agentId).send(message);
        return;
      }
      const composer = latest.current[0];
      if (!composer) throw Error("Message input is unavailable. Answers were not sent.");
      return appendFormMessage(composer, message);
    },
  };
}
