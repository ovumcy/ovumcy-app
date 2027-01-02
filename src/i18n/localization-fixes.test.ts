/**
 * Pins the prescribed localization audit fixes so regressions are caught.
 * Groups mirror the audit prescription (A through G).
 */

import { getStatsCopy } from "./stats-copy";
import { getShellCopy } from "./shell-copy";
import { getDashboardCopy } from "./dashboard-copy";
import { getDayLogCopy } from "./day-log-copy";
import { getExportPDFCopy } from "./export-pdf-copy";
import { getSettingsCopy } from "./settings-copy";
import { getOnboardingCopy } from "./app-copy";
import { selectTOTPCopy } from "./totp-copy";
import { getReminderCopy } from "./reminder-copy";
import { selectAccountSecurityCopy } from "./account-security-copy";

describe("APP-80 copy polish", () => {
  it("translates the self-hosted sync mode label outside English", () => {
    expect(getSettingsCopy("de").account.modeSelfHosted).toBe("Selbst gehostet");
    expect(getSettingsCopy("fr").account.modeSelfHosted).toBe("Auto-hébergé");
    expect(getSettingsCopy("es").account.modeSelfHosted).toBe("Autoalojado");
    expect(getSettingsCopy("it").account.modeSelfHosted).toBe("Auto-ospitato");
  });

  it("uses one ru abbreviation for basal body temperature", () => {
    expect(JSON.stringify(getStatsCopy("ru"))).not.toMatch(/БТ(?!Т)/);
  });

  it.each(["en", "de", "fr", "ru", "es", "it", "da", "ms"])(
    "has a singular import status template for %s",
    (locale) => {
      const copy = getSettingsCopy(locale).import;
      expect(copy.successTemplateOne).toContain("%d");
      // Malay marks no grammatical number.
      if (locale !== "ru" && locale !== "ms") {
        expect(copy.successTemplateOne).not.toBe(copy.successTemplate);
      }
    },
  );
});

// ── A. Russian count grammar ───────────────────────────────────────────────

describe("A1 dashboard-copy ru cycleHeroRegular — canonical hyphen pattern", () => {
  const ru = getDashboardCopy("ru");
  it("uses N-дневный цикл for day 28", () => {
    expect(ru.cycleHeroRegular(28)).toBe("28-дневный цикл");
  });
  it("uses N-дневный цикл for day 1", () => {
    expect(ru.cycleHeroRegular(1)).toBe("1-дневный цикл");
  });
});

describe("A2 stats-copy ru factorCycleLength — canonical hyphen pattern", () => {
  const ru = getStatsCopy("ru");
  it("uses N-дневный цикл for 28", () => {
    expect(ru.factorCycleLength(28)).toBe("28-дневный цикл");
  });
  it("uses N-дневный цикл for 7", () => {
    expect(ru.factorCycleLength(7)).toBe("7-дневный цикл");
  });
});

describe("A3 stats-copy ru factorContextWindow — ruDayWord agreement", () => {
  const ru = getStatsCopy("ru");
  it("1 день", () => {
    expect(ru.factorContextWindow(1)).toBe("Отмечено за последние 1 день.");
  });
  it("2 дня", () => {
    expect(ru.factorContextWindow(2)).toBe("Отмечено за последние 2 дня.");
  });
  it("5 дней", () => {
    expect(ru.factorContextWindow(5)).toBe("Отмечено за последние 5 дней.");
  });
  it("21 день", () => {
    expect(ru.factorContextWindow(21)).toBe("Отмечено за последние 21 день.");
  });
  it("30 дней", () => {
    expect(ru.factorContextWindow(30)).toBe("Отмечено за последние 30 дней.");
  });
});

describe("A4 stats-copy ru phaseMoodCount / phaseSymptomsDays — participle agreement", () => {
  const ru = getStatsCopy("ru");

  it("phaseMoodCount(1) → 1 записанный день", () => {
    expect(ru.phaseMoodCount(1)).toBe("1 записанный день");
  });
  it("phaseMoodCount(2) → 2 записанных дня", () => {
    expect(ru.phaseMoodCount(2)).toBe("2 записанных дня");
  });
  it("phaseMoodCount(4) → 4 записанных дня", () => {
    expect(ru.phaseMoodCount(4)).toBe("4 записанных дня");
  });
  it("phaseMoodCount(5) → 5 записанных дней", () => {
    expect(ru.phaseMoodCount(5)).toBe("5 записанных дней");
  });
  it("phaseMoodCount(21) → 21 записанный день", () => {
    expect(ru.phaseMoodCount(21)).toBe("21 записанный день");
  });
  it("phaseMoodCount(11) → 11 записанных дней", () => {
    expect(ru.phaseMoodCount(11)).toBe("11 записанных дней");
  });

  it("phaseSymptomsDays(1) → …в этой фазе", () => {
    expect(ru.phaseSymptomsDays(1)).toBe("1 записанный день в этой фазе");
  });
  it("phaseSymptomsDays(3) → …в этой фазе", () => {
    expect(ru.phaseSymptomsDays(3)).toBe("3 записанных дня в этой фазе");
  });
  it("phaseSymptomsDays(10) → …в этой фазе", () => {
    expect(ru.phaseSymptomsDays(10)).toBe("10 записанных дней в этой фазе");
  });
});

describe("A5 stats-copy ru irregularNotice / cycleRangeSummary — genitive after до", () => {
  const ru = getStatsCopy("ru");

  it("irregularNotice(21,31) → до 31 дня", () => {
    expect(ru.irregularNotice(21, 31)).toContain("до 31 дня");
  });
  it("irregularNotice(21,24) → до 24 дней", () => {
    expect(ru.irregularNotice(21, 24)).toContain("до 24 дней");
  });
  it("irregularNotice(21,25) → до 25 дней", () => {
    expect(ru.irregularNotice(21, 25)).toContain("до 25 дней");
  });
  it("irregularNotice(20,21) → до 21 дня", () => {
    expect(ru.irregularNotice(20, 21)).toContain("до 21 дня");
  });

  it("cycleRangeSummary(21,31) → до 31 дня", () => {
    expect(ru.cycleRangeSummary(21, 31)).toContain("до 31 дня");
  });
  it("cycleRangeSummary(21,28) → до 28 дней", () => {
    expect(ru.cycleRangeSummary(21, 28)).toContain("до 28 дней");
  });
});

