import { StartingMeasurements } from "./baseline";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

import { apiFetch } from "./api";
import { AccountGate, type CoachStorage } from "./account";
import { JournalTypes } from "./journal-types";
import { coachKey, coachListKey, dateKey, initial, readLocal, sharedMemoryKey, type Entry, type JournalType, type Lesson, type Plan, type State } from "./storage";

const iconPaths = {
  spark: "M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z",
  heart: "M12 21S3 15 3 8a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 7-9 13-9 13z",
  music: "M9 18V5l11-2v13M9 18a3 2 0 11-6 0 3 2 0 016 0zm11-2a3 2 0 11-6 0 3 2 0 016 0z",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16",
  language: "M3 5h13M9 3v2m5 0c-1 6-5 10-11 12m3-9c2 4 4 6 8 8m1 5 3-8 3 8m-5-3h4",
  run: "M16 4a2 2 0 1 0 0 .01M3 20l6-2 3-4m-5-3 4-4 4 2 2 4h4m-10-1 5 5v5",
  strength: "M2 10v4m3-7v10m14-10v10m3-7v4M5 12h14",
  draw: "m4 16 12-12 4 4L8 20l-5 1 1-5zm10-10 4 4",
  cook: "M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM2 12h2m16 0h2M7 8h10m-7 0V5h4v3",
  book: "M12 6c-3-3-6-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2zm0 0v15",
  home: "m3 10 9-7 9 7v10H3zm7 10v-6h4v6",
  chart: "M4 4v16h16M8 15l4-5 3 2 5-7",
  memory: "M5 4h14v13H9l-4 4zm4 5h6m-6 4h4",
  plus: "M12 5v14M5 12h14",
};
function Icon({ name }: { name: keyof typeof iconPaths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

function journalLabel(label: string) {
  return label.replace(/\s*\([^)]*\)/g, "")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

async function ask<T>(task: string, context: unknown): Promise<T> {
  let response = await apiFetch("/api/coach", "POST", { task, context });
  const until = Date.now() + 180_000;
  while (response.status === 202 && Date.now() < until) {
    const { job } = await response.json() as { job: string };
    await new Promise(resolve => setTimeout(resolve, 2000));
    response = await apiFetch(`/api/coach/jobs/${encodeURIComponent(job)}`);
  }
  if (response.status === 202) throw Error("Your coach is still working. Try again shortly.");
  if (!response.ok)
    throw Error(
      "Could not reach the coach. Check the API and model settings, then retry.",
    );
  return response.json();
}
function Coach({ id, shared, updateShared, storage, mode, rename }: {
  id: string;
  storage: CoachStorage;
  mode: string;
  rename: (goal: string) => void;
  shared: string[];
  updateShared: (value: string[]) => void;
}) {
  const key = coachKey(id);
  const [s, set] = useState<State>(() => readLocal(key, initial, storage));
  const latest = useRef(s);
  const pending = useRef(false);
  const [tab, show] = useState("Today");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [feedback, tell] = useState("");
  const { plan, active, draft } = s;
  const [reviewIssue, setReviewIssue] = useState(false);
  const [reviewAttempt, retryReview] = useState(0);
  const [step, go] = useState(storage.resumeSetup && s.goal.trim() ? 2 : -1);
  const goals = ["Lose weight", "Learn guitar", "Code Python", "Learn Spanish", "Run a 5K", "Build strength", "Draw regularly", "Cook at home", "Write a book"];
  const [customGoal, showCustomGoal] = useState(Boolean(s.goal && !goals.includes(s.goal)));
  const [customAnswer, showCustomAnswer] = useState(false);
  const choice = (label: string, selected: boolean, action: () => void, icon?: keyof typeof iconPaths) => (
    <button key={label} className="choice-row" aria-pressed={selected} onClick={action}>
      {icon && <span aria-hidden="true" className="choice-icon"><Icon name={icon}/></span>}
      {label}<span aria-hidden="true" className="choice-mark">{selected ? "✓" : ""}</span>
    </button>
  );
  const [preview, setPreview] = useState<NonNullable<Plan["stretchOptions"]>[number]>();
  const [reviewStep, setReviewStep] = useState(0);
  const [planning, setPlanning] = useState(false);
  const forecastDate = new Date();
  const targetMonth = forecastDate.getMonth() + 3;
  const day = forecastDate.getDate();
  forecastDate.setDate(1);
  forecastDate.setMonth(targetMonth);
  forecastDate.setDate(Math.min(day, new Date(forecastDate.getFullYear(), forecastDate.getMonth() + 1, 0).getDate()));
  const forecastBy = new Intl.DateTimeFormat(undefined, {month:"long", day:"numeric", year:"numeric"}).format(forecastDate);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { step > 0 || s.question || plan ? heading.current?.focus({ preventScroll: true }) : undefined; }, [step,s.question,reviewStep,Boolean(plan)]);
  function save(change: Partial<State>) {
    const next = { ...latest.current, ...change };
    try {
      storage.setItem(key, JSON.stringify(next));
      latest.current = next;
      set(next);
      if (change.goal !== undefined) rename(change.goal);
      warn("");
    } catch {
      warn("Device storage is full. Changes could not be saved.");
    }
  }
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    wait(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Please retry.");
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  const forecastKey = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const seenForecasts = new Set(plan ? [forecastKey(plan.forecast)] : []);
  const stretchOptions = (plan?.stretchOptions ?? []).filter(option => {
    const key = forecastKey(option.forecast);
    if (!key || seenForecasts.has(key)) return false;
    seenForecasts.add(key);
    return true;
  });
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
    recentLogs: s.logs.slice(-10),
    memories: [...(s.memories ?? []), ...(s.useSharedMemory === false ? [] : shared)],
    practiceNote: s.practiceNote,
    completed: s.done,
  };
  async function discover(skip = false) {
    const answers = s.question
      ? [
          ...s.answers,
          {
            question: s.question,
            options: s.options,
            answer: skip ? "Skipped" : s.answer.trim() || "Skipped",
          },
        ]
      : s.answers;
    const details = {
      ...profile, answers,
      memories: s.useSharedMemory === false ? [] : shared.filter(value => value.trim()),
    };
    const wantsGuidance = answers.some(({ answer }) => /need guidance|not sure|you decide|tell me more|recommend|suggest/i.test(answer));
    if (answers.length < 3 && !wantsGuidance) {
      const { question, options } = await ask<{ question: string; options?: string[] }>("discover", details);
      if (question && !answers.some(answer => answer.question.trim().toLowerCase() === question.trim().toLowerCase())) {
        showCustomAnswer(false);
        save({ answers, question, options: options?.length ? options : ["No preference"], answer: "" });
        return;
      }
    }
    setPlanning(true);
    const proposal = await ask<Plan>("plan", details).finally(() => setPlanning(false));
    save({ answers, question: "", options: undefined, answer: "", plan: { ...proposal, lessonIds: proposal.lessons.map(() => crypto.randomUUID()) } });
  }
  function backInSetup() {
    warn("");
    if (plan && reviewStep > 0) {
      setReviewStep(reviewStep - 1);
      return;
    }
    if (plan || s.question) {
      setPreview(undefined);
      const previous = s.answers.at(-1);
      const answer = previous?.answer === "Skipped" ? "" : previous?.answer ?? "";
      showCustomAnswer(Boolean(answer && !previous?.options?.includes(answer)));
      save({
        plan: undefined,
        answers: previous ? s.answers.slice(0, -1) : [],
        question: previous?.question ?? "",
        options: previous?.options,
        answer,
      });
      go(2);
      return;
    }
    go(step === 2 && !goals.includes(s.goal) ? 0 : step - 1);
  }
  const commitment = (
    <label>
      Logging days per week
      <select
        value={s.days}
        onChange={(e) => {
          const days = Number(e.target.value);
          const today = dateKey(new Date());
          save(s.approved ? {
            days,
            commitments: [
              ...(s.commitments ?? [{ from: s.created ?? today, days: s.days }]).filter(c => c.from !== today),
              { from: today, days },
            ],
          } : { days });
        }}
      >
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
  const topics = plan?.lessons.map((title, index) => ({ title, id: plan.lessonIds?.[index] ?? title })) ?? [];
  const complete = (topic: { id: string; title: string }) =>
    s.done.some(item => (item.id ?? item.topic) === topic.id);
  const next = topics.find(topic => !complete(topic));
  function start(topic: { id: string; title: string }) {
    return run(async () => {
      if (active && (active.id ?? active.topic) === topic.id) {
        show("Today");
        return;
      }
      const paused = [...(s.paused ?? []), ...(active ? [active] : [])];
      const lesson = paused.find(item => (item.id ?? item.topic) === topic.id)
        ?? { ...await ask<Lesson>("teach", { ...context, topic: topic.title }), topic: topic.title, id: topic.id, messages: [], attempts: 0 };
      save({ active: lesson, paused: paused.filter(item => (item.id ?? item.topic) !== topic.id), message: "" });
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
  async function prepareEntry(note: string) {
    if (!plan || !note.trim()) return;
    const parsed = await ask<Entry>("log", { types: plan.journal, note });
    const type = plan.journal.find(item => item.name === parsed.type);
    if (!type) throw Error("Choose a journal type to enter this manually.");
    save({
      draft: {
        id: crypto.randomUUID(), type: type.name,
        values: type.fields.map(field => ({
          field,
          value: parsed.values.find(value => value.field === field)?.value ?? "",
        })),
      },
      note,
    });
    show("Journal");
  }

  const review = s.review;
  useEffect(() => {
    if (!review) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void ask<{ memories: string[]; nextPractice: string; note: string }>("review", {
        ...context, sourceVersion: review.id, evidence: review.evidence,
      }).then(result => {
        const current = latest.current;
        if (cancelled || current.review?.id !== review.id || !current.plan) return;
        const plan = current.plan;
        const title = result.nextPractice.trim();
        const add = title && !plan.lessons.some(item => item.toLowerCase() === title.toLowerCase());
        const ids = plan.lessonIds ?? plan.lessons;
        const nextIndex = plan.lessons.findIndex((topic, i) => !current.done.some(item => (item.id ?? item.topic) === ids[i]));
        const index = nextIndex < 0 ? ids.length : nextIndex;
        const updatedPlan = add ? {
          ...plan,
          lessons: [...plan.lessons.slice(0, index), title, ...plan.lessons.slice(index)],
          lessonIds: [...ids.slice(0, index), crypto.randomUUID(), ...ids.slice(index)],
        } : plan;
        save({
          review: undefined, plan: updatedPlan,
          memories: [...new Set([...(current.memories ?? []), ...result.memories])],
          practiceNote: result.note || current.practiceNote,
        });
        setReviewIssue(false);
      }).catch(() => { if (!cancelled) setReviewIssue(true); });
    }, 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [review?.id, reviewAttempt]);

  const today = new Date();
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const loggedDays = new Set(s.logs.map(log => log.day));
  const countDays = (from: string, to: string) => [...loggedDays].filter(day => day >= from && day <= to).length;
  const days = countDays(dateKey(monday), dateKey(today));
  const gapStart = new Date(today);
  gapStart.setDate(gapStart.getDate() - 14);
  const lastLog = s.logs.reduce((latest, log) => log.day > latest ? log.day : latest, s.created ?? dateKey(today));
  const suggestBaseline = lastLog <= dateKey(gapStart) && s.baselineDismissed !== lastLog;
  const pastWeeks = Array.from({ length: 4 }, (_, i) => {
    const start = new Date(monday);
    start.setDate(start.getDate() - (i + 1) * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const from = dateKey(start);
    const to = dateKey(end);
    const commitment = (s.commitments ?? [{ from: s.created ?? dateKey(today), days: s.days }])
      .filter(commitment => commitment.from <= to).at(-1);
    return { from, to, days: countDays(from, to), commitment };
  }).filter(week => week.commitment);
  const curriculum = plan && (
    <ol>
      {topics.map((topic, i) => (
        <li key={topic.id}>
          {topic.title} {complete(topic) && "✓"}
          <div>
            {[-1, 1].map((delta) => (
              <button className="soft" key={delta} disabled={!topics[i + delta]} onClick={() => {
                const ordered = [...topics];
                [ordered[i], ordered[i + delta]] = [ordered[i + delta], ordered[i]];
                save({ plan: { ...plan, lessons: ordered.map(item => item.title), lessonIds: ordered.map(item => item.id) } });
              }}>
                {delta < 0 ? "Move up" : "Move down"}
              </button>
            ))}
            {s.approved && (
              <button onClick={() => start(topic)}>
                {[active, ...(s.paused ?? [])].some(item => item && (item.id ?? item.topic) === topic.id) ? "Resume lesson" : "Study this"}
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
  return (
    <main className={s.approved ? "coach-interior" : "onboarding" + (!plan && !s.question && step === -1 ? " goal-step" : "")}>
      <header hidden={!s.approved && !plan && !s.question && step === -1}>
        {s.approved ? <>CoachMe <small>{mode}</small></> : <>
          <div className="setup-top">
            <button aria-label="Back" disabled={busy || (!plan && !s.question && step === -1)}
              onClick={backInSetup}>‹</button>
            <progress aria-label="Setup progress" value={plan ? 7 + reviewStep : s.question ? 4 + s.answers.length : step + 1} max={9}/>
          </div>
        </>}
      </header>
      {error && <p role="alert">{error}</p>}

      <fieldset disabled={busy}>
        {!plan && !s.question && (
          <section className="wizard">
            <h1 tabIndex={-1} ref={heading}>{step === -1 ? "Meet your coach" : step === 0 ? "What would you love to do?" : step === 1 ? "Where are you starting?" : "How many days a week can you log?"}</h1>
            {step === -1 && <><p>Whatever you’ve tried before, start with where you are today.</p><ul className="welcome-list">
                <li><Icon name="heart"/> Pick a goal you care about</li>
                <li><Icon name="spark"/> Tap through up to 3 quick questions</li>
                <li><Icon name="book"/> See your 3-month forecast</li>
              </ul></>}
            {step===0 && <>
              {goals.map((goal, i) => choice(goal, !customGoal && s.goal === goal, () => {
                showCustomGoal(false);
                save({ goal });
              }, (["heart", "music", "code", "language", "run", "strength", "draw", "cook", "book"] as const)[i]))}
              {choice("Something else", customGoal, () => {
                if (!customGoal) save({ goal: "" });
                showCustomGoal(true);
              }, "plus")}
              {customGoal && <label>I want to<input placeholder="Describe your goal"
                value={s.goal} onChange={e => save({goal:e.target.value})}/></label>}
            </>}
            {step === 1 && (s.goal === "Lose weight" ? <StartingMeasurements value={s.measurements}
              onChange={measurements => save({ measurements })}/> : (s.goal === "Learn guitar" ? ["Brand new", "I know a few chords", "I can play some songs"] :
              ["Brand new", "I’ve tried it a few times", "I do this regularly"]).map(level =>
                choice(level, s.baseline?.[s.goal]?.Experience === level, () => save({
                  baseline: { ...s.baseline, [s.goal]: { Experience: level } },
                }))
              ))}
            {step === 2 && Array.from({ length: 7 }, (_, index) => {
              const days = index + 1;
              return choice(days === 1 ? "1 day" : `${days} days`, s.days === days, () => save({ days }));
            })}
            <footer><span className="setup-status" role="status">{busy && <><Icon name="spark"/>{planning ? "Putting your plan together…" : "Coach is on it…"}</>}</span>
              <button disabled={(step === 0 && !s.goal.trim()) || (step === 1 && (s.goal === "Lose weight" ? !s.measurements : !s.baseline?.[s.goal]?.Experience))} onClick={() => step < 2 ? go(step === 0 && !goals.includes(s.goal) ? 2 : step + 1) : run(() => discover())}>{step === -1 ? "Get started" : "Next →"}</button>
            </footer>
          </section>
        )}
        {s.question && (
          <section className="wizard interview">
            <h1 ref={heading} tabIndex={-1}>{s.question}</h1>
            {s.options?.map(option => choice(option, !customAnswer && s.answer === option, () => {
              showCustomAnswer(false);
              save({ answer: s.answer === option ? "" : option });
            }))}
            {!!s.options?.length && choice("Something else", customAnswer, () => {
              if (!customAnswer) save({ answer: "" });
              showCustomAnswer(true);
            })}
            {(!s.options?.length || customAnswer) && <textarea
              placeholder="Type your answer"
              aria-label="Your answer"
              value={s.answer}
              onChange={(e) => save({ answer: e.target.value })}
            />}
            <footer><span className="setup-status" role="status">{busy && <><Icon name="spark"/>{planning ? "Putting your plan together…" : "Coach is on it…"}</>}</span><button onClick={() => run(() => discover())}>Next →</button></footer>
          </section>
        )}
        {plan && !s.approved && (
          <section className="wizard">
            
            <h1 ref={heading} tabIndex={-1}>{["Your objective", "Your journal", "What you can expect"][reviewStep]}</h1>
            {reviewStep === 0 && <label><textarea aria-label="Objective" rows={5} value={plan.objective}
              onChange={e => save({ plan: { ...plan, objective: e.target.value } })} /></label>}
            {reviewStep === 0 && plan.firstStep && <p className="objective-first-step">{plan.firstStep}</p>}
            {reviewStep === 2 && <>
              <p className="forecast-date">By {forecastBy}</p>
              <div className="forecast-result forecast-hero"><strong>{s.goal}</strong><p>{preview && <><b>{preview.title}</b><br /></>}{preview?.forecast ?? plan.forecast}</p></div>
              {stretchOptions.length > 0 && <section className="stretch-options">
                <h2>What if you went bigger?</h2>
                {stretchOptions.filter(option => option !== preview).map(option => (
                  <details name="stretch-forecast" key={option.title}>
                    <summary><span className="choice-icon"><Icon name="spark"/></span><span>{option.title}</span><span className="stretch-chevron" aria-hidden="true"/></summary>
                    <p className="forecast-result">{option.forecast}</p>
                    <button className="soft" onClick={() => setPreview(option)}>Preview</button>
                  </details>
                ))}
                {preview && <details name="stretch-forecast">
                  <summary>Back to my original forecast</summary>
                  <p className="forecast-result">{plan.forecast}</p>
                  <button className="soft" onClick={() => setPreview(undefined)}>Use original</button>
                </details>}
                <p style={{ textAlign: "center" }}><em>Your coach is with you every step of the way.</em></p>
              </section>}
            </>}
            {reviewStep === 1 && plan.journal.map(j => (
              <article className="journal-preview" key={j.name}>
                <h2><span className="choice-icon"><Icon name="book"/></span>{journalLabel(j.name)}</h2>
                <ul>{j.fields.map(field => <li key={field}>{journalLabel(field)}</li>)}</ul>
              </article>
            ))}
            <footer><span className="setup-status" role="status">{busy && <><Icon name="spark"/>{planning ? "Putting your plan together…" : "Coach is on it…"}</>}</span>
              {reviewStep < 2 ? <button disabled={!plan.objective.trim()} onClick={() => setReviewStep(reviewStep + 1)}>Next →</button> :
                <button onClick={() => run(async () => {
                  let selected = plan;
                  if (preview) {
                    setPlanning(true);
                    try {
                      const revised = await ask<Plan>("plan", {
                        ...profile, currentObjective: plan.objective,
                        acceptedApproach: preview.title, targetForecast: preview.forecast,
                      });
                      selected = { ...revised, journal: plan.journal, forecast: preview.forecast, forecastApproach: preview.title,
                        lessonIds: revised.lessons.map(() => crypto.randomUUID()) };
                    } finally {
                      setPlanning(false);
                    }
                  }
                  if (storage.requireAccount) {
                    storage.requireAccount(selected);
                    return;
                  }
                  const created = dateKey(new Date());
                  save({
                    approved: true, created, commitments: [{ from: created, days: s.days }],
                    plan: { ...selected, forecast: "", forecastApproach: undefined, milestones: undefined, stretchOptions: undefined },
                  });
                })}>Start now</button>}
            </footer>
            {reviewStep === 0 && <button className="soft" onClick={() => {
              setReviewStep(0);
              setPreview(undefined);
              save({ plan: undefined, answers: [] });
            }}>Start setup again</button>}
          </section>
        )}
        {plan && s.approved && !storage.requireAccount && (
          <>
            <h1>{s.goal}</h1>
            <p className="coach-objective">{plan.objective}</p>
            <nav aria-label="Coach sections">
              {["Today", "Lessons", "Journal", "Progress", "Memory"].map((t, index) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => show(t)}
                >
                  <span className="interior-nav-icon"><Icon name={(["home", "book", "draw", "chart", "memory"] as const)[index]}/></span>
                  {t}
                </button>
              ))}
            </nav>
            {tab === "Lessons" && (
              <>
                {curriculum}
              </>
            )}
            {tab === "Today" && suggestBaseline && <article>
              <h2>Want to log a fresh starting point?</h2>
              <p>You can pick up where you left off. A new entry can help {s.name} tailor what comes next.</p>
              <button onClick={() => show("Journal")}>Open journal</button>
              <button className="soft" onClick={() => save({ baselineDismissed: lastLog })}>Dismiss</button>
            </article>}
            {tab === "Today" &&
              (!active ? (
                <article>
                  <small>Today with {s.name} · {s.done.length} completed</small>
                  {s.practiceNote && <p>{s.practiceNote}</p>}
                  {reviewIssue && <button className="soft" onClick={() => retryReview(attempt => attempt + 1)}>Retry progress review</button>}
                  <h2>{next?.title ?? "All lessons complete"}</h2>
                  {next && (
                    <button onClick={() => start(next)}>Begin lesson</button>
                  )}
                </article>
              ) : (
                <>
                  <article>
                    <small>Today’s lesson</small><h2>{active.topic}</h2>
                    <p>{active.reading}</p>
                  </article>
                  {active.messages.map((m, i) => (
                    <p className={i%2?"reply":"reply mine"} key={i}>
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
                  <button className="soft" disabled={!s.message.trim()} onClick={() => run(() => prepareEntry(s.message))}>Log this</button>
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
                                ...s.done.filter(item => (item.id ?? item.topic) !== (active.id ?? active.topic)),
                                { topic: active.topic, id: active.id, attempts },
                              ],
                              review: {
                                id: crypto.randomUUID(),
                                evidence: { topic: active.topic, attempts, conversation: active.messages.slice(-8) },
                              },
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
            {tab === "Memory" && <>
              <h2>Coach memory</h2>
              <label>What this coach should remember<textarea value={(s.memories ?? []).join("\n")}
                onChange={e => save({ memories: e.target.value.split("\n") })}/></label>
              <label><input className="check" type="checkbox" checked={s.useSharedMemory !== false}
                onChange={e => save({ useSharedMemory: e.target.checked })}/> Use shared memories for this coach</label>
              <label>What all your coaches should remember<textarea value={shared.join("\n")}
                onChange={e => updateShared(e.target.value.split("\n"))}/></label>
            </>}
            {tab === "Progress" && (
              <>
                <h2>
                  {days} of {s.days} logging days this week
                </h2>
                {commitment}
                <p>{s.done.length} lessons completed</p>
                {pastWeeks.length > 0 && <><h2>Recent weeks</h2><ul>{pastWeeks.map(week => <li key={week.from}>
                  Week of {week.from} · {week.days} of {week.commitment?.days} logging days
                </li>)}</ul></>}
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
                      onClick={() => {
                        const current = latest.current;
                        if (!current.draft) return;
                        const entry = { ...current.draft, day: dateKey(new Date()) };
                        save({
                          logs: [...current.logs, entry], draft: undefined, note: "",
                          review: { id: crypto.randomUUID(), evidence: entry },
                        });
                      }}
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
                      onClick={() => run(() => prepareEntry(s.note))}
                    >
                      Prepare entry
                    </button>
                    <h2>Enter manually</h2>
                    <JournalTypes types={plan.journal}
                      suggest={description => ask<JournalType>("journalType", { goal: s.goal, objective: plan.objective, description, existing: plan.journal })}
                      save={journal => save({ plan: { ...plan, journal } })}/>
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
function App({ storage, mode }: { storage: CoachStorage; mode: string }) {
  const [index, setIndex] = useState(() => readLocal(coachListKey, { ids: ["first"], selected: "first" }, storage));
  const [shared, setShared] = useState(() => readLocal<string[]>(sharedMemoryKey, [], storage));
  const [error, setError] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  function saveIndex(next: typeof index) {
    try {
      storage.setItem(coachListKey, JSON.stringify(next));
      setIndex(next);
      setError("");
    } catch {
      setError("Could not save coach selection.");
    }
  }
  return <>
    {!storage.requireAccount && <aside className="coach-picker">
      <label>Coach <select value={index.selected} onChange={e => saveIndex({ ...index, selected: e.target.value })}>
        {index.ids.map(id => <option key={id} value={id}>{(names[id] ?? readLocal(coachKey(id), initial, storage).goal) || "New coach"}</option>)}
      </select></label>
      <button className="soft" onClick={() => {
        const selected = crypto.randomUUID();
        saveIndex({ ids: [...index.ids, selected], selected });
      }}>Add coach</button>
      {error && <p role="alert">{error}</p>}
    </aside>}
    <Coach key={index.selected} id={index.selected} shared={shared} storage={storage} mode={mode}
      rename={goal => setNames(current => ({ ...current, [index.selected]: goal }))} updateShared={value => {
      try {
        storage.setItem(sharedMemoryKey, JSON.stringify(value));
        setShared(value);
        setError("");
      } catch {
        setError("Could not save shared memory.");
      }
    }}/>
  </>;
}

createRoot(document.getElementById("root")!).render(<AccountGate>{(storage, mode) => <App storage={storage} mode={mode}/>}</AccountGate>);
