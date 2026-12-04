import { expect, test } from "@playwright/test";

test("account data persists after sign-out and stays isolated", async ({ page }) => {
  test.skip(!process.env.COACH_TEST_DATABASE_URL, "Requires a local PostgreSQL-backed API.");
  const first = "first-" + crypto.randomUUID().slice(0, 8);
  const second = "second-" + crypto.randomUUID().slice(0, 8);
  const password = "local test passphrase";
  async function authenticate(username: string, action: "Create account" | "Sign in") {
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: action }).click();
    await expect(page.getByText(new RegExp(username + " ·"))).toBeVisible();
  }

  await page.goto("/");
  await authenticate(first, "Create account");
  await page.getByRole("button",{name:"Something else",exact:true}).click();
    await page.getByLabel("I want to").fill("Code Python");
  await page.getByRole("button", { name: "Add coach" }).click();
  await page.getByRole("button",{name:"Something else",exact:true}).click();
    await page.getByLabel("I want to").fill("Learn guitar");
  await expect(page.getByText("Saved to your account")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();

  await authenticate(second, "Create account");
  await expect(page.getByLabel("I want to")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Coach", exact: true }).locator("option")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel("Confirm account deletion with your password").fill(password);
  await page.getByRole("button", { name: "Permanently delete" }).click();

  await authenticate(first, "Sign in");
  await expect(page.getByRole("button",{name:"Learn guitar",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("combobox", { name: "Coach", exact: true }).selectOption({ label: "Code Python" });
  await expect(page.getByRole("button",{name:"Code Python",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel("Confirm account deletion with your password").fill(password);
  await page.getByRole("button", { name: "Permanently delete" }).click();
  await expect(page.getByRole("heading",{name:"What would you love to do?"})).toBeVisible();
});

test("visitors start with a goal and can return from sign in", async ({page}) => {
  await page.route("**/api/account", route => route.fulfill({json:{enabled:true,registration:true,user:null}}));
  await page.goto("/");
  await expect(page.getByLabel("Username")).toBeHidden();
  await page.getByRole("button",{name:"Something else",exact:true}).click();
    await page.getByLabel("I want to").fill("Learn piano");
  for(let i=0;i<4;i++) await page.getByRole("button",{name:"Next →"}).click();
  await expect(page.getByLabel("Username")).toBeVisible();
  await page.getByText("Back to setup",{exact:false}).click();
  await expect(page.getByLabel("Coach name")).toBeVisible();
});
