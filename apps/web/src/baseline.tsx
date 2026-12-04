import { useState } from "react";

export type Measurements = {
  weight: { value: number; unit: "lb" | "kg" };
  height: { value: number; unit: "cm" } | { feet: number; inches: number; unit: "ft-in" };
  gender: string;
};

export function StartingMeasurements({ value, onChange }: {
  value?: Measurements;
  onChange: (value: Measurements | undefined) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState<string>();
  const weight = draft?.weight ?? { value: 0, unit: "lb" };
  const height = draft?.height ?? { feet: 0, inches: 0, unit: "ft-in" };
  const gender = draft?.gender ?? "";
  const validWeight = Number.isFinite(weight.value) && weight.value > 0;
  const validHeight = height.unit === "cm" ? Number.isFinite(height.value) && height.value > 0 :
    Number.isInteger(height.feet) && height.feet >= 0 && Number.isInteger(height.inches) &&
    height.inches >= 0 && height.inches <= 11 && height.feet * 12 + height.inches > 0;

  function update(next: Measurements) {
    setDraft(next);
    const h = next.height;
    const goodHeight = h.unit === "cm" ? Number.isFinite(h.value) && h.value > 0 :
      Number.isInteger(h.feet) && h.feet >= 0 && Number.isInteger(h.inches) &&
      h.inches >= 0 && h.inches <= 11 && h.feet * 12 + h.inches > 0;
    onChange(Number.isFinite(next.weight.value) && next.weight.value > 0 && goodHeight &&
      next.gender.trim() && next.gender !== "Self-describe" ? next : undefined);
  }

  function units<T extends string>(options: readonly T[], selected: T, select: (unit: T) => void) {
    return <div className="baseline-actions">{options.map(unit =>
      <button key={unit} aria-pressed={unit === selected} onClick={() => { if (unit !== selected) select(unit); }}>
        {unit === "ft-in" ? "ft + in" : unit}
      </button>)}</div>;
  }
  function number(label: string, value: number, change: (n: number) => void, decimal = false, showZero = false) {
    return <label>{label}<input type="number" min={0} step={decimal ? "any" : 1}
      inputMode={decimal ? "decimal" : "numeric"} value={value || (showZero ? 0 : "")}
      onChange={event => change(Number(event.target.value))}/></label>;
  }

  const cards = [
    { title: "Current weight", icon: "M4 20h16l-2-14H6zM9 9a3 3 0 0 1 6 0", summary: validWeight ? `${weight.value} ${weight.unit}` : "Set weight", body: <>
      {units(["lb", "kg"] as const, weight.unit, unit => update({ weight: { value: 0, unit }, height, gender }))}
      {number(weight.unit, weight.value, value => update({ weight: { ...weight, value }, height, gender }), true)}
    </> },
    { title: "Height", icon: "M8 3h8v18H8zM8 7h4M8 11h3M8 15h4", summary: validHeight ? height.unit === "cm" ? `${height.value} cm` : `${height.feet} ft ${height.inches} in` : "Set height", body: <>
      {units(["ft-in", "cm"] as const, height.unit, unit => update({ weight, gender, height: unit === "cm" ? { unit, value: 0 } : { unit, feet: 0, inches: 0 } }))}
      <div className="baseline-actions">{height.unit === "cm"
        ? number("cm", height.value, value => update({ weight, gender, height: { ...height, value } }), true)
        : <>{number("ft", height.feet, feet => update({ weight, gender, height: { ...height, feet } }))}
           {number("in", height.inches, inches => update({ weight, gender, height: { ...height, inches } }), false, true)}</>}
      </div>
    </> },
    { title: "Gender", icon: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0", summary: gender && gender !== "Self-describe" ? gender : "Choose gender", body: <>
      <div className="baseline-actions">{["Woman", "Man", "Nonbinary", "Self-describe", "Prefer not to say"].map(option =>
        <button key={option} aria-pressed={gender === option} onClick={() => update({ weight, height, gender: option })}>{option}</button>)}</div>
      {gender === "Self-describe" && <label>Your words<input onBlur={event => {
        if (event.target.value.trim()) update({ weight, height, gender: event.target.value.trim() });
      }}/></label>}
    </> },
  ];

  return <div className="baseline-cards">{cards.map(card => <section key={card.title}>
    <button className="baseline-card" aria-expanded={open === card.title} onClick={() => setOpen(open === card.title ? undefined : card.title)}>
      <span className="choice-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d={card.icon}/></svg></span>
      <span><strong>{card.title}</strong><br/>{card.summary}</span>
    </button>
    {open === card.title && <div className="baseline-editor">{card.body}
      <button className="soft" onClick={() => setOpen(undefined)}>Done</button>
    </div>}
  </section>)}</div>;
}
