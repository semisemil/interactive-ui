import { usePaseo, type PluginClientContext } from "@getpaseo/plugin/client";
import { createContext, useContext, useMemo } from "react";
import { Platform } from "react-native";
import { usePluginPreferences } from "./appearance-settings";
import { appendFormMessage } from "./form-message";

export type Destination = "send" | "composer";

export const ComposerLookup = createContext<PluginClientContext["composers"] | null>(null);

export function useFormDelivery(agentId: string) {
  const paseo = usePaseo();
  const {settings} = usePluginPreferences();
  const lookup = useContext(ComposerLookup);
  const ready = settings.status === "ready" && !settings.saving;
  const destination = ready ? settings.values.formDestination : undefined;
  return useMemo(() => ({
    ready, destination,
    async deliver(message: string, destination: Destination) {
      if (!ready) throw Error("Delivery settings are not ready yet.");
      if (destination === "send") {
        await paseo.agents.ref(agentId).send(message);
        return;
      }
      // Desktop publishes staged keystrokes in a timer after the next paint.
      // Read after that publication so an immediate click keeps the last edit.
      if (Platform.OS === "web" && typeof requestAnimationFrame === "function") {
        await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      }
      const composer = lookup?.({ agentId })[0];
      if (!composer) throw Error("Message input is unavailable. Answers were not sent.");
      return appendFormMessage(composer, message);
    },
  }), [ready, destination, paseo, agentId, lookup]);
}
