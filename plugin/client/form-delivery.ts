import { useComposers, useSettings } from "@getpaseo/plugin/client";
import { useRef } from "react";
import { appearance } from "./theme";
import { appendFormMessage } from "./form-message";

export function useFormDelivery(agentId: string) {
  const settings = useSettings(appearance);
  const composers = useComposers({ agentId });
  const latest = useRef(composers);
  latest.current = composers;
  return {
    ready: settings.status === "ready",
    destination: settings.status === "ready" ? settings.values.formDestination : undefined,
    async stage(message: string) {
      const composer = latest.current[0];
      if (!composer) throw Error("Message input is unavailable. Answers were not sent.");
      return appendFormMessage(composer, message);
    },
  };
}
