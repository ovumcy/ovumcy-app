import { selectAboutCopy } from "./about-copy";
import { selectAccountChangeRecoveryCopy } from "./account-change-recovery-copy";
import { selectAccountDeletionStepUpCopy } from "./account-deletion-stepup-copy";
import { selectAccountSecurityCopy } from "./account-security-copy";
import { getOnboardingCopy } from "./app-copy";
import { getBabyWeekCopy } from "./baby-week-copy";
import { getCalendarCopy } from "./calendar-copy";
import { getCloudPlanCopy } from "./cloud-plan-copy";
import { getContractionTimerCopy } from "./contraction-timer-copy";
import { getCrisisCopy } from "./crisis-copy";
import { getDashboardCopy } from "./dashboard-copy";
import { selectDataSharingConsentCopy } from "./data-sharing-consent-copy";
import { getDayLogCopy } from "./day-log-copy";
import { getDeviceCopy } from "./device-copy";
import { getErrorCopy } from "./error-copy";
import { getExportPDFCopy } from "./export-pdf-copy";
import { getKickCounterCopy } from "./kick-counter-copy";
import { selectManagedRecoveryRotationCopy } from "./managed-recovery-rotation-copy";
import { getPartnerCopy } from "./partner-copy";
import { getPostpartumCopy } from "./postpartum-copy";
import { getPregnancyCopy } from "./pregnancy-copy";
import { getPregnancyEndCopy } from "./pregnancy-end-copy";
import { selectPrivacyNoticeCopy } from "./privacy-copy";
import { selectRecoveryKeyStepUpCopy } from "./recovery-key-stepup-copy";
import { getRedFlagCopy } from "./red-flag-copy";
import { getReminderCopy } from "./reminder-copy";
import { getScreeningCopy } from "./screening-copy";
import { getSettingsCopy } from "./settings-copy";
import { getShellCopy } from "./shell-copy";
import { getStatsCopy } from "./stats-copy";
import { getStatusBannerCopy } from "./status-banner-copy";
import { getSubscriptionCopy } from "./subscription-copy";
import { selectTOTPCopy } from "./totp-copy";

const ru = "ru" as const;

const collectText = (node: unknown): string[] =>
  typeof node === "string"
    ? [node]
    : node !== null && typeof node === "object"
      ? Object.values(node).flatMap(collectText)
      : [];

const ruCatalogs: Record<string, unknown> = {
  about: selectAboutCopy(ru),
  accountChangeRecovery: selectAccountChangeRecoveryCopy(ru),
  accountDeletionManaged: selectAccountDeletionStepUpCopy(ru, "managed"),
  accountDeletionSelfHosted: selectAccountDeletionStepUpCopy(ru, "self_hosted"),
  accountSecurity: selectAccountSecurityCopy(ru),
  onboarding: getOnboardingCopy(ru),
  babyWeek: getBabyWeekCopy(ru),
  calendar: getCalendarCopy(ru),
  cloudPlan: getCloudPlanCopy(ru),
  contractionTimer: getContractionTimerCopy(ru),
  crisis: getCrisisCopy(ru),
  dashboard: getDashboardCopy(ru),
  dataSharingConsent: selectDataSharingConsentCopy(ru),
  dayLog: getDayLogCopy(ru),
  device: getDeviceCopy(ru),
  error: getErrorCopy(ru),
  exportPdf: getExportPDFCopy(ru),
  kickCounter: getKickCounterCopy(ru),
  managedRecoveryRotation: selectManagedRecoveryRotationCopy(ru),
  partner: getPartnerCopy(ru),
  postpartum: getPostpartumCopy(ru),
  pregnancy: getPregnancyCopy(ru),
  pregnancyEnd: getPregnancyEndCopy(ru),
  privacy: selectPrivacyNoticeCopy(ru),
  recoveryKeyStepUp: selectRecoveryKeyStepUpCopy(ru),
  redFlag: getRedFlagCopy(ru),
  reminder: getReminderCopy(ru),
  screening: getScreeningCopy(ru),
  settings: getSettingsCopy(ru),
  shell: getShellCopy(ru),
  stats: getStatsCopy(ru),
  statusBanner: getStatusBannerCopy(ru),
  subscription: getSubscriptionCopy(ru),
  totp: selectTOTPCopy(ru),
};