describe("A6 stats-copy ru symptomFrequencySummary — ruDayWord agreement", () => {
  const ru = getStatsCopy("ru");

  it("1 день", () => {
    expect(ru.symptomFrequencySummary(1)).toBe("1 день");
  });
  it("3 дня", () => {
    expect(ru.symptomFrequencySummary(3)).toBe("3 дня");
  });
  it("7 дней", () => {
    expect(ru.symptomFrequencySummary(7)).toBe("7 дней");
  });
  it("11 дней", () => {
    expect(ru.symptomFrequencySummary(11)).toBe("11 дней");
  });
  it("21 день", () => {
    expect(ru.symptomFrequencySummary(21)).toBe("21 день");
  });
});

describe("A8 stats-copy ru cycle counts — one/few/many agreement", () => {
  const ru = getStatsCopy("ru");
  const cases: readonly (readonly [number, string])[] = [
    [1, "цикл"],
    [2, "цикла"],
    [5, "циклов"],
    [11, "циклов"],
    [21, "цикл"],
  ];

  it.each(cases)("advancedFertility.observedLutealDescription(%i) uses %s", (count, noun) => {
    expect(ru.advancedFertility.observedLutealDescription(count, "13.5")).toBe(
      `Среднее по сигналам за ${count} ${count % 10 === 1 && count % 100 !== 11 ? "последний" : "последних"} ${noun}: 13.5 д.`,
    );
  });

  it("observedLutealDescription keeps the other locales' wording at 1 and 2", () => {
    const en = getStatsCopy("en").advancedFertility;
    expect(en.observedLutealDescription(1, "13.5")).toBe(
      "Signal-derived average from 1 recent cycle: 13.5 d.",
    );
    for (const lang of ["de", "fr", "es", "it"] as const) {
      const copy = getStatsCopy(lang).advancedFertility;
      expect(copy.observedLutealDescription(1, "13.5")).toContain("13.5");
      expect(copy.observedLutealDescription(2, "13.5")).toContain("2");
    }
  });

  it.each(cases)("completed-cycle sentences agree at %i", (count, noun) => {
    const adjective = noun === "цикл" ? "завершённый цикл" : `завершённых ${noun}`;
    expect(ru.extendedReports.summary(count, 20, 30)).toBe(
      `${count} ${adjective}. Диапазон 20-30 д.`,
    );
    expect(ru.advancedInsights.weightedAverageDescription(count)).toBe(
      `Больший вес у ${count} ${count % 10 === 1 && count % 100 !== 11 ? "последнего завершённого цикла" : "последних завершённых циклов"}.`,
    );
  });

  it("prepositional, genitive and dative cycle phrases agree", () => {
    const f = ru.advancedFertility;
    expect(ru.advancedInsights.shortLutealDescription(1)).toContain("в 1 последнем цикле.");
    expect(ru.advancedInsights.shortLutealDescription(2)).toContain("в 2 последних циклах.");
    expect(ru.advancedInsights.shortLutealDescription(21)).toContain("в 21 последнем цикле.");
    expect(f.lutealConsistencyDescription(1, 12, 14, 2)).toContain("в 1 цикле (");
    expect(f.lutealConsistencyDescription(5, 12, 14, 2)).toContain("в 5 циклах (");
    expect(f.signalCoverageDescription(1, 1)).toContain("из 1 последнего завершённого цикла.");
    expect(f.signalCoverageDescription(2, 3)).toContain("из 3 последних завершённых циклов.");
    expect(f.thermalShiftConfirmedDescription("0.3", "°C", 1)).toContain("по 1 измерению.");
    expect(f.thermalShiftBuildingDescription("0.3", "°C", 3)).toContain("по 3 измерениям.");
    expect(ru.reliabilitySample(1)).toBe("Основано на 1 завершённом цикле.");
    expect(ru.reliabilitySample(5)).toBe("Основано на 5 завершённых циклах.");
    expect(ru.reliabilitySampleRecent(21)).toBe("Основано на 21 последнем завершённом цикле.");
    expect(ru.advancedInsights.phaseSymptomPeakDescription("Лютеиновая", "Спазмы", 40, 1)).toContain(
      "из 1 отмеченного дня.",
    );
    expect(ru.advancedInsights.phaseSymptomPeakDescription("Лютеиновая", "Спазмы", 40, 12)).toContain(
      "из 12 отмеченных дней.",
    );
  });
});

describe("A7 stats-copy phase day counts — singular agreement in every locale", () => {
  // Malay marks no grammatical number, so it has no singular form to check.
  const locales = ["en", "de", "fr", "ru", "es", "it", "da"] as const;

  // A single logged day rendered the plural noun in en, de, fr and es, so the
  // phase cards read "1 logged days". The count reaches the template straight
  // from the phase bucket, so one is an ordinary value, not an edge case.
  it.each(locales)("%s phaseMoodCount(1) is singular", (lang) => {
    const single = getStatsCopy(lang).phaseMoodCount(1);
    const plural = getStatsCopy(lang).phaseMoodCount(2);
    expect(single).not.toBe(plural.replace("2", "1"));
  });

  it.each(locales)("%s phaseSymptomsDays(1) is singular", (lang) => {
    const single = getStatsCopy(lang).phaseSymptomsDays(1);
    const plural = getStatsCopy(lang).phaseSymptomsDays(2);
    expect(single).not.toBe(plural.replace("2", "1"));
  });

  it("renders each locale's singular noun verbatim", () => {
    expect(getStatsCopy("en").phaseMoodCount(1)).toBe("1 logged day");
    expect(getStatsCopy("de").phaseMoodCount(1)).toBe("1 erfasster Tag");
    expect(getStatsCopy("fr").phaseMoodCount(1)).toBe("1 jour enregistré");
    expect(getStatsCopy("es").phaseMoodCount(1)).toBe("1 día registrado");
    expect(getStatsCopy("it").phaseMoodCount(1)).toBe("1 giorno registrato");
    expect(getStatsCopy("ru").phaseMoodCount(1)).toBe("1 записанный день");
  });

  it("keeps the plural for every other count", () => {
    expect(getStatsCopy("en").phaseSymptomsDays(3)).toBe("3 logged days in this phase");
    expect(getStatsCopy("de").phaseSymptomsDays(3)).toBe("3 erfasste Tage in dieser Phase");
    expect(getStatsCopy("fr").phaseSymptomsDays(3)).toBe(
      "3 jours enregistrés dans cette phase",
    );
    expect(getStatsCopy("es").phaseSymptomsDays(3)).toBe(
      "3 días registrados en esta fase",
    );
  });
});

