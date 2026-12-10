import type { InterfaceLanguage } from "../models/profile";
import { ruDayWord } from "./ru-plural";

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
  // An active monthly Google Play subscriber moving to the yearly plan.
  switchToYearlyLabel: (price: string) => string;
  switchNote: string;
  switchCompleted: string;
  // This Google account holds no monthly subscription the store can replace.
  notSwitchable: string;
  // Opens Google Play's own subscriptions page.
  manageSubscriptionLabel: string;
  manageUnavailable: string;
  // Google Play could not take the payment: grace period (premium still on,
  // with or without a day count) or account hold (premium paused).
  paymentProblemGrace: (days: number) => string;
  paymentProblem: string;
  paymentOnHold: string;
  fixPaymentLabel: string;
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
    switchToYearlyLabel: (price) => `Switch to yearly: ${price}`,
    switchNote:
      "The switch happens right away. Before you confirm, Google Play shows how any unused paid time counts toward the year and the date of the first yearly charge.",
    switchCompleted:
      "Google Play has your plan change. The yearly plan shows here once Ovumcy Cloud confirms it.",
    notSwitchable:
      "This Google account has no monthly Ovumcy Cloud subscription to switch. Use \"Manage subscription\" to see your plans in Google Play.",
    manageSubscriptionLabel: "Manage subscription",
    manageUnavailable:
      "Google Play could not be opened. Open the Play Store app, then Payments & subscriptions.",
    paymentProblemGrace: (days) =>
      `Google Play could not take your payment. Premium stays on for ${days} more ${days === 1 ? "day" : "days"}: update your payment method in Google Play to keep it.`,
    paymentProblem:
      "Google Play could not take your payment. Update your payment method in Google Play to keep premium.",
    paymentOnHold:
      'Google Play could not take your payment, so premium is paused. Update your payment method in Google Play, then tap "Check plan again".',
    fixPaymentLabel: "Fix payment in Google Play",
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
    switchToYearlyLabel: (price) => `Перейти на год: ${price}`,
    switchNote:
      "Переход происходит сразу. До подтверждения Google Play покажет, как неиспользованное оплаченное время засчитывается в год, и дату первого годового списания.",
    switchCompleted:
      "Google Play принял смену плана. Годовой план появится здесь, когда Ovumcy Cloud её подтвердит.",
    notSwitchable:
      "У этого аккаунта Google нет месячной подписки Ovumcy Cloud, которую можно сменить. Нажмите «Управлять подпиской», чтобы посмотреть планы в Google Play.",
    manageSubscriptionLabel: "Управлять подпиской",
    manageUnavailable:
      "Не удалось открыть Google Play. Откройте приложение Play Маркет, затем «Платежи и подписки».",
    paymentProblemGrace: (days) =>
      `Google Play не смог списать оплату. Премиум продержится ещё ${days} ${ruDayWord(days)}: обновите способ оплаты в Google Play, чтобы его сохранить.`,
    paymentProblem:
      "Google Play не смог списать оплату. Обновите способ оплаты в Google Play, чтобы сохранить премиум.",
    paymentOnHold:
      "Google Play не смог списать оплату, поэтому премиум приостановлен. Обновите способ оплаты в Google Play, затем нажмите «Проверить план ещё раз».",
    fixPaymentLabel: "Исправить оплату в Google Play",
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
    switchToYearlyLabel: (price) => `Cambiar a anual: ${price}`,
    switchNote:
      "El cambio es inmediato. Antes de que confirmes, Google Play muestra cómo cuenta para el año el tiempo pagado sin usar y la fecha del primer cargo anual.",
    switchCompleted:
      "Google Play tiene tu cambio de plan. El plan anual aparecerá aquí cuando Ovumcy Cloud lo confirme.",
    notSwitchable:
      "Esta cuenta de Google no tiene una suscripción mensual a Ovumcy Cloud que se pueda cambiar. Usa «Gestionar suscripción» para ver tus planes en Google Play.",
    manageSubscriptionLabel: "Gestionar suscripción",
    manageUnavailable:
      "No se pudo abrir Google Play. Abre la app Play Store y luego Pagos y suscripciones.",
    paymentProblemGrace: (days) =>
      `Google Play no ha podido cobrar tu pago. Premium sigue activo ${days} ${days === 1 ? "día" : "días"} más: actualiza tu método de pago en Google Play para mantenerlo.`,
    paymentProblem:
      "Google Play no ha podido cobrar tu pago. Actualiza tu método de pago en Google Play para mantener Premium.",
    paymentOnHold:
      "Google Play no ha podido cobrar tu pago, así que Premium está en pausa. Actualiza tu método de pago en Google Play y luego toca «Comprobar el plan de nuevo».",
    fixPaymentLabel: "Corregir el pago en Google Play",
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
    switchToYearlyLabel: (price) => `Zu jährlich wechseln: ${price}`,
    switchNote:
      "Der Wechsel gilt sofort. Bevor Sie bestätigen, zeigt Google Play, wie ungenutzte bezahlte Zeit auf das Jahr angerechnet wird, und das Datum der ersten Jahresabbuchung.",
    switchCompleted:
      "Google Play hat Ihren Tarifwechsel erhalten. Der Jahrestarif erscheint hier, sobald Ovumcy Cloud ihn bestätigt.",
    notSwitchable:
      "Dieses Google-Konto hat kein monatliches Ovumcy-Cloud-Abo, das gewechselt werden kann. Unter „Abo verwalten“ sehen Sie Ihre Tarife in Google Play.",
    manageSubscriptionLabel: "Abo verwalten",
    manageUnavailable:
      "Google Play konnte nicht geöffnet werden. Öffnen Sie die Play Store-App und dann „Zahlungen und Abos“.",
    paymentProblemGrace: (days) =>
      `Google Play konnte Ihre Zahlung nicht abbuchen. Premium bleibt noch ${days} ${days === 1 ? "Tag" : "Tage"} aktiv: Aktualisieren Sie Ihre Zahlungsmethode in Google Play, um es zu behalten.`,
    paymentProblem:
      "Google Play konnte Ihre Zahlung nicht abbuchen. Aktualisieren Sie Ihre Zahlungsmethode in Google Play, um Premium zu behalten.",
    paymentOnHold:
      "Google Play konnte Ihre Zahlung nicht abbuchen, deshalb ist Premium pausiert. Aktualisieren Sie Ihre Zahlungsmethode in Google Play und tippen Sie dann auf „Tarif erneut prüfen“.",
    fixPaymentLabel: "Zahlung in Google Play korrigieren",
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
    switchToYearlyLabel: (price) => `Passer à l'annuel : ${price}`,
    switchNote:
      "Le changement est immédiat. Avant que vous confirmiez, Google Play indique comment le temps payé non utilisé compte pour l'année et la date du premier prélèvement annuel.",
    switchCompleted:
      "Google Play a bien reçu votre changement de formule. La formule annuelle s'affiche ici dès qu'Ovumcy Cloud le confirme.",
    notSwitchable:
      "Ce compte Google n'a pas d'abonnement mensuel Ovumcy Cloud à changer. Touchez « Gérer l'abonnement » pour voir vos formules dans Google Play.",
    manageSubscriptionLabel: "Gérer l'abonnement",
    manageUnavailable:
      "Impossible d'ouvrir Google Play. Ouvrez l'app Play Store, puis Paiements et abonnements.",
    paymentProblemGrace: (days) =>
      `Google Play n'a pas pu prélever votre paiement. Premium reste actif encore ${days} ${days === 1 ? "jour" : "jours"} : mettez à jour votre mode de paiement dans Google Play pour le garder.`,
    paymentProblem:
      "Google Play n'a pas pu prélever votre paiement. Mettez à jour votre mode de paiement dans Google Play pour garder Premium.",
    paymentOnHold:
      "Google Play n'a pas pu prélever votre paiement, Premium est donc suspendu. Mettez à jour votre mode de paiement dans Google Play, puis touchez « Revérifier le plan ».",
    fixPaymentLabel: "Corriger le paiement dans Google Play",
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
    switchToYearlyLabel: (price) => `Passa all'annuale: ${price}`,
    switchNote:
      "Il passaggio è immediato. Prima della conferma, Google Play mostra come il tempo pagato non usato vale per l'anno e la data del primo addebito annuale.",
    switchCompleted:
      "Google Play ha ricevuto il cambio di piano. Il piano annuale compare qui quando Ovumcy Cloud lo conferma.",
    notSwitchable:
      "Questo account Google non ha un abbonamento mensile Ovumcy Cloud da cambiare. Tocca «Gestisci abbonamento» per vedere i piani in Google Play.",
    manageSubscriptionLabel: "Gestisci abbonamento",
    manageUnavailable:
      "Impossibile aprire Google Play. Apri l'app Play Store, poi Pagamenti e abbonamenti.",
    paymentProblemGrace: (days) =>
      `Google Play non è riuscito ad addebitare il pagamento. Premium resta attivo ancora ${days} ${days === 1 ? "giorno" : "giorni"}: aggiorna il metodo di pagamento in Google Play per mantenerlo.`,
    paymentProblem:
      "Google Play non è riuscito ad addebitare il pagamento. Aggiorna il metodo di pagamento in Google Play per mantenere Premium.",
    paymentOnHold:
      "Google Play non è riuscito ad addebitare il pagamento, quindi Premium è in pausa. Aggiorna il metodo di pagamento in Google Play, poi tocca «Verifica di nuovo il piano».",
    fixPaymentLabel: "Correggi il pagamento in Google Play",
  },
  da: {
    title: "Vælg en plan",
    monthlyLabel: (price) => `Månedlig: ${price}`,
    yearlyLabel: (price) => `Årlig: ${price}`,
    freeTrialNote:
      "Starter med en gratis prøveperiode. Google Play viser prøveperiodens længde og datoen for den første betaling, før du bekræfter.",
    purchaseCompleted:
      "Google Play har modtaget dit køb. Premium bliver slået til, når Ovumcy Cloud har bekræftet det.",
    purchaseUnavailable:
      "Google Play er ikke tilgængelig lige nu. Der er ikke trukket nogen penge.",
    alreadyOwned:
      "Denne Google-konto har allerede et Ovumcy Cloud-abonnement. Tryk på “Tjek abonnement igen” for at knytte det til.",
    accountUnconfirmed:
      "Ovumcy Cloud kunne ikke bekræfte din konto lige nu. Der er ikke trukket nogen penge. Prøv igen om lidt.",
    boundToOtherAccount:
      "Dette abonnement er købt under en anden Ovumcy Cloud-konto. Log ind på den konto for at bruge det.",
    switchToYearlyLabel: (price) => `Skift til årlig: ${price}`,
    switchNote:
      "Skiftet sker med det samme. Før du bekræfter, viser Google Play, hvordan ubrugt betalt tid regnes med i året, og datoen for den første årlige betaling.",
    switchCompleted:
      "Google Play har modtaget dit planskifte. Den årlige plan vises her, når Ovumcy Cloud har bekræftet det.",
    notSwitchable:
      "Denne Google-konto har intet månedligt Ovumcy Cloud-abonnement, der kan skiftes. Brug “Administrér abonnement” for at se dine planer i Google Play.",
    manageSubscriptionLabel: "Administrér abonnement",
    manageUnavailable:
      "Google Play kunne ikke åbnes. Åbn appen Play Butik, og gå til Betalinger og abonnementer.",
    paymentProblemGrace: (days) =>
      `Google Play kunne ikke trække din betaling. Premium er stadig slået til i ${days} ${days === 1 ? "dag" : "dage"} mere: Opdatér din betalingsmetode i Google Play for at beholde det.`,
    paymentProblem:
      "Google Play kunne ikke trække din betaling. Opdatér din betalingsmetode i Google Play for at beholde premium.",
    paymentOnHold:
      "Google Play kunne ikke trække din betaling, så premium er sat på pause. Opdatér din betalingsmetode i Google Play, og tryk derefter på “Tjek abonnement igen”.",
    fixPaymentLabel: "Ret betalingen i Google Play",
  },
  ms: {
    title: "Pilih pelan",
    monthlyLabel: (price) => `Bulanan: ${price}`,
    yearlyLabel: (price) => `Tahunan: ${price}`,
    freeTrialNote:
      "Bermula dengan percubaan percuma. Google Play menunjukkan tempoh percubaan dan tarikh caj pertama sebelum anda mengesahkan.",
    purchaseCompleted:
      "Google Play telah menerima pembelian anda. Premium dihidupkan setelah Ovumcy Cloud mengesahkannya.",
    purchaseUnavailable:
      "Google Play tidak tersedia sekarang. Tiada caj dikenakan.",
    alreadyOwned:
      "Akaun Google ini sudah mempunyai langganan Ovumcy Cloud. Ketik \"Semak pelan semula\" untuk memautkannya.",
    accountUnconfirmed:
      "Ovumcy Cloud tidak dapat mengesahkan akaun anda sekarang. Tiada caj dikenakan. Cuba lagi sebentar nanti.",
    boundToOtherAccount:
      "Langganan ini dibeli di bawah akaun Ovumcy Cloud yang lain. Log masuk ke akaun itu untuk menggunakannya.",
    switchToYearlyLabel: (price) => `Tukar ke tahunan: ${price}`,
    switchNote:
      "Pertukaran berlaku serta-merta. Sebelum anda mengesahkan, Google Play menunjukkan bagaimana tempoh berbayar yang belum digunakan dikira dalam setahun dan tarikh caj tahunan pertama.",
    switchCompleted:
      "Google Play telah menerima pertukaran pelan anda. Pelan tahunan dipaparkan di sini setelah Ovumcy Cloud mengesahkannya.",
    notSwitchable:
      "Akaun Google ini tidak mempunyai langganan Ovumcy Cloud bulanan untuk ditukar. Gunakan \"Urus langganan\" untuk melihat pelan anda dalam Google Play.",
    manageSubscriptionLabel: "Urus langganan",
    manageUnavailable:
      "Google Play tidak dapat dibuka. Buka aplikasi Play Store, kemudian Pembayaran & langganan.",
    paymentProblemGrace: (days) =>
      `Google Play tidak dapat mengambil bayaran anda. Premium kekal hidup selama ${days} hari lagi: kemas kini kaedah pembayaran anda dalam Google Play untuk mengekalkannya.`,
    paymentProblem:
      "Google Play tidak dapat mengambil bayaran anda. Kemas kini kaedah pembayaran anda dalam Google Play untuk mengekalkan premium.",
    paymentOnHold:
      'Google Play tidak dapat mengambil bayaran anda, jadi premium dijeda. Kemas kini kaedah pembayaran anda dalam Google Play, kemudian ketik "Semak pelan semula".',
    fixPaymentLabel: "Betulkan pembayaran dalam Google Play",
  },
};

export function getCloudPlanCopy(language: InterfaceLanguage): CloudPlanCopy {
  return STRINGS[language] ?? STRINGS.en;
}
