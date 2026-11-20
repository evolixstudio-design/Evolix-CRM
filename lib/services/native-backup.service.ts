import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { readBoundedJson as readBoundedNativeBackupJson } from "@/lib/http/read-bounded-json";
export { readBoundedJson as readBoundedNativeBackupJson } from "@/lib/http/read-bounded-json";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import type { AuthUser } from "@/types";
import type { NativeBackupOverview, NativeRecoveryPoint } from "@/types/native-backup";

// Contract: https://neon.com/api_spec/release/v2.json (BranchCreateRequest / CursorPagination).
const API_ORIGIN = "https://console.neon.tech/api/v2";
const recoveryName = /^evolix-recovery-\d{8}T\d{6}Z-[a-f0-9]{8}$/;
const rehearsalName = /^evolix-rehearsal-\d{8}T\d{6}Z-[a-f0-9]{8}$/;
const branchId = z.string().regex(/^br-[a-z0-9-]{1,57}$/);
const branchSchema = z.object({
  id: branchId, project_id: z.string().regex(/^[a-z0-9-]{1,60}$/),
  name: z.string().max(256), parent_id: branchId.optional(),
  parent_lsn: z.string().regex(/^[a-f0-9]+\/[a-f0-9]+$/i).or(z.literal("")).optional(),
  parent_timestamp: z.string().datetime({ offset: true }).or(z.literal("")).optional(),
  created_at: z.string().datetime({ offset: true }), current_state: z.string().max(40),
  pending_state: z.string().max(40).optional(), default: z.boolean(),
  logical_size: z.number().nonnegative().optional(),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
});
type ProviderBranch = z.infer<typeof branchSchema>;
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("CREATE_RECOVERY_POINT") }).strict(),
  z.object({ action: z.literal("PREPARE_REHEARSAL"), recoveryPointId: branchId,
    confirmation: z.literal("ISOLATED_BRANCH_ONLY") }).strict(),
]);


function requireFounder(actor: AuthUser) {
  if (!actor?.isActive) throw AppError.unauthorized();
  if (actor.role !== "CO_FOUNDER") throw AppError.forbidden("Native recovery administration is restricted to founders.");
}

/** State-changing browser calls stay on this app's origin; machine monitoring is separately authenticated. */
export function assertNativeBackupOrigin(request: Request) {
  assertSameOrigin(request, "Cross-origin recovery requests are rejected.");
}

