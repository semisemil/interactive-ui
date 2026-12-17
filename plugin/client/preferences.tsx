import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useSettings, useTranslation } from "@getpaseo/plugin/client";
import { appearance, resolveUiLanguage } from "./theme";
import { pluginMessages, settingsCopy } from "./i18n";

const defaultValues = appearance.schema.parse({});

// Appearance contains only JSON scalars and records. Prefer the common
// identity fast path, but also accept a re-decoded document in any key order.
function equalPreferenceValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const entries = Object.entries(left);
  return entries.length === Object.keys(right).length && entries.every(([key, value]) =>
    Object.hasOwn(right, key) && equalPreferenceValue(value, (right as Record<string, unknown>)[key]));
}

function useObservedPreferences() {
  const observed = useSettings(appearance);
  const { locale: hostLocale } = useTranslation(pluginMessages);
  const incoming = observed.status === "ready" ? observed.values : defaultValues;
  const previousValues = useRef(incoming);
  const values = equalPreferenceValue(previousValues.current, incoming) ? previousValues.current : incoming;
  const latest = useRef(observed);
  useLayoutEffect(() => {
    latest.current = observed;
    previousValues.current = values;
  }, [observed, values]);

  const mutations = useMemo(() => ({
    save: (...args: Parameters<typeof observed.save>) => latest.current.save(...args),
    reset: () => latest.current.reset(),
    reload: () => latest.current.reload(),
  }), []);

  const { status, saving, saveError } = observed;
  const error = status === "invalid" || status === "error" ? observed.error : undefined;
  const uiLang = resolveUiLanguage(values.language, hostLocale);
  return useMemo(() => {
    // Keep the SDK's discriminated settings shape, but not its mutation-result
    // identity. A revision-only refresh matters to writes, not card rendering.
    const snapshot = { ...observed, ...mutations };
    if (snapshot.status === "ready") snapshot.values = values;
    const settings = "revision" in snapshot ? {
      ...snapshot,
      get revision() {
        const current = latest.current;
        // Never pair an old document with a newer, different document's revision.
        return current.status === snapshot.status && previousValues.current === values && "revision" in current
          ? current.revision : snapshot.revision;
      },
    } : snapshot;

    function save(patch: Partial<typeof values>) {
      const current = latest.current;
      if (current.status !== "ready") return;
      const base = current.values;
      // An explicit undefined clears the last override; an omitted key preserves it.
      const sizes = Object.hasOwn(patch, "componentSizes") ? patch.componentSizes : base.componentSizes;
      const next = {
        theme: patch.theme ?? base.theme,
        accent: patch.accent ?? base.accent,
        secondaryAccent: patch.secondaryAccent ?? base.secondaryAccent,
        paneLocation: patch.paneLocation ?? base.paneLocation,
        language: patch.language ?? base.language,
        formDestination: patch.formDestination ?? base.formDestination,
        componentThemes: patch.componentThemes ?? base.componentThemes,
        ...(sizes ? { componentSizes: sizes } : {}),
      };
      return current.save(next, current.revision);
    }

    return { settings, values, copy: settingsCopy[uiLang], uiLang, disabled: status !== "ready" || saving, save };
  }, [status, saving, saveError, error, values, uiLang, mutations]);
}

const PreferencesContext = createContext<ReturnType<typeof useObservedPreferences> | null>(null);

function ObservedPreferences({ children }: { children: ReactNode }) {
  const value = useObservedPreferences();
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function PluginPreferencesProvider({ children }: { children: ReactNode }) {
  const inherited = useContext(PreferencesContext);
  return inherited ? <>{children}</> : <ObservedPreferences>{children}</ObservedPreferences>;
}

export function usePluginPreferences() {
  // A component cannot gain or lose this provider without being remounted.
  return useContext(PreferencesContext) ?? useObservedPreferences();
}

export function useUiPreferences() {
  const { settings, uiLang, values } = usePluginPreferences();
  return { preferences: settings, ko: uiLang === "ko", paneLocation: values.paneLocation };
}
