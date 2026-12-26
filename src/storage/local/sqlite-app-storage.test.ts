import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  createSQLiteAppStorage,
  type LocalAppDatabase,
} from "./sqlite-app-storage";
import type { LocalDataKeyStore } from "../../security/local-data-key-store";
import { createEmptyDayLogRecord } from "../../models/day-log";
import { createDefaultProfileRecord } from "../../models/profile";
import type {
  ContractionSession,
  KickCountSession,
  PregnancyRecord,
} from "../../models/pregnancy";
import type { PostpartumRecord } from "../../models/postpartum";
import type { ScreeningResponse } from "../../models/screening";
import {
  buildLocalDataAad,
  encryptLocalDataRecord,
} from "../../security/local-data-crypto";
import { createDefaultBootstrapState } from "./storage-contract";
import { createDefaultSyncPreferencesRecord } from "../../sync/sync-contract";

// Plaintext profile columns as the schema still carries them; reads never
// consult them.
const PLAINTEXT_PROFILE_COLUMNS = {
  last_period_start: "2026-03-15",
  cycle_length: 30,
  period_length: 6,
  auto_period_fill: 1,
  irregular_cycle: 0,
  unpredictable_cycle: 0,
  age_group: "under_40",
  usage_goal: "health",
  track_bbt: 0,
  temperature_unit: "c",
  track_cervical_mucus: 0,
  hide_sex_chip: 0,
  language_override: null,
  theme_override: null,
};

type FakeDatabaseState = {
  bootstrapRow: {
    has_completed_onboarding: number;
    profile_version: number;
    incomplete_onboarding_step?: number | null;
    encrypted_payload?: string | null;
  } | null;
  profileRow: {
    last_period_start: string | null;
    cycle_length: number;
    period_length: number;
    auto_period_fill: number;
    irregular_cycle: number;
    unpredictable_cycle: number;
    age_group: string;
    usage_goal: string;
    track_bbt: number;
    temperature_unit: string;
    track_cervical_mucus: number;
    hide_sex_chip: number;
    language_override: string | null;
    theme_override: string | null;
    encrypted_payload?: string | null;
  } | null;
  dayLogRows: {
    day: string;
    is_period: number;
    cycle_start: number;
    is_uncertain: number;
    flow: string;
    mood: number;
    sex_activity: string;
    bbt: number;
    cervical_mucus: string;
    lh_test?: string;
    pregnancy_test?: string;
    cycle_factor_keys: string;
    symptom_ids: string;
    notes: string;
    encrypted_payload?: string | null;
  }[];
  symptomRows: {
    id: string;
    slug: string;
    label: string;
    icon: string;
    color: string;
    is_default: number;
    is_archived: number;
    sort_order: number;
    encrypted_payload?: string | null;
  }[];
  onboardingRow: {
    last_period_start: string | null;
    cycle_length: number;
    period_length: number;
    auto_period_fill: number;
    irregular_cycle: number;
    age_group: string;
    usage_goal: string;
  } | null;
  syncPreferencesColumns: string[];
  syncPreferencesRow: {
    mode: string;
    endpoint_input: string;
    normalized_endpoint: string;
    device_label: string;
    setup_status: string;
    prepared_at: string | null;
    last_remote_generation?: number | null;
    last_synced_at?: string | null;
    encrypted_payload?: string | null;
  } | null;
  // hasManagedBillingCacheTable models a pre-v13 database until the schema
  // reconcile runs CREATE TABLE for managed_billing_cache.
  hasManagedBillingCacheTable: boolean;
  managedBillingCacheRow: {
    encrypted_payload: string | null;
  } | null;
  // hasPregnancyTables models a pre-v14 database until the schema reconcile
  // runs CREATE TABLE for the three pregnancy-mode tables.
  hasPregnancyTables: boolean;
  pregnancyRecordsRows: {
    id: string;
    status: string;
    encrypted_payload: string | null;
  }[];
  kickSessionsRows: {
    id: string;
    day: string;
    encrypted_payload: string | null;
  }[];
  contractionSessionsRows: {
    id: string;
    day: string;
    encrypted_payload: string | null;
  }[];
  // hasPostpartumTable models a pre-v15 database until the schema reconcile
  // runs CREATE TABLE for postpartum_records.
  hasPostpartumTable: boolean;
  postpartumRecordsRows: {
    id: string;
    status: string;
    encrypted_payload: string | null;
  }[];
  // hasScreeningTable models a pre-v16 database until the schema reconcile runs
  // CREATE TABLE for screening_responses.
  hasScreeningTable: boolean;
  screeningResponsesRows: {
    id: string;
    day: string;
    encrypted_payload: string | null;
  }[];
  unreadableEntriesNoticeRow: { encrypted_payload: string | null } | null;
  userVersion: number;
};

function createInspectableFakeDatabase(state?: Partial<FakeDatabaseState>) {
  const databaseState: FakeDatabaseState = {
    bootstrapRow: null,
    profileRow: null,
    dayLogRows: [],
    symptomRows: [],
    onboardingRow: null,
    syncPreferencesColumns: [
      "id",
      "mode",
      "endpoint_input",
      "normalized_endpoint",
      "device_label",
      "setup_status",
      "prepared_at",
      "last_remote_generation",
      "last_synced_at",
      "encrypted_payload",
    ],
    syncPreferencesRow: null,
    hasManagedBillingCacheTable: false,
    managedBillingCacheRow: null,
    hasPregnancyTables: true,
    pregnancyRecordsRows: [],
    kickSessionsRows: [],
    contractionSessionsRows: [],
    hasPostpartumTable: true,
    postpartumRecordsRows: [],
    hasScreeningTable: true,
    screeningResponsesRows: [],
    unreadableEntriesNoticeRow: null,
    userVersion: 0,
    ...state,
  };

  function tableRows(
    table: string,
  ): readonly ({ encrypted_payload?: string | null } | null)[] {
    switch (table) {
      case "bootstrap_state":
        return databaseState.bootstrapRow ? [databaseState.bootstrapRow] : [];
      case "profile_settings":
        return databaseState.profileRow ? [databaseState.profileRow] : [];
      case "sync_preferences":
        return databaseState.syncPreferencesRow ? [databaseState.syncPreferencesRow] : [];
      case "managed_billing_cache":
        return databaseState.managedBillingCacheRow
          ? [databaseState.managedBillingCacheRow]
          : [];
      case "unreadable_entries_notice":
        return databaseState.unreadableEntriesNoticeRow
          ? [databaseState.unreadableEntriesNoticeRow]
          : [];
      case "day_logs":
        return databaseState.dayLogRows;
      case "symptoms":
        return databaseState.symptomRows;
      case "pregnancy_records":
        return databaseState.pregnancyRecordsRows;
      case "kick_sessions":
        return databaseState.kickSessionsRows;
      case "contraction_sessions":
        return databaseState.contractionSessionsRows;
      case "postpartum_records":
        return databaseState.postpartumRecordsRows;
      case "screening_responses":
        return databaseState.screeningResponsesRows;
      default:
        throw new Error(`fake: unknown table ${table}`);
    }
  }

  // The key canary's row-keyed probe (`<key> AS row_key, encrypted_payload ...
  // ORDER BY rowid [DESC] LIMIT n [OFFSET m]`). Only day logs and symptoms are
  // modelled; the id-keyed pregnancy-mode tables read as empty here.
  function canaryRows(
    source: string,
  ): { encrypted_payload: string; row_key: string }[] | null {
    if (
      !source.includes("encrypted_payload IS NOT NULL") ||
      !source.includes("AS row_key")
    ) {
      return null;
    }
    const keyed = source.includes("FROM day_logs")
      ? databaseState.dayLogRows.map((row) => ({
          encrypted_payload: row.encrypted_payload,
          row_key: row.day,
        }))
      : source.includes("FROM symptoms")
        ? databaseState.symptomRows.map((row) => ({
            encrypted_payload: row.encrypted_payload,
            row_key: row.id,
          }))
        : [];
    const rows = keyed.filter(
      (row): row is { encrypted_payload: string; row_key: string } =>
        Boolean(row.encrypted_payload),
    );
    if (source.includes("ORDER BY rowid DESC")) {
      rows.reverse();
    }
    const limit = Number(/LIMIT (\d+)/.exec(source)?.[1] ?? rows.length);
    const offset = Number(/OFFSET (\d+)/.exec(source)?.[1] ?? 0);
    return rows.slice(offset, offset + limit);
  }

  function requireManagedBillingCacheTable() {
    if (!databaseState.hasManagedBillingCacheTable) {
      throw new Error("no such table: managed_billing_cache");
    }
  }

  function requirePregnancyTables() {
    if (!databaseState.hasPregnancyTables) {
      throw new Error("no such table: pregnancy_records");
    }
  }

  function requirePostpartumTable() {
    if (!databaseState.hasPostpartumTable) {
      throw new Error("no such table: postpartum_records");
    }
  }

  function requireScreeningTable() {
    if (!databaseState.hasScreeningTable) {
      throw new Error("no such table: screening_responses");
    }
  }

  function applySchemaStatement(source: string) {
    if (source.startsWith("PRAGMA user_version =")) {
      databaseState.userVersion = Number(source.replace(/\D/g, ""));
    }

    if (source.includes("CREATE TABLE IF NOT EXISTS managed_billing_cache")) {
      databaseState.hasManagedBillingCacheTable = true;
    }

    if (source.includes("CREATE TABLE IF NOT EXISTS pregnancy_records")) {
      databaseState.hasPregnancyTables = true;
    }

    if (source.includes("CREATE TABLE IF NOT EXISTS postpartum_records")) {
      databaseState.hasPostpartumTable = true;
    }

    if (source.includes("CREATE TABLE IF NOT EXISTS screening_responses")) {
      databaseState.hasScreeningTable = true;
    }

    if (source.includes("ALTER TABLE profile_settings ADD COLUMN language_override")) {
      if (databaseState.profileRow) {
        databaseState.profileRow.language_override ??= null;
      }
    }

    if (source.includes("ALTER TABLE profile_settings ADD COLUMN theme_override")) {
      if (databaseState.profileRow) {
        databaseState.profileRow.theme_override ??= null;
      }
    }

    if (source.includes("ALTER TABLE profile_settings ADD COLUMN encrypted_payload")) {
      if (databaseState.profileRow) {
        databaseState.profileRow.encrypted_payload ??= null;
      }
    }

    if (source.includes("ALTER TABLE day_logs ADD COLUMN encrypted_payload")) {
      databaseState.dayLogRows = databaseState.dayLogRows.map((row) => ({
        ...row,
        encrypted_payload: row.encrypted_payload ?? null,
      }));
    }

    if (source.includes("ALTER TABLE day_logs ADD COLUMN lh_test")) {
      databaseState.dayLogRows = databaseState.dayLogRows.map((row) => ({
        ...row,
        lh_test: row.lh_test ?? "none",
      }));
    }

    if (source.includes("ALTER TABLE symptoms ADD COLUMN encrypted_payload")) {
      databaseState.symptomRows = databaseState.symptomRows.map((row) => ({
        ...row,
        encrypted_payload: row.encrypted_payload ?? null,
      }));
    }

    if (source.includes("DROP TABLE IF EXISTS onboarding_profile")) {
      databaseState.onboardingRow = null;
    }

    if (
      source.includes("INSERT OR IGNORE INTO profile_settings") &&
      source.includes("FROM onboarding_profile") &&
      databaseState.onboardingRow &&
      !databaseState.profileRow
    ) {
      databaseState.profileRow = {
        last_period_start: databaseState.onboardingRow.last_period_start,
        cycle_length: databaseState.onboardingRow.cycle_length,
        period_length: databaseState.onboardingRow.period_length,
        auto_period_fill: databaseState.onboardingRow.auto_period_fill,
        irregular_cycle: databaseState.onboardingRow.irregular_cycle,
        unpredictable_cycle: 0,
        age_group: databaseState.onboardingRow.age_group,
        usage_goal: databaseState.onboardingRow.usage_goal,
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: null,
      };
    }

    if (
      source.includes(
        "ALTER TABLE bootstrap_state ADD COLUMN incomplete_onboarding_step",
      ) &&
      databaseState.bootstrapRow
    ) {
      databaseState.bootstrapRow.incomplete_onboarding_step ??= 1;
    }

    if (
      source.includes("ALTER TABLE bootstrap_state ADD COLUMN encrypted_payload") &&
      databaseState.bootstrapRow
    ) {
      databaseState.bootstrapRow.encrypted_payload ??= null;
    }

    if (
      source.includes(
        "ALTER TABLE sync_preferences ADD COLUMN last_remote_generation",
      ) &&
      !databaseState.syncPreferencesColumns.includes("last_remote_generation")
    ) {
      databaseState.syncPreferencesColumns.push("last_remote_generation");
      if (databaseState.syncPreferencesRow) {
        databaseState.syncPreferencesRow.last_remote_generation ??= null;
      }
    }

    if (
      source.includes("ALTER TABLE sync_preferences ADD COLUMN last_synced_at") &&
      !databaseState.syncPreferencesColumns.includes("last_synced_at")
    ) {
      databaseState.syncPreferencesColumns.push("last_synced_at");
      if (databaseState.syncPreferencesRow) {
        databaseState.syncPreferencesRow.last_synced_at ??= null;
      }
    }

    if (
      source.includes("ALTER TABLE sync_preferences ADD COLUMN encrypted_payload") &&
      !databaseState.syncPreferencesColumns.includes("encrypted_payload")
    ) {
      databaseState.syncPreferencesColumns.push("encrypted_payload");
      if (databaseState.syncPreferencesRow) {
        databaseState.syncPreferencesRow.encrypted_payload ??= null;
      }
    }
  }

  const database: LocalAppDatabase = {
    async execAsync(source: string) {
      applySchemaStatement(source);
    },

    async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
      const canary = canaryRows(source);
      if (canary) {
        return (canary[0] as T | undefined) ?? null;
      }
      if (source === "PRAGMA user_version;") {
        return { user_version: databaseState.userVersion } as T;
      }

      const emptyPayloadCount =
        /COUNT\(\*\) AS count FROM (\w+) WHERE encrypted_payload IS NULL/.exec(source)?.[1];
      if (emptyPayloadCount) {
        return {
          count: tableRows(emptyPayloadCount).filter((row) => !row?.encrypted_payload)
            .length,
        } as T;
      }

      if (source.includes("FROM unreadable_entries_notice")) {
        return (databaseState.unreadableEntriesNoticeRow as T | null) ?? null;
      }

      if (source.includes("COUNT(*) AS count FROM bootstrap_state")) {
        return { count: databaseState.bootstrapRow ? 1 : 0 } as T;
      }

      if (source.includes("COUNT(*) AS count FROM profile_settings")) {
        return { count: databaseState.profileRow ? 1 : 0 } as T;
      }

      if (source.includes("COUNT(*) AS count FROM day_logs")) {
        return { count: databaseState.dayLogRows.length } as T;
      }
      if (source.includes("COUNT(*) AS count FROM sync_preferences")) {
        return { count: databaseState.syncPreferencesRow ? 1 : 0 } as T;
      }
      if (source.includes("COUNT(*) AS count FROM symptoms")) {
        return { count: databaseState.symptomRows.length } as T;
      }
      if (source.includes("COUNT(*) AS count FROM managed_billing_cache")) {
        requireManagedBillingCacheTable();
        return { count: databaseState.managedBillingCacheRow ? 1 : 0 } as T;
      }

      if (source.includes("COUNT(*) AS total_entries")) {
        const from = params.length > 0 ? (params[0] as string | null) : null;
        const to = params.length > 2 ? (params[2] as string | null) : null;
        const filtered = databaseState.dayLogRows.filter((row) => {
          if (from && row.day < from) {
            return false;
          }
          if (to && row.day > to) {
            return false;
          }
          return true;
        });

        const firstRow = filtered[0] ?? null;
        const lastRow = filtered[filtered.length - 1] ?? null;

        return {
          total_entries: filtered.length,
          date_from: firstRow ? firstRow.day : null,
          date_to: lastRow ? lastRow.day : null,
        } as T;
      }

      if (
        source.includes("SELECT encrypted_payload FROM bootstrap_state") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        if (databaseState.bootstrapRow?.encrypted_payload) {
          return {
            encrypted_payload: databaseState.bootstrapRow.encrypted_payload,
          } as T;
        }
        return null;
      }

      if (
        source.includes("SELECT encrypted_payload FROM profile_settings") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        if (databaseState.profileRow?.encrypted_payload) {
          return {
            encrypted_payload: databaseState.profileRow.encrypted_payload,
          } as T;
        }
        return null;
      }

      if (
        source.includes("SELECT encrypted_payload FROM day_logs") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        const row = databaseState.dayLogRows.find(
          (entry) => entry.encrypted_payload,
        );
        return row
          ? ({ encrypted_payload: row.encrypted_payload ?? null } as T)
          : null;
      }

      if (
        source.includes("SELECT encrypted_payload FROM sync_preferences") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        if (databaseState.syncPreferencesRow?.encrypted_payload) {
          return {
            encrypted_payload: databaseState.syncPreferencesRow.encrypted_payload,
          } as T;
        }
        return null;
      }

      if (
        source.includes("SELECT encrypted_payload FROM symptoms") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        const row = databaseState.symptomRows.find(
          (entry) => entry.encrypted_payload,
        );
        return row
          ? ({ encrypted_payload: row.encrypted_payload ?? null } as T)
          : null;
      }

      if (
        source.includes("SELECT encrypted_payload FROM managed_billing_cache") &&
        source.includes("encrypted_payload IS NOT NULL")
      ) {
        requireManagedBillingCacheTable();
        if (databaseState.managedBillingCacheRow?.encrypted_payload) {
          return {
            encrypted_payload:
              databaseState.managedBillingCacheRow.encrypted_payload,
          } as T;
        }
        return null;
      }

      if (source.includes("FROM managed_billing_cache")) {
        requireManagedBillingCacheTable();
        return (databaseState.managedBillingCacheRow as T) ?? null;
      }

      if (source.includes("FROM bootstrap_state")) {
        return (databaseState.bootstrapRow as T) ?? null;
      }

      if (source.includes("FROM profile_settings")) {
        return (databaseState.profileRow as T) ?? null;
      }

      if (source.includes("FROM day_logs") && source.includes("WHERE day =")) {
        const day = String(params[0]);
        const row = databaseState.dayLogRows.find((entry) => entry.day === day);
        return (row as T) ?? null;
      }

      if (source.includes("FROM onboarding_profile")) {
        return (databaseState.onboardingRow as T) ?? null;
      }

      if (source.includes("FROM sync_preferences")) {
        return (databaseState.syncPreferencesRow as T) ?? null;
      }

      return null;
    },

    async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
      const canary = canaryRows(source);
      if (canary) {
        return canary as T[];
      }
      if (source === "PRAGMA table_info(bootstrap_state);") {
        return [
          { cid: 0, name: "id" },
          { cid: 1, name: "has_completed_onboarding" },
          { cid: 2, name: "profile_version" },
          ...(databaseState.bootstrapRow?.incomplete_onboarding_step !== undefined
            ? [{ cid: 3, name: "incomplete_onboarding_step" }]
            : []),
          { cid: 4, name: "encrypted_payload" },
        ] as T[];
      }
      if (source === "PRAGMA table_info(sync_preferences);") {
        return databaseState.syncPreferencesColumns.map((name, index) => ({
          cid: index,
          name,
        })) as T[];
      }
      if (source.includes("FROM day_logs")) {
        return [...databaseState.dayLogRows] as T[];
      }
      if (source.includes("FROM symptoms")) {
        return [...databaseState.symptomRows]
          .sort((left, right) => {
            return left.id.localeCompare(right.id, "en", { sensitivity: "base" });
          }) as T[];
      }

      if (source.includes("FROM pregnancy_records")) {
        requirePregnancyTables();
        let rows = [...databaseState.pregnancyRecordsRows];
        if (source.includes("status = 'active'")) {
          rows = rows.filter((row) => row.status === "active");
        }
        if (source.includes("id != ?")) {
          const selfID = String(params[0]);
          rows = rows.filter((row) => row.id !== selfID);
        }
        return rows as T[];
      }

      if (source.includes("FROM kick_sessions")) {
        requirePregnancyTables();
        return [...databaseState.kickSessionsRows] as T[];
      }

      if (source.includes("FROM contraction_sessions")) {
        requirePregnancyTables();
        return [...databaseState.contractionSessionsRows] as T[];
      }

      if (source.includes("FROM postpartum_records")) {
        requirePostpartumTable();
        let rows = [...databaseState.postpartumRecordsRows];
        if (source.includes("status = 'active'")) {
          rows = rows.filter((row) => row.status === "active");
        }
        if (source.includes("id != ?")) {
          const selfID = String(params[0]);
          rows = rows.filter((row) => row.id !== selfID);
        }
        return rows as T[];
      }

      if (source.includes("FROM screening_responses")) {
        requireScreeningTable();
        return [...databaseState.screeningResponsesRows] as T[];
      }

      return [];
    },

    async runAsync(source: string, ...params: unknown[]) {
      if (params.length === 0) {
        applySchemaStatement(source);
      }

      const unauthenticatedDelete =
        /DELETE FROM (\w+) WHERE encrypted_payload IS NULL/.exec(source)?.[1];
      if (unauthenticatedDelete) {
        const hasPayload = (row: { encrypted_payload?: string | null } | null) =>
          Boolean(row?.encrypted_payload);
        if (unauthenticatedDelete === "day_logs") {
          databaseState.dayLogRows = databaseState.dayLogRows.filter(hasPayload);
        } else if (unauthenticatedDelete === "symptoms") {
          databaseState.symptomRows = databaseState.symptomRows.filter(hasPayload);
        } else if (
          unauthenticatedDelete === "bootstrap_state" &&
          !hasPayload(databaseState.bootstrapRow)
        ) {
          databaseState.bootstrapRow = null;
        } else if (
          unauthenticatedDelete === "profile_settings" &&
          !hasPayload(databaseState.profileRow)
        ) {
          databaseState.profileRow = null;
        } else if (
          unauthenticatedDelete === "sync_preferences" &&
          !hasPayload(databaseState.syncPreferencesRow)
        ) {
          databaseState.syncPreferencesRow = null;
        } else if (
          unauthenticatedDelete === "managed_billing_cache" &&
          !hasPayload(databaseState.managedBillingCacheRow)
        ) {
          databaseState.managedBillingCacheRow = null;
        } else if (
          unauthenticatedDelete === "unreadable_entries_notice" &&
          !hasPayload(databaseState.unreadableEntriesNoticeRow)
        ) {
          databaseState.unreadableEntriesNoticeRow = null;
        } else if (unauthenticatedDelete === "pregnancy_records") {
          databaseState.pregnancyRecordsRows =
            databaseState.pregnancyRecordsRows.filter(hasPayload);
        } else if (unauthenticatedDelete === "kick_sessions") {
          databaseState.kickSessionsRows = databaseState.kickSessionsRows.filter(hasPayload);
        } else if (unauthenticatedDelete === "contraction_sessions") {
          databaseState.contractionSessionsRows =
            databaseState.contractionSessionsRows.filter(hasPayload);
        } else if (unauthenticatedDelete === "postpartum_records") {
          databaseState.postpartumRecordsRows =
            databaseState.postpartumRecordsRows.filter(hasPayload);
        } else if (unauthenticatedDelete === "screening_responses") {
          databaseState.screeningResponsesRows =
            databaseState.screeningResponsesRows.filter(hasPayload);
        }
        return { changes: 1 };
      }

      if (source.includes("INSERT INTO unreadable_entries_notice")) {
        databaseState.unreadableEntriesNoticeRow = {
          encrypted_payload: (params[0] as string | null) ?? null,
        };
        return { changes: 1 };
      }
      if (source.includes("DELETE FROM unreadable_entries_notice")) {
        databaseState.unreadableEntriesNoticeRow = null;
        return { changes: 1 };
      }

      if (source.includes("INSERT INTO bootstrap_state")) {
        databaseState.bootstrapRow = {
          has_completed_onboarding: Number(params[0]),
          profile_version: Number(params[1]),
          incomplete_onboarding_step:
            typeof params[2] === "number" ? Number(params[2]) : null,
          encrypted_payload: (params[3] as string | null) ?? null,
        };
      }

      if (source.includes("INSERT INTO profile_settings")) {
        databaseState.profileRow = {
          last_period_start: (params[0] as string | null) ?? null,
          cycle_length: Number(params[1]),
          period_length: Number(params[2]),
          auto_period_fill: Number(params[3]),
          irregular_cycle: Number(params[4]),
          unpredictable_cycle: Number(params[5]),
          age_group: String(params[6]),
          usage_goal: String(params[7]),
          track_bbt: Number(params[8]),
          temperature_unit: String(params[9]),
          track_cervical_mucus: Number(params[10]),
          hide_sex_chip: Number(params[11]),
          language_override: (params[12] as string | null) ?? null,
          theme_override: (params[13] as string | null) ?? null,
          encrypted_payload: (params[14] as string | null) ?? null,
        };
      }

      if (source.includes("UPDATE bootstrap_state")) {
        if (databaseState.bootstrapRow) {
          databaseState.bootstrapRow.profile_version = Number(params[0]);
        }
      }

      if (source.includes("INSERT INTO day_logs")) {
        const nextRow = {
          day: String(params[0]),
          is_period: Number(params[1]),
          cycle_start: Number(params[2]),
          is_uncertain: Number(params[3]),
          flow: String(params[4]),
          mood: Number(params[5]),
          sex_activity: String(params[6]),
          bbt: Number(params[7]),
          cervical_mucus: String(params[8]),
          lh_test: String(params[9]),
          pregnancy_test: String(params[10]),
          cycle_factor_keys: String(params[11]),
          symptom_ids: String(params[12]),
          notes: String(params[13]),
          encrypted_payload: (params[14] as string | null) ?? null,
        };
        databaseState.dayLogRows = databaseState.dayLogRows.filter(
          (row) => row.day !== nextRow.day,
        );
        databaseState.dayLogRows.push(nextRow);
      }

      if (source.includes("DELETE FROM day_logs")) {
        if (!source.includes("WHERE day =")) {
          databaseState.dayLogRows = [];
          return { changes: 1 };
        }
        const day = String(params[0]);
        databaseState.dayLogRows = databaseState.dayLogRows.filter((row) => row.day !== day);
      }
      if (source.includes("DELETE FROM bootstrap_state")) {
        databaseState.bootstrapRow = null;
      }
      if (source.includes("DELETE FROM profile_settings")) {
        databaseState.profileRow = null;
      }
      if (source.includes("DELETE FROM sync_preferences")) {
        databaseState.syncPreferencesRow = null;
      }
      if (source.includes("DELETE FROM symptoms")) {
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.symptomRows = databaseState.symptomRows.filter(
            (row) => row.id !== id,
          );
          return { changes: 1 };
        }
        databaseState.symptomRows = [];
      }
      if (source.includes("INSERT INTO sync_preferences")) {
        databaseState.syncPreferencesRow = {
          mode: String(params[0]),
          endpoint_input: String(params[1]),
          normalized_endpoint: String(params[2]),
          device_label: String(params[3]),
          setup_status: String(params[4]),
          prepared_at: (params[5] as string | null) ?? null,
          last_remote_generation: (params[6] as number | null) ?? null,
          last_synced_at: (params[7] as string | null) ?? null,
          encrypted_payload: (params[8] as string | null) ?? null,
        };
      }
      if (source.includes("INSERT INTO managed_billing_cache")) {
        requireManagedBillingCacheTable();
        databaseState.managedBillingCacheRow = {
          encrypted_payload: (params[0] as string | null) ?? null,
        };
      }
      if (source.includes("DELETE FROM managed_billing_cache")) {
        requireManagedBillingCacheTable();
        databaseState.managedBillingCacheRow = null;
      }
      if (source.includes("INSERT INTO symptoms")) {
        const nextRow = {
          id: String(params[0]),
          slug: String(params[1]),
          label: String(params[2]),
          icon: String(params[3]),
          color: String(params[4]),
          is_default: Number(params[5]),
          is_archived: Number(params[6]),
          sort_order: Number(params[7]),
          encrypted_payload: (params[8] as string | null) ?? null,
        };
        databaseState.symptomRows = databaseState.symptomRows.filter(
          (row) => row.id !== nextRow.id,
        );
        databaseState.symptomRows.push(nextRow);
      }

      if (source.includes("INSERT INTO pregnancy_records")) {
        requirePregnancyTables();
        const nextRow = {
          id: String(params[0]),
          status: String(params[1]),
          encrypted_payload: (params[2] as string | null) ?? null,
        };
        databaseState.pregnancyRecordsRows =
          databaseState.pregnancyRecordsRows.filter(
            (row) => row.id !== nextRow.id,
          );
        databaseState.pregnancyRecordsRows.push(nextRow);
      }
      if (source.includes("DELETE FROM pregnancy_records")) {
        requirePregnancyTables();
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.pregnancyRecordsRows =
            databaseState.pregnancyRecordsRows.filter((row) => row.id !== id);
          return { changes: 1 };
        }
        databaseState.pregnancyRecordsRows = [];
      }

      if (source.includes("INSERT INTO kick_sessions")) {
        requirePregnancyTables();
        const nextRow = {
          id: String(params[0]),
          day: String(params[1]),
          encrypted_payload: (params[2] as string | null) ?? null,
        };
        databaseState.kickSessionsRows = databaseState.kickSessionsRows.filter(
          (row) => row.id !== nextRow.id,
        );
        databaseState.kickSessionsRows.push(nextRow);
      }
      if (source.includes("DELETE FROM kick_sessions")) {
        requirePregnancyTables();
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.kickSessionsRows =
            databaseState.kickSessionsRows.filter((row) => row.id !== id);
          return { changes: 1 };
        }
        databaseState.kickSessionsRows = [];
      }

      if (source.includes("INSERT INTO contraction_sessions")) {
        requirePregnancyTables();
        const nextRow = {
          id: String(params[0]),
          day: String(params[1]),
          encrypted_payload: (params[2] as string | null) ?? null,
        };
        databaseState.contractionSessionsRows =
          databaseState.contractionSessionsRows.filter(
            (row) => row.id !== nextRow.id,
          );
        databaseState.contractionSessionsRows.push(nextRow);
      }
      if (source.includes("DELETE FROM contraction_sessions")) {
        requirePregnancyTables();
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.contractionSessionsRows =
            databaseState.contractionSessionsRows.filter(
              (row) => row.id !== id,
            );
          return { changes: 1 };
        }
        databaseState.contractionSessionsRows = [];
      }

      if (source.includes("INSERT INTO postpartum_records")) {
        requirePostpartumTable();
        const nextRow = {
          id: String(params[0]),
          status: String(params[1]),
          encrypted_payload: (params[2] as string | null) ?? null,
        };
        databaseState.postpartumRecordsRows =
          databaseState.postpartumRecordsRows.filter(
            (row) => row.id !== nextRow.id,
          );
        databaseState.postpartumRecordsRows.push(nextRow);
      }
      if (source.includes("DELETE FROM postpartum_records")) {
        requirePostpartumTable();
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.postpartumRecordsRows =
            databaseState.postpartumRecordsRows.filter((row) => row.id !== id);
          return { changes: 1 };
        }
        databaseState.postpartumRecordsRows = [];
      }

      if (source.includes("INSERT INTO screening_responses")) {
        requireScreeningTable();
        const nextRow = {
          id: String(params[0]),
          day: String(params[1]),
          encrypted_payload: (params[2] as string | null) ?? null,
        };
        databaseState.screeningResponsesRows =
          databaseState.screeningResponsesRows.filter(
            (row) => row.id !== nextRow.id,
          );
        databaseState.screeningResponsesRows.push(nextRow);
      }
      if (source.includes("DELETE FROM screening_responses")) {
        requireScreeningTable();
        if (source.includes("WHERE id =")) {
          const id = String(params[0]);
          databaseState.screeningResponsesRows =
            databaseState.screeningResponsesRows.filter((row) => row.id !== id);
          return { changes: 1 };
        }
        databaseState.screeningResponsesRows = [];
      }

      return { changes: 1 };
    },

    async closeAsync() {
      return undefined;
    },
  };

  return {
    database,
    state: databaseState,
  };
}