/** Secrets remain in this closure; only explicitly selected provider metadata is returned. */
export function createNativeBackupService(dependencies: {
  env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; now?: () => Date; timeoutMs?: number;
} = {}) {
  const env = dependencies.env ?? process.env;
  const apiKey = env.NEON_BACKUP_API_KEY?.trim();
  const projectId = env.NEON_BACKUP_PROJECT_ID?.trim();
  const sourceBranchId = env.NEON_BACKUP_SOURCE_BRANCH_ID?.trim();
  const missingConfiguration = [
    !apiKey || /[\s\x00-\x1f]/.test(apiKey) ? "NEON_BACKUP_API_KEY" : null,
    !projectId || !/^[a-z0-9-]{1,60}$/.test(projectId) ? "NEON_BACKUP_PROJECT_ID" : null,
    !branchId.safeParse(sourceBranchId).success ? "NEON_BACKUP_SOURCE_BRANCH_ID" : null,
  ].filter((name): name is string => Boolean(name));
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const now = dependencies.now ?? (() => new Date());
  const configuredAge = Number(env.NEON_BACKUP_MAX_AGE_HOURS || 24);
  const ageValid = Number.isInteger(configuredAge) && configuredAge >= 1 && configuredAge <= 8760;
  if (!ageValid) missingConfiguration.push("NEON_BACKUP_MAX_AGE_HOURS");
  const maximumAgeHours = ageValid ? configuredAge : 24;
  const monitorSecret = env.NEON_BACKUP_MONITOR_SECRET;
  const monitoring = { enabled: env.NEON_BACKUP_MONITOR_ENABLED === "true",
    runnerSecretConfigured: Boolean(monitorSecret && monitorSecret.length >= 32), schedulerVerification: "NOT_VERIFIED" as const };

  const requireConfiguration = () => {
    if (missingConfiguration.length) throw AppError.conflict("Native backup is not configured. A server administrator must configure the Neon backup settings.");
  };
  async function request(path: string, body?: unknown): Promise<unknown> {
    requireConfiguration();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(Math.max(dependencies.timeoutMs ?? 8000, 1), 10000));
    try {
      const response = await fetchImpl(`${API_ORIGIN}/projects/${projectId}${path}`, {
        method: body === undefined ? "GET" : "POST", redirect: "error", cache: "no-store", signal: controller.signal,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw AppError.internal(`Native backup provider request failed (HTTP ${response.status}). Refresh history before retrying a creation request.`);
      return await readBoundedNativeBackupJson(response, 1000000);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw AppError.internal("Native backup provider response is unavailable. A creation outcome may be unknown; refresh history before retrying.");
    } finally { clearTimeout(timeout); }
  }
  const parseBranch = (input: unknown): ProviderBranch => {
    const parsed = branchSchema.safeParse(input);
    if (!parsed.success || parsed.data.project_id !== projectId) throw AppError.internal("Native backup provider returned invalid branch metadata.");
    return parsed.data;
  };
  const getBranch = async (id: string) => {
    const result = await request(`/branches/${id}`) as { branch?: unknown };
    const branch = parseBranch(result?.branch);
    if (branch.id !== id) throw AppError.internal("Native backup provider returned an unexpected branch identity.");
    return branch;
  };
  const isRecoveryPoint = (branch: ProviderBranch) => branch.id !== sourceBranchId && !branch.default &&
    branch.parent_id === sourceBranchId && recoveryName.test(branch.name);
  const toPoint = (branch: ProviderBranch, kind: NativeRecoveryPoint["kind"]): NativeRecoveryPoint => ({
    id: branch.id, name: branch.name, kind, sourceBranchId: sourceBranchId!, parentId: branch.parent_id!,
    createdAt: branch.created_at, sourceTimestamp: branch.parent_timestamp || null, sourceLsn: branch.parent_lsn || null,
    providerState: ["ready", "init", "resetting", "archived"].includes(branch.current_state)
      ? branch.current_state as NativeRecoveryPoint["providerState"] : "other",
    providerReady: branch.current_state === "ready" && !branch.pending_state,
    catalogVerification: "NOT_RUN", logicalSizeBytes: branch.logical_size ?? null, expiresAt: branch.expires_at || null,
  });
  async function overview(): Promise<NativeBackupOverview> {
    const result: NativeBackupOverview = {
      configured: missingConfiguration.length === 0, missingConfiguration: [...missingConfiguration],
      sourceBranchId: missingConfiguration.length ? null : sourceBranchId!, checkedAt: now().toISOString(),
      health: missingConfiguration.length ? "UNCONFIGURED" : "NO_READY_POINT", latestReadyAt: null,
      maximumAgeHours, historyIncomplete: false, history: [], monitoring: { ...monitoring },
    };
    if (!result.configured) return result;
    const source = await getBranch(sourceBranchId!);
    if (source.id !== sourceBranchId) throw AppError.internal("The configured source branch identity could not be verified.");
    let cursor: string | undefined;
    const branches: ProviderBranch[] = [];
    for (let page = 0; page < 3; page++) {
      const query = new URLSearchParams({ limit: "100", sort_by: "created_at", sort_order: "desc" });
      if (cursor) query.set("cursor", cursor);
      const response = await request(`/branches?${query}`);
      const parsed = z.object({ branches: z.array(z.unknown()).max(100), pagination: z.object({ next: z.string().max(2048).optional() }).optional() }).safeParse(response);
      if (!parsed.success) throw AppError.internal("Native backup provider returned invalid history metadata.");
      branches.push(...parsed.data.branches.map(parseBranch));
      cursor = parsed.data.pagination?.next;
      if (!cursor) break;
    }
    result.historyIncomplete = Boolean(cursor);
    const points = branches.filter(isRecoveryPoint);
    const pointIds = new Set(points.map((point) => point.id));
    result.history = [
      ...points.map((branch) => toPoint(branch, "RECOVERY_POINT")),
      ...branches.filter((branch) => !branch.default && branch.parent_id && pointIds.has(branch.parent_id) && rehearsalName.test(branch.name))
        .map((branch) => toPoint(branch, "REHEARSAL_BRANCH")),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = result.history.find((point) => point.kind === "RECOVERY_POINT" && point.providerReady);
    result.latestReadyAt = latest?.createdAt || null;
    result.health = result.historyIncomplete ? "HISTORY_INCOMPLETE" : !latest ? "NO_READY_POINT"
      : now().getTime() - new Date(latest.createdAt).getTime() > maximumAgeHours * 3600000 ? "STALE_POINT" : "RECENT_POINT";
    return result;
  }
  async function createChild(actor: AuthUser, parentId: string, kind: NativeRecoveryPoint["kind"]) {
    const timestamp = now().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const name = `${kind === "RECOVERY_POINT" ? "evolix-recovery" : "evolix-rehearsal"}-${timestamp}-${randomUUID().slice(0, 8)}`;
    // No endpoints, restore target, role passwords, default change, deletion or TTL are requested.
    const response = await request("/branches", { branch: { parent_id: parentId, name, init_source: "parent-data" },
      annotation_value: { "evolix-operation": kind, "evolix-actor-id": actor.id, "evolix-source-branch": sourceBranchId } }) as { branch?: unknown };
    const created = parseBranch(response?.branch);
    if (created.id === sourceBranchId || created.id === parentId || created.default || created.parent_id !== parentId || created.name !== name) {
      throw AppError.internal("The provider did not return the requested isolated branch. Inspect provider history before retrying.");
    }
    return toPoint(created, kind);
  }
  return {
    async getStatus(actor: AuthUser) { requireFounder(actor); return overview(); },
    async perform(actor: AuthUser, input: unknown) {
      requireFounder(actor);
      const parsed = requestSchema.safeParse(input);
      if (!parsed.success) throw AppError.unprocessableEntity("Choose a supported native recovery action and its required confirmation.");
      requireConfiguration();
      if (parsed.data.action === "CREATE_RECOVERY_POINT") {
        const source = await getBranch(sourceBranchId!);
        if (source.id !== sourceBranchId || source.current_state !== "ready" || source.pending_state) {
          throw AppError.conflict("The configured source branch is not provider-ready.");
        }
        return createChild(actor, sourceBranchId!, "RECOVERY_POINT");
      }
      const point = await getBranch(parsed.data.recoveryPointId);
      if (!isRecoveryPoint(point) || point.current_state !== "ready" || point.pending_state) {
        throw AppError.badRequest("Select a provider-ready recovery point created by this module for the configured source.");
      }
      return createChild(actor, point.id, "REHEARSAL_BRANCH");
    },
    async monitor(authorization: string | null) {
      const supplied = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!monitoring.runnerSecretConfigured || !supplied || !timingSafeEqual(
        createHash("sha256").update(supplied).digest(), createHash("sha256").update(monitorSecret!).digest()
      )) throw AppError.unauthorized("Native backup monitoring authorization failed.");
      if (!monitoring.enabled) return { enabled: false, checkedAt: now().toISOString(), health: "DISABLED", latestReadyAt: null };
      const status = await overview();
      return { enabled: true, checkedAt: status.checkedAt, health: status.health, latestReadyAt: status.latestReadyAt };
    },
  };
}
