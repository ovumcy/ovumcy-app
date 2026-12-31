import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { PartnerSharedProjectionPayload } from "../models/partner-share";
import { createPostpartumRecord, type PostpartumRecord } from "../models/postpartum";
import type { PregnancyRecord } from "../models/pregnancy";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { buildPregnancySpans } from "./cycle-history-records";
import { buildCurrentCycleProjection, buildCycleHistorySummary } from "./cycle-history-service";
import { endedPostpartum, endedPregnancy } from "../test/birth-records";
import {
  createPartnerShareSecretStore,
  PartnerShareStoreClearedError,
  type PartnerShareSecretStore,
} from "../security/partner-share-secret-store";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import * as managedPartnerAccessService from "./managed-partner-access-service";
import * as managedPremiumFeaturesService from "./managed-premium-features-service";
import * as managedPartnerShareService from "./managed-partner-share-service";
import {
  isManagedPartnerProjectionPushBackedOff,
  resetManagedPartnerProjectionPushBackoff,
} from "./managed-partner-projection-backoff";
import * as partnerSharedProjectionService from "./partner-shared-projection-service";
import { syncManagedPartnerSharedProjections } from "./managed-partner-share-sync-service";
import * as syncSetupService from "../sync/sync-setup-service";
import { DATA_SHARING_CONSENT_REVISION } from "./data-sharing-consent-service";

const FIXED_NOW = new Date("2026-03-20T08:00:00.000Z");

const GRANT_KEY_HEX = "ab".repeat(32);

// An owner's store as it is before the first push: two shares, nothing sent yet.
function createStoreStub(): PartnerShareSecretStore {
  const ownerKey = (sourceInviteID: string) => ({
    keyHex: GRANT_KEY_HEX,
    rotatedAtISO: FIXED_NOW.toISOString(),
    sourceInviteID,
    role: "owner",
    accountID: "owner-1",
  });
  let item: string | null = JSON.stringify({
    grantKeysByGrantID: { "grant-1": ownerKey("invite-1"), "grant-2": ownerKey("invite-2") },
  });
  return createPartnerShareSecretStore({
    deleteItem: async () => undefined,
    getItem: async () => item,
    setItem: async (_key, value) => {
      item = value;
    },
  });
}

function mockLiveBilling(partnerAccess: boolean) {
  return jest
    .spyOn(managedPremiumFeaturesService, "loadManagedBillingSnapshot")
    .mockResolvedValue({ premiumFeatures: { partnerAccess } } as never);
}

function consentedManagedPreferences() {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    dataSharingConsent: {
      partner_share: {
        revision: DATA_SHARING_CONSENT_REVISION,
        givenAt: FIXED_NOW.toISOString(),
      },
    },
  };
}

