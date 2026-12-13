import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useRpc, useSettings, useTranslation, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { inlineViewSchema, inlineProjectRpc } from "../shared/inline";
import type { Json, SurfaceView } from "../shared/surface";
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
  const [inputs, setInputs] = useState(new Map<string, {value: Json; valid: boolean}>());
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

  // Only derived content (for example a linked DataView) needs a round trip.
  // A late projection must not replace newer typing or an unrelated edit.
  useEffect(() => {
    if (!value || !inputs.size) return;
    const changes = [...inputs].filter(([,entry]) => entry.valid);
    if (!changes.length) return;
    const dataModel = { ...value.dataModel };
    for (const [binding, entry] of changes) dataModel[binding] = entry.value;
    let active = true;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (!active || current.current !== value) return false;
        try {
          const next = await project({source, dataModel});
          if (!active || current.current !== value) return false;
          current.current = next;
          setValue(next);
          setInputs(previous => {
            const remaining = new Map(previous);
            for (const [key, entry] of changes) if (remaining.get(key) === entry) remaining.delete(key);
            return remaining;
          });
          return true;
        } catch (error) {
          if (active) setFailure(errorText(error));
          return false;
        }
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [value, inputs, source]);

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

  const components = value?.components.map(component => {
    const input = component.binding && inputs.get(component.binding);
    const prop = component.editable?.[0];
    if (!input || (prop !== "value" && prop !== "answers")) return component;
    return {...component, props: {...component.props, [prop]: input.value}};
  });
  const surface: SurfaceView | undefined = components ? {
    agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
    revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components,
  } : undefined;
  return <View style={{ gap: 8 }}>
    {surface ? <SurfaceContent surface={surface} compact={compact} context={{
      colors, pending, preview, dirty: setDirty, dirtyIds: dirtyFields, anchor: () => {}, ask, change,
      input: (binding, value, valid) => {
        setInputs(previous => new Map(previous).set(binding, {value, valid}));
        setMessage(undefined);
        setFailure(undefined);
      },
      submit: (id, selection, destination) => deliver(destination, () => submissionMessage(surface.components, id, selection)),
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
