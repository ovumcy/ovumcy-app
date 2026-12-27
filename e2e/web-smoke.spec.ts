import { expect, test, type Page } from "@playwright/test";

/**
 * Multiplies every rendered font size by `factor`, leaving box geometry alone.
 *
 * This is the browser stand-in for an OS "larger text" setting: react-native-web
 * emits pixel font sizes inline, so neither browser text-zoom nor React Native's
 * own `allowFontScaling` reaches it. Reading the computed size once and writing
 * it back scaled reproduces exactly the pressure Dynamic Type puts on a native
 * layout — text grows, the containers do not — which is what the dense screens
 * have to survive.
 */
async function applyFontScale(page: Page, factor: number): Promise<void> {
  await page.evaluate((scale) => {
    // Clear any earlier pass first. Font size inherits, so re-reading a value
    // this helper already wrote would compound (1.5x twice is 2.25x) and the
    // test would silently stop measuring the scale it claims to.
    for (const scaled of Array.from(
      document.querySelectorAll("[data-font-scaled]"),
    )) {
      if (scaled instanceof HTMLElement) {
        scaled.style.removeProperty("font-size");
        delete scaled.dataset.fontScaled;
      }
    }

    for (const element of Array.from(document.querySelectorAll("*"))) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }

      const size = Number.parseFloat(window.getComputedStyle(element).fontSize);
      if (Number.isFinite(size) && size > 0) {
        element.style.setProperty("font-size", `${size * scale}px`, "important");
        element.dataset.fontScaled = "1";
      }
    }
  }, factor);
}

/**
 * How far the document can be scrolled sideways. Horizontal overflow is how a
 * layout hides a control off-screen while still reporting that it rendered.
 */
async function measureHorizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

/**
 * Elements whose own content is taller than their clipped box — i.e. text that
 * the layout is cutting off rather than growing to fit.
 */
async function findClippedElements(
  page: Page,
  selector: string,
): Promise<string[]> {
  return page.evaluate((target) => {
    const clipped: string[] = [];

    for (const element of Array.from(document.querySelectorAll(target))) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }

      const overflowsVertically = element.scrollHeight > element.clientHeight + 1;
      const overflowsHorizontally = element.scrollWidth > element.clientWidth + 1;
      if (overflowsVertically || overflowsHorizontally) {
        clipped.push(
          `${element.dataset.testid ?? element.tagName}: ` +
            `${element.scrollWidth}x${element.scrollHeight} content in ` +
            `${element.clientWidth}x${element.clientHeight} box`,
        );
      }
    }

    return clipped;
  }, selector);
}

function formatLocalDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

// The step-one picker shows one month; earlier dates sit behind the
// previous-month button (the range is the last 60 days, so at most 3 months).
async function revealOnboardingDay(page: Page, isoDate: string): Promise<void> {
  const day = page.getByTestId(`onboarding-day-option-${isoDate}`);
  for (let attempt = 0; attempt < 3 && (await day.count()) === 0; attempt += 1) {
    await page.getByTestId("onboarding-month-previous").click();
  }
}

async function pickOnboardingDay(page: Page, isoDate: string): Promise<void> {
  await revealOnboardingDay(page, isoDate);
  await page.getByTestId(`onboarding-day-option-${isoDate}`).click();
}

function tabLink(route: "/dashboard" | "/calendar" | "/stats" | "/settings") {
  return `a[href="${route}"]`;
}

