import { z } from "zod";

export const healthResponse = z.object({ status: z.literal("ok") });

const text = z.string().trim().min(1);
const list = z.array(text).min(1);
const uniqueList = list.refine(values => new Set(values.map(value => value.toLowerCase())).size === values.length);
export const workflows = {
  discover: z.object({ question: z.string(), options: z.array(text).max(4).optional() }),
  plan: z.object({
    objective: text,
    firstStep: text.optional(),
    forecast: text,
    stretchOptions: z.array(z.object({ title: text, forecast: text })).max(3).optional(),
    milestones: z.array(text).max(3).optional(),
    lessons: uniqueList,
    journal: z.array(z.object({ name: text, fields: uniqueList })).min(1)
      .refine(types => new Set(types.map(type => type.name.toLowerCase())).size === types.length),
  }),
  teach: z
    .object({
      reading: text,
      question: text,
      choices: z.array(text).min(2),
      correct: z.number().int().nonnegative(),
      hint: text,
      suggestions: list,
    })
    .refine((x) => x.correct < x.choices.length),
  journalType: z.object({ name: text.max(100), fields: uniqueList.max(20) }),
  review: z.object({
    memories: z.array(text.max(400)).max(5),
    nextPractice: z.string().max(150),
    note: z.string().max(400),
  }),
  chat: z.object({ answer: text, suggestions: list }),
  log: z.object({
    type: text,
    values: z.array(z.object({ field: text, value: text })),
  }),
};
export const requestSchema = z.object({
  task: z.enum(["discover", "plan", "teach", "chat", "log", "review", "journalType"]),
  context: z.record(z.string(), z.unknown()),
});
export function parseResult(task: keyof typeof workflows, raw: string) {
  return workflows[task].parse(
    JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")),
  );
}

export const accountInput = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/),
  password: z.string().min(12).max(128),
});

export const workspaceInput = z.object({
  version: z.number().int().nonnegative().max(2147483646),
  memory: z.array(z.string().max(5000)).max(500),
  coaches: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]{1,64}$/),
    state: z.record(z.string(), z.unknown()),
  })).max(100),
  selected: z.string().nullable(),
}).refine(workspace => {
  const ids = new Set(workspace.coaches.map(coach => coach.id));
  return ids.size === workspace.coaches.length
    && (workspace.selected === null ? ids.size === 0 : ids.has(workspace.selected));
});

export type Workspace = z.infer<typeof workspaceInput>;
