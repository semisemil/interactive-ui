import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { usageComponents, usageGroups } from "../shared/component-usage";
import { sessionPreferences } from "../shared/session-mode";
import { body, input } from "./design";
import { usePluginPreferences } from "./preferences";
import { SettingsErrors } from "./settings-controls";

type UsageId = typeof usageComponents[number];
const inputs: readonly UsageId[] = ["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect"];
const bars: readonly UsageId[] = ["Chart","Plot"];
const aliases = new Map([["input", inputs], ["bar", bars], ["plot bar", bars]]);

export function ComponentUsageSettings({ theme: { colors } }: PluginSurfaceProps) {
  const { copy } = usePluginPreferences();
  const sessions = useSettings(sessionPreferences);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase().replace(/\s+/g, " ");
  const matches = aliases.get(query);
  const disabled = new Set(sessions.status === "ready" ? usageComponents.filter(id=>sessions.values.disabledComponents.includes(id)) : []);
  const groups = (Object.keys(usageGroups) as (keyof typeof usageGroups)[]).map(group => {
    const title = group === "interaction" || group === "decisions" ? copy.usage[group] : copy.groups[group];
    const items = usageGroups[group].filter(id => matches?.includes(id) ?? [title, copy.components[id], id]
      .some(name => name.toLowerCase().includes(query)));
    return {title, items};
  }).filter(group => group.items.length);

  return <View style={{gap:20}}>
    <View style={{gap:12}}>
      <Text style={body(colors)}>{copy.usage.hint}</Text>
      <TextInput value={search} onChangeText={setSearch} accessibilityLabel={copy.usage.search} placeholder={copy.usage.search}
        autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" placeholderTextColor={colors.foregroundMuted}
        style={[input(colors),{minHeight:44,paddingHorizontal:12}]}/>
      <SettingsErrors settings={sessions} colors={colors}/>
    </View>
    {!groups.length && <Text style={body(colors)}>{copy.usage.empty}</Text>}
    {groups.map(({title,items}) => <SettingsSection key={title} title={title}>
      <SettingsCard>
        {items.map(id => <SettingsSwitch key={id} label={copy.components[id]}
          hint={id === copy.components[id] ? undefined : id}
          value={!disabled.has(id)} disabled={sessions.status !== "ready" || sessions.saving}
          onValueChange={checked => {
            if (sessions.status !== "ready") return;
            const disabledComponents = usageComponents.filter(name => name===id ? !checked : disabled.has(name));
            void sessions.save({...sessions.values,disabledComponents}, sessions.revision);
          }}/>)}
      </SettingsCard>
    </SettingsSection>)}
  </View>;
}
