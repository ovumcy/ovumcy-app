// In-memory hand-off of a coarse navigation intent (which step or view a
// screen opens on). The intent itself is health context — "the user gave
// birth", "the user has screening history" — so it never rides a route param:
// a query string sits in navigation state and in the web URL. The opener
// stashes it here and pushes a neutral href; the route reads it on mount and
// clears it.
//
// Every push to these routes goes through the openers below, and each opener
// overwrites the slot, so an intent stashed for one navigation can never apply
// to a later plain one.

type RouterLike = { push: (href: "/pregnancy-end" | "/postpartum-screening") => void };

export type PregnancyEndIntent = "birth" | null;
export type PostpartumScreeningIntent = "questionnaire" | "history";

let pregnancyEndIntent: PregnancyEndIntent = null;
let postpartumScreeningIntent: PostpartumScreeningIntent = "questionnaire";

export function openPregnancyEnd(
  router: RouterLike,
  intent: PregnancyEndIntent = null,
): void {
  pregnancyEndIntent = intent;
  router.push("/pregnancy-end");
}

export function openPostpartumScreening(
  router: RouterLike,
  intent: PostpartumScreeningIntent = "questionnaire",
): void {
  postpartumScreeningIntent = intent;
  router.push("/postpartum-screening");
}

export function readPregnancyEndIntent(): PregnancyEndIntent {
  return pregnancyEndIntent;
}

export function clearPregnancyEndIntent(): void {
  pregnancyEndIntent = null;
}

export function readPostpartumScreeningIntent(): PostpartumScreeningIntent {
  return postpartumScreeningIntent;
}

export function clearPostpartumScreeningIntent(): void {
  postpartumScreeningIntent = "questionnaire";
}
