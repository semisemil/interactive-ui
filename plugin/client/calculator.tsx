import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Context } from "./surface-context";
import { numberValue } from "./component-values";
import type { Component } from "../shared/surface";
import { decimalResult } from "../shared/decimal";
import { metricFinish, displayNumber, heading, numeric, row, sizeStep } from "./design";
import { Action, Title, Caption, controlBoxFor, controlStackFor } from "./presentation";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { ValueTrack } from "./field-controls";
import { formStyle } from "./form-styles";

export function Calculator({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
  const styles = formStyle(colors);
  const quantity = numberValue(component.props.quantity);
  const [preview, setPreview] = useState(quantity);
  const [saving, setSaving] = useState(false);
  const price = numberValue(component.props.unitPrice);
  const [dragging, setDragging] = useState(false);
  const [ceiling, setCeiling] = useState(() => Math.max(10, Math.ceil(quantity / 10) * 10));
  useEffect(() => { if (quantity > ceiling) setCeiling(Math.ceil(quantity / 10) * 10); }, [quantity, ceiling]);
  const max = Math.max(ceiling, preview);
  const disabled = context.pending || saving || !component.editable?.includes("quantity");
  useEffect(() => { if (!saving && !dragging) setPreview(quantity); }, [quantity, saving, dragging]);
  async function change(value: number) {
    if (disabled) return;
    setSaving(true); setPreview(value);
    context.anchor({ componentId: component.id });
    try { await context.change({ componentId: component.id, prop: "quantity", value }); } finally { setSaving(false); }
  }
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors} trailing={context.trailingAction} />
    <View style={{ ...styles.panel, ...(colors.styleId === "aurora" ? metricFinish(colors) : {}), gap: sizeStep(colors, 3, 4, 6) }}>
      <Caption colors={colors}>Estimated total</Caption>
      <Text selectable style={displayNumber(colors)}>{decimalResult(["*", preview, price])}</Text>
      <Caption colors={colors}>{preview} × {price} per unit</Caption>
    </View>
    <Text selectable style={styles.label}>Quantity</Text>
    <View style={row}>
      <Action label="−" accessibilityLabel="Decrease quantity" colors={colors} disabled={disabled || dragging || preview <= 0} onPress={() => { void change(Math.max(0, preview - 1)); }} />
      <Text selectable style={[heading(colors), numeric, { minWidth: 40, textAlign: "center" }]}>{preview}</Text>
      <Action label="+" accessibilityLabel="Increase quantity" colors={colors} disabled={disabled || dragging} onPress={() => { void change(preview + 1); }} />
    </View>
    <DragArea accessibilityRole="adjustable" accessibilityLabel="Quantity slider" accessibilityValue={{ min: 0, max, now: preview }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => { if (!dragging) void change(event.nativeEvent.actionName === "increment" ? Math.min(max, preview + 1) : Math.max(0, preview - 1)); }}
      disabled={disabled}
      onStart={() => setDragging(true)}
      onPreview={({ x }) => setPreview(sliderValue(x, max))}
      onCommit={({ x }) => { setDragging(false); void change(sliderValue(x, max)); }}
      onCancel={() => { setDragging(false); setPreview(quantity); }}
      style={{ minHeight: controlBoxFor(colors).minHeight, justifyContent: "center", marginHorizontal: sizeStep(colors, 8, 10, 12) }}>
      <ValueTrack colors={colors} ratio={preview / max} disabled={disabled} />
    </DragArea>
    <View style={[row, { justifyContent: "space-between" }]}><Caption colors={colors}>0</Caption><Caption colors={colors}>{max}</Caption></View>
  </View>;
}