// ── B. Russian terminology Инсайты → Аналитика ────────────────────────────

describe("B stats-copy ru — Аналитика terminology", () => {
  const ru = getStatsCopy("ru");
  it("title is Аналитика", () => {
    expect(ru.title).toBe("Аналитика");
  });
  it("emptyTitle contains аналитику", () => {
    expect(ru.emptyTitle).toContain("аналитику");
  });
  it("emptyBodyZero contains аналитику", () => {
    expect(ru.emptyBodyZero).toContain("аналитику");
  });
  it("emptyBodyOne contains аналитику", () => {
    expect(ru.emptyBodyOne).toContain("аналитику");
  });
  it("advancedInsights.title is Расширенная аналитика", () => {
    expect(ru.advancedInsights.title).toBe("Расширенная аналитика");
  });
  it("premiumLock.advancedInsights.title is Расширенная аналитика", () => {
    expect(ru.premiumLock.advancedInsights.title).toBe("Расширенная аналитика");
  });
  it("title does not contain Инсайты", () => {
    expect(ru.title).not.toContain("Инсайты");
  });
});

describe("B shell-copy ru — Аналитика terminology", () => {
  const ru = getShellCopy("ru");
  it("tabs.stats is Аналитика", () => {
    expect(ru.tabs.stats).toBe("Аналитика");
  });
  it("loading.statsTitle contains аналитику", () => {
    expect(ru.loading.statsTitle).toContain("аналитику");
  });
});

// ── C. Russian formal register ─────────────────────────────────────────────

describe("C totp-copy ru — formal imperatives (Вы-forms)", () => {
  const ru = selectTOTPCopy("ru");
  it("section.hint uses Дополните", () => {
    expect(ru.section.hint).toContain("Дополните");
  });
  it("enroll.secretTitle uses Отсканируйте или введите", () => {
    expect(ru.enroll.secretTitle).toContain("Отсканируйте или введите");
  });
  it("enroll.secretHint uses Добавьте", () => {
    expect(ru.enroll.secretHint).toContain("Добавьте");
  });
  it("enroll.secretHint uses введите", () => {
    expect(ru.enroll.secretHint).toContain("введите");
  });
  it("enroll.successMessage uses войдите заново", () => {
    expect(ru.enroll.successMessage.toLowerCase()).toContain("войдите заново");
  });
  it("challenge.title uses Введите", () => {
    expect(ru.challenge.title).toContain("Введите");
  });
  it("challenge.hint uses Откройте", () => {
    expect(ru.challenge.hint).toContain("Откройте");
  });
  it("challenge.hint uses введите", () => {
    expect(ru.challenge.hint).toContain("введите");
  });
  it("challenge.expiredHint uses Войдите заново", () => {
    expect(ru.challenge.expiredHint).toContain("Войдите заново");
  });
  it("errors.currentPasswordRequired uses Введите", () => {
    expect(ru.errors.currentPasswordRequired).toContain("Введите");
  });
  it("errors.totpAlreadyEnabled uses выключите", () => {
    expect(ru.errors.totpAlreadyEnabled.toLowerCase()).toContain("выключите");
  });
  it("errors.totpInvalidCode uses Попробуйте", () => {
    expect(ru.errors.totpInvalidCode).toContain("Попробуйте");
  });
  it("errors.totpReplayed uses Подождите", () => {
    expect(ru.errors.totpReplayed).toContain("Подождите");
  });
  it("errors.totpChallengeInvalid uses Войдите заново", () => {
    expect(ru.errors.totpChallengeInvalid).toContain("Войдите заново");
  });
  it("errors.totpSecretFailed uses Повторите", () => {
    expect(ru.errors.totpSecretFailed).toContain("Повторите");
  });
  it("errors.challengeIDRequired uses Войдите заново", () => {
    expect(ru.errors.challengeIDRequired).toContain("Войдите заново");
  });
  it("errors.notConnected uses подключите", () => {
    expect(ru.errors.notConnected.toLowerCase()).toContain("подключите");
  });
  it("errors.rateLimited uses Повторите", () => {
    expect(ru.errors.rateLimited).toContain("Повторите");
  });
  it("errors.networkFailed uses Повторите", () => {
    expect(ru.errors.networkFailed).toContain("Повторите");
  });
  it("errors.unauthorized uses Войдите заново", () => {
    expect(ru.errors.unauthorized).toContain("Войдите заново");
  });
  it("errors.generic uses Повторите", () => {
    expect(ru.errors.generic).toContain("Повторите");
  });
  // No informal ты-forms should remain
  it("no remaining ты-forms: Подожди", () => {
    const all = JSON.stringify(ru);
    expect(all).not.toContain("Подожди ");
  });
  it("no remaining ты-forms: Повтори ", () => {
    const all = JSON.stringify(ru);
    expect(all).not.toContain("Повтори ");
  });
  it("no remaining ты-forms: Введи ", () => {
    const all = JSON.stringify(ru);
    expect(all).not.toContain("Введи ");
  });
  it("no remaining ты-forms: Открой ", () => {
    const all = JSON.stringify(ru);
    expect(all).not.toContain("Открой ");
  });
  it("no remaining ты-forms: Войди ", () => {
    const all = JSON.stringify(ru);
    expect(all).not.toContain("Войди ");
  });
});