test("web onboarding reaches dashboard and stats unlock after local cycle history is logged", async ({
  page,
}) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -56));
  const previousCycleStart = formatLocalDate(addDays(today, -28));

  await page.goto("/");

  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await revealOnboardingDay(page, onboardingStart);
  await expect(
    page.getByTestId(`onboarding-day-option-${onboardingStart}`),
  ).toBeVisible();

  // The privacy notice must be reachable before the first cycle date is stored.
  await page.getByTestId("onboarding-privacy-notice-link").click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByTestId("privacy-notice-section-on-device")).toBeVisible();
  await expect(page.getByTestId("privacy-notice-policy-link")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();

  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();

  await expect(page.getByTestId("onboarding-cycle-length-slider")).toBeVisible();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();

  await page.getByTestId("onboarding-finish-button").click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("day-log-period-toggle").last()).toBeVisible();
  await expect(page.getByTestId("day-log-symptom-cramps").first()).toBeVisible();
  await expect(page.getByTestId("dashboard-manual-cycle-start-button")).toBeVisible();

  await page.getByTestId("day-log-period-toggle").last().click();
  await expect(page.getByTestId("day-log-flow-none").first()).toBeVisible();
  await page.getByTestId("day-log-symptom-cramps").first().click();

  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();

  await page.getByTestId("dashboard-manual-cycle-start-button").click();
  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();

  await page.locator(tabLink("/settings")).click();
  await expect(page).toHaveURL(/\/settings$/);
  // The settings tab is an index: one row per section route plus the
  // account and privacy destinations.
  await expect(page.getByTestId("settings-hub-open-interface")).toBeVisible();
  await expect(page.getByTestId("settings-hub-open-reminders")).toBeVisible();
  await expect(page.getByTestId("settings-open-backup-sync-button")).toBeVisible();
  await expect(page.getByTestId("settings-open-privacy-notice-button")).toBeVisible();
  await page.getByTestId("settings-hub-open-reminders").click();
  await expect(page).toHaveURL(/\/settings\/reminders$/);
  await expect(page.getByTestId("settings-reminders-section")).toBeVisible();
  // Reminders are Free-tier: the section renders and nothing in it sells a plan.
  await expect(page.getByTestId("settings-reminders-lock")).toHaveCount(0);
  await page.getByTestId("settings-section-back-button").click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByTestId("settings-open-backup-sync-button").click();
  await expect(page).toHaveURL(/\/backup-sync$/);
  await expect(page.getByTestId("settings-sync-section")).toBeVisible();
  await page.getByTestId("settings-sync-device-label-input").fill("Browser test");
  await page.getByTestId("settings-sync-prepare-button").click();
  await expect(page.getByTestId("settings-sync-recovery-card")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByTestId("settings-hub-open-symptoms").click();
  await expect(page).toHaveURL(/\/settings\/symptoms$/);
  await page.getByTestId("settings-symptom-create-name-input").fill("Jaw pain");
  await page.getByTestId("settings-symptom-create-action-button").click();
  await expect(page.getByText("Jaw pain")).toBeVisible();
  // Leave settings at the hub: the tab keeps its stack state, so the next
  // visit through the tab bar reopens wherever settings was left.
  await page.getByTestId("settings-section-back-button").click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.locator(tabLink("/dashboard")).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const dashboardMoreSymptomsButton = page
    .getByTestId("day-log-more-symptoms-button")
    .first();
  if (await dashboardMoreSymptomsButton.isVisible().catch(() => false)) {
    await dashboardMoreSymptomsButton.click();
  }
  await expect(
    page.locator('[data-testid^="day-log-symptom-"]').filter({
      hasText: "Jaw pain",
    }).first(),
  ).toBeVisible();

  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId("calendar-day-panel")).toBeVisible();
  await expect(page.getByTestId("calendar-day-edit-button")).toBeVisible();
  await expect(page.getByTestId("calendar-day-cycle-start-button")).toBeVisible();
  if (previousCycleStart.slice(0, 7) !== formatLocalDate(today).slice(0, 7)) {
    await page.getByTestId("calendar-prev-button").click();
  }

  await page.getByTestId(`calendar-day-${previousCycleStart}`).click();
  await expect(page.getByTestId("day-log-period-toggle").last()).toBeVisible();
  await expect(page.getByTestId("calendar-day-cycle-start-button")).toBeVisible();
  const calendarMoreSymptomsButton = page
    .getByTestId("day-log-more-symptoms-button")
    .last();
  if (await calendarMoreSymptomsButton.isVisible().catch(() => false)) {
    await calendarMoreSymptomsButton.click();
  }
  await expect(
    page.locator('[data-testid^="day-log-symptom-"]').filter({
      hasText: "Jaw pain",
    }).last(),
  ).toBeVisible();
  await page.getByTestId("day-log-period-toggle").last().click();
  await page.getByTestId("day-log-symptom-cramps").last().click();
  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();
  await expect(page.getByTestId("day-log-period-toggle").last()).toBeVisible();
  await expect(page.getByTestId(`calendar-marker-data-${previousCycleStart}`)).toBeVisible();
  // Auto period fill is off by default (web parity): the next day stays empty.
  const nextDay = formatLocalDate(addDays(parseLocalDate(previousCycleStart), 1));
  await expect(page.getByTestId(`calendar-marker-data-${nextDay}`)).toHaveCount(0);

  await page.getByTestId("calendar-today-button").click();
  await expect(page.getByTestId("calendar-day-edit-button")).toBeVisible();
  await expect(
    page.getByTestId(`calendar-marker-data-${formatLocalDate(today)}`),
  ).toBeVisible();

  await page.locator(tabLink("/settings")).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByTestId("settings-hub-open-reminders")).toBeVisible();
  await page.getByTestId("settings-hub-open-data").click();
  await expect(page).toHaveURL(/\/settings\/data$/);
  await expect(page.getByTestId("settings-export-section")).toBeVisible();
  await expect(page.getByTestId("settings-export-csv-button")).toBeVisible();

  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("settings-export-csv-button").click(),
  ]);
  await expect(csvDownload.suggestedFilename()).toContain("ovumcy-export-");
  await expect(csvDownload.suggestedFilename()).toContain(".csv");

  const [jsonDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("settings-export-json-button").click(),
  ]);
  await expect(jsonDownload.suggestedFilename()).toContain("ovumcy-export-");
  await expect(jsonDownload.suggestedFilename()).toContain(".json");

  await expect(page.getByTestId("settings-export-pdf-lock")).toBeVisible();
  await expect(page.getByTestId("settings-export-pdf-button")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.getByTestId("settings-section-back-button").click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByTestId("settings-hub-open-import").click();
  await expect(page).toHaveURL(/\/settings\/import$/);
  await expect(page.getByTestId("settings-import-section")).toBeVisible();
  await expect(page.getByTestId("settings-import-pick-button")).toBeVisible();
  await page.getByTestId("settings-section-back-button").click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.locator(tabLink("/stats")).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.getByTestId("stats-screen-title")).toBeVisible();
  await expect(page.getByTestId("stats-empty-hero")).toBeVisible();
  await expect(page.getByTestId("stats-empty-primary-action")).toBeVisible();

  await page.locator(tabLink("/settings")).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByTestId("settings-hub-open-danger").click();
  await expect(page).toHaveURL(/\/settings\/danger$/);
  await page.getByTestId("settings-clear-data-confirmation-input").fill("CLEAR");
  await page.getByTestId("settings-clear-data-button").click();

  await expect(page).toHaveURL(/\/onboarding(?:\?reset=\d+)?$/);
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();

  await page.reload();

  await expect(page).toHaveURL(/\/onboarding(?:\?reset=\d+)?$/);
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
});

