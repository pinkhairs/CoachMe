import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

type Entry = { type: string; values: { field: string; value: string }[] };
type Plan = {
  objective: string;
  forecast: string;
  lessons: string[];
  journal: { name: string; fields: string[] }[];
};
type Lesson = {
  reading: string;
  question: string;
  choices: string[];
  correct: number;
  hint: string;
  suggestions: string[];
  topic: string;
  messages: string[];
  attempts: number;
};
type State = {
  goal: string;
  name: string;
  style: string;
  days: number;
  answers: { question: string; answer: string }[];
  question: string;
  plan?: Plan;
  approved: boolean;
  active?: Lesson;
  done: { topic: string; attempts: number }[];
  logs: (Entry & { day: string })[];
  draft?: Entry;
  message: string;
  note: string;
  answer: string;
  created?: string;
};
const initial: State = {
  goal: "",
  name: "Coach",
  style: "",
  days: 3,
  answers: [],
  question: "",
  approved: false,
  done: [],
  logs: [],
  message: "",
  note: "",
  answer: "",
};
const key = "coachme.local.v1";
function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
async function ask<T>(task: string, context: unknown): Promise<T> {
  const response = await fetch("/api/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task, context }),
  });
  if (!response.ok)
    throw Error(
      "Could not reach the coach. Check the API and model settings, then retry.",
    );
  return response.json();
}
function App() {
  const [s, set] = useState<State>(
    () => JSON.parse(localStorage.getItem(key) ?? "null") ?? initial,
  );
  const [tab, show] = useState("Today");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [feedback, tell] = useState("");
  const { plan, active, draft } = s;
  function save(change: Partial<State>) {
    const next = { ...s, ...change };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
      warn("");
    } catch {
      warn("Device storage is full. Changes could not be saved.");
    }
  }
  async function run(action: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Please retry.");
    } finally {
      wait(false);
    }
  }
  const profile = {
    goal: s.goal,
    coach: s.name,
    writingStyle: s.style,
    daysPerWeek: s.days,
    answers: s.answers,
  };
  const context = {
    ...profile,
    objective: plan?.objective,
    lessons: plan?.lessons,
    completed: s.done,
    recentLogs: s.logs.slice(-10),
  };
  async function discover(finish = false, skip = false) {
    const answers = s.question
      ? [
          ...s.answers,
          {
            question: s.question,
            answer: skip ? "Skipped" : s.answer.trim() || "Skipped",
          },
        ]
      : s.answers;
    const details = { ...profile, answers };
    if (!finish) {
      const { question } = await ask<{ question: string }>("discover", details);
      if (question) {
        save({ answers, question, answer: "" });
        return;
      }
    }
    const proposal = await ask<Plan>("plan", details);
    save({ answers, question: "", answer: "", plan: proposal });
  }
  const commitment = (
    <label>
      Logging days per week
      <select
        value={s.days}
        onChange={(e) => save({ days: Number(e.target.value) })}
      >
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
  const next = plan?.lessons.find((t) => !s.done.some((d) => d.topic === t));
  function start(topic: string) {
    return run(async () => {
      const lesson = await ask<Lesson>("teach", { ...context, topic });
      save({
        active: { ...lesson, topic, messages: [], attempts: 0 },
        message: "",
      });
      tell("");
      show("Today");
    });
  }
  function send(message: string) {
    return run(async () => {
      if (!active || !message.trim()) return;
      const reply = await ask<{ answer: string; suggestions: string[] }>(
        "chat",
        {
          ...context,
          topic: active.topic,
          reading: active.reading,
          conversation: active.messages.slice(-12),
          message,
        },
      );
      save({
        active: {
          ...active,
          messages: [...active.messages, message, reply.answer],
          suggestions: reply.suggestions,
        },
        message: "",
      });
    });
  }
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const days = new Set(
    s.logs
      .filter((l) => l.day >= dateKey(monday) && l.day <= dateKey(new Date()))
      .map((l) => l.day),
  ).size;
  const curriculum = plan && (
    <ol>
      {plan.lessons.map((topic, i) => (
        <li key={i}>
          {topic} {s.done.some((d) => d.topic === topic) && "✓"}
          <div>
            {[-1, 1].map((delta) => (
              <button
                className="soft"
                key={delta}
                disabled={!plan.lessons[i + delta] || !!active}
                onClick={() => {
                  const lessons = [...plan.lessons];
                  [lessons[i], lessons[i + delta]] = [
                    lessons[i + delta],
                    lessons[i],
                  ];
                  save({ plan: { ...plan, lessons } });
                }}
              >
                {delta < 0 ? "Move up" : "Move down"}
              </button>
            ))}
            {s.approved && !active && (
              <button onClick={() => start(topic)}>Study this</button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
  return (
    <main>
      <header>
        CoachMe <small>Local preview</small>
      </header>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Your coach is thinking…</p>}
      <fieldset disabled={busy}>
        {!plan && !s.question && (
          <>
            <h1>What’s your goal?</h1>
            <label>
              I want to
              <input
                placeholder="Learn guitar"
                value={s.goal}
                onChange={(e) => save({ goal: e.target.value })}
              />
            </label>
            <button
              className="soft"
              onClick={() => save({ goal: "Lose weight" })}
            >
              Lose weight
            </button>
            <label>
              Coach name
              <input
                value={s.name}
                onChange={(e) => save({ name: e.target.value })}
              />
            </label>
            {commitment}
            <label>
              Writing preferences (optional)
              <input
                value={s.style}
                onChange={(e) => save({ style: e.target.value })}
              />
            </label>
            <p>
              Saved in this browser. Coaching requests send relevant answers and
              recent entries to the configured AI provider.
            </p>
            <button
              disabled={!s.goal.trim() || !s.name.trim()}
              onClick={() => run(() => discover())}
            >
              Continue
            </button>
            <button
              disabled={!s.goal.trim() || !s.name.trim()}
              className="soft"
              onClick={() => run(() => discover(true))}
            >
              Build with these details
            </button>
          </>
        )}
        {s.question && (
          <>
            <small>{s.goal}</small>
            <h1>{s.question}</h1>
            <textarea
              aria-label="Your answer"
              value={s.answer}
              onChange={(e) => save({ answer: e.target.value })}
            />
            <button onClick={() => run(() => discover())}>Continue</button>
            <button
              className="soft"
              onClick={() => run(() => discover(false, true))}
            >
              Skip
            </button>
            <button className="soft" onClick={() => run(() => discover(true))}>
              Review my coach now
            </button>
          </>
        )}
        {plan && !s.approved && (
          <>
            <h1>{s.goal}</h1>
            <label>
              Objective
              <textarea
                value={plan.objective}
                onChange={(e) =>
                  save({ plan: { ...plan, objective: e.target.value } })
                }
              />
            </label>
            <article>
              <h2>Three months from starting</h2>
              <p>
                If you log {s.days} days a week, here’s what looks possible.
              </p>
              {plan.forecast}
            </article>
            <h2>Your lessons</h2>
            {curriculum}
            <h2>Your journal</h2>
            {plan.journal.map((j) => (
              <p key={j.name}>
                {j.name} · {j.fields.join(", ")}
              </p>
            ))}
            <button
              disabled={!plan.objective.trim()}
              onClick={() =>
                save({
                  approved: true,
                  created: dateKey(new Date()),
                  plan: { ...plan, forecast: "" },
                })
              }
            >
              Approve and start
            </button>
            <button
              className="soft"
              onClick={() => save({ plan: undefined, answers: [] })}
            >
              Start setup again
            </button>
          </>
        )}
        {plan && s.approved && (
          <>
            <h1>{s.goal}</h1>
            <p>{plan.objective}</p>
            <nav>
              {["Today", "Lessons", "Journal", "Progress"].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => show(t)}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === "Lessons" && (
              <>
                {active && (
                  <p>
                    Finish your current lesson to reorder or choose another
                    topic.
                  </p>
                )}
                {curriculum}
              </>
            )}
            {tab === "Today" &&
              (!active ? (
                <article>
                  <small>{s.name}</small>
                  <h2>{next ?? "All lessons complete"}</h2>
                  {next && (
                    <button onClick={() => start(next)}>Begin lesson</button>
                  )}
                </article>
              ) : (
                <>
                  <article>
                    <h2>{active.topic}</h2>
                    <p>{active.reading}</p>
                  </article>
                  {active.messages.map((m, i) => (
                    <p key={i}>
                      <strong>{i % 2 ? s.name : "You"}</strong>
                      <br />
                      {m}
                    </p>
                  ))}
                  {active.suggestions.map((q) => (
                    <button key={q} className="soft" onClick={() => send(q)}>
                      {q}
                    </button>
                  ))}
                  <textarea
                    aria-label="Ask your coach"
                    placeholder="Ask your own question"
                    value={s.message}
                    onChange={(e) => save({ message: e.target.value })}
                  />
                  <button
                    disabled={!s.message.trim()}
                    onClick={() => send(s.message)}
                  >
                    Ask {s.name}
                  </button>
                  <article>
                    <h2>Check your understanding</h2>
                    <p>{active.question}</p>
                    {active.choices.map((c, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          const attempts = active.attempts + 1;
                          if (i === active.correct) {
                            save({
                              done: [
                                ...s.done,
                                { topic: active.topic, attempts },
                              ],
                              active: undefined,
                              message: "",
                            });
                            tell("");
                          } else {
                            save({ active: { ...active, attempts } });
                            tell(active.hint + " Try again.");
                          }
                        }}
                      >
                        {c}
                      </button>
                    ))}
                    <p role="status">{feedback}</p>
                  </article>
                </>
              ))}
            {tab === "Progress" && (
              <>
                <h2>
                  {days} of {s.days} logging days this week
                </h2>
                {commitment}
                <p>{s.done.length} lessons completed</p>
              </>
            )}
            {tab === "Journal" && (
              <>
                {draft ? (
                  <>
                    <h2>Review {draft.type}</h2>
                    {draft.values.map((v, i) => (
                      <label key={i}>
                        {v.field}
                        <input
                          value={v.value}
                          onChange={(e) =>
                            save({
                              draft: {
                                ...draft,
                                values: draft.values.map((item, k) =>
                                  k === i
                                    ? { ...item, value: e.target.value }
                                    : item,
                                ),
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                    <button
                      disabled={!draft.values.some((v) => v.value.trim())}
                      onClick={() =>
                        save({
                          logs: [
                            ...s.logs,
                            { ...draft, day: dateKey(new Date()) },
                          ],
                          draft: undefined,
                          note: "",
                        })
                      }
                    >
                      Confirm entry
                    </button>
                    <button
                      className="soft"
                      onClick={() => save({ draft: undefined })}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <h2>What did you do?</h2>
                    <textarea
                      aria-label="Describe your entry"
                      value={s.note}
                      onChange={(e) => save({ note: e.target.value })}
                    />
                    <button
                      disabled={!s.note.trim()}
                      onClick={() =>
                        run(async () => {
                          const parsed = await ask<Entry>("log", {
                            types: plan.journal,
                            note: s.note,
                          });
                          const type = plan.journal.find(
                            (t) => t.name === parsed.type,
                          );
                          if (!type)
                            throw Error(
                              "Choose a journal type below to enter this manually.",
                            );
                          save({
                            draft: {
                              type: type.name,
                              values: type.fields.map((field) => ({
                                field,
                                value:
                                  parsed.values.find((v) => v.field === field)
                                    ?.value ?? "",
                              })),
                            },
                          });
                        })
                      }
                    >
                      Prepare entry
                    </button>
                    <h2>Enter manually</h2>
                    {plan.journal.map((t) => (
                      <button
                        key={t.name}
                        className="soft"
                        onClick={() =>
                          save({
                            draft: {
                              type: t.name,
                              values: t.fields.map((field) => ({
                                field,
                                value: "",
                              })),
                            },
                          })
                        }
                      >
                        {t.name}
                      </button>
                    ))}
                  </>
                )}
                {s.logs
                  .slice()
                  .reverse()
                  .map((l, i) => (
                    <article key={i}>
                      <small>{l.day}</small>
                      <h2>{l.type}</h2>
                      {l.values.map((v) => (
                        <p key={v.field}>
                          {v.field} · {v.value}
                        </p>
                      ))}
                    </article>
                  ))}
              </>
            )}
          </>
        )}
      </fieldset>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