function createFakeDatabase(state?: Partial<FakeDatabaseState>): LocalAppDatabase {
  return createInspectableFakeDatabase(state).database;
}

function createConcurrentProbeDatabase(
  state?: Partial<FakeDatabaseState>,
): {
  database: LocalAppDatabase;
  getMaxConcurrentOperations(): number;
} {
  const inspected = createInspectableFakeDatabase(state);
  let inFlightOperations = 0;
  let maxConcurrentOperations = 0;

  async function track<T>(operation: () => Promise<T>): Promise<T> {
    inFlightOperations += 1;
    maxConcurrentOperations = Math.max(
      maxConcurrentOperations,
      inFlightOperations,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    try {
      return await operation();
    } finally {
      inFlightOperations -= 1;
    }
  }

  return {
    database: {
      execAsync(source) {
        return track(() => inspected.database.execAsync(source));
      },
      getFirstAsync<T>(source: string, ...params: unknown[]) {
        return track(() => inspected.database.getFirstAsync<T>(source, ...params));
      },
      getAllAsync<T>(source: string, ...params: unknown[]) {
        return track(() => inspected.database.getAllAsync<T>(source, ...params));
      },
      runAsync(source, ...params) {
        return track(() => inspected.database.runAsync(source, ...params));
      },
      async closeAsync() {
        await track(() => inspected.database.closeAsync?.() ?? Promise.resolve());
      },
    },
    getMaxConcurrentOperations() {
      return maxConcurrentOperations;
    },
  };
}

function createFakeLocalDataKeyStore(
  initialKey: string | null = null,
): LocalDataKeyStore & {
  clearLocalDataKey: jest.Mock;
  readLocalDataKey: jest.Mock;
  writeLocalDataKey: jest.Mock;
} {
  let keyHex = initialKey;

  return {
    clearLocalDataKey: jest.fn(async () => {
      keyHex = null;
    }),
    readLocalDataKey: jest.fn(async () => keyHex),
    writeLocalDataKey: jest.fn(async (nextKeyHex: string) => {
      keyHex = nextKeyHex;
    }),
  };
}

describe("sqlite-app-storage", () => {
  it("turns on secure_delete before any other statement, so a wipe zeroes the pages it frees", async () => {
    const { database } = createInspectableFakeDatabase();
    const statements: string[] = [];
    const logged: LocalAppDatabase = {
      ...database,
      execAsync: (source) => {
        statements.push(source);
        return database.execAsync(source);
      },
      getFirstAsync: <T,>(source: string, ...params: unknown[]) => {
        statements.push(source);
        return database.getFirstAsync<T>(source, ...params);
      },
      getAllAsync: <T,>(source: string, ...params: unknown[]) => {
        statements.push(source);
        return database.getAllAsync<T>(source, ...params);
      },
      runAsync: (source: string, ...params: unknown[]) => {
        statements.push(source);
        return database.runAsync(source, ...params);
      },
    };
    const openDatabase = jest.fn(async () => logged);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase,
    });

    await storage.clearAllLocalData({
      restoreSyncPreferences: createDefaultSyncPreferencesRecord(),
    });

    expect(openDatabase).toHaveBeenCalledTimes(1);
    expect(statements[0]).toBe("PRAGMA secure_delete = ON;");
    expect(statements.filter((s) => s.includes("secure_delete"))).toHaveLength(1);
    expect(statements.some((s) => s.startsWith("DELETE FROM day_logs"))).toBe(true);
  });

  it("migrates legacy async-storage profile data into sqlite and clears the legacy source", async () => {
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(true),
      readBootstrapState: jest.fn().mockResolvedValue({
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      }),
      readProfileRecord: jest.fn().mockResolvedValue({
        lastPeriodStart: "2026-03-14",
        cycleLength: 31,
        periodLength: 6,
        autoPeriodFill: true,
        irregularCycle: true,
        unpredictableCycle: true,
        ageGroup: "age_45_plus",
        usageGoal: "trying_to_conceive",
        trackBBT: true,
        temperatureUnit: "f",
        trackCervicalMucus: true,
        hideSexChip: true,
        languageOverride: null,
        themeOverride: null,
      }),
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      openDatabase: async () => createFakeDatabase(),
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: true,
      profileVersion: 3,
      incompleteOnboardingStep: null,
    });
    await expect(storage.readProfileRecord()).resolves.toEqual({
      ...createDefaultProfileRecord(),
      autoPeriodFill: true,
      lastPeriodStart: "2026-03-14",
      cycleLength: 31,
      periodLength: 6,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
    });
    expect(legacyStorageSource.clear).toHaveBeenCalledTimes(1);
  });

  it("keeps legacy plaintext intact when the encrypted migration write fails", async () => {
    // Provable-safety guard for the plaintext purge (see #57): the legacy
    // AsyncStorage residue must only be cleared AFTER the encrypted copy is
    // durably written. If the encrypted profile upsert fails mid-migration,
    // `clear()` must never run, so the plaintext source stays available for a
    // retry on the next launch rather than being deleted with no encrypted
    // replacement.
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(true),
      readBootstrapState: jest.fn().mockResolvedValue({
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      }),
      readProfileRecord: jest.fn().mockResolvedValue({
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-03-14",
      }),
    };

    const { database } = createInspectableFakeDatabase();
    const failingDatabase: LocalAppDatabase = {
      ...database,
      execAsync: (source) => database.execAsync(source),
      getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getFirstAsync<T>(source, ...params),
      getAllAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getAllAsync<T>(source, ...params),
      runAsync: (source: string, ...params: unknown[]) => {
        if (source.includes("INSERT INTO profile_settings")) {
          throw new Error("simulated encrypted-write failure");
        }
        return database.runAsync(source, ...params);
      },
    };

    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      openDatabase: async () => failingDatabase,
    });

    await expect(storage.readProfileRecord()).rejects.toThrow(
      "simulated encrypted-write failure",
    );
    expect(legacyStorageSource.clear).not.toHaveBeenCalled();
  });

  it("does not adopt a plaintext v1 onboarding_profile row into the profile", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () =>
        createFakeDatabase({
          bootstrapRow: {
            has_completed_onboarding: 1,
            profile_version: 1,
          },
          onboardingRow: {
            last_period_start: "2026-03-09",
            cycle_length: 29,
            period_length: 5,
            auto_period_fill: 1,
            irregular_cycle: 1,
            age_group: "age_20_35",
            usage_goal: "avoid_pregnancy",
          },
          userVersion: 1,
        }),
    });

    await expect(storage.readProfileRecord()).resolves.toEqual(
      createDefaultProfileRecord(),
    );
  });

  it("seeds default rows when no legacy data exists", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
    await expect(storage.readProfileRecord()).resolves.toEqual(
      createDefaultProfileRecord(),
    );
    await expect(storage.listSymptomRecords()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "cramps",
          label: "Cramps",
          isDefault: true,
        }),
      ]),
    );
  });

  it("migrates a v12 database by creating and seeding the managed billing cache table", async () => {
    // Simulates an existing install: user_version already 12, no
    // managed_billing_cache table on disk yet. Hydration must create the
    // table (v13), seed the default encrypted record, and bump the version to
    // the current schema version (now 15, through the additive v13 + v14 + v15
    // steps).
    const inspected = createInspectableFakeDatabase({
      hasManagedBillingCacheTable: false,
      userVersion: 12,
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
    });
    expect(inspected.state.hasManagedBillingCacheTable).toBe(true);
    expect(inspected.state.userVersion).toBe(17);
    expect(inspected.state.managedBillingCacheRow?.encrypted_payload).toEqual(
      expect.any(String),
    );
  });

  it("keeps the stored restore mark across ordinary preferences writes and changes it only when asked", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };

    await storage.writeSyncPreferencesRecord({ ...preferences, restoreInProgress: true });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: false,
    });

    await storage.writeSyncPreferencesRecord(preferences, { restoreInProgress: true });
    await storage.writeSyncPreferencesRecord({
      ...preferences,
      deviceLabel: "Pixel 7",
      restoreInProgress: false,
    });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      deviceLabel: "Pixel 7",
      restoreInProgress: true,
    });

    await storage.writeSyncPreferencesRecord(preferences, { restoreInProgress: false });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: false,
    });
  });

  it("keeps the stored probe-before-upload flag across ordinary writes, changes it only when asked, and omits it when unset", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };

    await storage.writeSyncPreferencesRecord({ ...preferences, probeBeforeUpload: true });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "probeBeforeUpload",
    );

    await storage.writeSyncPreferencesRecord(preferences, { probeBeforeUpload: true });
    await storage.writeSyncPreferencesRecord({ ...preferences, deviceLabel: "Pixel 7" });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      deviceLabel: "Pixel 7",
      lastRemoteGeneration: 100,
      probeBeforeUpload: true,
    });

    await storage.writeSyncPreferencesRecord(preferences, { probeBeforeUpload: false });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "probeBeforeUpload",
    );
  });

  it("keeps the stored probe-before-upload flag when a write sets every other option, and clears it when that write also sets it", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };
    const everyOtherOption = {
      restoreInProgress: false,
      dataSharingConsent: {},
      pendingBlobWrites: [],
    };

    await storage.writeSyncPreferencesRecord(preferences, { probeBeforeUpload: true });
    await storage.writeSyncPreferencesRecord(
      { ...preferences, deviceLabel: "Pixel 7" },
      everyOtherOption,
    );
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      deviceLabel: "Pixel 7",
      probeBeforeUpload: true,
    });

    await storage.writeSyncPreferencesRecord(preferences, {
      ...everyOtherOption,
      probeBeforeUpload: false,
    });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "probeBeforeUpload",
    );
  });

  describe("a sync restore's wipe", () => {
    function createRestoreWipeStorage() {
      let failSource: string | undefined;
      let failRollback = false;
      const inspected = createInspectableFakeDatabase();
      const executed: string[] = [];
      const database: LocalAppDatabase = {
        ...inspected.database,
        execAsync: (source) => {
          executed.push(source);
          if (failRollback && source === "ROLLBACK;") {
            failRollback = false;
            return Promise.reject(new Error("simulated rollback failure"));
          }
          return inspected.database.execAsync(source);
        },
        getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
          inspected.database.getFirstAsync<T>(source, ...params),
        getAllAsync: <T,>(source: string, ...params: unknown[]) =>
          inspected.database.getAllAsync<T>(source, ...params),
        runAsync: (source: string, ...params: unknown[]) => {
          executed.push(source);
          if (failSource !== undefined && source.includes(failSource)) {
            throw new Error("simulated kill");
          }
          return inspected.database.runAsync(source, ...params);
        },
      };
      const localDataKeyStore = createFakeLocalDataKeyStore();
      const storage = createSQLiteAppStorage({
        legacyStorageSource: {
          clear: jest.fn().mockResolvedValue(undefined),
          hasData: jest.fn().mockResolvedValue(false),
          readBootstrapState: jest.fn(),
          readProfileRecord: jest.fn(),
        },
        localDataKeyStore,
        openDatabase: async () => database,
      });
      return {
        executed,
        failOn: (source: string) => {
          failSource = source;
        },
        failNextRollback: () => {
          failRollback = true;
        },
        localDataKeyStore,
        storage,
      };
    }

    const retained = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };

    it("commits the wipe and the marked floor in one transaction and keeps the key", async () => {
      const { executed, localDataKeyStore, storage } = createRestoreWipeStorage();
      await storage.writeSyncPreferencesRecord(retained);
      await storage.writeDayLogRecord({
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
      });
      const keyBefore = await localDataKeyStore.readLocalDataKey();
      executed.length = 0;

      await storage.clearAllLocalData({ restoreSyncPreferences: retained });

      const begin = executed.indexOf("BEGIN IMMEDIATE;");
      const commit = executed.indexOf("COMMIT;");
      const lastDelete = executed.lastIndexOf("DELETE FROM screening_responses;");
      const markedInsert = executed.findIndex((source) =>
        source.includes("INSERT INTO sync_preferences"),
      );
      expect(begin).toBe(0);
      expect(lastDelete).toBeGreaterThan(begin);
      expect(markedInsert).toBeGreaterThan(lastDelete);
      expect(markedInsert).toBeLessThan(commit);
      // Nothing is written to sync_preferences after the commit: the mark was
      // already inside it.
      expect(
        executed
          .slice(commit)
          .some((source) => source.includes("INSERT INTO sync_preferences")),
      ).toBe(false);

      expect(localDataKeyStore.clearLocalDataKey).not.toHaveBeenCalled();
      await expect(localDataKeyStore.readLocalDataKey()).resolves.toBe(keyBefore);
      await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 100,
        restoreInProgress: true,
      });
      await expect(storage.readDayLogSummary()).resolves.toMatchObject({
        totalEntries: 0,
      });
    });

    it("rolls back, leaving the old data, when the marked floor cannot be written", async () => {
      const { executed, failOn, storage } = createRestoreWipeStorage();
      await storage.readBootstrapState();
      executed.length = 0;
      failOn("INSERT INTO sync_preferences");
      await expect(
        storage.clearAllLocalData({ restoreSyncPreferences: retained }),
      ).rejects.toThrow("simulated kill");

      // The failed write sits inside the transaction, which is rolled back
      // rather than committed.
      expect(executed).toContain("ROLLBACK;");
      expect(executed).not.toContain("COMMIT;");
    });

    it("rolls back a restore wipe left open by a failed ROLLBACK before the next operation", async () => {
      const { executed, failNextRollback, failOn, storage } = createRestoreWipeStorage();
      await storage.readBootstrapState();
      failOn("INSERT INTO sync_preferences");
      failNextRollback();
      await expect(
        storage.clearAllLocalData({ restoreSyncPreferences: retained }),
      ).rejects.toThrow("simulated kill");
      failOn("never matches any statement");
      executed.length = 0;

      await storage.readBootstrapState();

      expect(executed[0]).toBe("ROLLBACK;");
    });

    it("keeps the mark, the floor and the key for a restart right after the restore wipe commits", async () => {
      const inspected = createInspectableFakeDatabase();
      const localDataKeyStore = createFakeLocalDataKeyStore();
      let killOnClear = false;
      const legacyStorageSource = {
        clear: jest.fn(async () => {
          if (killOnClear) {
            throw new Error("simulated kill");
          }
        }),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      };
      const open = () =>
        createSQLiteAppStorage({
          legacyStorageSource,
          localDataKeyStore,
          openDatabase: async () => inspected.database,
        });
      const first = open();
      await first.writeSyncPreferencesRecord(retained);
      const keyBefore = await localDataKeyStore.readLocalDataKey();
      killOnClear = true;
      await expect(
        first.clearAllLocalData({ restoreSyncPreferences: retained }),
      ).rejects.toThrow("simulated kill");

      const restarted = open();

      await expect(restarted.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 100,
        restoreInProgress: true,
      });
      expect(await localDataKeyStore.readLocalDataKey()).toBe(keyBefore);
      expect(localDataKeyStore.clearLocalDataKey).not.toHaveBeenCalled();
    });

    it("rotates the key and resets the preferences on a plain wipe", async () => {
      const { localDataKeyStore, storage } = createRestoreWipeStorage();
      await storage.writeSyncPreferencesRecord(retained, { restoreInProgress: true });

      await storage.clearAllLocalData();

      expect(localDataKeyStore.clearLocalDataKey).toHaveBeenCalledTimes(1);
      await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: null,
        restoreInProgress: false,
      });
    });
  });

  it("keeps the stored data-sharing consent across ordinary preferences writes and changes it only when asked", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = createDefaultSyncPreferencesRecord();
    const grant = { revision: "2026-11-25", givenAt: "2026-11-25T08:00:00.000Z" };

    await storage.writeSyncPreferencesRecord({
      ...preferences,
      dataSharingConsent: { managed_sync: grant },
    });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "dataSharingConsent",
    );

    await storage.writeSyncPreferencesRecord(preferences, {
      dataSharingConsent: { managed_sync: grant },
    });
    await storage.writeSyncPreferencesRecord({ ...preferences, deviceLabel: "Pixel 7" });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      deviceLabel: "Pixel 7",
      dataSharingConsent: { managed_sync: grant },
    });

    await storage.writeSyncPreferencesRecord(preferences, { dataSharingConsent: {} });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "dataSharingConsent",
    );

    await storage.writeSyncPreferencesRecord(preferences, {
      restoreInProgress: true,
      dataSharingConsent: { partner_share: grant },
    });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: true,
      dataSharingConsent: { partner_share: grant },
    });

    const write = { generation: 1_773_994_200_000, checksumSHA256: "aa" };
    await storage.writeSyncPreferencesRecord(
      { ...preferences, pendingBlobWrites: [write] },
      { pendingBlobWrites: [{ generation: -1, checksumSHA256: "bad" }, write] },
    );
    await storage.writeSyncPreferencesRecord({ ...preferences, pendingBlobWrites: [] });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      pendingBlobWrites: [write],
    });
    const next = { generation: write.generation + 1, checksumSHA256: "bb" };
    await storage.appendSyncPendingBlobWrite(next);
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: true,
      dataSharingConsent: { partner_share: grant },
      pendingBlobWrites: [write, next],
    });
    await storage.dropSyncPendingBlobWrite({ ...next, checksumSHA256: "other" });
    await storage.dropSyncPendingBlobWrite(next);
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: true,
      dataSharingConsent: { partner_share: grant },
      pendingBlobWrites: [write],
    });
    await storage.appendSyncPendingBlobWrite(next);
    await storage.writeSyncPreferencesRecord(preferences, { pendingBlobWrites: [] });
    await expect(storage.readSyncPreferencesRecord()).resolves.not.toHaveProperty(
      "pendingBlobWrites",
    );
    await storage.appendSyncPendingBlobWrite(write);
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      pendingBlobWrites: [write],
    });
  });

  it("checks and writes a sync-preferences update in one storage operation", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = { ...createDefaultSyncPreferencesRecord(), accountId: "account-a" };
    const write = { generation: 1_773_994_200_000, checksumSHA256: "aa" };
    await storage.writeSyncPreferencesRecord(preferences, {
      restoreInProgress: true,
      pendingBlobWrites: [write],
    });

    const seen: (string | null | undefined)[] = [];
    const update = storage.updateSyncPreferencesRecord((stored) => {
      seen.push(stored.accountId);
      return { record: { ...stored, lastRemoteGeneration: 200 }, options: { pendingBlobWrites: [] } };
    });
    const signIn = storage.writeSyncPreferencesRecord({ ...preferences, accountId: "account-b" });
    await expect(update).resolves.toMatchObject({ lastRemoteGeneration: 200 });
    await signIn;

    expect(seen).toEqual(["account-a"]);
    const stored = await storage.readSyncPreferencesRecord();
    expect(stored).toMatchObject({ accountId: "account-b", restoreInProgress: true });
    expect(stored).not.toHaveProperty("pendingBlobWrites");

    await expect(storage.updateSyncPreferencesRecord(() => null)).resolves.toBeNull();
    await expect(storage.readSyncPreferencesRecord()).resolves.toEqual(stored);
  });

  it("keeps the floor's account id in the encrypted payload only, and reads an empty one as unbound", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
      accountId: "account-a",
    };

    await storage.writeSyncPreferencesRecord(preferences);
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      accountId: "account-a",
      lastRemoteGeneration: 100,
    });
    expect(JSON.stringify(inspected.state)).not.toContain("account-a");

    await storage.writeSyncPreferencesRecord({ ...preferences, accountId: "" });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      accountId: null,
    });
  });

  it("round-trips the managed billing cache record through the encrypted payload only", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    const record = {
      snapshot: {
        hasActivePlan: true,
        premiumFeatures: {
          advancedFertility: true,
          advancedInsights: false,
          doctorPDF: true,
          extendedReports: false,
          partnerAccess: false,
          reminders: true,
        },
        fetchedAt: "2026-07-01T10:00:00.000Z",
        sessionTag: "session-tag-1",
      },
      dismissedOfferIDs: ["offer-1", "offer-2"],
    };
    await storage.writeManagedBillingCacheRecord(record);

    await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual(record);
    const storedPayload =
      inspected.state.managedBillingCacheRow?.encrypted_payload ?? "";
    // Premium flags and offer ids must never sit in plaintext columns or a
    // readable payload (security.md invariant for derived premium flags).
    expect(storedPayload).toEqual(expect.any(String));
    expect(storedPayload).not.toContain("hasActivePlan");
    expect(storedPayload).not.toContain("offer-1");
    expect(storedPayload).not.toContain("2026-07-01");
    expect(storedPayload).not.toContain("session-tag-1");
  });

  it("applies concurrent billing-cache updates of different fields without dropping either", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    const [, , untouched] = await Promise.all([
      storage.updateManagedBillingCacheRecord((current) => ({
        ...current,
        dismissedOfferIDs: [...current.dismissedOfferIDs, "offer-1"],
      })),
      storage.updateManagedBillingCacheRecord((current) => ({
        ...current,
        cloudPurchaseHandoffOwed: true,
      })),
      storage.updateManagedBillingCacheRecord(() => null),
    ]);

    const expected = {
      snapshot: null,
      dismissedOfferIDs: ["offer-1"],
      cloudPurchaseHandoffOwed: true,
    };
    expect(untouched).toEqual(expected);
    await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual(expected);
  });

  it("computes a day-log update and a profile update on what is stored when they run", async () => {
    const { database } = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn(),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => database,
    });
    const date = "2026-03-10";
    const updateDay = (change: { mood?: number; notes?: string }) =>
      storage.updateDayLogs(async (stored) => {
        const [row] = await stored.listDayLogRecordsInRange(date, date);
        const profile = await stored.readProfileRecord();
        return {
          writes: [{ ...(row ?? createEmptyDayLogRecord(date)), ...change }],
          deletes: [],
          profile: { ...profile, cycleLength: profile.cycleLength + 1 },
        };
      });
    const { cycleLength } = await storage.readProfileRecord();

    await Promise.all([
      updateDay({ notes: "first" }),
      updateDay({ mood: 4 }),
      storage.updateProfileRecord((stored) => ({ ...stored, trackBBT: true })),
      storage.updateDayLogs(async () => null),
    ]);

    await expect(storage.readDayLogRecord(date)).resolves.toEqual({
      ...createEmptyDayLogRecord(date),
      mood: 4,
      notes: "first",
    });
    await expect(storage.updateProfileRecord(() => null)).resolves.toEqual(
      expect.objectContaining({ cycleLength: cycleLength + 2, trackBBT: true }),
    );
  });

  it("tells a stored empty day from a day that was never stored", async () => {
    const { database } = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn(),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => database,
    });
    const cleared = createEmptyDayLogRecord("2026-03-10");
    await storage.writeDayLogRecord(cleared);

    await expect(storage.readStoredDayLogRecord("2026-03-10")).resolves.toEqual(cleared);
    await expect(storage.readStoredDayLogRecord("2026-03-11")).resolves.toBeNull();
    await expect(storage.readDayLogSummary()).resolves.toEqual({
      totalEntries: 0,
      hasData: false,
      dateFrom: null,
      dateTo: null,
    });
    await expect(storage.readDayLogRecord("2026-03-11")).resolves.toEqual(
      createEmptyDayLogRecord("2026-03-11"),
    );

    await storage.deleteDayLogRecord("2026-03-10");
    await expect(storage.readStoredDayLogRecord("2026-03-10")).resolves.toBeNull();
  });

  it("counts a wipe from the moment it is asked for", async () => {
    const { database } = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn(),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => database,
    });
    const before = storage.readLocalDataEpoch();

    const wipe = storage.clearAllLocalData();
    expect(storage.readLocalDataEpoch()).toBe(before + 1);
    await wipe;
    expect(storage.readLocalDataEpoch()).toBe(before + 1);
  });

  it("wipes the managed billing cache on destructive local reset and reseeds the default", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    await storage.writeManagedBillingCacheRecord({
      snapshot: {
        hasActivePlan: true,
        premiumFeatures: {
          advancedFertility: false,
          advancedInsights: false,
          doctorPDF: true,
          extendedReports: false,
          partnerAccess: false,
          reminders: false,
        },
        fetchedAt: "2026-07-01T10:00:00.000Z",
      },
      dismissedOfferIDs: ["offer-1"],
    });

    await storage.clearAllLocalData();

    await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
    });
  });

  it("persists bootstrap and canonical profile updates in sqlite", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeBootstrapState({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 30,
      periodLength: 6,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "under_40",
      usageGoal: "avoid_pregnancy",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
    await expect(storage.readProfileRecord()).resolves.toEqual({
      ...createDefaultProfileRecord(),
      autoPeriodFill: true,
      lastPeriodStart: "2026-03-15",
      cycleLength: 30,
      periodLength: 6,
      ageGroup: "under_40",
      usageGoal: "avoid_pregnancy",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
    });
  });

  it("round-trips the system theme preference through the encrypted profile row", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      themeOverride: "system",
    });

    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({ themeOverride: "system" }),
    );
  });

  it("round-trips the Monday first-day-of-week preference through the encrypted profile row", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      firstDayOfWeek: 1,
    });

    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({ firstDayOfWeek: 1 }),
    );
  });

  it("degrades an unknown persisted theme override to null on read", async () => {
    // A forward-migrated profile can carry a theme value this build does not
    // know. It must sanitize to null (→ the light default via the provider),
    // never surface the raw value or crash the profile read.
    const keyHex = "a".repeat(64);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
      openDatabase: async () =>
        createFakeDatabase({
          profileRow: {
            ...PLAINTEXT_PROFILE_COLUMNS,
            encrypted_payload: encryptLocalDataRecord(
              keyHex,
              { ...createDefaultProfileRecord(), themeOverride: "midnight" },
              buildLocalDataAad("profile_settings", "1"),
            ),
          },
        }),
    });

    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({ themeOverride: null }),
    );
  });

  it("commits day-log writes, deletes and the profile inside one transaction", async () => {
    const { database } = createInspectableFakeDatabase();
    const executed: string[] = [];
    let failProfile = false;
    let failRollback = false;
    const tracked: LocalAppDatabase = {
      ...database,
      execAsync: (source) => {
        executed.push(source);
        if (failRollback && source === "ROLLBACK;") {
          return Promise.reject(new Error("simulated rollback failure"));
        }
        return database.execAsync(source);
      },
      getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getFirstAsync<T>(source, ...params),
      getAllAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getAllAsync<T>(source, ...params),
      runAsync: (source: string, ...params: unknown[]) => {
        if (failProfile && source.includes("INSERT INTO profile_settings")) {
          throw new Error("simulated profile write failure");
        }
        return database.runAsync(source, ...params);
      },
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => tracked,
    });
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-10"), isPeriod: true });
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2026-03-01" };

    await storage.commitDayLogChanges({
      writes: [{ ...createEmptyDayLogRecord("2026-03-12"), isPeriod: true }],
      deletes: ["2026-03-10"],
      profile,
    });

    expect(executed.slice(-2)).toEqual(["BEGIN IMMEDIATE;", "COMMIT;"]);
    expect((await storage.listDayLogRecordsInRange("2026-03-01", "2026-03-31")).map((r) => r.date)).toEqual([
      "2026-03-12",
    ]);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-03-01");

    // Without a profile only the rows change.
    await storage.commitDayLogChanges({
      writes: [{ ...createEmptyDayLogRecord("2026-03-13"), isPeriod: true }],
      deletes: [],
      profile: null,
    });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-03-01");
    expect((await storage.listDayLogRecordsInRange("2026-03-13", "2026-03-13")).length).toBe(1);

    failProfile = true;
    await expect(
      storage.commitDayLogChanges({ writes: [], deletes: [], profile }),
    ).rejects.toThrow("simulated profile write failure");
    expect(executed.slice(-2)).toEqual(["BEGIN IMMEDIATE;", "ROLLBACK;"]);

    failRollback = true;
    await expect(
      storage.commitDayLogChanges({ writes: [], deletes: [], profile }),
    ).rejects.toThrow("simulated profile write failure");
  });

  it("clears a transaction left open by a failed rollback before the next commit begins", async () => {
    const { database } = createInspectableFakeDatabase();
    let transactionOpen = false;
    let failProfile = true;
    let failNextRollback = true;
    const tracked: LocalAppDatabase = {
      ...database,
      execAsync: (source) => {
        if (source === "BEGIN IMMEDIATE;") {
          if (transactionOpen) {
            return Promise.reject(new Error("cannot start a transaction within a transaction"));
          }
          transactionOpen = true;
        } else if (source === "ROLLBACK;") {
          if (failNextRollback) {
            failNextRollback = false;
            return Promise.reject(new Error("simulated rollback failure"));
          }
          transactionOpen = false;
        } else if (source === "COMMIT;") {
          transactionOpen = false;
        }
        return database.execAsync(source);
      },
      getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getFirstAsync<T>(source, ...params),
      getAllAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getAllAsync<T>(source, ...params),
      runAsync: (source: string, ...params: unknown[]) => {
        if (failProfile && source.includes("INSERT INTO profile_settings")) {
          throw new Error("simulated profile write failure");
        }
        return database.runAsync(source, ...params);
      },
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => tracked,
    });
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2026-03-01" };

    // Hydration runs its own transactions; arm the failures after it.
    failProfile = false;
    failNextRollback = false;
    await storage.commitDayLogChanges({ writes: [], deletes: [], profile: null });
    failProfile = true;
    failNextRollback = true;

    await expect(
      storage.commitDayLogChanges({ writes: [], deletes: [], profile }),
    ).rejects.toThrow("simulated profile write failure");
    expect(transactionOpen).toBe(true);

    // A plain write queued next runs outside the dangling transaction, so the
    // recovery rollback never discards it.
    await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-05"), notes: "kept" });
    expect(transactionOpen).toBe(false);

    failProfile = false;
    await storage.commitDayLogChanges({
      writes: [{ ...createEmptyDayLogRecord("2026-03-12"), isPeriod: true }],
      deletes: [],
      profile,
    });

    expect(transactionOpen).toBe(false);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe("2026-03-01");
    expect((await storage.readDayLogRecord("2026-03-05")).notes).toBe("kept");

    // A rollback that finds nothing open does not block the next commit.
    failProfile = true;
    await expect(
      storage.commitDayLogChanges({ writes: [], deletes: [], profile }),
    ).rejects.toThrow("simulated profile write failure");
    expect(transactionOpen).toBe(false);
    failProfile = false;
    await storage.commitDayLogChanges({ writes: [], deletes: [], profile });
  });

  it("persists and lists canonical day logs in sqlite", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeDayLogRecord({
      date: "2026-03-17",
      isPeriod: true,
      cycleStart: false,
      isUncertain: false,
      flow: "light",
      mood: 4,
      sexActivity: "protected",
      bbt: 36.55,
      cervicalMucus: "creamy",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: ["stress"],
      symptomIDs: ["cramps"],
      notes: "Localized journal note",
      weightKg: 65.436,
      // bpSystolic intentionally omitted — a lone BP reading must round-trip
      // without inventing its pair.
      bpDiastolic: 76.2,
    });

    await expect(storage.readDayLogRecord("2026-03-17")).resolves.toEqual({
      date: "2026-03-17",
      isPeriod: true,
      cycleStart: false,
      isUncertain: false,
      flow: "light",
      mood: 4,
      sexActivity: "protected",
      bbt: 36.55,
      cervicalMucus: "creamy",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: ["stress"],
      symptomIDs: ["cramps"],
      notes: "Localized journal note",
      weightKg: 65.44,
      bpDiastolic: 76,
    });

    await expect(
      storage.listDayLogRecordsInRange("2026-03-01", "2026-03-31"),
    ).resolves.toEqual([
      expect.objectContaining({
        date: "2026-03-17",
        isPeriod: true,
        weightKg: 65.44,
        bpDiastolic: 76,
      }),
    ]);
    await expect(
      storage.readDayLogSummary("2026-03-01", "2026-03-31"),
    ).resolves.toEqual({
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-17",
      dateTo: "2026-03-17",
    });

    await storage.deleteDayLogRecord("2026-03-17");
    await expect(storage.readDayLogRecord("2026-03-17")).resolves.toEqual({
      date: "2026-03-17",
      isPeriod: false,
      cycleStart: false,
      isUncertain: false,
      flow: "none",
      mood: 0,
      sexActivity: "none",
      bbt: 0,
      cervicalMucus: "none",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: [],
      symptomIDs: [],
      notes: "",
    });
  });

  it("returns multiple day logs sorted by date and filters the summary to explicit bounds", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    // Write out of date order so the read path's own sort is what produces
    // ascending output, not insertion order.
    for (const date of ["2026-03-20", "2026-03-05", "2026-03-12"]) {
      await storage.writeDayLogRecord({
        date,
        isPeriod: true,
        cycleStart: false,
        isUncertain: false,
        flow: "light",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "",
      });
    }

    await expect(
      storage.listDayLogRecordsInRange("2026-03-01", "2026-03-31"),
    ).resolves.toEqual([
      expect.objectContaining({ date: "2026-03-05" }),
      expect.objectContaining({ date: "2026-03-12" }),
      expect.objectContaining({ date: "2026-03-20" }),
    ]);

    // Explicit bounds narrower than the full written range exclude the
    // out-of-window entries from both the count and the from/to markers.
    await expect(
      storage.readDayLogSummary("2026-03-06", "2026-03-15"),
    ).resolves.toEqual({
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-12",
      dateTo: "2026-03-12",
    });

    // No bounds at all spans the full written range; the summary's own sort
    // (not insertion order) must produce the earliest/latest markers.
    await expect(storage.readDayLogSummary()).resolves.toEqual({
      totalEntries: 3,
      hasData: true,
      dateFrom: "2026-03-05",
      dateTo: "2026-03-20",
    });
  });

  it("breaks a tied symptom sort order alphabetically by id", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    for (const id of ["custom_zeta", "custom_alpha"]) {
      await storage.writeSymptomRecord({
        id,
        slug: id,
        label: id,
        icon: "✨",
        color: "#E8799F",
        isArchived: false,
        sortOrder: 999,
        isDefault: false,
      });
    }

    const records = await storage.listSymptomRecords();
    const customOrder = records
      .filter((record) => record.sortOrder === 999)
      .map((record) => record.id);

    expect(customOrder).toEqual(["custom_alpha", "custom_zeta"]);
  });

  it("wires the default legacy AsyncStorage source when none is injected", async () => {
    // Exercises the production defaultLegacyStorageSource wiring (not a test
    // double for it): a fresh SQLite storage created with no
    // legacyStorageSource override must still migrate real legacy
    // AsyncStorage data and clear it afterward.
    await AsyncStorage.clear();
    await AsyncStorage.setItem(
      "ovumcy/bootstrap-state",
      JSON.stringify({
        hasCompletedOnboarding: true,
        profileVersion: 2,
        incompleteOnboardingStep: null,
      }),
    );
    await AsyncStorage.setItem(
      "ovumcy/profile-record",
      JSON.stringify({
        lastPeriodStart: "2026-03-14",
        cycleLength: 30,
        periodLength: 6,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: null,
        themeOverride: null,
      }),
    );

    const storage = createSQLiteAppStorage({
      openDatabase: async () => createFakeDatabase(),
    });

    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({ lastPeriodStart: "2026-03-14", cycleLength: 30 }),
    );
    // The default source clears the legacy plaintext keys after migrating.
    await expect(AsyncStorage.getItem("ovumcy/profile-record")).resolves.toBeNull();

    await AsyncStorage.clear();
  });

  it("loads a legacy encrypted day log payload predating pregnancy metrics with those fields left undefined", async () => {
    const localDataKey = "a".repeat(64);
    const legacyRowKey = "legacy-day-log-row";
    const legacyEncryptedPayload = encryptLocalDataRecord(
      localDataKey,
      {
        date: "2026-03-19",
        isPeriod: false,
        cycleStart: false,
        isUncertain: false,
        flow: "none",
        mood: 0,
        sexActivity: "none",
        bbt: 0,
        cervicalMucus: "none",
        lhTest: "none",
        pregnancyTest: "none",
        cycleFactorKeys: [],
        symptomIDs: [],
        notes: "Pre-pregnancy-mode entry",
        // weightKg / bpSystolic / bpDiastolic intentionally absent from this
        // payload — it simulates an encrypted snapshot captured before this
        // feature existed.
      },
      buildLocalDataAad("day_log", legacyRowKey),
    );
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
      openDatabase: async () =>
        createFakeDatabase({
          dayLogRows: [
            {
              day: legacyRowKey,
              is_period: 0,
              cycle_start: 0,
              is_uncertain: 0,
              flow: "none",
              mood: 0,
              sex_activity: "none",
              bbt: 0,
              cervical_mucus: "none",
              lh_test: "none",
              pregnancy_test: "none",
              cycle_factor_keys: "[]",
              symptom_ids: "[]",
              notes: "",
              encrypted_payload: legacyEncryptedPayload,
            },
          ],
        }),
    });

    const records = await storage.listDayLogRecordsInRange(
      "2026-03-01",
      "2026-03-31",
    );

    expect(records).toEqual([
      expect.objectContaining({
        date: "2026-03-19",
        notes: "Pre-pregnancy-mode entry",
      }),
    ]);
    expect(records[0]).not.toHaveProperty("weightKg");
    expect(records[0]).not.toHaveProperty("bpSystolic");
    expect(records[0]).not.toHaveProperty("bpDiastolic");
  });

  it("stores sensitive local records in encrypted payload columns instead of plaintext", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 31,
      periodLength: 6,
      autoPeriodFill: false,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: "en",
      themeOverride: "dark",
    });
    await storage.writeBootstrapState({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
    await storage.writeSyncPreferencesRecord({
      mode: "self_hosted",
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected",
      preparedAt: "2026-03-17T10:00:00.000Z",
      lastRemoteGeneration: 123,
      lastSyncedAt: "2026-03-17T10:05:00.000Z",
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
      accountId: null,
    });
    await storage.writeDayLogRecord({
      date: "2026-03-17",
      isPeriod: true,
      cycleStart: true,
      isUncertain: false,
      flow: "heavy",
      mood: 5,
      sexActivity: "protected",
      bbt: 36.7,
      cervicalMucus: "eggwhite",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: ["stress"],
      symptomIDs: ["cramps"],
      notes: "Reset me",
    });
    await storage.writeSymptomRecord({
      id: "custom_jaw_pain",
      slug: "jaw-pain",
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    });

    expect(inspected.state.profileRow?.encrypted_payload).toEqual(expect.any(String));
    expect(inspected.state.profileRow?.encrypted_payload).not.toContain("2026-03-15");
    expect(inspected.state.profileRow?.last_period_start).toBeNull();

    expect(inspected.state.bootstrapRow?.encrypted_payload).toEqual(expect.any(String));
    expect(inspected.state.bootstrapRow?.has_completed_onboarding).toBe(0);
    expect(inspected.state.bootstrapRow?.incomplete_onboarding_step).toBe(1);

    expect(inspected.state.syncPreferencesRow?.encrypted_payload).toEqual(
      expect.any(String),
    );
    expect(inspected.state.syncPreferencesRow?.endpoint_input).toBe("");
    expect(inspected.state.syncPreferencesRow?.device_label).toBe("");
    expect(inspected.state.syncPreferencesRow?.setup_status).toBe(
      "not_configured",
    );

    expect(inspected.state.dayLogRows[0]?.encrypted_payload).toEqual(expect.any(String));
    expect(inspected.state.dayLogRows[0]?.encrypted_payload).not.toContain("Reset me");
    expect(inspected.state.dayLogRows[0]?.notes).toBe("");
    expect(inspected.state.dayLogRows[0]?.day).not.toBe("2026-03-17");

    expect(
      inspected.state.symptomRows.every((row) => row.is_default === 0),
    ).toBe(true);
    expect(
      inspected.state.symptomRows.every((row) => row.is_archived === 0),
    ).toBe(true);
    expect(
      inspected.state.symptomRows.every((row) => row.sort_order === 0),
    ).toBe(true);
    expect(
      inspected.state.symptomRows.some((row) => row.id === "custom_jaw_pain"),
    ).toBe(false);
    expect(
      inspected.state.symptomRows.some((row) => row.slug === "jaw-pain"),
    ).toBe(false);
    expect(
      inspected.state.symptomRows.every((row) => row.label === ""),
    ).toBe(true);
    expect(
      inspected.state.symptomRows.every(
        (row) => typeof row.encrypted_payload === "string",
      ),
    ).toBe(true);
    expect(
      inspected.state.symptomRows.every(
        (row) => !row.encrypted_payload?.includes("Jaw pain"),
      ),
    ).toBe(true);
  });

  it("persists custom symptoms alongside the seeded built-in catalog", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeSymptomRecord({
      id: "custom_jaw_pain",
      slug: "jaw-pain",
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    });

    await expect(storage.listSymptomRecords()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "cramps",
          isDefault: true,
        }),
        expect.objectContaining({
          id: "custom_jaw_pain",
          label: "Jaw pain",
          icon: "🔥",
          isArchived: false,
          isDefault: false,
        }),
      ]),
    );
  });

  it("reconciles sync preference columns even when user_version claims the schema is current", async () => {
    const inspected = createInspectableFakeDatabase({
      userVersion: 8,
      syncPreferencesColumns: [
        "id",
        "mode",
        "endpoint_input",
        "normalized_endpoint",
        "device_label",
        "setup_status",
        "prepared_at",
      ],
      syncPreferencesRow: {
        mode: "self_hosted",
        endpoint_input: "",
        normalized_endpoint: "",
        device_label: "",
        setup_status: "not_configured",
        prepared_at: null,
        encrypted_payload: encryptLocalDataRecord(
          "a".repeat(64),
          {
            mode: "self_hosted",
            endpointInput: "192.168.1.20:8080",
            normalizedEndpoint: "http://192.168.1.20:8080",
            deviceLabel: "Pixel 7",
            setupStatus: "local_ready",
            preparedAt: "2026-03-20T08:00:00.000Z",
          },
          buildLocalDataAad("sync_preferences", "1"),
        ),
      },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readSyncPreferencesRecord()).resolves.toEqual({
      mode: "self_hosted",
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "local_ready",
      preparedAt: "2026-03-20T08:00:00.000Z",
      lastRemoteGeneration: null,
      lastSyncedAt: null,
      guestSessionExpiresAt: null,
      // A row written before this field existed reads back false: those guest
      // sessions had no renewal path, so the countdown they showed was right.
      guestSessionRenewable: false,
      // A row from before account binding reads as unbound.
      accountId: null,
      // Likewise a row from before the restore marker reads as no restore
      // in progress.
      restoreInProgress: false,
    });
    expect(inspected.state.syncPreferencesColumns).toEqual(
      expect.arrayContaining(["last_remote_generation", "last_synced_at"]),
    );
  });

  it("serializes overlapping sqlite reads on a single connection", async () => {
    const probe = createConcurrentProbeDatabase({
      userVersion: 8,
      bootstrapRow: {
        has_completed_onboarding: 1,
        profile_version: 2,
      },
      profileRow: {
        last_period_start: null,
        cycle_length: 28,
        period_length: 5,
        auto_period_fill: 1,
        irregular_cycle: 0,
        unpredictable_cycle: 0,
        age_group: "",
        usage_goal: "health",
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: encryptLocalDataRecord(
          "a".repeat(64),
          createDefaultProfileRecord(),
          buildLocalDataAad("profile_settings", "1"),
        ),
      },
      syncPreferencesRow: {
        mode: "managed",
        endpoint_input: "",
        normalized_endpoint: "https://sync.ovumcy.cloud",
        device_label: "",
        setup_status: "not_configured",
        prepared_at: null,
        last_remote_generation: null,
        last_synced_at: null,
      },
      dayLogRows: [],
      symptomRows: [],
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(),
      openDatabase: async () => probe.database,
    });

    await Promise.all([
      storage.readProfileRecord(),
      storage.readSyncPreferencesRecord(),
      storage.listSymptomRecords(),
      storage.readDayLogSummary(),
    ]);

    expect(probe.getMaxConcurrentOperations()).toBe(1);
  });

  it("labels read-profile sqlite failures with a safe operation id", async () => {
    const inspected = createInspectableFakeDatabase({
      userVersion: 8,
    });
    const originalGetFirstAsync = inspected.database.getFirstAsync.bind(
      inspected.database,
    );
    let profileSelectCount = 0;
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(),
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getAllAsync: inspected.database.getAllAsync,
        runAsync: inspected.database.runAsync,
        async getFirstAsync<T>(
          source: string,
          ...params: unknown[]
        ): Promise<T | null> {
          if (
            source.includes("FROM profile_settings") &&
            source.includes("WHERE id = 1;") &&
            ++profileSelectCount === 2
          ) {
            throw new Error("boom");
          }

          return originalGetFirstAsync<T>(source, ...params);
        },
      }),
    });

    await expect(storage.readProfileRecord()).rejects.toThrow(
      "sqlite/readProfileRecord/select: boom",
    );
  });

  it("hydrates sqlite without depending on PRAGMA user_version reads", async () => {
    const inspected = createInspectableFakeDatabase();
    const originalGetFirstAsync = inspected.database.getFirstAsync.bind(
      inspected.database,
    );
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getAllAsync: inspected.database.getAllAsync,
        runAsync: inspected.database.runAsync,
        async getFirstAsync<T>(
          source: string,
          ...params: unknown[]
        ): Promise<T | null> {
          if (source === "PRAGMA user_version;") {
            throw new Error("boom");
          }

          return originalGetFirstAsync<T>(source, ...params);
        },
      }),
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
  });

  it("labels the failing schema substep during sqlite hydrate", async () => {
    const inspected = createInspectableFakeDatabase();
    const originalRunAsync = inspected.database.runAsync.bind(inspected.database);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getAllAsync: inspected.database.getAllAsync,
        getFirstAsync: inspected.database.getFirstAsync,
        runAsync(source: string, ...params: unknown[]) {
          if (
            source.includes(
              "ALTER TABLE sync_preferences ADD COLUMN last_remote_generation",
            )
          ) {
            throw new Error("boom");
          }

          return originalRunAsync(source, ...params);
        },
      }),
    });

    await expect(storage.readBootstrapState()).rejects.toThrow(
      "sqlite/hydrate/schema: sqlite/schema/reconcileSync: boom",
    );
  });

  it("labels profile-write sqlite failures with a safe operation id", async () => {
    const inspected = createInspectableFakeDatabase({
      userVersion: 9,
      bootstrapRow: {
        has_completed_onboarding: 0,
        profile_version: 2,
        incomplete_onboarding_step: 1,
      },
      profileRow: {
        last_period_start: null,
        cycle_length: 28,
        period_length: 5,
        auto_period_fill: 1,
        irregular_cycle: 0,
        unpredictable_cycle: 0,
        age_group: "",
        usage_goal: "health",
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: encryptLocalDataRecord(
          "a".repeat(64),
          createDefaultProfileRecord(),
          buildLocalDataAad("profile_settings", "1"),
        ),
      },
      syncPreferencesRow: {
        mode: "managed",
        endpoint_input: "",
        normalized_endpoint: "https://sync.ovumcy.cloud",
        device_label: "",
        setup_status: "not_configured",
        prepared_at: null,
        last_remote_generation: null,
        last_synced_at: null,
      },
      symptomRows: [],
    });
    const originalRunAsync = inspected.database.runAsync.bind(inspected.database);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getFirstAsync: inspected.database.getFirstAsync,
        getAllAsync: inspected.database.getAllAsync,
        async runAsync(source: string, ...params: unknown[]) {
          if (source.includes("INSERT INTO profile_settings")) {
            throw new Error("boom");
          }

          return originalRunAsync(source, ...params);
        },
      }),
    });

    await expect(
      storage.writeProfileRecord({
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-03-17",
      }),
    ).rejects.toThrow("sqlite/writeProfileRecord/upsert: boom");
  });

  it("clears local data and reseeds canonical defaults", async () => {
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeBootstrapState({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 31,
      periodLength: 6,
      autoPeriodFill: false,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    });
    await storage.writeDayLogRecord({
      date: "2026-03-17",
      isPeriod: true,
      cycleStart: true,
      isUncertain: false,
      flow: "heavy",
      mood: 5,
      sexActivity: "protected",
      bbt: 36.7,
      cervicalMucus: "eggwhite",
      lhTest: "none",
      pregnancyTest: "none",
      cycleFactorKeys: ["stress"],
      symptomIDs: ["cramps"],
      notes: "Reset me",
    });
    await storage.writeSymptomRecord({
      id: "custom_jaw_pain",
      slug: "jaw-pain",
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    });

    await storage.clearAllLocalData();

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
    await expect(storage.readProfileRecord()).resolves.toEqual(
      createDefaultProfileRecord(),
    );
    await expect(storage.readDayLogSummary()).resolves.toEqual({
      totalEntries: 0,
      hasData: false,
      dateFrom: null,
      dateTo: null,
    });
    await expect(storage.listSymptomRecords()).resolves.toEqual(
      expect.not.arrayContaining([
        expect.objectContaining({
          id: "custom_jaw_pain",
        }),
      ]),
    );
    await expect(storage.listSymptomRecords()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "cramps",
          isDefault: true,
        }),
      ]),
    );
    expect(legacyStorageSource.clear).toHaveBeenCalledTimes(1);
  });

  it("reseeds the native sqlite database without reopening it after clearing local data", async () => {
    let openDatabaseCallCount = 0;
    const closeAsync = jest.fn().mockResolvedValue(undefined);
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      openDatabase: async () => {
        openDatabaseCallCount += 1;
        const database = createFakeDatabase();
        return {
          ...database,
          closeAsync,
        };
      },
    });

    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 31,
      periodLength: 6,
      autoPeriodFill: false,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    });

    await storage.clearAllLocalData();
    await storage.readBootstrapState();

    expect(closeAsync).not.toHaveBeenCalled();
    expect(openDatabaseCallCount).toBe(1);
  });

  it("waits for local-data reset to finish before new reads observe the reseeded sqlite state", async () => {
    let releaseLegacyClear!: () => void;
    const legacyStorageSource = {
      clear: jest.fn().mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            releaseLegacyClear = resolve;
          }),
      ),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
    let openDatabaseCallCount = 0;
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      openDatabase: async () => {
        openDatabaseCallCount += 1;
        return createFakeDatabase();
      },
    });

    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 31,
      periodLength: 6,
      autoPeriodFill: false,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: null,
      themeOverride: null,
    });
    expect(openDatabaseCallCount).toBe(1);

    const clearPromise = storage.clearAllLocalData();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(legacyStorageSource.clear).toHaveBeenCalledTimes(1);

    const readProfilePromise = storage.readProfileRecord();

    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openDatabaseCallCount).toBe(1);

    releaseLegacyClear();

    await clearPromise;
    await expect(readProfilePromise).resolves.toEqual(createDefaultProfileRecord());
    expect(openDatabaseCallCount).toBe(1);
  });

  it("waits for in-flight sqlite reads before wiping local data during reset", async () => {
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
    const inspected = createInspectableFakeDatabase({
      userVersion: 8,
      bootstrapRow: {
        has_completed_onboarding: 1,
        profile_version: 2,
      },
      profileRow: {
        ...PLAINTEXT_PROFILE_COLUMNS,
        encrypted_payload: encryptLocalDataRecord(
          "a".repeat(64),
          {
            ...createDefaultProfileRecord(),
            lastPeriodStart: "2026-03-01",
            cycleLength: 28,
            periodLength: 5,
          },
          buildLocalDataAad("profile_settings", "1"),
        ),
      },
    });
    const originalGetFirstAsync = inspected.database.getFirstAsync.bind(
      inspected.database,
    );
    let didBlockProfileRead = false;
    let releaseProfileRead!: () => void;
    let resolveProfileReadStarted!: () => void;
    const profileReadStarted = new Promise<void>((resolve) => {
      resolveProfileReadStarted = resolve;
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getAllAsync: inspected.database.getAllAsync,
        runAsync: inspected.database.runAsync,
        async getFirstAsync<T>(
          source: string,
          ...params: unknown[]
        ): Promise<T | null> {
          if (
            !didBlockProfileRead &&
            source.includes("FROM profile_settings") &&
            source.includes("WHERE id = 1;")
          ) {
            didBlockProfileRead = true;
            resolveProfileReadStarted();
            await new Promise<void>((resolve) => {
              releaseProfileRead = resolve;
            });
          }

          return originalGetFirstAsync<T>(source, ...params);
        },
      }),
    });

    const readProfilePromise = storage.readProfileRecord();
    await profileReadStarted;

    const clearPromise = storage.clearAllLocalData();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(legacyStorageSource.clear).not.toHaveBeenCalled();

    releaseProfileRead();

    await expect(readProfilePromise).resolves.toEqual(
      expect.objectContaining({
        lastPeriodStart: "2026-03-01",
        cycleLength: 28,
        periodLength: 5,
      }),
    );
    await clearPromise;

    expect(legacyStorageSource.clear).toHaveBeenCalledTimes(1);
  });

  it("creates and clears the local encrypted-at-rest key through the storage lifecycle", async () => {
    const localDataKeyStore = createFakeLocalDataKeyStore();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore,
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeProfileRecord({
      lastPeriodStart: "2026-03-15",
      cycleLength: 31,
      periodLength: 6,
      autoPeriodFill: false,
      irregularCycle: true,
      unpredictableCycle: true,
      ageGroup: "age_45_plus",
      usageGoal: "trying_to_conceive",
      trackBBT: true,
      temperatureUnit: "f",
      trackCervicalMucus: true,
      hideSexChip: true,
      languageOverride: "en",
      themeOverride: "dark",
    });

    expect(localDataKeyStore.writeLocalDataKey).toHaveBeenCalledTimes(1);
    expect(localDataKeyStore.readLocalDataKey).toHaveBeenCalled();

    await storage.clearAllLocalData();

    expect(localDataKeyStore.clearLocalDataKey).toHaveBeenCalledTimes(1);
  });

  it("resets encrypted local data if the secure local key is unavailable", async () => {
    const localDataKeyStore = createFakeLocalDataKeyStore(null);
    const inspected = createInspectableFakeDatabase({
      bootstrapRow: {
        has_completed_onboarding: 1,
        profile_version: 2,
      },
      profileRow: {
        last_period_start: null,
        cycle_length: 28,
        period_length: 5,
        auto_period_fill: 1,
        irregular_cycle: 0,
        unpredictable_cycle: 0,
        age_group: "",
        usage_goal: "health",
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: JSON.stringify({
          algorithm: "xchacha20poly1305",
          nonceHex: "aa",
          ciphertextHex: "bb",
        }),
      },
    });

    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore,
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({
        lastPeriodStart: null,
        cycleLength: 28,
        periodLength: 5,
      }),
    );
    expect(localDataKeyStore.writeLocalDataKey).toHaveBeenCalledTimes(1);
  });

  it("persists completed onboarding without writing a null bootstrap step", async () => {
    const inspected = createInspectableFakeDatabase({
      userVersion: 9,
      bootstrapRow: {
        has_completed_onboarding: 0,
        profile_version: 2,
        incomplete_onboarding_step: 2,
      },
      profileRow: {
        last_period_start: null,
        cycle_length: 28,
        period_length: 5,
        auto_period_fill: 1,
        irregular_cycle: 0,
        unpredictable_cycle: 0,
        age_group: "",
        usage_goal: "health",
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: null,
      },
      syncPreferencesRow: {
        mode: "managed",
        endpoint_input: "",
        normalized_endpoint: "https://sync.ovumcy.cloud",
        device_label: "",
        setup_status: "not_configured",
        prepared_at: null,
        last_remote_generation: null,
        last_synced_at: null,
      },
    });
    const originalRunAsync = inspected.database.runAsync.bind(inspected.database);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => ({
        execAsync: inspected.database.execAsync,
        getFirstAsync: inspected.database.getFirstAsync,
        getAllAsync: inspected.database.getAllAsync,
        async runAsync(source: string, ...params: unknown[]) {
          if (
            source.includes("INSERT INTO bootstrap_state") &&
            params[2] === null
          ) {
            throw new Error(
              "NOT NULL constraint failed: bootstrap_state.incomplete_onboarding_step",
            );
          }

          return originalRunAsync(source, ...params);
        },
      }),
    });

    await expect(
      storage.writeBootstrapState({
        hasCompletedOnboarding: true,
        profileVersion: 2,
        incompleteOnboardingStep: null,
      }),
    ).resolves.toBeUndefined();

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
  });

  it("skips a day_log row whose encrypted_payload was copied from a different row instead of misattributing it", async () => {
    // F1.a regression: AAD must bind each row's ciphertext to its lookup
    // key, so an attacker with write access to the SQLite file cannot
    // swap encrypted blobs between dates and have the app silently
    // misattribute the data.
    const inspected = createInspectableFakeDatabase();
    const keyStore = createFakeLocalDataKeyStore("a".repeat(64));
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: keyStore,
      openDatabase: async () => inspected.database,
    });

    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-04-01"),
      notes: "morning entry",
    });
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-04-02"),
      notes: "evening entry",
    });

    const rowA = inspected.state.dayLogRows[0];
    const rowB = inspected.state.dayLogRows[1];
    if (!rowA || !rowB) {
      throw new Error("expected two day_log rows persisted");
    }
    expect(rowA.day).not.toBe(rowB.day);
    // Manually splice row A's ciphertext into row B's slot (same key,
    // but the AAD-bound lookup key differs → AEAD tag must fail).
    rowB.encrypted_payload = rowA.encrypted_payload ?? null;

    await expect(storage.readDayLogRecord("2026-04-02")).resolves.toEqual(
      createEmptyDayLogRecord("2026-04-02"),
    );
    const listed = await storage.listDayLogRecordsInRange("2026-04-01", "2026-04-02");
    expect(listed.map((record) => [record.date, record.notes])).toEqual([
      ["2026-04-01", "morning entry"],
    ]);
  });

  it("skips a symptom row that stops authenticating after hydrate instead of failing the whole list", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });

    const before = await storage.listSymptomRecords();
    const [first, second] = inspected.state.symptomRows;
    if (!first || !second || before.length < 2) {
      throw new Error("expected the seeded symptom catalog");
    }
    second.encrypted_payload = first.encrypted_payload ?? null;

    const after = await storage.listSymptomRecords();
    expect(after).toHaveLength(before.length - 1);
    expect(after.map((record) => record.id)).not.toContain(second.id);
  });

  function createAadSwapStorage() {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });
    return { inspected, storage };
  }

  it("never surfaces a symptom row whose encrypted_payload was copied from a different symptom", async () => {
    const { inspected, storage } = createAadSwapStorage();
    const custom = (id: string, label: string) => ({
      id,
      slug: id,
      label,
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    });
    await storage.writeSymptomRecord(custom("custom_alpha", "Alpha"));
    await storage.writeSymptomRecord(custom("custom_beta", "Beta"));

    // Row ids are opaque lookup keys, so the two custom rows are the last two written.
    const [rowA, rowB] = inspected.state.symptomRows.slice(-2);
    if (!rowA?.encrypted_payload || !rowB) {
      throw new Error("expected two custom symptom rows persisted");
    }
    // AAD binds ("symptom", lookupKey): B's slot holding A's ciphertext fails the tag.
    rowB.encrypted_payload = rowA.encrypted_payload;

    // Dropping the row and failing the read are both fail-closed; the swapped
    // ciphertext must never surface under B's identity (or twice).
    const listed = await storage.listSymptomRecords().catch(() => []);
    expect(listed.filter((symptom) => symptom.label === "Alpha").length).toBeLessThanOrEqual(1);
  });

  it("never reads a singleton row whose encrypted_payload was copied from another singleton table", async () => {
    const { inspected, storage } = createAadSwapStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      cycleLength: 41,
    });
    await storage.writeBootstrapState({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });

    const profilePayload = inspected.state.profileRow?.encrypted_payload;
    if (!profilePayload || !inspected.state.bootstrapRow) {
      throw new Error("expected profile and bootstrap singleton rows persisted");
    }
    // Same key, same id "1", different table name in the AAD.
    inspected.state.bootstrapRow.encrypted_payload = profilePayload;

    const bootstrap = await storage.readBootstrapState();
    expect(bootstrap).not.toHaveProperty("cycleLength");
    expect(bootstrap.hasCompletedOnboarding).toBe(false);
  });

  it("wipes and reseeds the local database when SecureStore returns a key that no longer authenticates the on-disk data", async () => {
    // F2 regression: per SECURITY.md, a wrong-key state must trigger a
    // deterministic reset, not a crash.
    const inspected = createInspectableFakeDatabase();
    const storageWithRightKey = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });
    await storageWithRightKey.writeBootstrapState({
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    });
    expect(inspected.state.bootstrapRow?.encrypted_payload).toBeTruthy();

    // Re-mount the SAME DB with a different key (simulates Android Auto
    // Backup restoring the SQLite file but SecureStore rotating the key,
    // or a key truncation during a buggy migration).
    const wrongKeyStore = createFakeLocalDataKeyStore("b".repeat(64));
    const storageWithWrongKey = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: wrongKeyStore,
      openDatabase: async () => inspected.database,
    });

    // Must succeed by returning seedRows defaults (post-wipe), NOT crash
    // on auth-tag mismatch.
    await expect(storageWithWrongKey.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
    // The store should now hold a freshly minted key (not "b"*64) since
    // the canary failed and resolveLocalDataKey reseeded.
    expect(wrongKeyStore.writeLocalDataKey).toHaveBeenCalled();
  });

  it("round-trips the onboarding record through the canonical profile repository", async () => {
    // Onboarding reads/writes merge into the SAME canonical profile row, not
    // a second onboarding-only store (one canonical profile
    // repository is shared by onboarding/settings/dashboard).
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => createFakeDatabase(),
    });

    await storage.writeOnboardingRecord({
      lastPeriodStart: "2026-04-01",
      cycleLength: 30,
      periodLength: 6,
      autoPeriodFill: true,
      irregularCycle: true,
      unpredictableCycle: false,
      ageGroup: "under_40",
      usageGoal: "avoid_pregnancy",
    });

    await expect(storage.readOnboardingRecord()).resolves.toEqual({
      lastPeriodStart: "2026-04-01",
      cycleLength: 30,
      periodLength: 6,
      autoPeriodFill: true,
      irregularCycle: true,
      unpredictableCycle: false,
      ageGroup: "under_40",
      usageGoal: "avoid_pregnancy",
    });
    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({
        lastPeriodStart: "2026-04-01",
        cycleLength: 30,
        periodLength: 6,
        ageGroup: "under_40",
        usageGoal: "avoid_pregnancy",
      }),
    );
  });

  it("drops the local-data key and clears the legacy source even when the database cannot be opened", async () => {
    const keyStore = createFakeLocalDataKeyStore("a".repeat(64));
    const legacyStorageSource = {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource,
      localDataKeyStore: keyStore,
      openDatabase: async () => {
        throw new Error("simulated open failure");
      },
    });

    await expect(storage.clearAllLocalData()).rejects.toThrow("simulated open failure");

    expect(keyStore.clearLocalDataKey).toHaveBeenCalledTimes(1);
    expect(await keyStore.readLocalDataKey()).toBeNull();
    expect(legacyStorageSource.clear).toHaveBeenCalledTimes(1);
  });

  it("drops the local-data key when the legacy-source clear throws, then reports that failure", async () => {
    const keyStore = createFakeLocalDataKeyStore();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockRejectedValue(new Error("simulated legacy clear failure")),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: keyStore,
      openDatabase: async () => createFakeDatabase(),
    });
    await storage.readBootstrapState();

    await expect(storage.clearAllLocalData()).rejects.toThrow(
      "simulated legacy clear failure",
    );

    expect(keyStore.clearLocalDataKey).toHaveBeenCalledTimes(1);
  });

  it("resets the cached database and key so a retry re-hydrates from scratch when clearAllLocalData fails partway through", async () => {
    let openDatabaseCallCount = 0;
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => {
        openDatabaseCallCount += 1;
        const database = createFakeDatabase();
        return {
          ...database,
          async runAsync(source: string, ...params: unknown[]) {
            if (source === "DELETE FROM day_logs;" && params.length === 0) {
              throw new Error("simulated wipe failure");
            }
            return database.runAsync(source, ...params);
          },
        };
      },
    });

    await storage.readBootstrapState();
    expect(openDatabaseCallCount).toBe(1);

    await expect(storage.clearAllLocalData()).rejects.toThrow("simulated wipe failure");

    // A failed reset must not leave a poisoned cached connection behind: the
    // next operation re-opens the database rather than reusing a half-wiped
    // handle (the reset is deterministic, never a silent
    // partial state).
    await storage.readBootstrapState();
    expect(openDatabaseCallCount).toBe(2);
  });

  it("retries hydration once after a retryable native SQLite open error and succeeds on the second attempt", async () => {
    let openDatabaseCallCount = 0;
    let runAsyncCallCount = 0;
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => {
        openDatabaseCallCount += 1;
        const database = createFakeDatabase();
        return {
          ...database,
          async runAsync(source: string, ...params: unknown[]) {
            runAsyncCallCount += 1;
            if (runAsyncCallCount === 1) {
              // Matches isRetryableNativeSQLiteOpenError's pattern: touches
              // NativeDatabase.execAsync AND indicates a rejected/invalid
              // handle.
              throw new Error("NativeDatabase.execAsync has been rejected");
            }
            return database.runAsync(source, ...params);
          },
        };
      },
    });

    await expect(storage.readBootstrapState()).resolves.toEqual({
      hasCompletedOnboarding: false,
      profileVersion: 2,
      incompleteOnboardingStep: 1,
    });
    // The first hydration attempt failed with a retryable native-handle
    // error; a fresh second attempt (a second openDatabase call) succeeded.
    expect(openDatabaseCallCount).toBe(2);
  });

  it("returns the default managed billing cache when the row exists but its encrypted payload is empty", async () => {
    // Defensive-degradation case distinct from "no row at all": a
    // migrated/partially-written row that carries no payload must still
    // degrade to the safe default instead of surfacing a null/undefined
    // snapshot shape.
    const inspected = createInspectableFakeDatabase({
      hasManagedBillingCacheTable: true,
      userVersion: 13,
      managedBillingCacheRow: { encrypted_payload: null },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
    });
  });

  it("drops a symptom row without an encrypted payload instead of adopting its plaintext columns", async () => {
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () =>
        createFakeDatabase({
          symptomRows: [
            {
              id: "legacy_glow",
              slug: "legacy-glow",
              label: "Legacy Glow",
              icon: "✨",
              color: "#123456",
              is_default: 0,
              is_archived: 0,
              sort_order: 42,
              encrypted_payload: null,
            },
          ],
        }),
    });

    // The unauthenticated row is deleted before seeding, so the table is
    // empty and the built-in catalog is seeded in its place.
    const symptoms = await storage.listSymptomRecords();
    expect(symptoms.length).toBeGreaterThan(0);
    expect(symptoms.every((symptom) => symptom.isDefault)).toBe(true);
    expect(symptoms.map((symptom) => symptom.label)).not.toContain("Legacy Glow");
  });

  it("drops day-log rows without an encrypted payload instead of re-encrypting their plaintext columns", async () => {
    const plaintextDayLogRow = {
      day: "2026-06-01",
      is_period: 1,
      cycle_start: 1,
      is_uncertain: 0,
      flow: "heavy",
      mood: 3,
      sex_activity: "none",
      bbt: 0,
      cervical_mucus: "none",
      lh_test: "none",
      pregnancy_test: "positive",
      cycle_factor_keys: '["stress"]',
      symptom_ids: "[]",
      notes: "injected plaintext note",
      encrypted_payload: null,
    };
    const inspected = createInspectableFakeDatabase({
      dayLogRows: [plaintextDayLogRow],
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readDayLogRecord("2026-06-01")).resolves.toEqual(
      createEmptyDayLogRecord("2026-06-01"),
    );
    await expect(storage.listDayLogRecordsInRange("2026-01-01", "2026-12-31")).resolves.toEqual([]);
    expect(inspected.state.dayLogRows).toEqual([]);
  });

  it("falls back to defaults for singleton rows whose payload was cleared or does not authenticate", async () => {
    const keyHex = "a".repeat(64);
    const inspected = createInspectableFakeDatabase({
      // Payload cleared and the plaintext column edited to claim onboarding is done.
      bootstrapRow: {
        has_completed_onboarding: 1,
        profile_version: 2,
        incomplete_onboarding_step: null,
        encrypted_payload: null,
      },
      // Well-formed-looking but truncated envelope.
      profileRow: {
        ...PLAINTEXT_PROFILE_COLUMNS,
        cycle_length: 21,
        encrypted_payload: '{"algorithm":"xchacha20poly1305"',
      },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readBootstrapState()).resolves.toEqual(
      createDefaultBootstrapState(),
    );
    await expect(storage.readProfileRecord()).resolves.toEqual(
      createDefaultProfileRecord(),
    );
    expect(inspected.state.bootstrapRow?.encrypted_payload).toEqual(expect.any(String));
    expect(inspected.state.profileRow?.encrypted_payload).toEqual(expect.any(String));
  });

  function createInertLegacySource() {
    return {
      clear: jest.fn().mockResolvedValue(undefined),
      hasData: jest.fn().mockResolvedValue(false),
      readBootstrapState: jest.fn(),
      readProfileRecord: jest.fn(),
    };
  }

  const TRUNCATED_ENVELOPE = '{"algorithm":"xchacha20poly1305"';

  it("deletes bootstrap and sync-preference rows that do not authenticate at hydrate and reseeds them", async () => {
    const inspected = createInspectableFakeDatabase({
      bootstrapRow: {
        has_completed_onboarding: 1,
        profile_version: 2,
        incomplete_onboarding_step: null,
        encrypted_payload: TRUNCATED_ENVELOPE,
      },
      syncPreferencesRow: {
        mode: "managed",
        endpoint_input: "https://injected.example",
        normalized_endpoint: "https://injected.example",
        device_label: "injected",
        setup_status: "ready",
        prepared_at: null,
        encrypted_payload: TRUNCATED_ENVELOPE,
      },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });

    await expect(storage.readBootstrapState()).resolves.toEqual(
      createDefaultBootstrapState(),
    );
    const syncPreferences = await storage.readSyncPreferencesRecord();
    expect(syncPreferences.normalizedEndpoint).not.toBe("https://injected.example");
    expect(inspected.state.bootstrapRow?.encrypted_payload).not.toBe(TRUNCATED_ENVELOPE);
    expect(inspected.state.syncPreferencesRow?.encrypted_payload).not.toBe(TRUNCATED_ENVELOPE);
  });

  it("falls back to defaults when a singleton row vanishes or loses its payload after hydrate", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });
    const defaultSyncPreferences = await storage.readSyncPreferencesRecord();
    const { state } = inspected;

    state.bootstrapRow = null;
    await expect(storage.readBootstrapState()).resolves.toEqual(
      createDefaultBootstrapState(),
    );

    state.profileRow = { ...PLAINTEXT_PROFILE_COLUMNS, cycle_length: 21, encrypted_payload: null };
    await expect(storage.readProfileRecord()).resolves.toEqual(createDefaultProfileRecord());
    state.profileRow = null;
    await expect(storage.readProfileRecord()).resolves.toEqual(createDefaultProfileRecord());

    state.syncPreferencesRow = {
      ...state.syncPreferencesRow!,
      encrypted_payload: TRUNCATED_ENVELOPE,
    };
    await expect(storage.readSyncPreferencesRecord()).resolves.toEqual(defaultSyncPreferences);
    state.syncPreferencesRow = null;
    await expect(storage.readSyncPreferencesRecord()).resolves.toEqual(defaultSyncPreferences);
  });

  it("skips list rows that lose their payload after hydrate", async () => {
    const inspected = createInspectableFakeDatabase();
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });
    const seededSymptoms = await storage.listSymptomRecords();

    inspected.state.dayLogRows.push({
      day: "2026-06-01",
      is_period: 1,
      cycle_start: 1,
      is_uncertain: 0,
      flow: "heavy",
      mood: 3,
      sex_activity: "none",
      bbt: 0,
      cervical_mucus: "none",
      lh_test: "none",
      pregnancy_test: "positive",
      cycle_factor_keys: "[]",
      symptom_ids: "[]",
      notes: "injected plaintext note",
      encrypted_payload: null,
    });
    inspected.state.symptomRows.push({
      id: "injected",
      slug: "injected",
      label: "Injected",
      icon: "x",
      color: "#000000",
      is_default: 0,
      is_archived: 0,
      sort_order: 99,
      encrypted_payload: null,
    });

    await expect(
      storage.listDayLogRecordsInRange("2026-01-01", "2026-12-31"),
    ).resolves.toEqual([]);
    await expect(storage.listSymptomRecords()).resolves.toEqual(seededSymptoms);
  });

  describe("a multi-row record that does not authenticate", () => {
    const keyHex = "a".repeat(64);

    async function seedWithBadRows() {
      const inspected = createInspectableFakeDatabase();
      const first = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
        openDatabase: async () => inspected.database,
      });
      await first.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-04-01"), notes: "good" });
      await first.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-04-02"), notes: "bad" });
      await first.writeSymptomRecord({
        id: "good_symptom",
        slug: "good-symptom",
        label: "Good",
        icon: "x",
        color: "#123456",
        isArchived: false,
        sortOrder: 90,
        isDefault: false,
      });
      const [goodDay, badDay] = inspected.state.dayLogRows;
      // A ciphertext spliced from another row fails its AAD binding.
      badDay!.encrypted_payload = goodDay!.encrypted_payload ?? null;
      const goodDayKey = goodDay!.day;
      const seededSymptomCount = inspected.state.symptomRows.length;
      inspected.state.symptomRows.push({
        id: "bad_symptom",
        slug: "bad",
        label: "Bad",
        icon: "x",
        color: "#000000",
        is_default: 0,
        is_archived: 0,
        sort_order: 91,
        encrypted_payload: TRUNCATED_ENVELOPE,
      });
      const remount = () =>
        createSQLiteAppStorage({
          legacyStorageSource: createInertLegacySource(),
          localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
          openDatabase: async () => inspected.database,
        });
      return { inspected, remount, goodDayKey, seededSymptomCount };
    }

    it("is dropped at hydrate while the good rows survive", async () => {
      const { inspected, remount, goodDayKey, seededSymptomCount } = await seedWithBadRows();
      const storage = remount();

      await expect(
        storage.listDayLogRecordsInRange("2026-01-01", "2026-12-31"),
      ).resolves.toEqual([expect.objectContaining({ date: "2026-04-01", notes: "good" })]);
      const symptoms = await storage.listSymptomRecords();
      expect(symptoms.map((s) => s.id)).toContain("good_symptom");
      expect(symptoms).toHaveLength(seededSymptomCount);
      expect(inspected.state.dayLogRows.map((r) => r.day)).toHaveLength(1);
      expect(inspected.state.dayLogRows[0]?.day).toBe(goodDayKey);
      expect(inspected.state.symptomRows.some((r) => r.encrypted_payload === TRUNCATED_ENVELOPE)).toBe(false);
    });

    it("does not make Clear data throw", async () => {
      const { inspected, remount } = await seedWithBadRows();
      const storage = remount();

      await expect(storage.clearAllLocalData()).resolves.toBeUndefined();
      expect(inspected.state.dayLogRows).toEqual([]);
      expect(inspected.state.symptomRows.some((r) => r.encrypted_payload === TRUNCATED_ENVELOPE)).toBe(false);
    });
  });

  it("re-keys an encrypted symptom row stored under its plain id to the opaque lookup key", async () => {
    const localDataKey = "a".repeat(64);
    const symptom = {
      id: "legacy_glow",
      slug: "legacy-glow",
      label: "Legacy Glow",
      icon: "✨",
      color: "#123456",
      isArchived: false,
      sortOrder: 42,
      isDefault: false,
    };
    const inspected = createInspectableFakeDatabase({
      symptomRows: [
        {
          id: symptom.id,
          slug: symptom.slug,
          label: symptom.label,
          icon: symptom.icon,
          color: symptom.color,
          is_default: 0,
          is_archived: 0,
          sort_order: 42,
          encrypted_payload: encryptLocalDataRecord(
            localDataKey,
            symptom,
            buildLocalDataAad("symptom", symptom.id),
          ),
        },
      ],
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
      openDatabase: async () => inspected.database,
    });

    await expect(storage.listSymptomRecords()).resolves.toContainEqual(symptom);
    expect(inspected.state.symptomRows.map((row) => row.id)).not.toContain(symptom.id);
  });

  it("fills ageGroup and usageGoal for a profile payload written before those fields existed", async () => {
    const localDataKey = "a".repeat(64);
    const { ageGroup: _ageGroup, usageGoal: _usageGoal, ...legacyProfile } = {
      ...createDefaultProfileRecord(),
      cycleLength: 31,
    };
    const inspected = createInspectableFakeDatabase({
      profileRow: {
        ...PLAINTEXT_PROFILE_COLUMNS,
        encrypted_payload: encryptLocalDataRecord(
          localDataKey,
          legacyProfile,
          buildLocalDataAad("profile_settings", "1"),
        ),
      },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
      openDatabase: async () => inspected.database,
    });

    const profile = await storage.readProfileRecord();
    expect(profile.cycleLength).toBe(31);
    expect(profile.usageGoal).toBe("health");
    expect(profile.ageGroup).toBe(createDefaultProfileRecord().ageGroup);
  });

  it("does not cache a failed local-data key read for the rest of the session", async () => {
    const localDataKeyStore = createFakeLocalDataKeyStore("a".repeat(64));
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore,
      openDatabase: async () => createFakeDatabase(),
    });
    localDataKeyStore.readLocalDataKey.mockRejectedValueOnce(
      new Error("keystore busy"),
    );

    await expect(storage.readBootstrapState()).rejects.toThrow("keystore busy");
    await expect(storage.readBootstrapState()).resolves.toEqual(
      createDefaultBootstrapState(),
    );
  });

  it("rolls back a transaction left open by a failed reset before the next operation", async () => {
    const { database } = createInspectableFakeDatabase();
    let transactionOpen = false;
    let failReset = false;
    const tracked: LocalAppDatabase = {
      ...database,
      execAsync: (source) => {
        if (source === "BEGIN IMMEDIATE;") {
          transactionOpen = true;
        } else if (source === "ROLLBACK;") {
          if (failReset) {
            failReset = false;
            return Promise.reject(new Error("simulated rollback failure"));
          }
          transactionOpen = false;
        } else if (source === "COMMIT;") {
          transactionOpen = false;
        }
        return database.execAsync(source);
      },
      getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getFirstAsync<T>(source, ...params),
      getAllAsync: <T,>(source: string, ...params: unknown[]) =>
        database.getAllAsync<T>(source, ...params),
      runAsync: (source: string, ...params: unknown[]) => {
        if (failReset && source === "DELETE FROM day_logs;") {
          throw new Error("simulated wipe failure");
        }
        return database.runAsync(source, ...params);
      },
    };
    const storage = createSQLiteAppStorage({
      legacyStorageSource: createInertLegacySource(),
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => tracked,
    });
    await storage.readBootstrapState();

    failReset = true;
    await expect(storage.clearAllLocalData()).rejects.toThrow("simulated wipe failure");
    expect(transactionOpen).toBe(true);

    await expect(storage.readBootstrapState()).resolves.toEqual(
      expect.any(Object),
    );
    expect(transactionOpen).toBe(false);
  });

  function createPregnancyStorage(overrides?: Partial<FakeDatabaseState>) {
    const inspected = createInspectableFakeDatabase(overrides);
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore("a".repeat(64)),
      openDatabase: async () => inspected.database,
    });
    return { storage, inspected };
  }

  function buildPregnancyRecord(
    overrides: Partial<PregnancyRecord> = {},
  ): PregnancyRecord {
    return {
      id: "pregnancy_1",
      status: "active",
      edd: "2026-08-15",
      eddBasis: "ultrasound",
      lmpDate: "2025-11-08",
      schedulePreset: "who2016",
      startedAt: "2025-11-10",
      endedAt: null,
      endReason: null,
      modeOfDelivery: null,
      ...overrides,
    };
  }

  function buildKickSession(
    overrides: Partial<KickCountSession> = {},
  ): KickCountSession {
    return {
      id: "kick_1",
      date: "2026-07-20",
      durationMinutes: 60,
      kickCount: 12,
      ...overrides,
    };
  }

  function buildContractionSession(
    overrides: Partial<ContractionSession> = {},
  ): ContractionSession {
    return {
      id: "contraction_1",
      date: "2026-08-10",
      startedAt: "2026-08-10T14:30:00.000Z",
      contractions: [
        { startedAt: "2026-08-10T14:30:00.000Z", durationSeconds: 45 },
        { startedAt: "2026-08-10T14:35:00.000Z", durationSeconds: 50 },
      ],
      ...overrides,
    };
  }

  it("round-trips pregnancy records, kick sessions, and contraction sessions", async () => {
    const { storage } = createPregnancyStorage();

    const pregnancy = buildPregnancyRecord();
    await storage.writePregnancyRecord(pregnancy);

    await expect(storage.readActivePregnancy()).resolves.toEqual(pregnancy);
    await expect(storage.listPregnancyRecords()).resolves.toEqual([pregnancy]);

    await storage.writeKickSession(
      buildKickSession({ id: "kick_a", date: "2026-07-10", kickCount: 8 }),
    );
    await storage.writeKickSession(
      buildKickSession({ id: "kick_b", date: "2026-07-20", kickCount: 12 }),
    );

    await expect(storage.listKickSessions()).resolves.toEqual([
      expect.objectContaining({ id: "kick_a", date: "2026-07-10" }),
      expect.objectContaining({ id: "kick_b", date: "2026-07-20" }),
    ]);
    await expect(
      storage.listKickSessions("2026-07-15", "2026-07-31"),
    ).resolves.toEqual([expect.objectContaining({ id: "kick_b" })]);

    const contraction = buildContractionSession();
    await storage.writeContractionSession(contraction);
    await expect(
      storage.listContractionSessions("2026-08-01", "2026-08-31"),
    ).resolves.toEqual([contraction]);
    await expect(
      storage.listContractionSessions("2026-09-01", "2026-09-30"),
    ).resolves.toEqual([]);

    await storage.deleteKickSession("kick_a");
    await expect(storage.listKickSessions()).resolves.toEqual([
      expect.objectContaining({ id: "kick_b" }),
    ]);

    await storage.deleteContractionSession("contraction_1");
    await expect(storage.listContractionSessions()).resolves.toEqual([]);
  });

  it("stores pregnancy data in encrypted payloads, never plaintext EDD or end-reason strings", async () => {
    const { storage, inspected } = createPregnancyStorage();

    const ended = buildPregnancyRecord({
      id: "pregnancy_ended",
      status: "ended",
      edd: "2026-08-15",
      endedAt: "2026-08-18",
      endReason: "birth",
      modeOfDelivery: "vaginal",
    });
    await storage.writePregnancyRecord(ended);
    await storage.writeContractionSession(
      buildContractionSession({ id: "contraction_x", date: "2026-08-10" }),
    );

    const pregnancyRow = inspected.state.pregnancyRecordsRows[0];
    expect(pregnancyRow?.encrypted_payload).toEqual(expect.any(String));
    // Sensitive fields live only in the AEAD payload; the only plaintext is the
    // coarse status enum used for the at-most-one-active selection query.
    expect(pregnancyRow?.encrypted_payload).not.toContain("2026-08-15");
    expect(pregnancyRow?.encrypted_payload).not.toContain("birth");
    expect(pregnancyRow?.encrypted_payload).not.toContain("vaginal");
    expect(pregnancyRow?.status).toBe("ended");

    const contractionRow = inspected.state.contractionSessionsRows[0];
    expect(contractionRow?.encrypted_payload).toEqual(expect.any(String));
    // The precise contraction timestamp is encrypted; only the coarse `day`
    // is plaintext for range selection.
    expect(JSON.stringify(contractionRow)).not.toContain("T14:30:00");
    expect(contractionRow?.day).toBe("2026-08-10");

    // The values are recoverable via the repo — proving encryption, not omission.
    await expect(storage.listPregnancyRecords()).resolves.toEqual([ended]);
  });

  it("drops a pregnancy row whose ciphertext was copied from a different pregnancy id (AAD fail-closed)", async () => {
    // Mirrors the day_log AAD test, but the pregnancy read path is defensive:
    // rather than throwing, a row that fails AAD-authenticated decryption is
    // skipped, so a swapped/foreign blob is never surfaced or misattributed.
    const { storage, inspected } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_a",
        status: "ended",
        edd: "2026-08-01",
        endedAt: "2026-08-01",
        endReason: "birth",
      }),
    );
    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_b",
        status: "ended",
        edd: "2026-09-01",
        endedAt: "2026-09-01",
        endReason: "loss",
      }),
    );

    const rowA = inspected.state.pregnancyRecordsRows.find(
      (row) => row.id === "pregnancy_a",
    );
    const rowB = inspected.state.pregnancyRecordsRows.find(
      (row) => row.id === "pregnancy_b",
    );
    if (!rowA || !rowB) {
      throw new Error("expected two pregnancy rows persisted");
    }
    // Splice A's ciphertext into B's row. AAD binds ("pregnancy_records", id),
    // so decrypting it under B's id fails the auth tag.
    rowB.encrypted_payload = rowA.encrypted_payload ?? null;

    const records = await storage.listPregnancyRecords();
    expect(records).toHaveLength(1);
    expect(records[0]?.id).toBe("pregnancy_a");
    expect(records.some((record) => record.id === "pregnancy_b")).toBe(false);
  });

  it("drops a contraction row holding a kick-session ciphertext (cross-table AAD binding)", async () => {
    const { storage, inspected } = createPregnancyStorage();

    await storage.writeKickSession(
      buildKickSession({ id: "shared_id", date: "2026-07-20" }),
    );
    await storage.writeContractionSession(
      buildContractionSession({ id: "shared_id", date: "2026-07-20" }),
    );

    const kickRow = inspected.state.kickSessionsRows[0];
    const contractionRow = inspected.state.contractionSessionsRows[0];
    if (!kickRow || !contractionRow) {
      throw new Error("expected kick + contraction rows persisted");
    }
    // Same id, but AAD binds the table name too, so decrypting a kick payload
    // as a contraction fails the auth tag and the row is dropped.
    contractionRow.encrypted_payload = kickRow.encrypted_payload ?? null;

    await expect(storage.listContractionSessions()).resolves.toEqual([]);
    await expect(storage.listKickSessions()).resolves.toEqual([
      expect.objectContaining({ id: "shared_id" }),
    ]);
  });

  it("enforces the at-most-one-active pregnancy invariant", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_1" }),
    );

    // A second, different active record is rejected.
    await expect(
      storage.writePregnancyRecord(
        buildPregnancyRecord({ id: "pregnancy_2", status: "active" }),
      ),
    ).rejects.toThrow("another pregnancy is already active");

    // Updating the SAME active record still succeeds.
    await expect(
      storage.writePregnancyRecord(
        buildPregnancyRecord({
          id: "pregnancy_1",
          status: "active",
          edd: "2026-09-01",
        }),
      ),
    ).resolves.toBeUndefined();
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_1", edd: "2026-09-01" }),
    );

    // Ending the current pregnancy, then starting a new one, succeeds.
    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_1",
        status: "ended",
        endedAt: "2026-09-02",
        endReason: "birth",
      }),
    );
    await expect(
      storage.writePregnancyRecord(
        buildPregnancyRecord({ id: "pregnancy_3", status: "active" }),
      ),
    ).resolves.toBeUndefined();
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_3" }),
    );
    await expect(storage.listPregnancyRecords()).resolves.toHaveLength(2);
  });

  it("resolves the active pregnancy from the authenticated record when the plaintext status column is edited", async () => {
    const { storage, inspected } = createPregnancyStorage();
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
    );
    for (const row of inspected.state.pregnancyRecordsRows) {
      row.status = "ended";
    }

    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_1", status: "active" }),
    );
    await expect(
      storage.writePregnancyRecord(
        buildPregnancyRecord({ id: "pregnancy_2", status: "active" }),
      ),
    ).rejects.toThrow("another pregnancy is already active");
  });

  it("resolves the active postpartum record from the authenticated record when the plaintext status column is edited", async () => {
    const { storage, inspected } = createPregnancyStorage();
    await storage.writePostpartumRecord(buildPostpartumRecord({ id: "postpartum_1" }));
    for (const row of inspected.state.postpartumRecordsRows) {
      row.status = "ended";
    }

    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_1", status: "active" }),
    );
    await expect(
      storage.writePostpartumRecord(buildPostpartumRecord({ id: "postpartum_2" })),
    ).rejects.toThrow("another postpartum is already active");
  });

  it("wipes the pregnancy tables on destructive local reset and leaves them empty and usable", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
    );
    await storage.writeKickSession(buildKickSession({ id: "kick_1" }));
    await storage.writeContractionSession(
      buildContractionSession({ id: "contraction_1" }),
    );

    await storage.clearAllLocalData();

    await expect(storage.readActivePregnancy()).resolves.toBeNull();
    await expect(storage.listPregnancyRecords()).resolves.toEqual([]);
    await expect(storage.listKickSessions()).resolves.toEqual([]);
    await expect(storage.listContractionSessions()).resolves.toEqual([]);

    // Tables remain usable after reset (same connection, no reopen).
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_after", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_after" }),
    );
  });

  it("deleteAllPregnancyData clears every pregnancy table but leaves other tables intact", async () => {
    const { storage } = createPregnancyStorage();

    // A day log stands in for the health data outside the pregnancy tables.
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
    );
    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_ended",
        status: "ended",
        endedAt: "2026-05-01",
        endReason: "loss",
      }),
    );
    await storage.writeKickSession(buildKickSession({ id: "kick_1" }));
    await storage.writeContractionSession(
      buildContractionSession({ id: "contraction_1" }),
    );

    await storage.deleteAllPregnancyData();

    // All three pregnancy tables are empty.
    await expect(storage.readActivePregnancy()).resolves.toBeNull();
    await expect(storage.listPregnancyRecords()).resolves.toEqual([]);
    await expect(storage.listKickSessions()).resolves.toEqual([]);
    await expect(storage.listContractionSessions()).resolves.toEqual([]);

    // Data outside the pregnancy tables is untouched.
    await expect(storage.readDayLogRecord("2026-03-17")).resolves.toEqual(
      expect.objectContaining({ date: "2026-03-17", isPeriod: true }),
    );

    // Tables remain usable afterward (same connection, no reopen).
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_after", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_after" }),
    );
  });

  it("upgrades a v13 database through v14/v15/v16, creating the pregnancy, postpartum, and screening tables with existing data intact", async () => {
    const localDataKey = "a".repeat(64);
    const inspected = createInspectableFakeDatabase({
      userVersion: 13,
      hasManagedBillingCacheTable: true,
      hasPregnancyTables: false,
      hasPostpartumTable: false,
      hasScreeningTable: false,
      profileRow: {
        last_period_start: null,
        cycle_length: 28,
        period_length: 5,
        auto_period_fill: 1,
        irregular_cycle: 0,
        unpredictable_cycle: 0,
        age_group: "",
        usage_goal: "health",
        track_bbt: 0,
        temperature_unit: "c",
        track_cervical_mucus: 0,
        hide_sex_chip: 0,
        language_override: null,
        theme_override: null,
        encrypted_payload: encryptLocalDataRecord(
          localDataKey,
          { ...createDefaultProfileRecord(), lastPeriodStart: "2026-03-15" },
          buildLocalDataAad("profile_settings", "1"),
        ),
      },
    });
    const storage = createSQLiteAppStorage({
      legacyStorageSource: {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(false),
        readBootstrapState: jest.fn(),
        readProfileRecord: jest.fn(),
      },
      localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
      openDatabase: async () => inspected.database,
    });

    // Existing encrypted profile data survives the additive v13 -> v16 upgrade.
    await expect(storage.readProfileRecord()).resolves.toEqual(
      expect.objectContaining({ lastPeriodStart: "2026-03-15" }),
    );
    expect(inspected.state.hasPregnancyTables).toBe(true);
    expect(inspected.state.hasPostpartumTable).toBe(true);
    expect(inspected.state.hasScreeningTable).toBe(true);
    expect(inspected.state.userVersion).toBe(17);

    // The freshly created pregnancy repos are usable post-upgrade.
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_new", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_new" }),
    );

    // The freshly created postpartum repo is usable post-upgrade too.
    await storage.writePostpartumRecord(buildPostpartumRecord({ id: "postpartum_new" }));
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_new" }),
    );
  });

  function buildPostpartumRecord(
    overrides: Partial<PostpartumRecord> = {},
  ): PostpartumRecord {
    return {
      id: "postpartum_1",
      status: "active",
      startedAt: "2026-06-01",
      modeOfDelivery: "cesarean",
      endedAt: null,
      endReason: null,
      ...overrides,
    };
  }

  describe("the unreadable-entries notice", () => {
    const keyHex = "a".repeat(64);

    function remount(inspected: ReturnType<typeof createInspectableFakeDatabase>) {
      return createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
        openDatabase: async () => inspected.database,
      });
    }

    it("marks nothing on a launch that removes nothing", async () => {
      const { storage } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());

      await expect(storage.readUnreadableEntriesNotice()).resolves.toBeNull();
    });

    it("removes an active pregnancy record that no longer opens at launch and names it in the notice", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      expect(await storage.readActivePregnancy()).not.toBeNull();
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      const restarted = remount(inspected);

      await expect(restarted.readUnreadableEntriesNotice()).resolves.toEqual({
        entries: false,
        pregnancy: true,
        postpartum: false,
      });
      await expect(restarted.readActivePregnancy()).resolves.toBeNull();
      expect(inspected.state.pregnancyRecordsRows).toEqual([]);
    });

    it("removes an active pregnancy row whose payload was cleared and names it in the notice", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = null;

      const restarted = remount(inspected);

      await expect(restarted.readUnreadableEntriesNotice()).resolves.toEqual(
        expect.objectContaining({ pregnancy: true }),
      );
      expect(inspected.state.pregnancyRecordsRows).toEqual([]);
    });

    it("removes an active postpartum record that no longer opens at launch and names it in the notice", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePostpartumRecord(buildPostpartumRecord());
      inspected.state.postpartumRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      const restarted = remount(inspected);

      await expect(restarted.readUnreadableEntriesNotice()).resolves.toEqual({
        entries: false,
        pregnancy: false,
        postpartum: true,
      });
      await expect(restarted.readActivePostpartum()).resolves.toBeNull();
      expect(inspected.state.postpartumRecordsRows).toEqual([]);
    });

    it("removes kick, contraction and screening rows that no longer open and counts them as entries", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writeKickSession(buildKickSession({ id: "kick_1" }));
      inspected.state.kickSessionsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      inspected.state.contractionSessionsRows.push({
        id: "contraction_bad",
        day: "2026-05-01",
        encrypted_payload: TRUNCATED_ENVELOPE,
      });
      inspected.state.screeningResponsesRows.push({
        id: "screening_bad",
        day: "2026-05-01",
        encrypted_payload: TRUNCATED_ENVELOPE,
      });

      const restarted = remount(inspected);

      await expect(restarted.readUnreadableEntriesNotice()).resolves.toEqual({
        entries: true,
        pregnancy: false,
        postpartum: false,
      });
      expect(inspected.state.kickSessionsRows).toEqual([]);
      expect(inspected.state.contractionSessionsRows).toEqual([]);
      expect(inspected.state.screeningResponsesRows).toEqual([]);
    });

    it("keeps a pregnancy row that opens under its own binding but fails sanitize", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.readBootstrapState();
      inspected.state.pregnancyRecordsRows.push({
        id: "pregnancy_odd",
        status: "active",
        encrypted_payload: encryptLocalDataRecord(
          keyHex,
          { id: "pregnancy_odd", status: "active" },
          buildLocalDataAad("pregnancy_records", "pregnancy_odd"),
        ),
      });

      const restarted = remount(inspected);

      await expect(restarted.readActivePregnancy()).resolves.toBeNull();
      await expect(restarted.readUnreadableEntriesNotice()).resolves.toBeNull();
      expect(inspected.state.pregnancyRecordsRows.map((row) => row.id)).toEqual([
        "pregnancy_odd",
      ]);
    });

    it("commits the launch-time removal and its mark in one transaction", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      const statements: string[] = [];
      const tracked: LocalAppDatabase = {
        ...inspected.database,
        async execAsync(source) {
          statements.push(source);
          return inspected.database.execAsync(source);
        },
        async runAsync(source, ...params) {
          statements.push(source);
          return inspected.database.runAsync(source, ...params);
        },
      };
      const restarted = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(keyHex),
        openDatabase: async () => tracked,
      });

      await restarted.readBootstrapState();

      const removal = statements.findIndex((source) =>
        source.startsWith("DELETE FROM pregnancy_records WHERE id"),
      );
      const mark = statements.findIndex((source) =>
        source.includes("INSERT INTO unreadable_entries_notice"),
      );
      const begin = statements.lastIndexOf("BEGIN IMMEDIATE;", removal);
      const commit = statements.indexOf("COMMIT;", removal);
      expect(removal).toBeGreaterThan(-1);
      expect(begin).toBeGreaterThan(-1);
      expect(begin).toBeLessThan(removal);
      expect(mark).toBeGreaterThan(removal);
      expect(commit).toBeGreaterThan(mark);
    });

    it("keeps the mark across restarts until cleared, and a wipe clears it", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      await remount(inspected).readBootstrapState();

      const again = remount(inspected);
      await expect(again.readUnreadableEntriesNotice()).resolves.toEqual(
        expect.objectContaining({ pregnancy: true }),
      );
      await again.clearUnreadableEntriesNotice();
      await expect(again.readUnreadableEntriesNotice()).resolves.toBeNull();
      await expect(remount(inspected).readUnreadableEntriesNotice()).resolves.toBeNull();

      inspected.state.pregnancyRecordsRows.push({
        id: "pregnancy_bad",
        status: "active",
        encrypted_payload: TRUNCATED_ENVELOPE,
      });
      const marked = remount(inspected);
      await expect(marked.readUnreadableEntriesNotice()).resolves.not.toBeNull();
      await marked.clearAllLocalData();
      await expect(marked.readUnreadableEntriesNotice()).resolves.toBeNull();
    });

    it("merges a later removal into a mark not yet shown", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      await storage.writePostpartumRecord(buildPostpartumRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      await remount(inspected).readBootstrapState();
      inspected.state.postpartumRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      await expect(remount(inspected).readUnreadableEntriesNotice()).resolves.toEqual({
        entries: false,
        pregnancy: true,
        postpartum: true,
      });
    });

    it("removes and marks an active pregnancy record that stops opening after launch, on the read that skips it", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      await expect(storage.readActivePregnancy()).resolves.toBeNull();

      expect(inspected.state.pregnancyRecordsRows).toEqual([]);
      await expect(storage.readUnreadableEntriesNotice()).resolves.toEqual(
        expect.objectContaining({ pregnancy: true }),
      );
    });

    it("removes and marks a positive-test day that stops opening after launch, on the read that skips it", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writeDayLogRecord({
        ...createEmptyDayLogRecord("2026-04-01"),
        pregnancyTest: "positive",
      });
      await storage.writeDayLogRecord({
        ...createEmptyDayLogRecord("2026-04-02"),
        notes: "kept",
      });
      inspected.state.dayLogRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      const listed = await storage.listDayLogRecordsInRange("2026-04-01", "2026-04-30");

      expect(listed.map((record) => record.date)).toEqual(["2026-04-02"]);
      expect(inspected.state.dayLogRows).toHaveLength(1);
      await expect(storage.readUnreadableEntriesNotice()).resolves.toEqual({
        entries: true,
        pregnancy: false,
        postpartum: false,
      });
    });

    it("removes and marks a postpartum record that stops opening after launch, on the read that skips it", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePostpartumRecord(buildPostpartumRecord());
      inspected.state.postpartumRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      await expect(storage.listPostpartumRecords()).resolves.toEqual([]);

      expect(inspected.state.postpartumRecordsRows).toEqual([]);
      await expect(storage.readUnreadableEntriesNotice()).resolves.toEqual(
        expect.objectContaining({ postpartum: true }),
      );
    });

    it("does not rewrite a mark that already names the removed kind", async () => {
      const { storage, inspected } = createPregnancyStorage();
      for (const day of ["2026-04-01", "2026-04-02"]) {
        await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(day), notes: "lost" });
      }
      inspected.state.dayLogRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      await storage.listDayLogRecordsInRange("2026-04-01", "2026-04-30");
      const writes = jest.spyOn(inspected.database, "runAsync");
      inspected.state.dayLogRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      await expect(
        storage.listDayLogRecordsInRange("2026-04-01", "2026-04-30"),
      ).resolves.toEqual([]);

      expect(inspected.state.dayLogRows).toEqual([]);
      expect(
        writes.mock.calls.filter(([source]) =>
          source.includes("INSERT INTO unreadable_entries_notice"),
        ),
      ).toEqual([]);
      await expect(storage.readUnreadableEntriesNotice()).resolves.toEqual({
        entries: true,
        pregnancy: false,
        postpartum: false,
      });
    });

    it("reads a mark that stops opening as no notice", async () => {
      const { storage, inspected } = createPregnancyStorage();
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;
      await storage.readActivePregnancy();
      inspected.state.unreadableEntriesNoticeRow = {
        encrypted_payload: TRUNCATED_ENVELOPE,
      };

      await expect(storage.readUnreadableEntriesNotice()).resolves.toBeNull();
    });
  });

  it("round-trips postpartum records and stores outcome fields only in the encrypted payload", async () => {
    const { storage, inspected } = createPregnancyStorage();

    const ended = buildPostpartumRecord({
      id: "postpartum_ended",
      status: "ended",
      startedAt: "2026-06-01",
      modeOfDelivery: "cesarean",
      endedAt: "2026-07-20",
      endReason: "cycle_returned",
    });
    await storage.writePostpartumRecord(ended);

    // Recoverable via the repo (proving encryption, not omission).
    await expect(storage.listPostpartumRecords()).resolves.toEqual([ended]);

    const row = inspected.state.postpartumRecordsRows[0];
    expect(row?.encrypted_payload).toEqual(expect.any(String));
    // Sensitive fields live only in the AEAD payload; only the coarse status
    // enum is plaintext for the at-most-one-active selection.
    expect(row?.encrypted_payload).not.toContain("2026-06-01");
    expect(row?.encrypted_payload).not.toContain("cesarean");
    expect(row?.encrypted_payload).not.toContain("cycle_returned");
    expect(row?.status).toBe("ended");
  });

  it("round-trips the feeding status inside the encrypted postpartum payload only", async () => {
    const { storage, inspected } = createPregnancyStorage();
    const record = {
      ...buildPostpartumRecord({ id: "postpartum_feeding", startedAt: "2026-06-01" }),
      feedingStatus: [
        { since: "2026-06-01", status: "exclusive" as const },
        { since: "2026-07-15", status: "partial" as const },
      ],
    };
    await storage.writePostpartumRecord(record);

    await expect(storage.readActivePostpartum()).resolves.toEqual(record);
    const row = inspected.state.postpartumRecordsRows[0] as Record<string, unknown>;
    expect(Object.keys(row).sort()).toEqual(["encrypted_payload", "id", "status"]);
    expect(row.encrypted_payload).not.toContain("exclusive");
    expect(row.encrypted_payload).not.toContain("2026-07-15");
  });

  it("drops a postpartum row whose ciphertext was copied from a different postpartum id (AAD fail-closed)", async () => {
    const { storage, inspected } = createPregnancyStorage();

    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_a", status: "ended", endedAt: "2026-06-20", endReason: "manual" }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_b", status: "ended", endedAt: "2026-07-20", endReason: "manual" }),
    );

    const rowA = inspected.state.postpartumRecordsRows.find(
      (row) => row.id === "postpartum_a",
    );
    const rowB = inspected.state.postpartumRecordsRows.find(
      (row) => row.id === "postpartum_b",
    );
    if (!rowA || !rowB) {
      throw new Error("expected two postpartum rows persisted");
    }
    // AAD binds ("postpartum_records", id); decrypting A's blob under B's id
    // fails the auth tag, so the swapped row is dropped rather than surfaced.
    rowB.encrypted_payload = rowA.encrypted_payload ?? null;

    const records = await storage.listPostpartumRecords();
    expect(records).toHaveLength(1);
    expect(records[0]?.id).toBe("postpartum_a");
  });

  it("enforces the at-most-one-active postpartum invariant", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "active" }),
    );
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_1" }),
    );

    // A second, different active record is rejected.
    await expect(
      storage.writePostpartumRecord(
        buildPostpartumRecord({ id: "postpartum_2", status: "active" }),
      ),
    ).rejects.toThrow("another postpartum is already active");

    // Updating the SAME active record still succeeds.
    await expect(
      storage.writePostpartumRecord(
        buildPostpartumRecord({ id: "postpartum_1", status: "active", modeOfDelivery: "vaginal" }),
      ),
    ).resolves.toBeUndefined();

    // Ending it, then starting a new one, succeeds.
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "ended", endedAt: "2026-07-01", endReason: "manual" }),
    );
    await expect(
      storage.writePostpartumRecord(
        buildPostpartumRecord({ id: "postpartum_3", status: "active" }),
      ),
    ).resolves.toBeUndefined();
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_3" }),
    );
    await expect(storage.listPostpartumRecords()).resolves.toHaveLength(2);
  });

  it("wipes the postpartum table on destructive local reset and leaves it usable", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "active" }),
    );

    await storage.clearAllLocalData();

    await expect(storage.readActivePostpartum()).resolves.toBeNull();
    await expect(storage.listPostpartumRecords()).resolves.toEqual([]);

    // Usable after reset (same connection, no reopen).
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_after", status: "active" }),
    );
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_after" }),
    );
  });

  it("deleteAllPostpartumData clears the postpartum table but leaves pregnancy + other data intact", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_ended", status: "ended", endedAt: "2026-06-01", endReason: "birth" }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "active" }),
    );

    await storage.deleteAllPostpartumData();

    // Postpartum is empty.
    await expect(storage.readActivePostpartum()).resolves.toBeNull();
    await expect(storage.listPostpartumRecords()).resolves.toEqual([]);

    // Pregnancy + day-log data outside the postpartum table are untouched.
    await expect(storage.listPregnancyRecords()).resolves.toHaveLength(1);
    await expect(storage.readDayLogRecord("2026-03-17")).resolves.toEqual(
      expect.objectContaining({ date: "2026-03-17", isPeriod: true }),
    );
  });

  function buildScreeningResponse(
    overrides: Partial<ScreeningResponse> = {},
  ): ScreeningResponse {
    return {
      id: "screening_1",
      date: "2026-07-01",
      instrument: "epds",
      answers: [1, 2, 0, 3, 1, 0, 2, 1, 0, 0],
      score: 10,
      selfHarmFlag: false,
      ...overrides,
    };
  }

  it("round-trips screening responses and stores answers/score only in the encrypted payload", async () => {
    const { storage, inspected } = createPregnancyStorage();

    // A response with a non-zero item 10 so both the answers and the derived
    // self-harm flag are on the line for the plaintext-leak check.
    const flagged = buildScreeningResponse({
      id: "screening_flagged",
      date: "2026-07-05",
      answers: [1, 2, 0, 3, 1, 0, 2, 1, 0, 2],
      score: 12,
      selfHarmFlag: true,
    });
    await storage.writeScreeningResponse(flagged);

    // Recoverable via the repo (proving encryption, not omission).
    await expect(storage.listScreeningResponses()).resolves.toEqual([flagged]);

    const row = inspected.state.screeningResponsesRows[0];
    expect(row?.encrypted_payload).toEqual(expect.any(String));
    // The per-item answers, the score, and the self-harm flag live ONLY in the
    // AEAD payload — the plaintext structure never leaks. The single plaintext
    // column is the coarse completion day, used for ordering / cadence.
    expect(JSON.stringify(row)).not.toContain("answers");
    expect(JSON.stringify(row)).not.toContain("selfHarmFlag");
    expect(JSON.stringify(row)).not.toContain("score");
    expect(row?.day).toBe("2026-07-05");
  });

  it("recomputes a persisted score that disagrees with the stored answers on read", async () => {
    const { storage } = createPregnancyStorage();

    // A caller (or a drifted older write) hands a wrong stored score/flag; the
    // write sanitizes and the read corrects — history integrity beats stored
    // values. answers sum to 10 with item 10 non-zero.
    await storage.writeScreeningResponse(
      buildScreeningResponse({
        id: "screening_drifted",
        answers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3],
        score: 0,
        selfHarmFlag: false,
      }),
    );

    const [stored] = await storage.listScreeningResponses();
    expect(stored?.score).toBe(3);
    expect(stored?.selfHarmFlag).toBe(true);
  });

  it("drops a screening row whose ciphertext was copied from a different id (AAD fail-closed)", async () => {
    const { storage, inspected } = createPregnancyStorage();

    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_a", date: "2026-06-01" }),
    );
    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_b", date: "2026-07-01" }),
    );

    const rowA = inspected.state.screeningResponsesRows.find(
      (row) => row.id === "screening_a",
    );
    const rowB = inspected.state.screeningResponsesRows.find(
      (row) => row.id === "screening_b",
    );
    if (!rowA || !rowB) {
      throw new Error("expected two screening rows persisted");
    }
    // AAD binds ("screening_responses", id); decrypting A's blob under B's id
    // fails the auth tag, so the swapped row is dropped rather than surfaced.
    rowB.encrypted_payload = rowA.encrypted_payload ?? null;

    const responses = await storage.listScreeningResponses();
    expect(responses).toHaveLength(1);
    expect(responses[0]?.id).toBe("screening_a");
  });

  it("wipes the screening table on destructive local reset and leaves it usable", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writeScreeningResponse(buildScreeningResponse());

    await storage.clearAllLocalData();

    await expect(storage.listScreeningResponses()).resolves.toEqual([]);

    // Usable after reset (same connection, no reopen).
    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_after" }),
    );
    await expect(storage.listScreeningResponses()).resolves.toEqual([
      expect.objectContaining({ id: "screening_after" }),
    ]);
  });

  it("deleteAllScreeningData clears screening but leaves postpartum + other data intact (separate sensitive classes)", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-17"),
      isPeriod: true,
      cycleStart: true,
    });
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "active" }),
    );
    await storage.writeScreeningResponse(buildScreeningResponse());

    await storage.deleteAllScreeningData();

    // Screening is empty...
    await expect(storage.listScreeningResponses()).resolves.toEqual([]);
    // ...but the postpartum record and day-log data are untouched — screening
    // is deleted only via its own explicit action.
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_1" }),
    );
    await expect(storage.readDayLogRecord("2026-03-17")).resolves.toEqual(
      expect.objectContaining({ date: "2026-03-17", isPeriod: true }),
    );
  });

  it("deleteAllPostpartumData does NOT delete screening data (screening is a separate class)", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_1", status: "active" }),
    );
    await storage.writeScreeningResponse(buildScreeningResponse());

    await storage.deleteAllPostpartumData();

    // Postpartum is gone, but the screening response survives — the two
    // sensitive classes are never coupled.
    await expect(storage.readActivePostpartum()).resolves.toBeNull();
    await expect(storage.listScreeningResponses()).resolves.toEqual([
      expect.objectContaining({ id: "screening_1" }),
    ]);
  });

  it("allows a new active record once the previous one has ended", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_old",
        status: "ended",
        startedAt: "2025-01-05",
        endedAt: "2025-09-20",
        endReason: "birth",
      }),
    );
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_new", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_new" }),
    );

    await storage.writePostpartumRecord(
      buildPostpartumRecord({
        id: "postpartum_old",
        status: "ended",
        startedAt: "2025-09-20",
        endedAt: "2025-12-01",
        endReason: "cycle_returned",
      }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_new", status: "active" }),
    );
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_new" }),
    );
  });

  it("rejects a write that fails sanitize on every pregnancy-data class", async () => {
    const { storage, inspected } = createPregnancyStorage();

    await expect(
      storage.writePregnancyRecord(buildPregnancyRecord({ id: "  " })),
    ).rejects.toThrow("writePregnancyRecord: record failed sanitize");
    await expect(
      storage.writeKickSession(buildKickSession({ date: "not-a-date" })),
    ).rejects.toThrow("writeKickSession: session failed sanitize");
    await expect(
      storage.writeContractionSession(buildContractionSession({ id: "" })),
    ).rejects.toThrow("writeContractionSession: session failed sanitize");
    await expect(
      storage.writePostpartumRecord(
        buildPostpartumRecord({ startedAt: "not-a-date" }),
      ),
    ).rejects.toThrow("writePostpartumRecord: record failed sanitize");
    await expect(
      storage.writeScreeningResponse(
        buildScreeningResponse({
          answers: [1] as unknown as ScreeningResponse["answers"],
        }),
      ),
    ).rejects.toThrow("writeScreeningResponse: response failed sanitize");

    // Nothing reached any table.
    expect(inspected.state.pregnancyRecordsRows).toHaveLength(0);
    expect(inspected.state.kickSessionsRows).toHaveLength(0);
    expect(inspected.state.contractionSessionsRows).toHaveLength(0);
    expect(inspected.state.postpartumRecordsRows).toHaveLength(0);
    expect(inspected.state.screeningResponsesRows).toHaveLength(0);
  });

  it("skips rows whose encrypted payload is missing instead of surfacing partial data", async () => {
    const { storage, inspected } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_ok",
        status: "ended",
        endedAt: "2026-08-01",
        endReason: "birth",
      }),
    );
    // A writer with database-file access can leave a row with a NULL payload;
    // every decode path must drop it rather than surface partial data.
    inspected.state.pregnancyRecordsRows.push({
      id: "pregnancy_null",
      status: "active",
      encrypted_payload: null,
    });
    inspected.state.kickSessionsRows.push({
      id: "kick_null",
      day: "2026-07-01",
      encrypted_payload: null,
    });
    // Not just NULL: a corrupted ciphertext must fail decryption and be
    // dropped the same way.
    inspected.state.kickSessionsRows.push({
      id: "kick_garbage",
      day: "2026-07-02",
      encrypted_payload: "not-a-ciphertext",
    });
    inspected.state.contractionSessionsRows.push({
      id: "contraction_null",
      day: "2026-07-01",
      encrypted_payload: null,
    });
    inspected.state.postpartumRecordsRows.push({
      id: "postpartum_null",
      status: "active",
      encrypted_payload: null,
    });
    inspected.state.screeningResponsesRows.push({
      id: "screening_null",
      day: "2026-07-01",
      encrypted_payload: null,
    });

    await expect(storage.listPregnancyRecords()).resolves.toEqual([
      expect.objectContaining({ id: "pregnancy_ok" }),
    ]);
    // The NULL-payload row claims to be active; the read must not trust the
    // plaintext status column alone.
    await expect(storage.readActivePregnancy()).resolves.toBeNull();
    await expect(storage.listKickSessions()).resolves.toEqual([]);
    await expect(storage.listContractionSessions()).resolves.toEqual([]);
    await expect(storage.listPostpartumRecords()).resolves.toEqual([]);
    await expect(storage.readActivePostpartum()).resolves.toBeNull();
    await expect(storage.listScreeningResponses()).resolves.toEqual([]);

    // A stale undecodable "active" row must not block starting a new record:
    // the write-path conflict check ignores rows that fail to decode.
    await storage.writePregnancyRecord(
      buildPregnancyRecord({ id: "pregnancy_fresh", status: "active" }),
    );
    await expect(storage.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: "pregnancy_fresh" }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({ id: "postpartum_fresh", status: "active" }),
    );
    await expect(storage.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: "postpartum_fresh" }),
    );
  });

  it("orders every list by its date field with id as the tie-breaker", async () => {
    const { storage } = createPregnancyStorage();

    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_b",
        status: "ended",
        startedAt: "2026-01-05",
        endedAt: "2026-08-01",
        endReason: "birth",
      }),
    );
    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_a",
        status: "ended",
        startedAt: "2026-01-05",
        endedAt: "2026-08-01",
        endReason: "birth",
      }),
    );
    await storage.writePregnancyRecord(
      buildPregnancyRecord({
        id: "pregnancy_c",
        status: "ended",
        startedAt: "2025-03-01",
        endedAt: "2025-11-20",
        endReason: "birth",
      }),
    );
    await expect(storage.listPregnancyRecords()).resolves.toEqual([
      expect.objectContaining({ id: "pregnancy_c" }),
      expect.objectContaining({ id: "pregnancy_a" }),
      expect.objectContaining({ id: "pregnancy_b" }),
    ]);

    await storage.writeKickSession(
      buildKickSession({ id: "kick_b", date: "2026-07-10" }),
    );
    await storage.writeKickSession(
      buildKickSession({ id: "kick_a", date: "2026-07-10" }),
    );
    await expect(storage.listKickSessions()).resolves.toEqual([
      expect.objectContaining({ id: "kick_a" }),
      expect.objectContaining({ id: "kick_b" }),
    ]);
    // Upper range bound filters out later days.
    await expect(
      storage.listKickSessions(undefined, "2026-07-05"),
    ).resolves.toEqual([]);

    await storage.writeContractionSession(
      buildContractionSession({ id: "contraction_b", date: "2026-08-10" }),
    );
    await storage.writeContractionSession(
      buildContractionSession({ id: "contraction_a", date: "2026-08-10" }),
    );
    await expect(storage.listContractionSessions()).resolves.toEqual([
      expect.objectContaining({ id: "contraction_a" }),
      expect.objectContaining({ id: "contraction_b" }),
    ]);

    await storage.writePostpartumRecord(
      buildPostpartumRecord({
        id: "postpartum_b",
        status: "ended",
        startedAt: "2026-06-01",
        endedAt: "2026-07-15",
        endReason: "cycle_returned",
      }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({
        id: "postpartum_a",
        status: "ended",
        startedAt: "2026-06-01",
        endedAt: "2026-07-15",
        endReason: "cycle_returned",
      }),
    );
    await storage.writePostpartumRecord(
      buildPostpartumRecord({
        id: "postpartum_c",
        status: "ended",
        startedAt: "2025-01-10",
        endedAt: "2025-03-01",
        endReason: "cycle_returned",
      }),
    );
    await expect(storage.listPostpartumRecords()).resolves.toEqual([
      expect.objectContaining({ id: "postpartum_c" }),
      expect.objectContaining({ id: "postpartum_a" }),
      expect.objectContaining({ id: "postpartum_b" }),
    ]);

    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_b", date: "2026-07-01" }),
    );
    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_a", date: "2026-07-01" }),
    );
    await storage.writeScreeningResponse(
      buildScreeningResponse({ id: "screening_c", date: "2026-06-01" }),
    );
    await expect(storage.listScreeningResponses()).resolves.toEqual([
      expect.objectContaining({ id: "screening_c" }),
      expect.objectContaining({ id: "screening_a" }),
      expect.objectContaining({ id: "screening_b" }),
    ]);
  });

  describe("hydrate and erase robustness", () => {
    const localDataKey = "a".repeat(64);

    function trackStatements(database: LocalAppDatabase, failOn?: (source: string) => boolean) {
      const statements: string[] = [];
      const tracked: LocalAppDatabase = {
        ...database,
        execAsync: (source) => {
          statements.push(source);
          return database.execAsync(source);
        },
        getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
          database.getFirstAsync<T>(source, ...params),
        getAllAsync: <T,>(source: string, ...params: unknown[]) =>
          database.getAllAsync<T>(source, ...params),
        runAsync: (source: string, ...params: unknown[]) => {
          statements.push(source);
          if (failOn?.(source)) {
            return Promise.reject(new Error("simulated write failure"));
          }
          return database.runAsync(source, ...params);
        },
      };
      return { tracked, statements };
    }

    function legacySourceWithData() {
      return {
        clear: jest.fn().mockResolvedValue(undefined),
        hasData: jest.fn().mockResolvedValue(true),
        readBootstrapState: jest.fn().mockResolvedValue({
          hasCompletedOnboarding: true,
          profileVersion: 3,
          incompleteOnboardingStep: null,
        }),
        readProfileRecord: jest.fn().mockResolvedValue({
          ...createDefaultProfileRecord(),
          lastPeriodStart: "2026-03-14",
          cycleLength: 31,
        }),
      };
    }

    function encryptedBootstrapRow(state = createDefaultBootstrapState()) {
      return {
        has_completed_onboarding: 0,
        profile_version: 1,
        incomplete_onboarding_step: null,
        encrypted_payload: encryptLocalDataRecord(
          localDataKey,
          state,
          buildLocalDataAad("bootstrap_state", "1"),
        ),
      };
    }

    it("migrates only the legacy bootstrap when the stored profile row already authenticates", async () => {
      const legacy = legacySourceWithData();
      const inspected = createInspectableFakeDatabase();
      const first = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });
      await first.readProfileRecord();
      inspected.state.bootstrapRow = null;

      const second = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(second.readBootstrapState()).resolves.toEqual({
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      });
      await expect(second.readProfileRecord()).resolves.toEqual(
        createDefaultProfileRecord(),
      );
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });

    it("migrates the legacy profile when an earlier launch was killed after only the bootstrap row was written", async () => {
      const legacy = legacySourceWithData();
      const storedBootstrap = {
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      };
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow(storedBootstrap),
      });
      const storage = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(storage.readProfileRecord()).resolves.toEqual(
        expect.objectContaining({ lastPeriodStart: "2026-03-14", cycleLength: 31 }),
      );
      await expect(storage.readBootstrapState()).resolves.toEqual(storedBootstrap);
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });

    it("clears leftover legacy plaintext when both encrypted rows already exist", async () => {
      const legacy = legacySourceWithData();
      const inspected = createInspectableFakeDatabase();
      const first = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });
      await first.readProfileRecord();

      const second = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(second.readProfileRecord()).resolves.toEqual(
        createDefaultProfileRecord(),
      );
      expect(legacy.readProfileRecord).not.toHaveBeenCalled();
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });

    it("writes the legacy bootstrap and profile rows inside one transaction and rolls both back on failure", async () => {
      const legacy = legacySourceWithData();
      const inspected = createInspectableFakeDatabase();
      const { tracked, statements } = trackStatements(inspected.database, (source) =>
        source.includes("INSERT INTO profile_settings"),
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await expect(storage.readProfileRecord()).rejects.toThrow(
        "simulated write failure",
      );
      const begin = statements.indexOf("BEGIN IMMEDIATE;");
      expect(begin).toBeGreaterThanOrEqual(0);
      expect(statements.slice(begin)).toEqual([
        "BEGIN IMMEDIATE;",
        expect.stringContaining("INSERT INTO bootstrap_state"),
        expect.stringContaining("INSERT INTO profile_settings"),
        "ROLLBACK;",
      ]);
      expect(legacy.clear).not.toHaveBeenCalled();
    });

    // Models a connection that stays inside a transaction whose ROLLBACK
    // failed: every later BEGIN fails as nested until a ROLLBACK succeeds.
    function withStickyTransaction(
      database: LocalAppDatabase,
      failRunOnce: (source: string) => Error | null,
    ) {
      const statements: string[] = [];
      let transactionOpen = false;
      let failNextRollback = false;
      let runFailed = false;
      const tracked: LocalAppDatabase = {
        ...database,
        execAsync: (source) => {
          statements.push(source);
          if (source === "BEGIN IMMEDIATE;") {
            if (transactionOpen) {
              return Promise.reject(new Error("cannot start a transaction within a transaction"));
            }
            transactionOpen = true;
          } else if (source === "ROLLBACK;") {
            if (failNextRollback) {
              failNextRollback = false;
              return Promise.reject(new Error("simulated rollback failure"));
            }
            if (!transactionOpen) {
              return Promise.reject(new Error("cannot rollback - no transaction is active"));
            }
            transactionOpen = false;
          } else if (source === "COMMIT;") {
            transactionOpen = false;
          }
          return database.execAsync(source);
        },
        getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
          database.getFirstAsync<T>(source, ...params),
        getAllAsync: <T,>(source: string, ...params: unknown[]) =>
          database.getAllAsync<T>(source, ...params),
        runAsync: (source: string, ...params: unknown[]) => {
          statements.push(source);
          const failure = runFailed ? null : failRunOnce(source);
          if (failure) {
            runFailed = true;
            failNextRollback = true;
            return Promise.reject(failure);
          }
          return database.runAsync(source, ...params);
        },
      };
      return { tracked, statements };
    }

    it("rolls back a legacy migration left open by a failed ROLLBACK before the hydrate retry", async () => {
      const legacy = legacySourceWithData();
      const inspected = createInspectableFakeDatabase();
      const { tracked, statements } = withStickyTransaction(inspected.database, (source) =>
        source.includes("INSERT INTO profile_settings")
          ? new Error("NativeDatabase.execAsync has been rejected")
          : null,
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await expect(storage.readProfileRecord()).resolves.toEqual(
        expect.objectContaining({ lastPeriodStart: "2026-03-14", cycleLength: 31 }),
      );
      const firstBegin = statements.indexOf("BEGIN IMMEDIATE;");
      const secondBegin = statements.indexOf("BEGIN IMMEDIATE;", firstBegin + 1);
      expect(statements.slice(firstBegin, secondBegin).filter((s) => s === "ROLLBACK;")).toEqual([
        "ROLLBACK;",
        "ROLLBACK;",
      ]);
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });

    it("rolls back a key-mismatch wipe left open by a failed ROLLBACK before the next hydrate", async () => {
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow({
          hasCompletedOnboarding: true,
          profileVersion: 3,
          incompleteOnboardingStep: null,
        }),
      });
      const { tracked } = withStickyTransaction(inspected.database, (source) =>
        source.startsWith("DELETE FROM") ? new Error("simulated wipe failure") : null,
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore("b".repeat(64)),
        openDatabase: async () => tracked,
      });

      await expect(storage.readBootstrapState()).rejects.toThrow("simulated wipe failure");
      await expect(storage.readBootstrapState()).resolves.toEqual(
        createDefaultBootstrapState(),
      );
    });

    it("reads the local-data key once per launch across hydrate and later operations", async () => {
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow({
          hasCompletedOnboarding: true,
          profileVersion: 3,
          incompleteOnboardingStep: null,
        }),
      });
      const localDataKeyStore = createFakeLocalDataKeyStore("a".repeat(64));
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore,
        openDatabase: async () => inspected.database,
      });

      await storage.readBootstrapState();
      await storage.readProfileRecord();
      await storage.readBootstrapState();

      expect(localDataKeyStore.readLocalDataKey).toHaveBeenCalledTimes(1);
    });

    it("keeps data written after a first-operation Clear data across the next launch", async () => {
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow({
          hasCompletedOnboarding: true,
          profileVersion: 3,
          incompleteOnboardingStep: null,
        }),
      });
      const localDataKeyStore = createFakeLocalDataKeyStore("a".repeat(64));
      const mount = () =>
        createSQLiteAppStorage({
          legacyStorageSource: createInertLegacySource(),
          localDataKeyStore,
          openDatabase: async () => inspected.database,
        });
      const written = {
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      };

      const storage = mount();
      await storage.clearAllLocalData();
      await storage.writeBootstrapState(written);

      expect(await localDataKeyStore.readLocalDataKey()).not.toBe("a".repeat(64));
      await expect(mount().readBootstrapState()).resolves.toEqual(written);
    });

    it("resets once on a key mismatch at launch, without a second wipe", async () => {
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow({
          hasCompletedOnboarding: true,
          profileVersion: 3,
          incompleteOnboardingStep: null,
        }),
      });
      const executed: string[] = [];
      const logged: LocalAppDatabase = {
        ...inspected.database,
        runAsync: async (source, ...params) => {
          executed.push(source);
          return inspected.database.runAsync(source, ...params);
        },
      };
      const localDataKeyStore = createFakeLocalDataKeyStore("b".repeat(64));
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore,
        openDatabase: async () => logged,
      });

      await expect(storage.readBootstrapState()).resolves.toEqual(
        createDefaultBootstrapState(),
      );
      await storage.readProfileRecord();

      expect(localDataKeyStore.readLocalDataKey).toHaveBeenCalledTimes(1);
      expect(localDataKeyStore.writeLocalDataKey).toHaveBeenCalledTimes(1);
      expect(
        executed.filter((source) => source === "DELETE FROM day_logs;"),
      ).toHaveLength(1);
    });

    it("drops a managed billing cache row that does not authenticate at hydrate and reseeds the default", async () => {
      const storedBootstrap = {
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      };
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: encryptedBootstrapRow(storedBootstrap),
        hasManagedBillingCacheTable: true,
        userVersion: 13,
        managedBillingCacheRow: {
          encrypted_payload: encryptLocalDataRecord(
            "b".repeat(64),
            { snapshot: null, dismissedOfferIDs: ["offer_1"] },
            buildLocalDataAad("managed_billing_cache", "1"),
          ),
        },
      });
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
        snapshot: null,
        dismissedOfferIDs: [],
      });
      // The authenticating bootstrap row proves the key, so only the billing
      // row is dropped rather than every table being reset.
      await expect(storage.readBootstrapState()).resolves.toEqual(storedBootstrap);
      expect(inspected.state.managedBillingCacheRow?.encrypted_payload).toEqual(
        expect.any(String),
      );
      await storage.writeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: ["offer_2"],
      });
      await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
        snapshot: null,
        dismissedOfferIDs: ["offer_2"],
      });
    });

    it("resolves the default managed billing cache when the row is corrupted after hydrate", async () => {
      const inspected = createInspectableFakeDatabase({
        hasManagedBillingCacheTable: true,
        userVersion: 13,
      });
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });
      await storage.writeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: ["offer_1"],
      });

      inspected.state.managedBillingCacheRow = { encrypted_payload: TRUNCATED_ENVELOPE };

      await expect(storage.readManagedBillingCacheRecord()).resolves.toEqual({
        snapshot: null,
        dismissedOfferIDs: [],
      });
    });

    it("leaves day-log and symptom rows already under their opaque key untouched at hydrate", async () => {
      const inspected = createInspectableFakeDatabase();
      const first = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });
      await first.writeDayLogRecord({
        ...createEmptyDayLogRecord("2026-03-10"),
        isPeriod: true,
      });

      const { tracked, statements } = trackStatements(inspected.database);
      const second = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await expect(second.readDayLogRecord("2026-03-10")).resolves.toEqual(
        expect.objectContaining({ date: "2026-03-10", isPeriod: true }),
      );
      expect(
        statements.filter(
          (source) =>
            source.includes("INSERT INTO day_logs") ||
            source.includes("INSERT INTO symptoms"),
        ),
      ).toEqual([]);
    });

    it("erases the pregnancy tables inside one transaction and rolls back when a DELETE fails", async () => {
      const { storage: seeded, inspected } = createPregnancyStorage();
      await seeded.writePregnancyRecord(
        buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
      );
      await seeded.writeKickSession(buildKickSession({ id: "kick_1" }));

      const { tracked, statements } = trackStatements(inspected.database, (source) =>
        source === "DELETE FROM kick_sessions;",
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await expect(storage.deleteAllPregnancyData()).rejects.toThrow(
        "simulated write failure",
      );
      expect(statements.slice(statements.lastIndexOf("BEGIN IMMEDIATE;"))).toEqual([
        "BEGIN IMMEDIATE;",
        "DELETE FROM pregnancy_records;",
        "DELETE FROM kick_sessions;",
        "ROLLBACK;",
      ]);
    });

    it("commits the pregnancy erase as one transaction", async () => {
      const { storage: seeded, inspected } = createPregnancyStorage();
      await seeded.writePregnancyRecord(
        buildPregnancyRecord({ id: "pregnancy_1", status: "active" }),
      );
      const { tracked, statements } = trackStatements(inspected.database);
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await storage.deleteAllPregnancyData();

      expect(statements.slice(statements.lastIndexOf("BEGIN IMMEDIATE;"))).toEqual([
        "BEGIN IMMEDIATE;",
        "DELETE FROM pregnancy_records;",
        "DELETE FROM kick_sessions;",
        "DELETE FROM contraction_sessions;",
        "COMMIT;",
      ]);
      await expect(storage.listPregnancyRecords()).resolves.toEqual([]);
    });

    it("rolls back a pregnancy erase left open by a failed ROLLBACK before the next operation", async () => {
      const { storage: seeded, inspected } = createPregnancyStorage();
      await seeded.writeKickSession(buildKickSession({ id: "kick_1" }));
      let failRollback = true;
      const { tracked, statements } = trackStatements(
        {
          ...inspected.database,
          execAsync: (source) => {
            if (source === "ROLLBACK;" && failRollback) {
              failRollback = false;
              return Promise.reject(new Error("simulated rollback failure"));
            }
            return inspected.database.execAsync(source);
          },
        },
        (source) => source === "DELETE FROM kick_sessions;",
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });

      await expect(storage.deleteAllPregnancyData()).rejects.toThrow(
        "simulated write failure",
      );
      const afterFailure = statements.length;
      await storage.listKickSessions();

      expect(statements[afterFailure]).toBe("ROLLBACK;");
    });

    it("rolls back a read-time removal left open by a failed ROLLBACK before the next operation", async () => {
      const inspected = createInspectableFakeDatabase();
      let failRollback = true;
      const { tracked, statements } = trackStatements(
        {
          ...inspected.database,
          execAsync: (source) => {
            if (source === "ROLLBACK;" && failRollback) {
              failRollback = false;
              return Promise.reject(new Error("simulated rollback failure"));
            }
            return inspected.database.execAsync(source);
          },
        },
        (source) => source.startsWith("DELETE FROM pregnancy_records WHERE id"),
      );
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => tracked,
      });
      await storage.writePregnancyRecord(buildPregnancyRecord());
      inspected.state.pregnancyRecordsRows[0]!.encrypted_payload = TRUNCATED_ENVELOPE;

      await expect(storage.readActivePregnancy()).resolves.toBeNull();
      const afterFailure = statements.length;
      await storage.listKickSessions();

      expect(statements[afterFailure]).toBe("ROLLBACK;");
      await expect(storage.readUnreadableEntriesNotice()).resolves.toBeNull();
    });

    it("reads an empty-payload COUNT that returns no row as nothing to remove", async () => {
      const inspected = createInspectableFakeDatabase();
      const storage = createSQLiteAppStorage({
        legacyStorageSource: createInertLegacySource(),
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => ({
          ...inspected.database,
          getFirstAsync: <T,>(source: string, ...params: unknown[]) =>
            source.includes("WHERE encrypted_payload IS NULL")
              ? Promise.resolve(null)
              : inspected.database.getFirstAsync<T>(source, ...params),
        }),
      });

      await storage.readBootstrapState();

      await expect(storage.readUnreadableEntriesNotice()).resolves.toBeNull();
    });

    it("migrates the legacy bootstrap when the stored bootstrap row does not authenticate", async () => {
      const legacy = legacySourceWithData();
      const inspected = createInspectableFakeDatabase({
        bootstrapRow: {
          has_completed_onboarding: 0,
          profile_version: 1,
          incomplete_onboarding_step: null,
          encrypted_payload: TRUNCATED_ENVELOPE,
        },
      });
      const storage = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(storage.readBootstrapState()).resolves.toEqual({
        hasCompletedOnboarding: true,
        profileVersion: 3,
        incompleteOnboardingStep: null,
      });
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });

    it("keeps hydrating when clearing the legacy source fails", async () => {
      const legacy = {
        ...legacySourceWithData(),
        clear: jest.fn().mockRejectedValue(new Error("simulated clear failure")),
      };
      const inspected = createInspectableFakeDatabase();
      const storage = createSQLiteAppStorage({
        legacyStorageSource: legacy,
        localDataKeyStore: createFakeLocalDataKeyStore(localDataKey),
        openDatabase: async () => inspected.database,
      });

      await expect(storage.readProfileRecord()).resolves.toEqual(
        expect.objectContaining({ lastPeriodStart: "2026-03-14" }),
      );
      expect(legacy.clear).toHaveBeenCalledTimes(1);
    });
  });
});