describe("C reminder-copy ru — formal Откройте", () => {
  const ru = getReminderCopy("ru");
  it("dailyLogBody uses Откройте", () => {
    expect(ru.dailyLogBody).toContain("Откройте");
  });
  it("cycleBody uses Откройте", () => {
    expect(ru.cycleBody).toContain("Откройте");
  });
  it("no informal Открой", () => {
    expect(ru.dailyLogBody).not.toContain("Открой ");
    expect(ru.cycleBody).not.toContain("Открой ");
  });
});

describe("C dashboard-copy ru — late-cycle plural, predictionsOff uses Прогнозы", () => {
  const ru = getDashboardCopy("ru");
  it("lateCycle.beyondRange picks the day plural", () => {
    expect(ru.lateCycle.beyondRange(1)).toContain("1 день");
    expect(ru.lateCycle.beyondRange(3)).toContain("3 дня");
    expect(ru.lateCycle.beyondRange(11)).toContain("11 дней");
  });
  it("predictionsOff is Прогнозы выключены", () => {
    expect(ru.predictionsOff).toBe("Прогнозы выключены");
  });
  it("pregnancyPausedHint contains месячных", () => {
    expect(ru.pregnancyPausedHint).toContain("месячных");
  });
  it("futureCycleStartNotice uses Прогнозы", () => {
    expect(ru.futureCycleStartNotice).toContain("Прогнозы");
  });
});

describe("C stats-copy ru — Прогнозы replaces Предсказания", () => {
  const ru = getStatsCopy("ru");
  it("emptyProgressHint uses Прогнозы", () => {
    expect(ru.emptyProgressHint).toContain("Прогнозы");
  });
  it("irregularNotice uses Прогнозы", () => {
    expect(ru.irregularNotice(20, 30)).toContain("Прогнозы");
  });
  it("factsOnlyValue is Прогнозы выключены", () => {
    expect(ru.factsOnlyValue).toBe("Прогнозы выключены");
  });
  it("reliabilityHint uses прогнозируемый", () => {
    expect(ru.reliabilityHint).toContain("прогнозируемый");
  });
  it("reliabilityHintVariable uses Прогнозы", () => {
    expect(ru.reliabilityHintVariable).toContain("Прогнозы");
  });
});

// ── D. Spanish TBC → TCB (TBC reads as tuberculosis), dashboard → panel, médico → profesional ──

describe("D Spanish TBC → TCB", () => {
  it("dashboard-copy es bbt is TCB", () => {
    expect(getDashboardCopy("es").bbt).toBe("TCB");
  });
  it("day-log-copy es bbt is TCB", () => {
    expect(getDayLogCopy("es").bbt).toBe("TCB");
  });
  it("stats-copy es bbtTitle contains TCB", () => {
    expect(getStatsCopy("es").bbtTitle).toContain("TCB");
  });
  it("settings-copy es trackBBT contains TCB", () => {
    expect(getSettingsCopy("es").tracking.trackBBT).toContain("TCB");
  });
  it("settings-copy es temperatureUnit contains TCB", () => {
    expect(getSettingsCopy("es").tracking.temperatureUnit).toContain("TCB");
  });
  it("no remaining TBC in es stats", () => {
    const all = JSON.stringify(getStatsCopy("es"));
    expect(all).not.toContain("TBC");
  });
  it("no remaining TBC in es settings", () => {
    const all = JSON.stringify(getSettingsCopy("es"));
    expect(all).not.toContain("TBC");
  });
  it("no remaining TBC in es day-log", () => {
    const all = JSON.stringify(getDayLogCopy("es"));
    expect(all).not.toContain("TBC");
  });
  it("no remaining TBC in es dashboard", () => {
    const all = JSON.stringify(getDashboardCopy("es"));
    expect(all).not.toContain("TBC");
  });
});

describe("D Spanish dashboard → panel", () => {
  it("settings trackBBTHint uses panel not dashboard", () => {
    const hint = getSettingsCopy("es").tracking.trackBBTHint;
    expect(hint).toContain("panel");
    expect(hint).not.toContain("dashboard");
  });
  it("settings activeHint uses panel not dashboard", () => {
    const hint = getSettingsCopy("es").symptoms.activeHint;
    expect(hint).toContain("panel");
    expect(hint).not.toContain("dashboard");
  });
  it("settings export noData uses panel not dashboard", () => {
    const noData = getSettingsCopy("es").export.noData;
    expect(noData).toContain("panel");
    expect(noData).not.toContain("dashboard");
  });
  it("settings trackingSaved uses panel not dashboard", () => {
    const saved = getSettingsCopy("es").status.trackingSaved;
    expect(saved).toContain("panel");
    expect(saved).not.toContain("dashboard");
  });
});

describe("D Spanish médico → profesional de la salud", () => {
  it("settings infoPeriodLong uses profesional de la salud", () => {
    expect(getSettingsCopy("es").cycle.infoPeriodLong).toContain("profesional de la salud");
  });
  it("settings infoCycleLong uses profesional de la salud", () => {
    expect(getSettingsCopy("es").cycle.infoCycleLong).toContain("profesional de la salud");
  });
  it("settings infoCycleShort uses profesional de la salud", () => {
    expect(getSettingsCopy("es").cycle.infoCycleShort).toContain("profesional de la salud");
  });
  it("settings export subtitle uses profesional de la salud", () => {
    expect(getSettingsCopy("es").export.subtitle).toContain("profesional de la salud");
  });
  it("settings premiumLock pdfExportTitle uses profesional de la salud", () => {
    expect(getSettingsCopy("es").premiumLock.pdfExportTitle).toContain("profesional de la salud");
  });
  it("app-copy es step2.infoPeriodLong uses profesional de la salud", () => {
    expect(getOnboardingCopy("es").step2.infoPeriodLong).toContain("profesional de la salud");
  });
  it("app-copy es step2.infoCycleLong uses profesional de la salud", () => {
    expect(getOnboardingCopy("es").step2.infoCycleLong).toContain("profesional de la salud");
  });
  it("stats shortLutealDescription uses profesional de la salud", () => {
    expect(getStatsCopy("es").advancedInsights.shortLutealDescription(3)).toContain("profesional de la salud");
  });
  it("no remaining médico/médica in es settings", () => {
    const all = JSON.stringify(getSettingsCopy("es"));
    expect(all).not.toContain("médico");
    expect(all).not.toContain("médica");
  });
});