describe("syncManagedPartnerSharedProjections", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["no partner-share consent", {}],
    ["a consent for an older revision", { partner_share: { revision: "2000-01-01", givenAt: FIXED_NOW.toISOString() } }],
    ["only a sync consent", { managed_sync: { revision: DATA_SHARING_CONSENT_REVISION, givenAt: FIXED_NOW.toISOString() } }],
  ])("pushes nothing and makes no request with %s", async (_label, dataSharingConsent) => {
    jest.spyOn(syncSetupService, "loadSyncSetupState").mockResolvedValue({
      hasAuthSession: true,
      preferences: { ...consentedManagedPreferences(), dataSharingConsent },
    } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
    const premiumSpy = jest.spyOn(managedPremiumFeaturesService, "loadManagedBillingSnapshot");
    const accessSpy = jest.spyOn(managedPartnerAccessService, "loadManagedPartnerAccess");
    const uploadSpy = jest.spyOn(managedPartnerShareService, "uploadManagedPartnerProjection");

    await expect(
      syncManagedPartnerSharedProjections(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(),
        createStoreStub(),
        FIXED_NOW,
      ),
    ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });

    expect(premiumSpy).not.toHaveBeenCalled();
    expect(accessSpy).not.toHaveBeenCalled();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("reads the live billing snapshot only and stops when partner access is not live-confirmed", async () => {
    jest.spyOn(syncSetupService, "loadSyncSetupState").mockResolvedValue({
      hasAuthSession: true,
      preferences: consentedManagedPreferences(),
    } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
    const premiumSpy = mockLiveBilling(false);
    const accessSpy = jest.spyOn(
      managedPartnerAccessService,
      "loadManagedPartnerAccess",
    );
    const storage = createLocalAppStorageMock();
    const syncSecretStore = createSyncSecretStoreMock();

    await expect(
      syncManagedPartnerSharedProjections(
        storage,
        syncSecretStore,
        createStoreStub(),
        FIXED_NOW,
      ),
    ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });

    expect(premiumSpy).toHaveBeenCalledWith(
      storage,
      syncSecretStore,
      "managed",
      undefined,
      undefined,
      { liveOnly: true },
    );
    expect(accessSpy).not.toHaveBeenCalled();
  });

  describe("access level of the built projection", () => {
    async function pushOneGrant(
      listedLevel: "summary" | "full",
      grantKey: { sourceInviteID: string; accessLevel?: "summary" | "full" },
      birth: {
        activePostpartum?: PostpartumRecord;
        postpartumRecords?: PostpartumRecord[];
        pregnancies?: PregnancyRecord[];
      } = {},
      diary?: { profile: ProfileRecord; dayLogs: DayLogRecord[] },
    ) {
      jest.spyOn(syncSetupService, "loadSyncSetupState").mockResolvedValue({
        hasAuthSession: true,
        preferences: consentedManagedPreferences(),
      } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
      mockLiveBilling(true);
      jest.spyOn(managedPartnerAccessService, "loadManagedPartnerAccess").mockResolvedValue({
        ok: true,
        value: {
          owned: {
            invites: [],
            grants: [
              {
                id: "grant-1",
                accessLevel: listedLevel,
                ownerAccountID: "owner-1",
                revokedAt: null,
                sourceInviteID: "invite-1",
              } as never,
            ],
          },
          sharedWithMe: [],
        },
      });
      jest
        .spyOn(managedPartnerShareService, "reconcileManagedPartnerShareKeys")
        .mockResolvedValue({
          grantKeysByGrantID: { "grant-1": { keyHex: GRANT_KEY_HEX, ...grantKey } },
        } as never);
      jest
        .spyOn(managedPartnerShareService, "reserveNextManagedPartnerProjectionGeneration")
        .mockResolvedValue(1);
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: false, errorCode: "share_key_unavailable" });
      const storage = createLocalAppStorageMock({
        readDayLogSummary: jest.fn().mockResolvedValue({
          hasData: true,
          dateFrom: "2026-03-10",
          dateTo: "2026-03-10",
        }),
        listDayLogRecordsInRange: jest.fn().mockResolvedValue([
          {
            ...createEmptyDayLogRecord("2026-03-10"),
            isPeriod: true,
            cycleStart: true,
            flow: "heavy",
            mood: 4,
            notes: "private note",
          },
        ]),
        readActivePostpartum: jest.fn().mockResolvedValue(birth.activePostpartum ?? null),
        listPostpartumRecords: jest
          .fn()
          .mockResolvedValue(
            birth.postpartumRecords ?? (birth.activePostpartum ? [birth.activePostpartum] : []),
          ),
        listPregnancyRecords: jest.fn().mockResolvedValue(birth.pregnancies ?? []),
        ...(diary && {
          readProfileRecord: jest.fn().mockResolvedValue(diary.profile),
          readDayLogSummary: jest.fn().mockResolvedValue({
            hasData: true,
            dateFrom: "2025-10-01",
            dateTo: "2026-03-20",
          }),
          listDayLogRecordsInRange: jest.fn().mockResolvedValue(diary.dayLogs),
        }),
      });

      await syncManagedPartnerSharedProjections(
        storage,
        createSyncSecretStoreMock(),
        createStoreStub(),
        FIXED_NOW,
      );

      expect(uploadSpy).toHaveBeenCalledTimes(1);
      return uploadSpy.mock.calls[0]?.[2].projection as PartnerSharedProjectionPayload;
    }

    describe("an ended pregnancy with no positive test in the diary", () => {
      // Cycles of 28, 28 and 86 days; a loss on 2026-01-20 falls in the last one.
      const loss = { pregnancies: [endedPregnancy("loss", "2026-01-20")] };
      const diaryWith = (overrides: Partial<ProfileRecord> = {}) => ({
        profile: {
          ...createDefaultProfileRecord(),
          cycleLength: 28,
          lastPeriodStart: "2026-02-20",
          ...overrides,
        },
        dayLogs: ["2025-10-01", "2025-10-29", "2025-11-26", "2026-02-20"].map((date) => ({
          ...createEmptyDayLogRecord(date),
          isPeriod: true,
          cycleStart: true,
        })),
      });
      const push = (
        level: "summary" | "full",
        birth: typeof loss | Record<string, never>,
        diary: ReturnType<typeof diaryWith>,
      ) =>
        pushOneGrant(level, { sourceInviteID: "invite-1", accessLevel: level }, birth, diary);

      it("stays out of the figures and dates of a summary", async () => {
        const diary = diaryWith();
        const projection = await push("summary", loss, diary);

        const history = buildCycleHistorySummary(
          diary.profile,
          diary.dayLogs,
          FIXED_NOW,
          buildPregnancySpans(loss.pregnancies, [], FIXED_NOW),
        );
        const owner = buildCurrentCycleProjection(
          diary.profile,
          history,
          diary.dayLogs,
          FIXED_NOW,
        );
        expect(projection.summarySnapshot?.metrics).toEqual(
          expect.objectContaining({ averageCycleLength: 28, lastCycleLength: 28 }),
        );
        expect(projection.summarySnapshot?.cycleStatus).toEqual(
          expect.objectContaining({
            nextPeriodDate: owner.nextPeriodDate,
            nextPeriodWindowStartDate: owner.nextPeriodWindowStartDate,
            nextPeriodWindowEndDate: owner.nextPeriodWindowEndDate,
          }),
        );
      });

      it("adds no field to a summary and names nothing", async () => {
        const without = await push("summary", {}, diaryWith());
        jest.restoreAllMocks();
        const withLoss = await push("summary", loss, diaryWith());

        const fieldsOf = (value: unknown): string[] =>
          value && typeof value === "object"
            ? Object.entries(value).flatMap(([key, child]) => [key, ...fieldsOf(child)])
            : [];
        expect(fieldsOf(withLoss)).toEqual(fieldsOf(without));
        expect(JSON.stringify(withLoss)).not.toMatch(/pregnan|loss|2026-01-20/i);
      });

      // With the interval left out, an irregular cycle has too few cycles for a
      // date: at full access that would be a new sign.
      it("changes nothing at full access", async () => {
        const diary = diaryWith({ irregularCycle: true });
        const without = await push("full", {}, diary);
        jest.restoreAllMocks();

        expect(await push("full", loss, diary)).toEqual(without);
      });
    });

    it("builds a summary projection when the server lists full over a pinned summary", async () => {
      const projection = await pushOneGrant("full", {
        sourceInviteID: "invite-1",
        accessLevel: "summary",
      });

      expect(projection.accessLevel).toBe("summary");
      expect(projection.dayLogs).toEqual([]);
      expect(projection.summarySnapshot).toBeDefined();
      expect(JSON.stringify(projection)).not.toContain("private note");
    });

    it("builds a summary projection when the server lists summary over a pinned full", async () => {
      const projection = await pushOneGrant("summary", {
        sourceInviteID: "invite-1",
        accessLevel: "full",
      });

      expect(projection.accessLevel).toBe("summary");
      expect(projection.dayLogs).toEqual([]);
    });

    it.each([
      // The only cycle start is the birth date itself: no start after it.
      ["2026-03-10", true],
      ["2026-03-01", false],
    ])(
      "threads the active postpartum record (birth %s) into the projection's suppression",
      async (birthDate, suppressed) => {
        const projection = await pushOneGrant(
          "full",
          { sourceInviteID: "invite-1", accessLevel: "full" },
          { activePostpartum: createPostpartumRecord({ startedAt: birthDate }) },
        );
        expect(projection.profile.unpredictableCycle).toBe(suppressed);
      },
    );

    it.each([
      ["a pregnancy ended by birth, postpartum never started", { pregnancies: [endedPregnancy("birth", "2026-03-10")] }],
      [
        "postpartum tracking ended manually",
        { postpartumRecords: [endedPostpartum("2026-03-10")] },
      ],
    ])(
      "keeps partner predictions suppressed after a birth with no active postpartum: %s",
      async (_label, birth) => {
        const projection = await pushOneGrant(
          "full",
          { sourceInviteID: "invite-1", accessLevel: "full" },
          birth,
        );
        expect(projection.profile.unpredictableCycle).toBe(true);
      },
    );

    it.each(["summary", "full"] as const)(
      "never carries the postpartum feeding status into the %s projection",
      async (level) => {
        const record = {
          ...createPostpartumRecord({ startedAt: "2026-03-10" }),
          feedingStatus: [
            { since: "2026-03-10", status: "exclusive" as const },
            { since: "2026-04-01", status: "partial" as const },
          ],
        };
        const projection = await pushOneGrant(
          level,
          { sourceInviteID: "invite-1", accessLevel: level },
          { activePostpartum: record, postpartumRecords: [record] },
        );
        const serialized = JSON.stringify(projection);
        for (const needle of ["feeding", "exclusive", "partial", "postpartum"]) {
          expect(serialized).not.toContain(needle);
        }
      },
    );

    it("leaves partner predictions on after a pregnancy loss", async () => {
      const projection = await pushOneGrant(
        "full",
        { sourceInviteID: "invite-1", accessLevel: "full" },
        { pregnancies: [endedPregnancy("loss", "2026-03-10")] },
      );
      expect(projection.profile.unpredictableCycle).toBe(false);
    });

    it("builds a summary projection from a legacy key record with no pinned level", async () => {
      const projection = await pushOneGrant("full", { sourceInviteID: "invite-1" });

      expect(projection.accessLevel).toBe("summary");
      expect(projection.dayLogs).toEqual([]);
    });

    it("keeps full detail only when the pin and the listing both say full", async () => {
      const projection = await pushOneGrant("full", {
        sourceInviteID: "invite-1",
        accessLevel: "full",
      });

      expect(projection.accessLevel).toBe("full");
      expect(projection.dayLogs[0]).toEqual(
        expect.objectContaining({ mood: 4, notes: "private note" }),
      );
    });
  });

  describe("on 429 rate_limited from the projection PUT", () => {
    afterEach(() => {
      resetManagedPartnerProjectionPushBackoff();
    });

    function armTwoGrantPush(
      grants: { id: string; sourceInviteID: string | null }[] = [
        { id: "grant-1", sourceInviteID: "invite-1" },
        { id: "grant-2", sourceInviteID: "invite-2" },
      ],
      grantKeys: Record<
        string,
        { sourceInviteID: string; role?: string; accountID?: string }
      > = Object.fromEntries(
        grants.map(({ id, sourceInviteID }) => [id, { sourceInviteID: sourceInviteID ?? "" }]),
      ),
    ) {
      const setupSpy = jest
        .spyOn(syncSetupService, "loadSyncSetupState")
        .mockResolvedValue({
          hasAuthSession: true,
          preferences: consentedManagedPreferences(),
        } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
      mockLiveBilling(true);
      const grant = ({ id, sourceInviteID }: { id: string; sourceInviteID: string | null }) =>
        ({
          id,
          accessLevel: "summary",
          ownerAccountID: "owner-1",
          revokedAt: null,
          sourceInviteID,
        }) as never;
      jest.spyOn(managedPartnerAccessService, "loadManagedPartnerAccess").mockResolvedValue({
        ok: true,
        value: {
          owned: { invites: [], grants: grants.map(grant) },
          sharedWithMe: [],
        },
      });
      jest
        .spyOn(managedPartnerShareService, "reconcileManagedPartnerShareKeys")
        .mockResolvedValue({
          grantKeysByGrantID: Object.fromEntries(
            Object.entries(grantKeys).map(([id, key]) => [id, { keyHex: GRANT_KEY_HEX, ...key }]),
          ),
        } as never);
      jest
        .spyOn(managedPartnerShareService, "reserveNextManagedPartnerProjectionGeneration")
        .mockResolvedValue(1);
      jest
        .spyOn(partnerSharedProjectionService, "buildPartnerSharedProjectionPayload")
        .mockImplementation((input) => ({ grantID: input.grantID }) as never);
      return setupSpy;
    }

    it("stops the loop, arms the back-off and skips the next push without any request", async () => {
      const setupSpy = armTwoGrantPush();
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 30 });
      const storage = createLocalAppStorageMock();
      const syncSecretStore = createSyncSecretStoreMock();
      const partnerShareSecretStore = createStoreStub();

      await expect(
        syncManagedPartnerSharedProjections(
          storage,
          syncSecretStore,
          partnerShareSecretStore,
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: false, syncedCount: 0, reshareRequiredGrantIDs: [] });
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(isManagedPartnerProjectionPushBackedOff()).toBe(true);

      const accessSpy = jest.mocked(managedPartnerAccessService.loadManagedPartnerAccess);
      accessSpy.mockClear();
      await expect(
        syncManagedPartnerSharedProjections(
          storage,
          syncSecretStore,
          partnerShareSecretStore,
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });
      expect(setupSpy).toHaveBeenCalled();
      expect(accessSpy).not.toHaveBeenCalled();
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });

    it("drops the back-off once there is no managed session, so the next account is not held", async () => {
      const setupSpy = armTwoGrantPush();
      jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 900 });
      const storage = createLocalAppStorageMock();
      const syncSecretStore = createSyncSecretStoreMock();
      await syncManagedPartnerSharedProjections(
        storage,
        syncSecretStore,
        createStoreStub(),
        FIXED_NOW,
      );
      expect(isManagedPartnerProjectionPushBackedOff()).toBe(true);

      setupSpy.mockResolvedValueOnce({
        hasAuthSession: false,
        preferences: consentedManagedPreferences(),
      } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
      await syncManagedPartnerSharedProjections(
        storage,
        syncSecretStore,
        createStoreStub(),
        FIXED_NOW,
      );

      expect(isManagedPartnerProjectionPushBackedOff()).toBe(false);
    });

    it("does not back off on other upload failures", async () => {
      armTwoGrantPush();
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: false, errorCode: "network_failed" });

      await syncManagedPartnerSharedProjections(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(),
        createStoreStub(),
        FIXED_NOW,
      );

      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(isManagedPartnerProjectionPushBackedOff()).toBe(false);
    });

    it.each([
      ["payload_too_large"],
      ["invalid_partner_projection"],
      // 400 invalid_json reaches the service as `generic`.
      ["generic"],
      // 403 and 404 on the PUT: the grant is revoked or gone.
      ["partner_access_unavailable"],
      ["partner_access_not_found"],
      ["partner_projection_not_found"],
    ] as const)("backs off the push on %s so the next sync sends no request", async (errorCode) => {
      armTwoGrantPush();
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: false, errorCode });
      const storage = createLocalAppStorageMock();
      const syncSecretStore = createSyncSecretStoreMock();

      await syncManagedPartnerSharedProjections(
        storage,
        syncSecretStore,
        createStoreStub(),
        FIXED_NOW,
      );
      expect(isManagedPartnerProjectionPushBackedOff()).toBe(true);
      // Every grant of this pass is still attempted (levels differ in size).
      expect(uploadSpy).toHaveBeenCalledTimes(2);

      await expect(
        syncManagedPartnerSharedProjections(
          storage,
          syncSecretStore,
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });
      expect(uploadSpy).toHaveBeenCalledTimes(2);
    });

    it("skips a legacy grant before reserving a generation and reports it for a re-share", async () => {
      armTwoGrantPush([
        { id: "grant-legacy", sourceInviteID: null },
        { id: "grant-2", sourceInviteID: "invite-2" },
      ]);
      const reserveSpy = jest.mocked(
        managedPartnerShareService.reserveNextManagedPartnerProjectionGeneration,
      );
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: true, value: {} as never });

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({
        skipped: false,
        syncedCount: 1,
        reshareRequiredGrantIDs: ["grant-legacy"],
      });
      expect(reserveSpy).toHaveBeenCalledTimes(1);
      expect(reserveSpy).toHaveBeenCalledWith(expect.anything(), "grant-2", 0);
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(uploadSpy.mock.calls[0]?.[2]).toMatchObject({
        listedSourceInviteID: "invite-2",
      });
    });

    it("skips a grant whose local key was derived under another invite, before reserving", async () => {
      armTwoGrantPush(undefined, {
        "grant-1": { sourceInviteID: "invite-old" },
        "grant-2": { sourceInviteID: "invite-2" },
      });
      const reserveSpy = jest.mocked(
        managedPartnerShareService.reserveNextManagedPartnerProjectionGeneration,
      );
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: true, value: {} as never });

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({
        skipped: false,
        syncedCount: 1,
        reshareRequiredGrantIDs: ["grant-1"],
      });
      expect(reserveSpy).toHaveBeenCalledTimes(1);
      expect(reserveSpy).toHaveBeenCalledWith(expect.anything(), "grant-2", 0);
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });

    it("skips a grant with no local key before reserving a generation or building a projection", async () => {
      armTwoGrantPush(undefined, { "grant-2": { sourceInviteID: "invite-2" } });
      const reserveSpy = jest.mocked(
        managedPartnerShareService.reserveNextManagedPartnerProjectionGeneration,
      );
      const buildSpy = jest.mocked(
        partnerSharedProjectionService.buildPartnerSharedProjectionPayload,
      );
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: true, value: {} as never });

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: false, syncedCount: 1, reshareRequiredGrantIDs: [] });
      expect(reserveSpy).toHaveBeenCalledTimes(1);
      expect(reserveSpy).toHaveBeenCalledWith(expect.anything(), "grant-2", 0);
      expect(buildSpy).toHaveBeenCalledTimes(1);
      expect(buildSpy.mock.calls[0]?.[0]).toMatchObject({ grantID: "grant-2" });
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a received key", { role: "partner" }],
      ["a key created under another account", { accountID: "owner-2" }],
    ])("skips a grant whose local key is %s before reserving a generation", async (_label, extra) => {
      armTwoGrantPush(undefined, {
        "grant-1": { sourceInviteID: "invite-1", ...extra },
        "grant-2": { sourceInviteID: "invite-2" },
      });
      const reserveSpy = jest.mocked(
        managedPartnerShareService.reserveNextManagedPartnerProjectionGeneration,
      );
      jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: true, value: {} as never });

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: false, syncedCount: 1, reshareRequiredGrantIDs: [] });
      expect(reserveSpy).toHaveBeenCalledTimes(1);
      expect(reserveSpy).toHaveBeenCalledWith(expect.anything(), "grant-2", 0);
    });

    it.each([
      ["the partner-access listing fails", { ok: false, errorCode: "generic" }],
      [
        "no owned grant is live",
        {
          ok: true,
          value: {
            owned: {
              invites: [],
              grants: [{ id: "grant-1", revokedAt: "2026-03-01T00:00:00.000Z" }],
            },
            sharedWithMe: [],
          },
        },
      ],
    ])("skips without a push when %s", async (_label, accessResult) => {
      armTwoGrantPush();
      jest
        .mocked(managedPartnerAccessService.loadManagedPartnerAccess)
        .mockResolvedValueOnce(accessResult as never);
      const uploadSpy = jest.spyOn(managedPartnerShareService, "uploadManagedPartnerProjection");

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it("reports a re-keyed grant and keeps pushing the others", async () => {
      armTwoGrantPush();
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValueOnce({ ok: false, errorCode: "partner_grant_rekeyed" })
        .mockResolvedValueOnce({ ok: true, value: {} as never });

      await expect(
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        ),
      ).resolves.toEqual({
        skipped: false,
        syncedCount: 1,
        reshareRequiredGrantIDs: ["grant-1"],
      });
      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(isManagedPartnerProjectionPushBackedOff()).toBe(false);
    });

    it("runs overlapping passes one at a time, so a later pass never uploads before an earlier one settles", async () => {
      const setupSpy = armTwoGrantPush([{ id: "grant-1", sourceInviteID: "invite-1" }]);
      let generation = 0;
      jest
        .mocked(managedPartnerShareService.reserveNextManagedPartnerProjectionGeneration)
        .mockImplementation(async () => {
          generation += 1;
          return generation;
        });
      jest
        .mocked(partnerSharedProjectionService.buildPartnerSharedProjectionPayload)
        .mockImplementation(
          (input) => ({ grantID: input.grantID, generation: input.generation }) as never,
        );
      const settleFirstUpload: (() => void)[] = [];
      const uploadedGenerations: number[] = [];
      jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockImplementation(async (_store, _mode, input) => {
          if (input.projection.generation === 1) {
            await new Promise<void>((resolve) => settleFirstUpload.push(resolve));
          }
          uploadedGenerations.push(input.projection.generation);
          return { ok: true, value: {} as never };
        });
      const run = () =>
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        );

      const first = run();
      const second = run();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(settleFirstUpload).toHaveLength(1);
      expect(setupSpy).toHaveBeenCalledTimes(1);
      settleFirstUpload[0]?.();
      await expect(first).resolves.toMatchObject({ syncedCount: 1 });
      await expect(second).resolves.toMatchObject({ syncedCount: 1 });
      expect(setupSpy).toHaveBeenCalledTimes(2);
      expect(uploadedGenerations).toEqual([1, 2]);
    });

    it("folds triggers that arrive during a pass into one trailing pass", async () => {
      const setupSpy = armTwoGrantPush([{ id: "grant-1", sourceInviteID: "invite-1" }]);
      const settleFirstUpload: (() => void)[] = [];
      const uploadSpy = jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockImplementation(async () => {
          if (uploadSpy.mock.calls.length === 1) {
            await new Promise<void>((resolve) => settleFirstUpload.push(resolve));
          }
          return { ok: true, value: {} as never };
        });
      const laterNow = new Date("2026-03-20T09:00:00.000Z");
      const run = (now: Date) =>
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          now,
        );

      const first = run(FIXED_NOW);
      const second = run(FIXED_NOW);
      const third = run(laterNow);
      await new Promise((resolve) => setTimeout(resolve, 0));
      settleFirstUpload[0]?.();
      await Promise.all([first, second, third]);

      expect(third).toBe(second);
      expect(setupSpy).toHaveBeenCalledTimes(2);
      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(
        jest.mocked(partnerSharedProjectionService.buildPartnerSharedProjectionPayload).mock
          .calls[1]?.[0].generatedAt,
      ).toBe(laterNow.toISOString());
    });

    it("keeps later passes running after a pass rejects", async () => {
      const setupSpy = armTwoGrantPush([{ id: "grant-1", sourceInviteID: "invite-1" }]);
      setupSpy.mockRejectedValueOnce(new Error("storage unavailable"));
      jest
        .spyOn(managedPartnerShareService, "uploadManagedPartnerProjection")
        .mockResolvedValue({ ok: true, value: {} as never });
      const run = () =>
        syncManagedPartnerSharedProjections(
          createLocalAppStorageMock(),
          createSyncSecretStoreMock(),
          createStoreStub(),
          FIXED_NOW,
        );

      const first = run();
      const second = run();

      await expect(first).rejects.toThrow("storage unavailable");
      await expect(second).resolves.toMatchObject({ skipped: false, syncedCount: 1 });
    });
  });
});

