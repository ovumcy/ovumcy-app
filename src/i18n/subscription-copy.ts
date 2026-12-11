import type { InterfaceLanguage } from "../models/profile";
import type { SubscriptionCountdownCopy } from "../services/subscription-countdown-service";
import { resolveCopyLanguage } from "./runtime";
import { ruDayWord } from "./ru-plural";

export { ruDayWord };

const subscriptionCopyEn: SubscriptionCountdownCopy = {
  trial: (days) => `Free trial — ${days} ${days === 1 ? "day" : "days"} left`,
  active: (days) =>
    `Premium active — renews in ${days} ${days === 1 ? "day" : "days"}`,
  canceling: (days) =>
    `Premium ends in ${days} ${days === 1 ? "day" : "days"}`,
  ended: "Premium plan ended",
};

const subscriptionCopyDe: SubscriptionCountdownCopy = {
  trial: (days) => `Testphase — noch ${days} ${days === 1 ? "Tag" : "Tage"}`,
  active: (days) =>
    `Premium aktiv — Verlängerung in ${days} ${days === 1 ? "Tag" : "Tagen"}`,
  canceling: (days) =>
    `Premium endet in ${days} ${days === 1 ? "Tag" : "Tagen"}`,
  ended: "Premium-Abo beendet",
};

const subscriptionCopyFr: SubscriptionCountdownCopy = {
  trial: (days) =>
    `Essai gratuit — ${days} ${days <= 1 ? "jour" : "jours"} restant${
      days <= 1 ? "" : "s"
    }`,
  active: (days) =>
    `Premium actif — renouvellement dans ${days} ${days <= 1 ? "jour" : "jours"}`,
  canceling: (days) =>
    `Premium se termine dans ${days} ${days <= 1 ? "jour" : "jours"}`,
  ended: "Forfait Premium terminé",
};

const subscriptionCopyRu: SubscriptionCountdownCopy = {
  trial: (days) =>
    `Пробный период — ${days % 10 === 1 && days % 100 !== 11 ? "остался" : "осталось"} ${days} ${ruDayWord(days)}`,
  active: (days) => `Премиум активен — продление через ${days} ${ruDayWord(days)}`,
  canceling: (days) => `Премиум закончится через ${days} ${ruDayWord(days)}`,
  ended: "Премиум-план завершён",
};

const subscriptionCopyEs: SubscriptionCountdownCopy = {
  trial: (days) =>
    `Prueba gratis — ${days === 1 ? "queda" : "quedan"} ${days} ${
      days === 1 ? "día" : "días"
    }`,
  active: (days) => `Premium activo — se renueva en ${days} ${days === 1 ? "día" : "días"}`,
  canceling: (days) => `Premium termina en ${days} ${days === 1 ? "día" : "días"}`,
  ended: "Plan Premium finalizado",
};

const subscriptionCopyIt: SubscriptionCountdownCopy = {
  trial: (days) =>
    `Prova gratuita — ${days === 1 ? "manca" : "mancano"} ${days} ${
      days === 1 ? "giorno" : "giorni"
    }`,
  active: (days) =>
    `Premium attivo — si rinnova tra ${days} ${days === 1 ? "giorno" : "giorni"}`,
  canceling: (days) =>
    `Premium termina tra ${days} ${days === 1 ? "giorno" : "giorni"}`,
  ended: "Piano Premium terminato",
};

const subscriptionCopyDa: SubscriptionCountdownCopy = {
  trial: (days) =>
    `Gratis prøveperiode — ${days} ${days === 1 ? "dag" : "dage"} tilbage`,
  active: (days) =>
    `Premium er aktivt — fornyes om ${days} ${days === 1 ? "dag" : "dage"}`,
  canceling: (days) =>
    `Premium slutter om ${days} ${days === 1 ? "dag" : "dage"}`,
  ended: "Premium-abonnementet er afsluttet",
};

const subscriptionCopyMs: SubscriptionCountdownCopy = {
  trial: (days) => `Percubaan percuma — ${days} hari lagi`,
  active: (days) => `Premium aktif — diperbaharui dalam ${days} hari`,
  canceling: (days) => `Premium tamat dalam ${days} hari`,
  ended: "Pelan Premium telah tamat",
};

const subscriptionCopyCatalog: Record<InterfaceLanguage, SubscriptionCountdownCopy> = {
  en: subscriptionCopyEn,
  ru: subscriptionCopyRu,
  es: subscriptionCopyEs,
  de: subscriptionCopyDe,
  fr: subscriptionCopyFr,
  it: subscriptionCopyIt,
  da: subscriptionCopyDa,
  ms: subscriptionCopyMs,
};

export function getSubscriptionCopy(
  language: string | null | undefined,
): SubscriptionCountdownCopy {
  return subscriptionCopyCatalog[resolveCopyLanguage(language)];
}