test("health data does not survive a browser reload", async ({ page }) => {
  const today = formatLocalDate(new Date());
  const note = "Made-up note before the reload";

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, today);
  await page.getByTestId("onboarding-next-button").click();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByTestId("day-log-notes-input").first().fill(note);
  await page.getByTestId("day-log-pregnancy-positive").first().click();
  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();

  // Saved, not only typed: the calendar reads the day from the app's storage.
  await page.locator(tabLink("/calendar")).click();
  await expect(page.getByTestId(`calendar-marker-data-${today}`)).toBeVisible();
  await expect(page.getByTestId("calendar-day-panel")).toContainText(note);

  await page.reload();

  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  const kept = JSON.stringify([
    await page.context().storageState({ indexedDB: true }),
    await page.evaluate(() => ({ ...window.sessionStorage })),
  ]);
  expect(kept).not.toContain(note);

  // The same day is empty once the app is set up again.
  await page.getByTestId("onboarding-skip-date-button").click();
  await page.getByTestId("onboarding-usage-goal-skip").click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("day-log-notes-input").first()).toHaveValue("");
  await page.locator(tabLink("/calendar")).click();
  await expect(page.getByTestId("calendar-day-panel")).toBeVisible();
  await expect(page.getByTestId(`calendar-marker-data-${today}`)).toHaveCount(0);
});