describe("syncManagedPartnerSharedProjections across a partner-share clear", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockPassUpToReconcile(reconcileError: Error) {
    jest.spyOn(syncSetupService, "loadSyncSetupState").mockResolvedValue({
      hasAuthSession: true,
      preferences: consentedManagedPreferences(),
    } as Awaited<ReturnType<typeof syncSetupService.loadSyncSetupState>>);
    mockLiveBilling(true);
    jest.spyOn(managedPartnerAccessService, "loadManagedPartnerAccess").mockResolvedValue({
      ok: true,
      value: { owned: { invites: [], grants: [] }, sharedWithMe: [] },
    });
    const reconcileSpy = jest
      .spyOn(managedPartnerShareService, "reconcileManagedPartnerShareKeys")
      .mockRejectedValue(reconcileError);
    const uploadSpy = jest.spyOn(managedPartnerShareService, "uploadManagedPartnerProjection");
    return { reconcileSpy, uploadSpy };
  }

  it("ends the pass as skipped when the store was cleared after the pass started", async () => {
    const { reconcileSpy, uploadSpy } = mockPassUpToReconcile(
      new PartnerShareStoreClearedError(),
    );
    const store = { ...createStoreStub(), readPartnerShareClearEpoch: () => 3 };

    await expect(
      syncManagedPartnerSharedProjections(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(),
        store,
        FIXED_NOW,
      ),
    ).resolves.toEqual({ skipped: true, syncedCount: 0, reshareRequiredGrantIDs: [] });
    expect(reconcileSpy).toHaveBeenCalledWith(store, expect.anything(), FIXED_NOW, 3, expect.any(Date));
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("still rejects on any other store failure", async () => {
    mockPassUpToReconcile(new Error("keychain locked"));

    await expect(
      syncManagedPartnerSharedProjections(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(),
        createStoreStub(),
        FIXED_NOW,
      ),
    ).rejects.toThrow("keychain locked");
  });
});