// ── E. German point fixes ──────────────────────────────────────────────────

describe("E German point fixes", () => {
  it("stats-copy de premiumLock.advancedInsights.description uses Vorhersagen not Prognosen", () => {
    const desc = getStatsCopy("de").premiumLock.advancedInsights.description;
    expect(desc).toContain("Vorhersagen");
    expect(desc).not.toContain("Prognosen");
  });
  it("dashboard-copy de cycleHeroApproximate is Ungefährer Zyklus (nominative)", () => {
    expect(getDashboardCopy("de").cycleHeroApproximate).toBe("Ungefährer Zyklus");
  });
});

// ── F. French point fixes ──────────────────────────────────────────────────

describe("F French cervical mucus feminine agreement", () => {
  const fr = getDayLogCopy("fr");
  const cm = fr.options.cervicalMucus;
  it("dry option is Sèche", () => {
    const dry = cm.find((o) => o.value === "dry");
    expect(dry?.label).toBe("Sèche");
  });
  it("creamy option is Crémeuse", () => {
    const creamy = cm.find((o) => o.value === "creamy");
    expect(creamy?.label).toBe("Crémeuse");
  });
  it("moist option stays Humide", () => {
    const moist = cm.find((o) => o.value === "moist");
    expect(moist?.label).toBe("Humide");
  });
});

describe("F French TBC → TB", () => {
  it("dashboard-copy fr bbt is TB", () => {
    expect(getDashboardCopy("fr").bbt).toBe("TB");
  });
  it("day-log-copy fr bbt is TB", () => {
    expect(getDayLogCopy("fr").bbt).toBe("TB");
  });
  it("stats-copy fr bbtTitle contains TB not TBC", () => {
    const title = getStatsCopy("fr").bbtTitle;
    expect(title).toContain("TB");
    expect(title).not.toContain("TBC");
  });
  it("stats-copy fr bbtCaption uses TB not TBC", () => {
    const cap = getStatsCopy("fr").bbtCaption;
    expect(cap).toContain("TB");
    expect(cap).not.toContain("TBC");
  });
  it("settings-copy fr trackBBT uses TB not TBC", () => {
    const label = getSettingsCopy("fr").tracking.trackBBT;
    expect(label).toContain("TB");
    expect(label).not.toContain("TBC");
  });
  it("settings-copy fr temperatureUnit uses TB not TBC", () => {
    const unit = getSettingsCopy("fr").tracking.temperatureUnit;
    expect(unit).toContain("TB");
    expect(unit).not.toContain("TBC");
  });
  it("no remaining TBC in fr stats", () => {
    const all = JSON.stringify(getStatsCopy("fr"));
    expect(all).not.toContain("TBC");
  });
  it("no remaining TBC in fr settings tracking", () => {
    const tracking = JSON.stringify(getSettingsCopy("fr").tracking);
    expect(tracking).not.toContain("TBC");
  });
});

describe("F French dashboard → tableau de bord in settings", () => {
  it("trackBBTHint uses tableau de bord", () => {
    expect(getSettingsCopy("fr").tracking.trackBBTHint).toContain("tableau de bord");
  });
  it("activeHint uses tableau de bord", () => {
    expect(getSettingsCopy("fr").symptoms.activeHint).toContain("tableau de bord");
  });
  it("export noData uses tableau de bord", () => {
    expect(getSettingsCopy("fr").export.noData).toContain("tableau de bord");
  });
  it("trackingSaved uses tableau de bord", () => {
    expect(getSettingsCopy("fr").status.trackingSaved).toContain("tableau de bord");
  });
  it("no remaining standalone dashboard in fr settings tracking", () => {
    const tracking = JSON.stringify(getSettingsCopy("fr").tracking);
    // "dashboard" should not appear as a word (tableau de bord replaced it)
    expect(tracking).not.toContain('"dashboard"');
    expect(tracking.toLowerCase()).not.toMatch(/\bdashboard\b/);
  });
});

// ── H. Stats short/long cycle notices — web-parity copy + formal register ──

describe("H stats-copy short/long cycle notices — thresholds and register", () => {
  it("en short/long notices name the 24/45 boundaries and a health professional", () => {
    const en = getStatsCopy("en");
    expect(en.shortCycleNotice).toContain("24");
    expect(en.shortCycleNotice).toContain("health professional");
    expect(en.longCycleNotice).toContain("45");
    expect(en.longCycleNotice).toContain("health professional");
  });
  it("de uses formal Sie and an Ärztin/Arzt referral, names 24/45", () => {
    const de = getStatsCopy("de");
    expect(de.shortCycleNotice).toContain("24");
    expect(de.shortCycleNotice).toContain("besprechen Sie");
    expect(de.shortCycleNotice).toContain("einer Ärztin oder einem Arzt");
    expect(de.longCycleNotice).toContain("45");
    expect(de.longCycleNotice).toContain("besprechen Sie");
    // No informal du-forms reintroduced.
    expect(de.shortCycleNotice).not.toMatch(/\bdu\b/i);
    expect(de.longCycleNotice).not.toMatch(/\bdu\b/i);
  });
  it("fr uses formal vous-forms (vos cycles) and names 24/45", () => {
    const fr = getStatsCopy("fr");
    expect(fr.shortCycleNotice).toContain("24");
    expect(fr.shortCycleNotice).toContain("vos cycles");
    expect(fr.shortCycleNotice).toContain("un médecin");
    expect(fr.longCycleNotice).toContain("45");
    expect(fr.longCycleNotice).toContain("vos cycles");
    // No informal tu/tes-forms reintroduced.
    expect(fr.shortCycleNotice).not.toMatch(/\b(tu|tes)\b/i);
    expect(fr.longCycleNotice).not.toMatch(/\b(tu|tes)\b/i);
  });
  it("ru uses formal Вы and врач terminology", () => {
    const ru = getStatsCopy("ru");
    expect(ru.shortCycleNotice).toContain("Ваших");
    expect(ru.shortCycleNotice).toContain("врачом");
    expect(ru.longCycleNotice).toContain("Ваших");
  });
  it("es uses profesional de la salud (not médico)", () => {
    const es = getStatsCopy("es");
    expect(es.shortCycleNotice).toContain("profesional de la salud");
    expect(es.longCycleNotice).toContain("profesional de la salud");
    expect(es.shortCycleNotice).not.toContain("médico");
    expect(es.longCycleNotice).not.toContain("médico");
  });
  it("it names 24/45 and a health professional, informal register", () => {
    const it = getStatsCopy("it");
    expect(it.shortCycleNotice).toContain("24");
    expect(it.shortCycleNotice).toContain("professionista sanitario");
    expect(it.longCycleNotice).toContain("45");
    expect(it.longCycleNotice).toContain("professionista sanitario");
  });
});