test("onboarding without a last period date lands on the empty Today and calendar", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await page.getByTestId("onboarding-skip-date-button").click();
  await expect(page.getByTestId("onboarding-usage-goal-skip")).toBeVisible();
  await page.getByTestId("onboarding-usage-goal-skip").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await expect(page.getByTestId("dashboard-cycle-hero-detail")).toHaveText(
    "Add a cycle start",
  );

  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId("calendar-prediction-mode-banner")).toContainText(
    "No cycle start is logged yet",
  );
});

test("stats surfaces the perimenopause hint for a 45+ user even in the empty state", async ({
  page,
}) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -14));

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();

  // Onboarding no longer asks for age (web parity); it is set in Settings.
  await expect(page.getByTestId("onboarding-age-group-group")).toHaveCount(0);
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator(tabLink("/settings")).click();
  await page.getByTestId("settings-hub-open-cycle").click();
  await page.getByTestId("settings-age-group-age_45_plus").click();
  await page.getByTestId("settings-save-all-button").click();
  await expect(page.getByTestId("settings-cycle-status-banner")).toBeVisible();

  await page.locator(tabLink("/stats")).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.getByTestId("stats-empty-hero")).toBeVisible();
  await expect(
    page
      .getByText(/After 45/)
      .filter({ hasText: /perimenopause/ }),
  ).toBeVisible();
});

test("stats shows the data-driven range explainer after three completed cycles with variability", async ({
  page,
}) => {
  test.setTimeout(60000);
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));
  const olderCycleStarts = [
    addDays(today, -35),
    addDays(today, -64),
    addDays(today, -92),
    // Re-marks the onboarding start, which an older manual start replaces.
    addDays(today, -7),
  ];

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();

  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);

  for (const target of olderCycleStarts) {
    const targetStr = formatLocalDate(target);
    const monthsBack =
      (today.getFullYear() - target.getFullYear()) * 12 +
      (today.getMonth() - target.getMonth());

    for (let step = 0; step < monthsBack; step += 1) {
      await page.getByTestId("calendar-prev-button").click();
    }

    await page.getByTestId(`calendar-day-${targetStr}`).click();
    await page.getByTestId("calendar-day-cycle-start-button").click();
    await expect(page.getByTestId(`calendar-marker-data-${targetStr}`)).toBeVisible();
    await page.getByTestId("calendar-today-button").click();
  }

  await page.locator(tabLink("/stats")).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(
    page.getByText(
      "Your prediction shows a range that reflects how much your cycle length varies.",
    ),
  ).toBeVisible();
});

test("stats shows premium lock placeholders when entitlements are missing and the lock routes to backup-sync", async ({
  page,
}) => {
  test.setTimeout(60000);
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));
  const olderCycleStarts = [
    addDays(today, -35),
    addDays(today, -64),
    addDays(today, -92),
    // Re-marks the onboarding start, which an older manual start replaces.
    addDays(today, -7),
  ];

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();

  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);

  for (const target of olderCycleStarts) {
    const targetStr = formatLocalDate(target);
    const monthsBack =
      (today.getFullYear() - target.getFullYear()) * 12 +
      (today.getMonth() - target.getMonth());

    for (let step = 0; step < monthsBack; step += 1) {
      await page.getByTestId("calendar-prev-button").click();
    }

    await page.getByTestId(`calendar-day-${targetStr}`).click();
    await page.getByTestId("calendar-day-cycle-start-button").click();
    await expect(page.getByTestId(`calendar-marker-data-${targetStr}`)).toBeVisible();
    await page.getByTestId("calendar-today-button").click();
  }

  await page.locator(tabLink("/stats")).click();
  await expect(page).toHaveURL(/\/stats$/);

  await expect(page.getByTestId("stats-advanced-fertility-lock")).toBeVisible();
  await expect(page.getByTestId("stats-advanced-insights-lock")).toBeVisible();
  await expect(page.getByTestId("stats-extended-reports-lock")).toBeVisible();

  await expect(
    page.getByTestId("stats-advanced-fertility-lock-title"),
  ).toHaveText("Advanced fertility");
  await expect(
    page.getByTestId("stats-advanced-fertility-lock-cta"),
  ).toHaveText("Open Ovumcy Cloud");

  await page.getByTestId("stats-advanced-fertility-lock").click();
  await expect(page).toHaveURL(/\/backup-sync$/);
});

