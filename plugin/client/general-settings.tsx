import { useMemo } from "react";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { languageIds, paneLocationIds, type LanguageId, type PaneLocation } from "./theme";
import { body } from "./design";
import { defaultAutoRepair, defaultProactiveUi, proactiveLevels, sessionPreferences, type ProactiveLevel } from "../shared/session-mode";
import { imagePreferences } from "../shared/image";
import { datasetPreferences, defaultFileMiB, maximumFileMiB } from "../shared/dataset";
import { usePluginPreferences } from "./preferences";
import { SettingsErrors } from "./settings-controls";

const fileSizeOptions = Array.from({ length: maximumFileMiB }, (_, index) => ({
  label: (index + 1) + " MiB", value: String(index + 1),
}));

export function GeneralSettings({ theme }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const sessions = useSettings(sessionPreferences);
  const images = useSettings(imagePreferences);
  const files = useSettings(datasetPreferences);
  const paneLocationOptions = useMemo(() => paneLocationIds.map(id => ({ label: copy.paneLocations[id], value: id })), [copy]);
  const languageOptions = useMemo(() => languageIds.map(id => ({ label: copy.languages[id], value: id })), [copy]);
  const proactiveOptions = useMemo(() => proactiveLevels.map(level => ({ label: copy.proactiveLevels[level], value: level })), [copy]);

  return (
    <View style={{ gap: 24 }}>
      <SettingsSection title={copy.languageSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.languageLabel}
            hint={copy.languageHint}
            value={values.language}
            options={languageOptions}
            disabled={disabled}
            onValueChange={value => { if (languageIds.includes(value as LanguageId)) save({ language: value as LanguageId }); }}
          />
        </SettingsCard>
        <SettingsErrors settings={settings} colors={theme.colors} />
      </SettingsSection>
      <SettingsSection title={copy.sessionSection}>
        <SettingsCard>
          <SettingsSelect label={copy.defaultModeLabel} hint={copy.defaultModeHint}
            value={sessions.status === "ready" ? sessions.values.defaultMode : ""}
            options={[{ label: copy.modeChat, value: "inline" }, { label: copy.modePanels, value: "panels" }]}
            disabled={sessions.status !== "ready" || sessions.saving}
            onValueChange={value => { if (sessions.status === "ready" && (value === "inline" || value === "panels")) void sessions.save({ ...sessions.values, defaultMode: value }, sessions.revision); }} />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={copy.proactiveSection}>
        <SettingsCard>
          <SettingsSelect label={copy.proactiveLabel} hint={copy.proactiveHint}
            value={sessions.status === "ready" ? sessions.values.proactiveUi : defaultProactiveUi}
            options={proactiveOptions}
            disabled={sessions.status !== "ready" || sessions.saving}
            onValueChange={value => {
              if (sessions.status === "ready" && proactiveLevels.includes(value as ProactiveLevel))
                void sessions.save({ ...sessions.values, proactiveUi: value as ProactiveLevel }, sessions.revision);
            }} />
          <SettingsSwitch label={copy.autoRepairLabel} hint={copy.autoRepairHint}
            value={sessions.status === "ready" ? sessions.values.autoRepair : defaultAutoRepair}
            disabled={sessions.status !== "ready" || sessions.saving}
            onValueChange={checked => {
              if (sessions.status === "ready")
                void sessions.save({ ...sessions.values, autoRepair: checked }, sessions.revision);
            }} />
        </SettingsCard>
        <SettingsErrors settings={sessions} colors={theme.colors} />
      </SettingsSection>
      <SettingsSection title={copy.filesSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.fileLimitLabel}
            hint={copy.fileLimitHint(defaultFileMiB)}
            value={files.status === "ready" ? String(files.values.maxFileMiB) : ""}
            options={fileSizeOptions}
            disabled={files.status !== "ready" || files.saving}
            onValueChange={value => {
              if (files.status === "ready") void files.save({ maxFileMiB: Number(value) }, files.revision);
            }}
          />
        </SettingsCard>
        {files.status === "ready" && files.values.maxFileMiB > defaultFileMiB ? (
          <Text accessibilityRole="alert" style={[body(theme.colors), { color: theme.colors.statusWarning }]}>{copy.fileLimitWarning}</Text>
        ) : null}
        <SettingsErrors settings={files} colors={theme.colors} />
        <SettingsCard>
          <SettingsSelect label={copy.imageLoadLabel} hint={copy.imageLoadHint}
            value={images.status === "ready" ? images.values.imageLoadMode : ""}
            options={[{label:copy.imageExplicit,value:"explicit"},{label:copy.imageAuto,value:"auto"}]}
            disabled={images.status !== "ready" || images.saving}
            onValueChange={value => {
              if (images.status === "ready" && !images.saving && (value === "explicit" || value === "auto"))
                void images.save({imageLoadMode:value}, images.revision);
            }}/>
        </SettingsCard>
        <SettingsErrors settings={images} colors={theme.colors} />
      </SettingsSection>
      <SettingsSection title={copy.formSection}>
        <SettingsCard>
          <SettingsSelect label={copy.formDestinationLabel} hint={copy.formDestinationHint}
            value={values.formDestination}
            options={[{ label: copy.formSend, value: "send" }, { label: copy.formComposer, value: "composer" }]}
            disabled={disabled} onValueChange={value => { if (value === "send" || value === "composer") save({ formDestination: value }); }} />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={copy.panelSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.paneLocationLabel}
            hint={copy.paneLocationHint}
            value={values.paneLocation}
            options={paneLocationOptions}
            disabled={disabled}
            onValueChange={value => { if (paneLocationIds.includes(value as PaneLocation)) save({ paneLocation: value as PaneLocation }); }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
