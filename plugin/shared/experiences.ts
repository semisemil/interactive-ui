import { z } from "zod";

const title = z.string().trim().min(1).max(200);
const text = z.string().max(6000);
const cell = z.union([z.string().max(3000),z.number().finite(),z.boolean(),z.null()]);
const option = z.tuple([title,title,text]);
export const experiences = {
  Step: z.object({title,steps:z.array(z.tuple([title,text,z.array(z.tuple([title,cell,z.boolean().optional()])).max(24)])).min(1).max(40)}).strict(),
  Compare: z.object({title,options:z.array(title).min(2).max(6),rows:z.array(z.tuple([title,z.array(cell).min(2).max(6)])).max(100),baseline:z.number().int().nonnegative().default(0)}).strict().superRefine((value,ctx) => {
    if (new Set(value.options).size !== value.options.length) ctx.addIssue({code:"custom",message:"Compare options must be unique"});
    if (value.baseline >= value.options.length) ctx.addIssue({code:"custom",message:"Compare baseline must name an option index"});
    if (value.rows.some(row => row[1].length !== value.options.length)) ctx.addIssue({code:"custom",message:"Compare needs one value per option in each row"});
  }),
  InlineExploration: z.object({title,items:z.array(z.tuple([title,text,text])).min(1).max(40)}).strict(),
  KnowledgeCheck: z.object({question:title,options:z.array(option).min(2).max(8),correctId:title,hint:text,explanation:text.default("")}).strict().superRefine((value,ctx) => {
    const ids=value.options.map(option => option[0]);
    if (new Set(ids).size !== ids.length || !ids.includes(value.correctId)) ctx.addIssue({code:"custom",message:"KnowledgeCheck needs unique option IDs and an existing correctId"});
  }),
  RichText: z.object({markdown:z.string().max(12000)}).strict(),
};

export const experienceSyntax = 'Compare("Diff",["A","B"],[["Fee (USD)",[2,3]],["Gift",[true,true]]]) built-in baseline and differences-only toggles; include shared rows, units in labels. Step(title,[[name,explanation,[[label,value,highlight?]]]]) prev/next. InlineExploration(title,[[label,summary,detail]]) KnowledgeCheck(question,[[id,answer,feedback]],correctId,hint,explanation?)';