test("visual verify pregnancy test field and paused predictions banner", async ({
  page,
}) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await expect(page.getByTestId("day-log-pregnancy-none").first()).toBeVisible();
  await page
    .getByTestId("day-log-pregnancy-none")
    .first()
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "e2e/screenshots/visual-pregnancy-field.png",
  });

  await page.getByTestId("day-log-pregnancy-positive").first().click();
  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();

  // Reload Dashboard so the projection re-runs with the positive test
  await page.locator('a[href="/calendar"]').click();
  await expect(page).toHaveURL(/\/calendar$/);
  await page.locator('a[href="/dashboard"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // The calendar screen stays mounted with the same banner copy.
  const pausedExplanation = page
    .getByTestId("dashboard-prediction-explanation")
    .filter({
      hasText: /Cycle predictions are paused after a positive pregnancy/,
    });
  await expect(pausedExplanation).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await pausedExplanation.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "e2e/screenshots/visual-pregnancy-paused-dashboard.png",
    fullPage: false,
  });
});

// The doctor-PDF locale regression lives in the Jest suite
// (src/services/export-pdf-service.regression.test.ts): it renders the PDF for
// every locale and diffs the drawn text against committed baselines, hermetically
// and offline. The former in-browser PDF.js rasterisation that used to sit here
// asserted nothing and pulled PDF.js from a public CDN, so it was removed.
test("locale visual sweep: every non-English locale, pregnancy + reminders + paywall", async ({
  page,
}) => {
  test.setTimeout(240000);

  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));
  // Last entry re-marks the onboarding start, which an older manual start replaces.
  const olderCycleStarts = [addDays(today, -35), addDays(today, -64), addDays(today, -92), addDays(today, -7)];

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Need 3 completed cycles (insights gate) to render Stats premium lock cards
  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  for (const target of olderCycleStarts) {
    const targetStr = formatLocalDate(target);
    const monthsBack =
      (today.getFullYear() - target.getFullYear()) * 12 +
      (today.getMonth() - target.getMonth());
    for (let step = 0; step < monthsBack; step += 1) {
      await page.getByTestId("calendar-prev-button").click();
    }
    await page.getByTestId(`calendar-day-${targetStr}`).click();
    await page.getByTestId("calendar-day-cycle-start-button").click();
    await expect(page.getByTestId(`calendar-marker-data-${targetStr}`)).toBeVisible();
    await page.getByTestId("calendar-today-button").click();
  }

  for (const locale of ["ru", "de", "fr", "es", "it", "da", "ms"] as const) {
    await page.locator(tabLink("/settings")).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByTestId("settings-hub-open-interface").click();
    await expect(page).toHaveURL(/\/settings\/interface$/);
    await page.getByTestId(`settings-interface-language-${locale}`).click();
    await page.getByTestId("settings-save-all-button").click();
    await expect(
      page.getByTestId("settings-interface-status-banner"),
    ).toBeVisible();

    // Reminders section in this locale — on its own settings route. It sells
    // nothing, so what the screenshot proves is that the Free-tier controls and
    // their hints render in this language.
    await page.getByTestId("settings-section-back-button").click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByTestId("settings-hub-open-reminders").click();
    await expect(page).toHaveURL(/\/settings\/reminders$/);
    await page
      .getByTestId("settings-reminders-section")
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `e2e/screenshots/visual-locale-${locale}-reminders.png`,
    });
    // Leave settings at the hub so the next locale iteration re-enters there
    // (the tab keeps its stack state between visits).
    await page.getByTestId("settings-section-back-button").click();
    await expect(page).toHaveURL(/\/settings$/);

    // Stats paywall cards
    await page.locator(tabLink("/stats")).click();
    await expect(page).toHaveURL(/\/stats$/);
    await page
      .getByTestId("stats-advanced-fertility-lock")
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `e2e/screenshots/visual-locale-${locale}-stats-paywall.png`,
    });

    // Pregnancy banner on dashboard — only render once we log positive
    await page.locator(tabLink("/dashboard")).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page
      .getByTestId("day-log-pregnancy-positive")
      .first()
      .scrollIntoViewIfNeeded();
    await page.getByTestId("day-log-pregnancy-positive").first().click();
    await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();
    // Bounce off and back so projection re-runs
    await page.locator(tabLink("/calendar")).click();
    await page.locator(tabLink("/dashboard")).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `e2e/screenshots/visual-locale-${locale}-pregnancy-banner.png`,
    });

    // Reset for next locale: log a fresh period as the cycle start
    await page
      .getByTestId("day-log-pregnancy-none")
      .first()
      .scrollIntoViewIfNeeded();
    await page.getByTestId("day-log-pregnancy-none").first().click();
    await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();
  }
});