// ── I. Dashboard prediction disclaimer — web-parity safety copy ─────────────

describe("I dashboard-copy prediction disclaimer — five-locale safety copy", () => {
  it("en states estimates, not medical advice or contraception", () => {
    expect(getDashboardCopy("en").predictionDisclaimer).toBe(
      "These are estimates, not medical advice or a method of contraception.",
    );
  });
  it("de mirrors web (no medizinische Beratung / Verhütungsmethode)", () => {
    const de = getDashboardCopy("de").predictionDisclaimer;
    expect(de).toContain("medizinische Beratung");
    expect(de).toContain("Verhütungsmethode");
  });
  it("fr mirrors web (avis médical / contraception)", () => {
    const fr = getDashboardCopy("fr").predictionDisclaimer;
    expect(fr).toContain("avis médical");
    expect(fr).toContain("contraception");
  });
  it("ru mirrors web (медицинский совет / контрацепции)", () => {
    const ru = getDashboardCopy("ru").predictionDisclaimer;
    expect(ru).toContain("медицинский совет");
    expect(ru).toContain("контрацепции");
  });
  it("es mirrors web (consejo médico / anticonceptivo)", () => {
    const es = getDashboardCopy("es").predictionDisclaimer;
    expect(es).toContain("consejo médico");
    expect(es).toContain("anticonceptivo");
  });
  it("it mirrors web exactly (stime, non consigli medici né un metodo contraccettivo)", () => {
    expect(getDashboardCopy("it").predictionDisclaimer).toBe(
      "Queste sono stime, non consigli medici né un metodo contraccettivo.",
    );
  });
});

// ── G. infoCycleShort threshold — NOT changed (code boundary is 21) ────────

describe("G infoCycleShort — threshold aligned to canonical 24 days", () => {
  it("settings-copy en mentions 24", () => {
    expect(getSettingsCopy("en").cycle.infoCycleShort).toContain("24");
  });
  it("settings-copy de mentions 24", () => {
    expect(getSettingsCopy("de").cycle.infoCycleShort).toContain("24");
  });
  it("settings-copy fr mentions 24", () => {
    expect(getSettingsCopy("fr").cycle.infoCycleShort).toContain("24");
  });
  it("settings-copy ru mentions 24", () => {
    expect(getSettingsCopy("ru").cycle.infoCycleShort).toContain("24");
  });
  it("settings-copy es mentions 24", () => {
    expect(getSettingsCopy("es").cycle.infoCycleShort).toContain("24");
  });
});

// ── J. Account-security UX copy (FIX 7.1 signed-out, FIX 7.2 rate-limited) ──

describe("J account-security copy — signed-out + rate-limited keys present in 6 locales", () => {
  const locales = ["en", "de", "fr", "ru", "es", "it", "da", "ms"] as const;

  it.each(locales)("%s has a non-empty forgotPassword.signedOutMessage", (lang) => {
    const copy = selectAccountSecurityCopy(lang);
    expect(copy.forgotPassword.signedOutMessage.trim().length).toBeGreaterThan(0);
  });

  it.each(locales)("%s has a non-empty errors.rateLimitedRetry", (lang) => {
    const copy = selectAccountSecurityCopy(lang);
    expect(copy.errors.rateLimitedRetry.trim().length).toBeGreaterThan(0);
  });
});

describe("J account-security copy — a new recovery code signs out every device", () => {
  const ALL_DEVICES_THIS_TOO = {
    en: "on all devices, this one too",
    de: "auf allen Geräten ab, auch auf diesem",
    fr: "de tous vos appareils, y compris celui-ci",
    ru: "на всех устройствах, включая это",
    es: "en todos los dispositivos, incluido este",
    it: "da tutti i dispositivi, incluso questo",
    da: "på alle enheder, også denne",
    ms: "pada semua peranti, termasuk yang ini",
  } as const;
  const cases = Object.entries(ALL_DEVICES_THIS_TOO) as [
    keyof typeof ALL_DEVICES_THIS_TOO,
    string,
  ][];

  it.each(cases)("%s says so in the hint before the button", (lang, text) => {
    expect(selectAccountSecurityCopy(lang).regenerate.hint).toContain(text);
  });

  it("de and fr keep the formal register", () => {
    for (const lang of ["de", "fr"] as const) {
      const { regenerate, errors } = selectAccountSecurityCopy(lang);
      for (const text of [regenerate.hint, errors.regenerateResponseLost]) {
        expect(text).not.toMatch(/\b(du|dich|dein|deine|tu|toi|ton|tes)\b/i);
      }
    }
  });
});

