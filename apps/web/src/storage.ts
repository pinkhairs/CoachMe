import type { Measurements } from "./baseline";
export type Entry = { type: string; values: { field: string; value: string }[] };
export type JournalType = { name: string; fields: string[] };
export type Plan = {
  objective: string;
  forecast: string;
  forecastApproach?: string;
  firstStep?: string;
  stretchOptions?: { title: string; forecast: string }[];
  milestones?: string[];
  lessons: string[];
  lessonIds?: string[];
  journal: JournalType[];
};
export type Lesson = {
  reading: string;
  question: string;
  choices: string[];
  correct: number;
  hint: string;
  suggestions: string[];
  topic: string;
  id?: string;
  messages: string[];
  attempts: number;
};
export type State = {
  goal: string;
  measurements?: Measurements;
  baseline?: Record<string, Record<string, string>>;
  name: string;
  style: string;
  days: number;
  answers: { question: string; answer: string; options?: string[] }[];
  question: string;
  options?: string[];
  plan?: Plan;
  approved: boolean;
  active?: Lesson;
  paused?: Lesson[];
  done: { topic: string; attempts: number; id?: string }[];
  logs: (Entry & { day: string; id?: string })[];
  draft?: Entry & { id?: string };
  message: string;
  note: string;
  answer: string;
  created?: string;
  commitments?: { from: string; days: number }[];
  memories?: string[];
  useSharedMemory?: boolean;
  practiceNote?: string;
  baselineDismissed?: string;
  review?: { id: string; evidence: unknown };

};
export const initial: State = {
  goal: "", name: "Coach", style: "", days: 3, answers: [], question: "",
  approved: false, done: [], logs: [], message: "", note: "", answer: "",
};

export function dateKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [date.getFullYear(), month, day].join("-");
}

export function readLocal<T>(key: string, fallback: T, storage: Pick<Storage, "getItem"> = localStorage): T {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "null");
    return value && typeof value === "object" && !Array.isArray(value) && fallback && typeof fallback === "object" && !Array.isArray(fallback)
      ? { ...fallback, ...value } : value ?? fallback;
  } catch {
    return fallback;
  }
}

export const legacyCoachKey = "coachme.local.v1";
export const coachListKey = "coachme.coaches";
export const sharedMemoryKey = "coachme.shared-memory";
export const coachKey = (id: string) => id === "first" ? legacyCoachKey : `coachme.coach.${id}`;
