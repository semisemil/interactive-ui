import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useRpc, useSettings, useTranslation, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { inlineViewSchema, inlineProjectRpc } from "../shared/inline";
import type { SurfaceView } from "../shared/surface";
import { submissionMessage } from "../shared/choices";
import { SurfaceContent, type Context } from "./surface-content";
import { errorText, useDirtyFields, useEditQueue } from "./surface-controller";
import { body, caption, inset, type Colors } from "./design";
import { useFormDelivery, type Destination } from "./form-delivery";
import { appearance, resolveUiLanguage } from "./theme";
import { pluginMessages } from "./i18n";
import { RenderDiagnostic } from "./feedback";

type InlineData = z.infer<typeof inlineViewSchema>;
type Projection = z.infer<typeof inlineProjectRpc.output>;

// Cache only initial projections. Each mounted message owns its current input.
const previews = new Map<string, Projection>();
function remember(key: string, value: Projection) {
  previews.delete(key);
  previews.set(key, value);
  if (previews.size > 48) previews.delete(previews.keys().next().value!);
}

export function InlineTimeline({ item, theme, agentId, host }: PluginTimelineItemProps<InlineData>) {
  const { before, after } = item.data;
  const delivery = useFormDelivery(agentId);
  // Paseo owns row identity. Its timestamp can change as more prose arrives.
  return <View style={{ gap: 10 }}>
    {before ? <Markdown>{before}</Markdown> : null}
    {"source" in item.data
      ? <TransientProgram key={JSON.stringify([host.id, agentId, item.data.source])} source={item.data.source}
          colors={theme.colors} agentId={agentId} delivery={delivery} compact/>
      : <InlineStatus colors={theme.colors} incomplete={item.data.status==="incomplete"}/>}
    {after ? <Markdown>{after}</Markdown> : null}
  </View>;
}

function useKoreanUI() {
  const settings = useSettings(appearance);
  const { locale } = useTranslation(pluginMessages);
  return resolveUiLanguage(settings.status === "ready" ? settings.values.language : "paseo", locale) === "ko";
}

function InlineStatus({ colors, incomplete }: { colors: Colors; incomplete?: boolean }) {
  const ko = useKoreanUI();
  return <Text style={caption(colors)}>{incomplete
    ? ko ? "이 화면을 표시할 수 없습니다." : "This view could not be displayed."
    : ko ? "화면을 준비하고 있습니다…" : "Preparing the view…"}</Text>;
}

export function TransientProgram({ source, colors, compact, agentId, delivery }: {
  source: string; colors: Colors; compact?: boolean; agentId?: string; delivery?: ReturnType<typeof useFormDelivery>;
}) {
  const preview = !delivery;
  const ko = useKoreanUI();
  const { dirtyFields, setDirty } = useDirtyFields();
  const enqueue = useEditQueue();
  const project = useRpc(inlineProjectRpc);
  const [value, setValue] = useState<Projection | undefined>(() => previews.get(source));
  const current = useRef(value);
  const [loadError, setLoadError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (current.current) return;
    let active = true;
    setLoadError(undefined);
    void project({ source }).then(result => {
      if (!active) return;
      remember(source, result);
      current.current = result;
      setValue(result);
    }, error => { if (active) setLoadError(errorText(error)); });
    return () => { active = false; };
  }, [project, source, retry]);

  async function run(work: () => Promise<void>) {
    if (busy.current) return false;
    busy.current = true; setPending(true); setFailure(undefined);
    try { await work(); return true; }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; setPending(false); }
  }
  function deliver(destination: Destination, prepare: () => string) {
    return run(async () => {
      const text = prepare();
      if (delivery) setFailure(await delivery.deliver(text, destination));
      else setMessage(text);
    });
  }
  const ask: Context["ask"] = (question, destination) => deliver(destination, () => question);
  const change: Context["change"] = edit => enqueue(() => run(async () => {
    const target = current.current!;
    const next = await project({ source, dataModel: target.dataModel, edit });
    if (JSON.stringify(target.dataModel) === JSON.stringify(next.dataModel)) return;
    current.current = next; setValue(next); setMessage(undefined);
  }));

  const surface: SurfaceView | undefined = value ? {
    agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
    revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components: value.components,
  } : undefined;
  return <View style={{ gap: 8 }}>
    {surface ? <SurfaceContent surface={surface} compact={compact} context={{
      colors, pending, preview, dirty: setDirty, dirtyIds: dirtyFields, anchor: () => {}, ask, change,
      submit: (id, selection, destination) => deliver(destination, () => {
        if (value !== current.current && value?.components.find(item => item.id === id)?.type !== "InputForm")
          throw Error(ko ? "내용이 달라졌습니다. 확인한 뒤 다시 보내세요." : "The content changed. Review it before sending.");
        return submissionMessage(current.current!.components, id, selection);
      }),
    }}/> : loadError ? <RenderDiagnostic source={source} error={loadError} retry={() => setRetry(n => n + 1)}
      context={{ colors, ko, pending, ask, preview, formDestination: delivery?.destination }}/>
      : <InlineStatus colors={colors}/>}
    {failure ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text> : null}
    {preview && message ? <View style={{ ...inset(colors), gap: 4 }}>
      <Text selectable style={caption(colors)}>{ko ? "전달 내용 미리보기" : "Preview submission received locally"}</Text>
      <Text selectable style={body(colors)}>{message}</Text>
    </View> : null}
  </View>;
}
