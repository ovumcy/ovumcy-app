import { createPostpartumRecord, type PostpartumRecord } from "../models/postpartum";
import {
  createPregnancyRecord,
  type PregnancyEndReason,
  type PregnancyRecord,
} from "../models/pregnancy";

export function endedPregnancy(reason: PregnancyEndReason, endedAt: string): PregnancyRecord {
  return {
    ...createPregnancyRecord({ edd: endedAt, eddBasis: "lmp", startedAt: endedAt }),
    status: "ended",
    endedAt,
    endReason: reason,
  };
}

export function endedPostpartum(startedAt: string): PostpartumRecord {
  return {
    ...createPostpartumRecord({ startedAt }),
    status: "ended",
    endedAt: startedAt,
    endReason: "manual",
  };
}