describe("J account-security copy — formal register (de Sie / fr vous / ru Вы)", () => {
  it("de signedOutMessage uses formal Sie, no informal du/dich", () => {
    const de = selectAccountSecurityCopy("de");
    expect(de.forgotPassword.signedOutMessage).toContain("Sie");
    expect(de.forgotPassword.signedOutMessage).toContain("Verbinden Sie");
    expect(de.forgotPassword.signedOutMessage).not.toMatch(/\b(du|dich|dein)\b/i);
  });
  it("de rateLimitedRetry uses formal Sie, no informal du", () => {
    const de = selectAccountSecurityCopy("de");
    expect(de.errors.rateLimitedRetry).toContain("warten Sie");
    expect(de.errors.rateLimitedRetry).not.toMatch(/\b(du|dich|dein)\b/i);
  });

  it("fr signedOutMessage uses formal vous, no informal tu/toi/ton", () => {
    const fr = selectAccountSecurityCopy("fr");
    expect(fr.forgotPassword.signedOutMessage).toContain("Vous");
    expect(fr.forgotPassword.signedOutMessage).not.toMatch(/\b(tu|toi|ton|tes)\b/i);
  });
  it("fr rateLimitedRetry uses formal Veuillez, no informal tu", () => {
    const fr = selectAccountSecurityCopy("fr");
    expect(fr.errors.rateLimitedRetry).toContain("Veuillez");
    expect(fr.errors.rateLimitedRetry).not.toMatch(/\b(tu|toi|ton|tes)\b/i);
  });

  it("ru signedOutMessage uses formal Вы and formal imperative Подключитесь", () => {
    const ru = selectAccountSecurityCopy("ru");
    expect(ru.forgotPassword.signedOutMessage).toContain("Вы");
    expect(ru.forgotPassword.signedOutMessage).toContain("Подключитесь");
  });
  it("ru rateLimitedRetry uses formal imperative подождите, not informal подожди", () => {
    const ru = selectAccountSecurityCopy("ru");
    expect(ru.errors.rateLimitedRetry).toContain("подождите");
    expect(ru.errors.rateLimitedRetry).not.toContain("подожди ");
  });
});

// ── K. Privacy notice + EU withdrawal copy ─────────────────────────────────

describe("K privacy notice — translated, non-empty in 6 locales", () => {
  const locales = ["en", "de", "fr", "ru", "es", "it", "da", "ms"] as const;
  const nonEnglish = locales.filter((lang) => lang !== "en");

  it.each(locales)("%s has a non-empty settings privacy card", (lang) => {
    const copy = getSettingsCopy(lang).privacy;
    expect(copy.title.trim().length).toBeGreaterThan(0);
  });

  it.each(locales)("%s has an onboarding privacy line and link label", (lang) => {
    const copy = getOnboardingCopy(lang).step1;
    expect(copy.privacyNotice.trim().length).toBeGreaterThan(0);
    expect(copy.privacyNoticeLink.trim().length).toBeGreaterThan(0);
  });

  it.each(nonEnglish)("%s translates the onboarding privacy line", (lang) => {
    const en = getOnboardingCopy("en").step1;
    const copy = getOnboardingCopy(lang).step1;
    expect(copy.privacyNotice).not.toBe(en.privacyNotice);
    expect(copy.privacyNoticeLink).not.toBe(en.privacyNoticeLink);
  });
});

describe("K EU withdrawal copy — translated, non-empty in 6 locales", () => {
  const locales = ["en", "de", "fr", "ru", "es", "it", "da", "ms"] as const;
  const nonEnglish = locales.filter((lang) => lang !== "en");

  it.each(locales)("%s states the withdrawal period and a contact route", (lang) => {
    const copy = getSettingsCopy(lang).account;
    expect(copy.withdrawalTitle.trim().length).toBeGreaterThan(0);
    expect(copy.withdrawalBody).toContain("14");
    expect(copy.withdrawalBody).toContain("support@ovumcy.app");
  });

  it.each(nonEnglish)("%s translates the withdrawal wording", (lang) => {
    const en = getSettingsCopy("en").account;
    const copy = getSettingsCopy(lang).account;
    expect(copy.withdrawalTitle).not.toBe(en.withdrawalTitle);
    expect(copy.withdrawalBody).not.toBe(en.withdrawalBody);
  });

  it("de withdrawal wording keeps the formal Sie register", () => {
    const de = getSettingsCopy("de").account;
    expect(de.withdrawalBody).toContain("Sie");
    expect(de.withdrawalBody).not.toMatch(/\b(du|dich|dein)\b/i);
  });

  it("fr withdrawal wording keeps the formal vous register", () => {
    const fr = getSettingsCopy("fr").account;
    expect(fr.withdrawalBody).toContain("vous");
    expect(fr.withdrawalBody).not.toMatch(/\b(tu|toi|ton|tes)\b/i);
  });
});

describe("K doctor-PDF pregnancy copy — translated, non-empty in 6 locales", () => {
  const locales = ["en", "de", "fr", "ru", "es", "it", "da", "ms"] as const;
  const nonEnglish = locales.filter((lang) => lang !== "en");

  it.each(locales)("%s labels the section and both results", (lang) => {
    const copy = getExportPDFCopy(lang);
    expect(copy.pregnancyTestsTitle.trim().length).toBeGreaterThan(0);
    expect(copy.pregnancyTestNegativeLabel.trim().length).toBeGreaterThan(0);
    expect(copy.pregnancyTestPositiveLabel.trim().length).toBeGreaterThan(0);
  });

  it.each(locales)("%s renders the pause note with the recorded date", (lang) => {
    const note = getExportPDFCopy(lang).pregnancyPausedNote("2026-03-14");
    expect(note).toContain("2026-03-14");
    expect(note.trim().length).toBeGreaterThan("2026-03-14".length);
  });

  it.each(nonEnglish)("%s translates the pause note", (lang) => {
    expect(getExportPDFCopy(lang).pregnancyPausedNote("2026-03-14")).not.toBe(
      getExportPDFCopy("en").pregnancyPausedNote("2026-03-14"),
    );
  });
});

describe("stats-copy completedCyclesProgress — localized per language", () => {
  it.each([
    ["en", "Cycle 2 of 3 completed"],
    ["de", "Zyklus 2 von 3 abgeschlossen"],
    ["fr", "Cycle 2 sur 3 terminé"],
    ["ru", "Завершён цикл 2 из 3"],
    ["es", "Ciclo 2 de 3 completado"],
    ["it", "Ciclo 2 di 3 completato"],
  ])("%s", (lang, expected) => {
    expect(getStatsCopy(lang).completedCyclesProgress(2)).toBe(expected);
  });
});

