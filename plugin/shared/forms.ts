import { z } from "zod";
import { plainText, uniqueLabels } from "./markdown.ts";
import type { Json } from "./surface.ts";

export const formField = z.object({
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]*$/).max(128),
  label: z.string().min(1).max(200),
  type: z.enum(["text", "textarea", "number", "select", "multiselect", "checkbox", "date"]),
  required: z.boolean().default(false),
  hint: z.string().max(1000).default(""),
  options: z.array(z.string().min(1)).max(100).default([]),
}).strict();
export const formFields = z.array(formField).min(1).max(30).superRefine((fields, ctx) => {
  if (new Set(fields.map(field => field.id)).size !== fields.length)
    ctx.addIssue({ code: "custom", message: "Form field IDs must be unique" });
  for (const field of fields) {
    if (["select", "multiselect"].includes(field.type) && !field.options.length)
      ctx.addIssue({ code: "custom", message: field.label + " needs options" });
    if (!uniqueLabels(field.options))
      ctx.addIssue({ code: "custom", message: field.label + " has duplicate options" });
  }
});
export type FormField = z.infer<typeof formField>;
export type Answers = Record<string, Json>;

export const isEmpty = (value: Json | undefined) =>
  value === undefined || value === null || value === "" || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);

export function answerErrors(fields: FormField[], answers: Answers, required = true): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const key of Object.keys(answers)) if (!fields.some(field => field.id === key)) errors[key] = "Unknown form field: " + key;
  for (const field of fields) {
    const value = answers[field.id];
    if (isEmpty(value)) {
      if (required && field.required) errors[field.id] = field.label + " is required";
      continue;
    }
    let valid: boolean;
    switch (field.type) {
      case "number": valid = typeof value === "number" && Number.isFinite(value); break;
      case "checkbox": valid = typeof value === "boolean"; break;
      case "select": valid = typeof value === "string" && field.options.includes(value); break;
      case "multiselect": valid = Array.isArray(value) && value.every(item => typeof item === "string" && field.options.includes(item)) && new Set(value).size === value.length; break;
      case "date": valid = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; break;
      default: valid = typeof value === "string" && value.length <= 10000;
    }
    if (!valid) errors[field.id] = "Invalid answer for " + field.label;
    else if (required && field.required && field.type === "checkbox" && value !== true) errors[field.id] = field.label + " must be checked";
  }
  return errors;
}

export function answerText(type: string, value: Json): string {
  if (Array.isArray(value)) return value.map(item => {
    const label = plainText(String(item));
    return /[,"\r\n]/.test(label) ? JSON.stringify(label) : label;
  }).join(", ");
  return type === "Select" || type === "select" ? plainText(String(value)) : String(value);
}

export function formMessage(component: { id: string; type: string; props: Record<string, Json> }): string {
  const { props } = component;
  const title = plainText(String(props.title ?? "")).trim();
  if (component.type !== "InputForm") {
    if (!props.selected) throw Error("Choose an option before submitting");
    const selected = plainText(String(props.selected));
    return title ? title + ": " + selected : selected;
  }
  const fields = formFields.parse(props.fields);
  const answers = z.record(z.string(), z.json()).parse(props.answers);
  const errors = Object.values(answerErrors(fields, answers));
  if (errors.length) throw Error(errors.join("; "));
  const lines = fields.map(field => {
    const value = answers[field.id];
    const text = isEmpty(value) ? "(empty)" : answerText(field.type, value);
    return plainText(field.label) + ": " + text;
  });
  return [...(title ? [title] : []), ...lines].join("\n");
}
