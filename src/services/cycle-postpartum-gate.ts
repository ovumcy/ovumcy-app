import type { DayLogRecord } from "../models/day-log";
import type { PostpartumRecord } from "../models/postpartum";
import type { PregnancyRecord } from "../models/pregnancy";
import type { ProfileRecord } from "../models/profile";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { collectCycleStartDates } from "./cycle-history-service";

// The latest recorded birth: a pregnancy record ended with reason "birth", or
// any postpartum record's startedAt, whatever its status. Free safety logic:
// it never consults module ownership, and ending, declining or deleting
// postpartum tracking leaves a recorded birth in place. Loss/other endings are
// not births and do not count.
export function resolveLatestBirthDate(
  pregnancies: readonly Pick<PregnancyRecord, "status" | "endedAt" | "endReason">[],
  postpartumRecords: readonly Pick<PostpartumRecord, "startedAt">[],
): string | null {
  const births = [
    ...pregnancies.flatMap((record) =>
      record.status === "ended" && record.endReason === "birth" && record.endedAt
        ? [record.endedAt]
        : [],
    ),
    ...postpartumRecords.map((record) => record.startedAt),
  ];
  return births.reduce<string | null>(
    (latest, date) => (latest === null || date > latest ? date : latest),
    null,
  );
}

export async function readLatestBirthDate(
  storage: Pick<LocalAppStorage, "listPregnancyRecords" | "listPostpartumRecords">,
  known: {
    pregnancies?: readonly PregnancyRecord[] | null | undefined;
    postpartumRecords?: readonly PostpartumRecord[] | null | undefined;
  } | null,
): Promise<string | null> {
  const [pregnancies, postpartumRecords] = await Promise.all([
    known?.pregnancies ?? storage.listPregnancyRecords(),
    known?.postpartumRecords ?? storage.listPostpartumRecords(),
  ]);
  return resolveLatestBirthDate(pregnancies, postpartumRecords);
}

// "Awaiting first cycle after birth": a recorded birth (resolveLatestBirthDate)
// and no cycle start strictly after it. The projection may then still be
// anchored before the pregnancy, and an LMP-dated pregnancy never set a day-log
// pause, so every prediction surface ORs this into its suppression exactly as
// it ORs the pause. Cycle starts come only from collectCycleStartDates; no
// surface re-derives them.
export function isAwaitingFirstCycleAfterBirth(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  today: string,
  birthDate: string | null | undefined,
): boolean {
  if (birthDate === null || birthDate === undefined) {
    return false;
  }
  return !collectCycleStartDates(profile, [...records], today).some(
    (startDate) => startDate > birthDate,
  );
}
