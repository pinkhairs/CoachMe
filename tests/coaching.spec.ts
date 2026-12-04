import { expect, test } from "@playwright/test";

for (const goal of ["Code Python", "Lose weight"]) {
  test(`${goal} uses the same coaching workflow`, async ({ page }) => {
    const topics = goal === "Code Python" ? ["Variables", "Loops"] : ["Meal planning", "Building routines"];
    const journal = { name: "Practice", fields: ["Minutes"] };
    let taught: string | undefined;
    let review = false;
    await page.route("**/api/coach", async (route) => {
      const { task, context } = route.request().postDataJSON();
      switch (task) {
        case "discover":
          return route.fulfill({ json: { question: context.answers.length ? "" : "What have you tried?" } });
        case "plan":
          expect(context.goal).toBe(goal);
          expect(context.answers[0].answer).toBe("Skipped");
          return route.fulfill({ json: { objective: "Build a steady routine", forecast: "You may build a steady routine.", lessons: topics, journal: [journal] } });
        case "teach":
          taught = context.topic;
          return route.fulfill({ json: { reading: "Worked example", question: "Which example fits?", choices: ["Try a different example", "Apply the example"], correct: 1, hint: "Review the example.", suggestions: ["Why does it work?"] } });
        case "review":
          return route.fulfill({ json: review
            ? { memories: ["Practiced ten minutes"], nextPractice: "Apply it again", note: "Try another example." }
            : { memories: [], nextPractice: "", note: "" } });
        case "journalType":
          return route.fulfill({ json: { name: "Reflection", fields: ["Notes"] } });
        case "log":
          return route.fulfill({ json: { type: journal.name, values: [{ field: "Minutes", value: "10" }] } });
        default:
          throw Error(`Unexpected task ${task}`);
      }
    });

    await page.route("**/api/account", route => route.fulfill({ json: { enabled: false, registration: false, user: null } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Get started" }).click();
    if (goal === "Lose weight") await page.getByRole("button", { name: goal }).click();
    else {
      await page.getByRole("button",{name:"Something else",exact:true}).click();
      await page.getByLabel("I want to").fill(goal);
    }
    const nextStep = page.getByRole("button", { name: "Next →" });
    await nextStep.click();
    await page.getByRole("button", {name:"Back",exact:true}).click();
    if (goal === "Lose weight") await expect(page.getByRole("button",{name:goal})).toHaveAttribute("aria-pressed","true");
    else await expect(page.getByLabel("I want to")).toHaveValue(goal);
    await nextStep.click();
    if (goal === "Lose weight") {
      await page.getByRole("button", { name: /Current weight/ }).click();
      await page.getByLabel("lb", { exact: true }).fill("150");
      await page.getByRole("button", { name: /^Height/ }).click();
      await page.getByLabel("ft", { exact: true }).fill("5");
      await page.getByRole("button", { name: /^Gender/ }).click();
      await page.getByRole("button", { name: "Prefer not to say" }).click();
      await nextStep.click();
    }
    await nextStep.click();
    await nextStep.click();
    await expect(page.getByRole("heading", { name: "Your objective" })).toBeVisible();
    await nextStep.click();
    await expect(page.getByRole("heading", { name: "Your journal" })).toBeVisible();
    await nextStep.click();
    await expect(page.getByText("What you can expect")).toBeVisible();
    await page.getByRole("button", { name: "Start now" }).click();
    await expect(page.getByText("What you can expect")).toHaveCount(0);
    await page.getByRole("button", { name: "Begin lesson" }).click();
    await expect(page.getByText("Worked example")).toBeVisible();
    expect(taught).toBe(topics[0]);

    await page.getByRole("button", { name: "Try a different example" }).click();
    await expect(page.getByText("Review the example. Try again.")).toBeVisible();
    await page.clock.install({ time: new Date() });
    await page.clock.setSystemTime(new Date(Date.now() + 7 * 86400_000));
    await page.reload();
    await expect(page.getByText("Worked example")).toBeVisible();
    await page.getByRole("button", { name: "Apply the example" }).click();
    await expect(page.getByText("Worked example")).toHaveCount(0);
    await page.getByRole("button", { name: "Lessons" }).click();
    await expect(page.getByText(`${topics[1]} ✓`)).toBeVisible();

    review = true;
    await page.getByRole("button", { name: "Journal" }).click();
    await page.getByLabel("Describe your entry").fill("Practiced for ten minutes");
    await page.getByRole("button", { name: "Prepare entry" }).click();
    await expect(page.getByRole("heading", { name: "Review Practice" })).toBeVisible();
    await page.getByRole("button", { name: "Confirm entry" }).evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(page.getByText("Minutes · 10")).toHaveCount(1);
    await page.getByRole("button", { name: "Progress" }).click();
    await expect(page.getByText("1 of 3 logging days this week")).toBeVisible();
    await page.getByRole("button", { name: "Memory" }).click();
    await expect(page.getByLabel("What this coach should remember")).toHaveValue("Practiced ten minutes");
    await page.getByLabel("What all your coaches should remember").fill("I prefer examples");
    await page.getByRole("button", { name: "Lessons" }).click();
    await expect(page.getByText("Apply it again")).toBeVisible();
    await page.getByRole("button", { name: "Journal" }).click();
    await page.getByRole("button", { name: "Edit entry types" }).click();
    await page.getByLabel("Field 1", { exact: true }).fill("Duration");
    await page.getByLabel("Describe a new entry type").fill("Reflection");
    await page.getByRole("button", { name: "Suggest entry type" }).click();
    await expect(page.getByLabel("Entry type").last()).toHaveValue("Reflection");
    await page.getByRole("button", { name: "Save entry types" }).click();
    await expect(page.getByText("Minutes · 10")).toHaveCount(1);
    await page.getByRole("button", { name: "Practice", exact: true }).click();
    await expect(page.getByLabel("Duration")).toBeVisible();
    await page.getByRole("button", { name: "Add coach" }).click();
    await expect(page.getByRole("heading", { name: "What’s your goal?" })).toBeVisible();
    await page.getByRole("combobox", { name: "Coach", exact: true }).selectOption("first");
    await expect(page.getByRole("heading", { name: goal })).toBeVisible();
    await page.clock.setSystemTime(new Date(Date.now() + 22 * 86400_000));
    await page.reload();
    await expect(page.getByRole("heading", { name: "Want to log a fresh starting point?" })).toBeVisible();
    await page.getByRole("button", { name: "Dismiss" }).click();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Want to log a fresh starting point?" })).toHaveCount(0);
  });
}
