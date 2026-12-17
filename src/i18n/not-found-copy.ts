import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

// The unmatched-route screen; wording shared with ovumcy-web `not_found.*`.
const notFoundCopyEn = {
  title: "Page not found",
  subtitle: "The page may have moved or no longer exists.",
  homeAction: "Go to dashboard",
  code: "404",
} as const;

type NotFoundCopy = WidenLiteral<typeof notFoundCopyEn>;

const notFoundCopyCatalog: Record<InterfaceLanguage, NotFoundCopy> = {
  en: notFoundCopyEn,
  ru: {
    title: "Страница не найдена",
    subtitle: "Возможно, адрес изменился или страницы больше нет.",
    homeAction: "Перейти в панель",
    code: "404",
  },
  es: {
    title: "Página no encontrada",
    subtitle: "La página puede haberse movido o ya no existir.",
    homeAction: "Ir al panel",
    code: "404",
  },
  it: {
    title: "Pagina non trovata",
    subtitle: "La pagina potrebbe essere stata spostata o non esistere più.",
    homeAction: "Vai al cruscotto",
    code: "404",
  },
  da: {
    title: "Siden blev ikke fundet",
    subtitle: "Siden er måske flyttet, eller den findes ikke længere.",
    homeAction: "Gå til oversigten",
    code: "404",
  },
  ms: {
    title: "Halaman tidak dijumpai",
    subtitle: "Halaman itu mungkin telah berpindah atau tidak lagi wujud.",
    homeAction: "Pergi ke papan pemuka",
    code: "404",
  },
  de: {
    title: "Seite nicht gefunden",
    subtitle: "Die Seite wurde möglicherweise verschoben oder existiert nicht mehr.",
    homeAction: "Zum Dashboard",
    code: "404",
  },
  fr: {
    title: "Page introuvable",
    subtitle: "La page a peut-être été déplacée ou n'existe plus.",
    homeAction: "Aller au tableau de bord",
    code: "404",
  },
};

export function getNotFoundCopy(language: string | null | undefined) {
  return notFoundCopyCatalog[resolveCopyLanguage(language)];
}