describe("ru copy follows the web catalog's terms (APP-61 copy audit)", () => {
  it.each(Object.entries(ruCatalogs))("%s addresses the reader as «Вы»", (_name, catalog) => {
    for (const text of collectText(catalog)) {
      expect(text).not.toMatch(/(^|[^А-Яа-яЁё])(вы|вас|вам|вами|ваш[а-яё]*)(?![А-Яа-яЁё])/u);
    }
  });

  it.each(Object.entries(ruCatalogs))("%s has no slang, loanwords or English leftovers", (_name, catalog) => {
    for (const text of collectText(catalog)) {
      expect(text).not.toMatch(
        /[Дд]вухфакторк|тайминг|[Пп]редсказ(?!уем)|[Мм]енструац|[Мм]енстр\.|Backup & Sync|(?<![.\w])sync(?![.\w])|sync-|cloud-|local-first|\bUI\b|HH:MM|\bLH\b|код-пароль|Топ симптомов|Попробуй ещё/u,
      );
    }
  });

  it("names the recovery-code action once, as the web catalog does", () => {
    const security = selectAccountSecurityCopy(ru);
    expect(security.regenerate.title).toBe("Код восстановления");
    expect(security.regenerate.submitLabel).toBe("Перегенерировать код восстановления");
    expect(security.errors.regenerateResponseLost).toContain(
      "«Перегенерировать код восстановления»",
    );
    expect(selectTOTPCopy(ru).errors.totpRecoveryCodeLost).toContain(
      "«Перегенерировать код восстановления»",
    );
  });

  it("agrees the doctor-PDF counts with the number", () => {
    const pdf = getExportPDFCopy(ru);
    expect(pdf.advancedFertilityThermalShiftDescription("0.3", "°C", 1)).toBe(
      "+0.3 °C удерживается на 1 измерении.",
    );
    expect(pdf.advancedFertilityThermalShiftDescription("0.3", "°C", 3)).toBe(
      "+0.3 °C удерживается на 3 измерениях.",
    );
    expect(pdf.shortLutealWarningDescription(9, 1)).toContain(
      "в среднем 9.0 д. в последнем цикле.",
    );
    expect(pdf.shortLutealWarningDescription(9, 21)).toContain(
      "в среднем 9.0 д. в 21 последнем цикле.",
    );
    expect(pdf.shortLutealWarningDescription(9, 3)).toContain(
      "в среднем 9.0 д. в 3 последних циклах.",
    );
    expect(pdf.legendFertileWindow).toBe("Фертильное окно (оценка)");
    expect(pdf.cycleTitle(1, "1 мар.", "28 мар.", 28, 5)).toBe(
      "Цикл 1: 1 мар. – 28 мар. (длина 28, месячные 5)",
    );
    expect(pdf.cycleContinuationTitle(1, "1 мар.", "28 мар.")).toBe(
      "Цикл 1: 1 мар. – 28 мар. (продолжение)",
    );
    expect(pdf.advancedFertilityOvulationDescription("2026-03-12", 0)).toBe(
      "Слизь типа «яичный белок» и тепловой подъём отмечены 2026-03-12.",
    );
    expect(pdf.advancedFertilityOvulationDescription("2026-03-12", 2)).toBe(
      "Слизь типа «яичный белок» 2026-03-12; тепловой подъём через 2 д.",
    );
    expect(pdf.extendedReportsRow("3 мар.", 29, 5, "variable")).toBe(
      "3 мар. – цикл 29 д., месячные 5 д. (в пределах обычных колебаний)",
    );
  });

  it("labels the calendar legend with the web catalog's terms", () => {
    const legend = getCalendarCopy(ru).legend;
    expect(legend.recordedPeriod).toBe("Месячные (записано)");
    expect(legend.predictedPeriod).toBe("Прогноз: дни месячных");
    expect(legend.ovulation).toBe("Предполагаемая овуляция");
    expect(legend.sexLogged).toBe("Секс");
  });

  it.each(Object.entries(ruCatalogs))("%s words the paid module in one register", (_name, catalog) => {
    for (const text of collectText(catalog)) {
      expect(text).not.toMatch(
        /Примерно с [а-яё ]+(ой|ей|ом|ем|ью) —|[Оо]бщ(ий|его|ем|им) просмотр|патронажн(ой|ая|ую) сестр|[Пп]роверк[аиуе]?(?= (того|в Вашем|после родов))|Ваши проверки|[Пп]рошлые проверки|быстро меняется/u,
      );
    }
  });

  it("sizes each baby week as «Размером примерно с …» or «Обычно сравнивают с …»", () => {
    const sizes = Object.values(getBabyWeekCopy(ru).weeks).map((week) => week.size);
    expect(sizes.length).toBeGreaterThan(30);
    for (const size of sizes) {
      expect(size).not.toMatch(/^Примерно со? /u);
    }
  });

  it("keeps the cycle-day notification free of health context", () => {
    expect(getReminderCopy(ru).cycleDayBody).toBe("Напоминание по дню цикла.");
  });
});