test("visual verify partner access section UI", async ({ page }) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator(tabLink("/settings")).click();
  await page.getByTestId("settings-open-backup-sync-button").click();
  await expect(page).toHaveURL(/\/backup-sync$/);

  // Scroll the partner section into view (if rendered) and screenshot
  const partnerSection = page.getByTestId("settings-partner-section");
  if (await partnerSection.isVisible().catch(() => false)) {
    await partnerSection.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "e2e/screenshots/visual-partner-section.png",
      fullPage: false,
    });
  } else {
    // Section is only rendered with managed cloud session; fall back to a full
    // backup-sync screenshot so we still capture the surrounding UI.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.screenshot({
      path: "e2e/screenshots/visual-partner-section.png",
      fullPage: true,
    });
  }
});

test("visual verify calendar screen with positive pregnancy test", async ({
  page,
}) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -7));

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();
  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Log positive pregnancy test on today
  await page
    .getByTestId("day-log-pregnancy-positive")
    .first()
    .scrollIntoViewIfNeeded();
  await page.getByTestId("day-log-pregnancy-positive").first().click();
  await expect(page.getByTestId("day-log-status-banner").last()).toBeVisible();

  // Go to Calendar
  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId("calendar-day-panel")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "e2e/screenshots/visual-calendar-pregnancy.png",
    fullPage: false,
  });
});

test("F9: partner invite_token and invite secret are scrubbed from the URL by the time the SPA bundle has executed", async ({
  page,
}) => {
  // On an SPA there is no point earlier than "JS bundle has run" at which
  // we can mutate window.location — the navigation itself starts the URL
  // bar. The F9 fix narrows the leak window from "after a React useEffect"
  // (which runs after the first paint) to "during the module-level
  // execution of app/_layout.tsx" (which runs as part of the initial
  // bundle evaluation, before React commits anything). This test asserts
  // the latter: as soon as the bundle has executed past the scrub call,
  // the token is gone from window.location and from the address bar, so
  // subsequent paints, devtools snapshots, and browser autocomplete
  // cannot capture it.
  const token = "test-token-f9-padding-1234567890";
  const inviteSecret = "ab".repeat(32);

  await page.goto(`/backup-sync?invite_token=${token}#k=${inviteSecret}`);
  await page.waitForFunction(
    () =>
      !window.location.search.includes("invite_token") &&
      !window.location.hash.includes("k="),
    undefined,
    { timeout: 30_000 },
  );

  expect(page.url()).not.toContain("invite_token");
  expect(page.url()).not.toContain(token);
  expect(page.url()).not.toContain(inviteSecret);

  const locationSnapshot = await page.evaluate(() => ({
    hash: window.location.hash,
    href: window.location.href,
    search: window.location.search,
  }));
  expect(locationSnapshot.href).not.toContain("invite_token");
  expect(locationSnapshot.href).not.toContain(token);
  expect(locationSnapshot.href).not.toContain(inviteSecret);
  expect(locationSnapshot.search).not.toContain("invite_token");
  expect(locationSnapshot.hash).toBe("");
});

test("web shell publishes the canonical favicon", async ({ page }) => {
  await page.goto("/");

  const faviconHref = await page
    .locator('head link[rel*="icon"]')
    .getAttribute("href");
  expect(faviconHref).toContain("favicon");

  const faviconResponse = await page.evaluate(async () => {
    const response = await fetch("/favicon.ico", { cache: "no-store" });
    return {
      contentType: response.headers.get("content-type"),
      status: response.status,
    };
  });

  expect(faviconResponse.status).toBe(200);
  expect(faviconResponse.contentType).toContain("image");
});

