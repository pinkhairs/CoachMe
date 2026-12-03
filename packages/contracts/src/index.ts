import { z } from "zod";

export const healthResponse = z.object({ status: z.literal("ok") });

const text = z.string().trim().min(1);
const list = z.array(text).min(1);
export const workflows = {
  discover: z.object({ question: z.string() }),
  plan: z.object({
    objective: text,
    forecast: text,
    lessons: list,
    journal: z.array(z.object({ name: text, fields: list })).min(1),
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
  chat: z.object({ answer: text, suggestions: list }),
  log: z.object({
    type: text,
    values: z.array(z.object({ field: text, value: text })),
  }),
};
export const requestSchema = z.object({
  task: z.enum(["discover", "plan", "teach", "chat", "log"]),
  context: z.record(z.string(), z.unknown()),
});
export function parseResult(task: keyof typeof workflows, raw: string) {
  return workflows[task].parse(
    JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")),
  );
}
