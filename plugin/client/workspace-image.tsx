import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, Text, View, useWindowDimensions } from "react-native";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import type { RenderNode } from "../shared/answer-tree";
import { imagePreferences, imageRpc } from "../shared/image";
import type { Context } from "./surface-context";
import { ImageRequests, type ImageState } from "./image-requests";
import { settingsCopy } from "./i18n";
import { body, caption } from "./design";
import { Action } from "./presentation";
import { Drawing } from "./drawing";
import { displayImage, pixelTransform } from "./image-orientation";
import { imageSize, MIN_HIT_TARGET } from "./image-layout";

export function WorkspaceImage({component,context}:{component:RenderNode;context:Context}) {
  const { colors, ko, agentId, hostId } = context;
  const copy = settingsCopy[ko ? "ko" : "en"];
  const drawing = component.tag === "drawing";
  const path = String(drawing ? component.props.src : component.props.path);
  const label = drawing ? component.props.label : component.props.alt;
  const settings = useSettings(imagePreferences);
  const load = useRpc(imageRpc);
  const readySettings = settings.status === "ready";
  const mode = readySettings ? settings.values.imageLoadMode : "explicit";
  const {preview,streaming,hidden} = context;
  const key = useMemo(() => ({hostId,agentId,path,preview:!!preview,streaming:!!streaming,hidden:!!hidden}),
    [hostId,agentId,path,preview,streaming,hidden]);
  const [result, setResult] = useState<ImageState>();
  const requestRef = useRef<ImageRequests | null>(null);
  const requests = requestRef.current ??= new ImageRequests(setResult);
  useLayoutEffect(() => () => requests.dispose(), [requests]);
  useLayoutEffect(() => {
    requests.change(key,{mode,ready:readySettings,saving:settings.saving},load);
  }, [key,mode,readySettings,settings.saving,requests,load]);

  const [available,setAvailable] = useState(0);
  const viewport = useWindowDimensions();
  const state = result && requests.matches(result,key) ? result : undefined;
  const pixels = useMemo(() => {
    if (!state?.data) return;
    try { return displayImage(state.data.uri,Platform.OS==="web"); }
    catch { return; }
  }, [state?.data]);
  useLayoutEffect(() => {
    if (state?.data && !pixels) requests.decoded(state.id,false,state.data);
  }, [state,pixels,requests]);
  const hint = (message:string) => <Text style={caption(colors)}>{message}</Text>;
  if (state?.phase==="blocked" && state.reason==="hidden") return null;
  if (state?.phase==="blocked" || state?.phase==="gate") {
    return <View style={{gap:6,minWidth:0}}>
      <Text style={[body(colors),Platform.OS==="web" ? {overflowWrap:"anywhere"} as Record<string,string> : null]}>{path}</Text>
      {state.phase==="blocked" ? hint(state.reason==="preview" ? copy.imagePreview : copy.imageNoAgent) : <>
        {label && hint(String(label))}
        <Action colors={colors} label={copy.loadImage} onPress={()=>requests.approve(key)}/>
      </>}
    </View>;
  }
  if (state?.phase==="error") return <View style={{gap:6}}>
    {hint(copy.imageError)}
    <Action colors={colors} label={copy.imageRetry} onPress={()=>requests.approve(key)}/>
  </View>;
  const data = state?.data;
  if (!data || !pixels) return hint(copy.imageLoading);
  const size = imageSize(available,viewport.height,data.width/data.height,Platform.OS==="web");
  const ready = state.phase==="ready";
  return <View style={{width:"100%",alignItems:"center"}} onLayout={e=>setAvailable(e.nativeEvent.layout.width)}>
    {!size ? hint(available ? copy.imageError : copy.imageLoading) : <>
      {!ready && hint(copy.imageLoading)}
      <View key={state.id} pointerEvents={ready ? "box-none" : "none"} style={[drawing ? {width:Math.max(MIN_HIT_TARGET,size.width),height:Math.max(MIN_HIT_TARGET,size.height)} : size,{alignItems:"center",justifyContent:"center"},!ready && {position:"absolute",opacity:0}]}
        accessibilityElementsHidden={!ready} importantForAccessibility={ready?"auto":"no-hide-descendants"} aria-hidden={!ready}>
        <View testID="iui-image" pointerEvents="none" style={[size,{alignItems:"center",justifyContent:"center"}]}>
          <View style={pixelTransform(pixels.orientation,size.width,size.height) ?? size}>
            <Image accessible={ready} accessibilityRole={Platform.OS==="web"?undefined:"image"}
              accessibilityLabel={String(label ?? path.split(/[\\/]/).at(-1))}
              source={{uri:pixels.uri}} resizeMode="contain" style={{position:"absolute",inset:0,width:"100%",height:"100%"}}
              onLoad={()=>requests.decoded(state.id,true,data)} onError={()=>requests.decoded(state.id,false,data)}/>
          </View>
        </View>
        {ready && drawing && <Drawing component={component} colors={colors} events={context.events} ko={ko} image={size}/>}
      </View>
    </>}
  </View>;
}