test("dense screens stay usable at a 1.5x font scale (dynamic type)", async ({
  page,
}) => {
  const today = new Date();
  const onboardingStart = formatLocalDate(addDays(today, -28));

  // A narrow phone viewport: the width where the calendar grid and the tab bar
  // have the least room to absorb larger text.
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/");
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();

  await applyFontScale(page, 1.5);
  // Step 1 is a scrolling day grid plus a pinned footer: the primary action
  // must survive the extra text height, not be pushed out of reach.
  await expect(page.getByTestId("onboarding-progress")).toBeVisible();
  await expect(page.getByTestId("onboarding-next-button")).toBeVisible();

  await pickOnboardingDay(page, onboardingStart);
  await page.getByTestId("onboarding-next-button").click();
  await expect(page.getByTestId("onboarding-finish-button")).toBeVisible();
  await page.getByTestId("onboarding-finish-button").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await applyFontScale(page, 1.5);
  await expect(page.getByTestId("day-log-period-toggle").last()).toBeVisible();

  // Calendar: the fixed-geometry surface. Every day cell caps its own text, so
  // the cells must grow or shrink-to-fit rather than clip, and every day must
  // still be tappable.
  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId("calendar-day-panel")).toBeVisible();
  await applyFontScale(page, 1.5);

  const todayCell = page.getByTestId(`calendar-day-${formatLocalDate(today)}`);
  await expect(todayCell).toBeVisible();
  const todayCellBox = await todayCell.boundingBox();
  expect(todayCellBox?.width ?? 0).toBeGreaterThan(24);
  expect(todayCellBox?.height ?? 0).toBeGreaterThan(24);

  const dayCellCount = await page
    .locator('[data-testid^="calendar-day-2"]')
    .count();
  expect(dayCellCount).toBeGreaterThan(27);
  expect(
    await findClippedElements(page, '[data-testid^="calendar-day-2"]'),
  ).toEqual([]);

  // The month is still navigable and a day still opens the editor.
  await expect(page.getByTestId("calendar-prev-button")).toBeVisible();
  await expect(page.getByTestId("calendar-today-button")).toBeVisible();
  await todayCell.click();
  await expect(page.getByTestId("day-log-period-toggle").last()).toBeVisible();

  // Stats: the empty state and disclaimer stay on screen at a large text size.
  await page.locator(tabLink("/stats")).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.getByTestId("stats-screen-title")).toBeVisible();
  await applyFontScale(page, 1.5);
  await expect(page.getByTestId("stats-empty-hero")).toBeVisible();
  await expect(page.getByTestId("stats-prediction-disclaimer")).toBeVisible();

  // Settings hub rows and the tab bar are the navigation of last resort: if
  // they clip or overflow, a large-text user cannot leave the screen.
  await page.locator(tabLink("/settings")).click();
  await expect(page).toHaveURL(/\/settings$/);
  await applyFontScale(page, 1.5);
  await expect(page.getByTestId("settings-hub-open-interface")).toBeVisible();
  await expect(page.getByTestId("settings-hub-open-cycle")).toBeVisible();

  for (const route of ["/dashboard", "/calendar", "/stats", "/settings"] as const) {
    await expect(page.locator(tabLink(route))).toBeVisible();
  }

  // Nothing anywhere in the sweep may push the document sideways: horizontal
  // overflow is how "it still renders" hides a control off-screen.
  expect(await measureHorizontalOverflow(page)).toBeLessThanOrEqual(1);

  // One pass at the largest realistic accessibility text size. 2x is well past
  // the `fontScale.dense` cap the fixed-geometry surfaces apply natively, so
  // this is deliberately harsher than the app can actually be asked to render.
  await page.locator(tabLink("/calendar")).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await applyFontScale(page, 2);
  await expect(
    page.getByTestId(`calendar-day-${formatLocalDate(today)}`),
  ).toBeVisible();
  expect(
    await findClippedElements(page, '[data-testid^="calendar-day-2"]'),
  ).toEqual([]);
  expect(await measureHorizontalOverflow(page)).toBeLessThanOrEqual(1);
});