describe("L ru glossary alignment with the web catalog", () => {
  const ru = "ru" as const;

  it("uses the shared glossary for cycle, goal and day-log terms", () => {
    expect(getSettingsCopy(ru).cycle.cycleLength).toBe("Обычная длина цикла");
    expect(getSettingsCopy(ru).goal.trying).toBe("Планирую беременность");
    expect(getSettingsCopy(ru).goal.health).toBe("Слежу за здоровьем");
    const dayLog = getDayLogCopy(ru);
    expect(dayLog.flow).toBe("Обильность");
    expect(dayLog.options.mood[0]?.secondaryLabel).toBe("Очень плохое");
    expect(dayLog.options.mood[4]?.secondaryLabel).toBe("Очень хорошее");
    expect(dayLog.options.sexActivity.map((o) => o.label)).toEqual([
      "Нет",
      "Защищённый",
      "Незащищённый",
    ]);
    expect(dayLog.options.cycleFactors.sleep_disruption.label).toBe("Сбой сна");
    expect(dayLog.options.cycleFactors.medication_change.label).toBe(
      "Изменение лекарств",
    );
  });

  it("hedges the fertile save message and uses the web cycle-length range", () => {
    expect(getDashboardCopy(ru).saveMessageFertile).toContain("вероятно");
    expect(getOnboardingCopy(ru).step2.cycleLengthHint).toContain(
      "24–38",
    );
  });

  it.each(["en", "ru", "de", "fr", "es", "it", "da", "ms"])(
    "keeps the %s onboarding step-two copy short and paired with settings",
    (language) => {
      const onboarding = getOnboardingCopy(language);
      const settings = getSettingsCopy(language);
      expect(onboarding.step2.autoPeriodFillHint).toBe(settings.cycle.autoPeriodFillHint);
      expect(onboarding.step2.cycleLengthHint).toMatch(/24.{1,3}38/);
      for (const text of [
        onboarding.step1.day1Tip,
        onboarding.step1.skipHint,
        onboarding.step2.periodLengthHint,
        onboarding.step2.autoPeriodFillHint,
      ]) {
        expect(text.length).toBeLessThanOrEqual(80);
      }
      expect(onboarding.step2.title.length).toBeLessThanOrEqual(20);
      expect(onboarding.step2.usageGoal.length).toBeLessThanOrEqual(20);
    },
  );

  it("names the backup screen once and keeps slang out of the ru settings copy", () => {
    const account = getSettingsCopy(ru).account;
    expect(account.title).toBe("Резервная копия и синхронизация");
    const collectText = (node: unknown): string[] =>
      typeof node === "string"
        ? [node]
        : node !== null && typeof node === "object"
          ? Object.values(node).flatMap(collectText)
          : [];
    expect(collectText(getSettingsCopy(ru)).join("\n")).not.toMatch(
      /dashboard|трекинг|бэкап|[Пп]ресет|[Пп]редсказани|endpoint|hosted|billing|recovery-flow/,
    );
  });

  it("never ends a ru template with a full stop right after a date", () => {
    const dashboard = getDashboardCopy(ru);
    expect(dashboard.cycleStartShortGapMessage).not.toMatch(/%s\.$/);
    expect(dashboard.cycleStartPregnancyEndGapMessage).not.toMatch(/%s\.$/);
    const stats = getStatsCopy(ru);
    const fertility = stats.advancedFertility;
    expect(stats.mucusFertilityDescription("18 дек.")).toMatch(/ 18 дек\.$/);
    expect(fertility.lhPeakLoggedDescription("18 дек.")).toMatch(/ 18 дек\.$/);
    expect(fertility.lhPeakAlignedDescription("18 дек.", 0)).toMatch(/: 18 дек\.$/);
    expect(fertility.lhPeakAlignedDescription("18 дек.", 2)).toBe(
      "Пиковый ЛГ-тест был отмечен 18 дек., а последний температурный подъём последовал через 2 д.",
    );
    expect(fertility.ovulationConfirmationDescription("18 дек.", 0)).toMatch(
      /: 18 дек\.$/,
    );
  });
});

describe("stats ageVariabilityHint — criterion as on ovumcy-web", () => {
  it.each(["en", "de", "fr", "ru", "es", "it", "da", "ms"] as const)(
    "%s names a 7-day difference that recurs within the next 10 cycles",
    (locale) => {
      const hint = getStatsCopy(locale).ageVariabilityHint;
      expect(hint).toMatch(/\b7\b/);
      expect(hint).toMatch(/\b10\b/);
    },
  );
});

describe("stats peak mucus copy (APP-71)", () => {
  // The peak day may be a wet sensation with nothing seen, so no locale
  // describes it as egg-white mucus (web dashboard.fertility_badge_observed).
  it.each([
    ["en", /Peak-type mucus/, /egg-white/i],
    ["de", /Höhepunkt-Typ/, /Eiweiß/],
    ["es", /moco de tipo pico/i, /clara de huevo/],
    ["fr", /glaire de type pic/i, /blanc d.œuf/],
    ["it", /muco di tipo picco/i, /albume/],
    ["ru", /пикового типа/, /яичн/],
  ] as const)("names the peak type in %s", (locale, peak, eggWhite) => {
    const stats = getStatsCopy(locale);
    const pdf = getExportPDFCopy(locale);
    const lines = [
      stats.mucusFertilityDescription("D"),
      stats.advancedFertility.ovulationConfirmationDescription("D", 0),
      stats.advancedFertility.ovulationConfirmationDescription("D", 2),
      pdf.advancedFertilityOvulationDescription("D", 0),
      pdf.advancedFertilityOvulationDescription("D", 2),
    ];
    for (const line of lines) {
      expect(line).toMatch(peak);
      expect(line).not.toMatch(eggWhite);
    }
  });
});
