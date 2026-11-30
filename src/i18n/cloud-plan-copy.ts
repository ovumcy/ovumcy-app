import type { InterfaceLanguage } from "../models/profile";

export type CloudPlanCopy = {
  title: string;
  // `price` is the store's formatted string, inserted verbatim.
  monthlyLabel: (price: string) => string;
  yearlyLabel: (price: string) => string;
  freeTrialNote: string;
  purchaseCompleted: string;
  purchaseUnavailable: string;
  // The store says this Google account already has the subscription.
  alreadyOwned: string;
  // No live plan answer carried the account's store reference.
  accountUnconfirmed: string;
  // The managed cloud refused the purchase: it belongs to another account.
  boundToOtherAccount: string;
};

const STRINGS: Record<InterfaceLanguage, CloudPlanCopy> = {
  en: {
    title: "Choose a plan",
    monthlyLabel: (price) => `Monthly: ${price}`,
    yearlyLabel: (price) => `Yearly: ${price}`,
    freeTrialNote:
      "Starts with a free trial. Google Play shows the trial length and the first charge date before you confirm.",
    purchaseCompleted:
      "Google Play has your purchase. Premium turns on once Ovumcy Cloud confirms it.",
    purchaseUnavailable:
      "Google Play is not available right now. Nothing was charged.",
    alreadyOwned:
      "This Google account already has an Ovumcy Cloud subscription. Tap \"Check plan again\" to link it.",
    accountUnconfirmed:
      "Ovumcy Cloud could not confirm your account right now. Nothing was charged. Try again in a moment.",
    boundToOtherAccount:
      "This subscription was bought under another Ovumcy Cloud account. Sign in to that account to use it.",
  },
  ru: {
    title: "Выберите план",
    monthlyLabel: (price) => `На месяц: ${price}`,
    yearlyLabel: (price) => `На год: ${price}`,
    freeTrialNote:
      "Начинается с бесплатного пробного периода. Google Play покажет его длительность и дату первого списания до подтверждения.",
    purchaseCompleted:
      "Google Play принял покупку. Премиум включится, когда Ovumcy Cloud её подтвердит.",
    purchaseUnavailable:
      "Google Play сейчас недоступен. Деньги не списаны.",
    alreadyOwned:
      "У этого аккаунта Google уже есть подписка Ovumcy Cloud. Нажмите «Проверить план ещё раз», чтобы привязать её.",
    accountUnconfirmed:
      "Ovumcy Cloud сейчас не может подтвердить Ваш аккаунт. Деньги не списаны. Попробуйте чуть позже.",
    boundToOtherAccount:
      "Эта подписка куплена под другим аккаунтом Ovumcy Cloud. Войдите в тот аккаунт, чтобы ею пользоваться.",
  },
  es: {
    title: "Elige un plan",
    monthlyLabel: (price) => `Mensual: ${price}`,
    yearlyLabel: (price) => `Anual: ${price}`,
    freeTrialNote:
      "Empieza con una prueba gratuita. Google Play muestra la duración de la prueba y la fecha del primer cargo antes de que confirmes.",
    purchaseCompleted:
      "Google Play tiene tu compra. Premium se activará cuando Ovumcy Cloud la confirme.",
    purchaseUnavailable:
      "Google Play no está disponible ahora. No se ha cobrado nada.",
    alreadyOwned:
      "Esta cuenta de Google ya tiene una suscripción a Ovumcy Cloud. Toca «Comprobar el plan de nuevo» para vincularla.",
    accountUnconfirmed:
      "Ovumcy Cloud no ha podido confirmar tu cuenta ahora. No se ha cobrado nada. Inténtalo de nuevo en un momento.",
    boundToOtherAccount:
      "Esta suscripción se compró con otra cuenta de Ovumcy Cloud. Inicia sesión en esa cuenta para usarla.",
  },
  de: {
    title: "Tarif wählen",
    monthlyLabel: (price) => `Monatlich: ${price}`,
    yearlyLabel: (price) => `Jährlich: ${price}`,
    freeTrialNote:
      "Beginnt mit einem kostenlosen Testzeitraum. Google Play zeigt dessen Dauer und das Datum der ersten Abbuchung, bevor Sie bestätigen.",
    purchaseCompleted:
      "Google Play hat Ihren Kauf erhalten. Premium wird aktiv, sobald Ovumcy Cloud ihn bestätigt.",
    purchaseUnavailable:
      "Google Play ist gerade nicht erreichbar. Es wurde nichts abgebucht.",
    alreadyOwned:
      "Dieses Google-Konto hat bereits ein Ovumcy-Cloud-Abo. Tippen Sie auf „Tarif erneut prüfen“, um es zu verknüpfen.",
    accountUnconfirmed:
      "Ovumcy Cloud konnte Ihr Konto gerade nicht bestätigen. Es wurde nichts abgebucht. Versuchen Sie es gleich noch einmal.",
    boundToOtherAccount:
      "Dieses Abo wurde mit einem anderen Ovumcy-Cloud-Konto gekauft. Melden Sie sich bei diesem Konto an, um es zu nutzen.",
  },
  fr: {
    title: "Choisir une formule",
    monthlyLabel: (price) => `Mensuel : ${price}`,
    yearlyLabel: (price) => `Annuel : ${price}`,
    freeTrialNote:
      "Commence par un essai gratuit. Google Play indique sa durée et la date du premier prélèvement avant que vous confirmiez.",
    purchaseCompleted:
      "Google Play a bien reçu votre achat. Premium s'active dès qu'Ovumcy Cloud le confirme.",
    purchaseUnavailable:
      "Google Play n'est pas disponible pour le moment. Rien n'a été prélevé.",
    alreadyOwned:
      "Ce compte Google a déjà un abonnement Ovumcy Cloud. Touchez « Revérifier le plan » pour le rattacher.",
    accountUnconfirmed:
      "Ovumcy Cloud n'a pas pu confirmer votre compte pour le moment. Rien n'a été prélevé. Réessayez dans un instant.",
    boundToOtherAccount:
      "Cet abonnement a été acheté avec un autre compte Ovumcy Cloud. Connectez-vous à ce compte pour l'utiliser.",
  },
  it: {
    title: "Scegli un piano",
    monthlyLabel: (price) => `Mensile: ${price}`,
    yearlyLabel: (price) => `Annuale: ${price}`,
    freeTrialNote:
      "Inizia con una prova gratuita. Google Play mostra la durata della prova e la data del primo addebito prima della conferma.",
    purchaseCompleted:
      "Google Play ha ricevuto il tuo acquisto. Premium si attiva quando Ovumcy Cloud lo conferma.",
    purchaseUnavailable:
      "Google Play non è disponibile al momento. Non è stato addebitato nulla.",
    alreadyOwned:
      "Questo account Google ha già un abbonamento Ovumcy Cloud. Tocca «Verifica di nuovo il piano» per collegarlo.",
    accountUnconfirmed:
      "Ovumcy Cloud non è riuscito a confermare il tuo account in questo momento. Non è stato addebitato nulla. Riprova tra poco.",
    boundToOtherAccount:
      "Questo abbonamento è stato acquistato con un altro account Ovumcy Cloud. Accedi a quell'account per usarlo.",
  },
};

export function getCloudPlanCopy(language: InterfaceLanguage): CloudPlanCopy {
  return STRINGS[language] ?? STRINGS.en;
}
