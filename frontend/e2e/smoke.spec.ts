import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("all primary routes render and pass accessibility checks", async ({
  page,
}) => {
  for (const [path, title] of [
    ["/plan", "Σχεδιασμός διαδρομής"],
    ["/summits", "Κορυφές και πρόγνωση"],
    ["/summits/olympus-mytikas", "Κορυφές και πρόγνωση"],
    ["/briefing", "Ενημέρωση διαδρομής"],
    ["/safety", "Άγρια ζωή και κοπάδια"],
    ["/help", "Βοήθεια έκτακτης ανάγκης"],
    ["/report", "Αναφορά παρατήρησης"],
    ["/saved", "Αποθηκευμένες διαδρομές"],
    ["/about", "Μεθοδολογία"],
    ["/data", "Πηγές δεδομένων"],
    ["/disclaimer", "Σημαντική ενημέρωση"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(
      accessibility.violations.filter(
        ({ impact }) => impact === "serious" || impact === "critical",
      ),
    ).toEqual([]);
  }
});

test("responsive navigation is visible at mobile and desktop widths", async ({
  page,
}) => {
  await page.goto("/plan");
  if ((page.viewportSize()?.width ?? 0) <= 700) {
    await expect(page.locator(".mobile-tabs")).toBeVisible();
    await expect(page.locator(".mobile-tabs")).toHaveCSS("height", "72px");
  } else {
    await expect(page.locator(".desktop-nav")).toBeVisible();
  }
});
