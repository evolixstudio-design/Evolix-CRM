export interface NativeRecoveryPoint {
  id: string;
  name: string;
  kind: "RECOVERY_POINT" | "REHEARSAL_BRANCH";
  sourceBranchId: string;
  parentId: string;
  createdAt: string;
  sourceTimestamp: string | null;
  sourceLsn: string | null;
  providerState: "ready" | "init" | "resetting" | "archived" | "other";
  providerReady: boolean;
  catalogVerification: "NOT_RUN";
  logicalSizeBytes: number | null;
  expiresAt: string | null;
}

export interface NativeBackupOverview {
  configured: boolean;
  missingConfiguration: string[];
  sourceBranchId: string | null;
  checkedAt: string;
  health: "UNCONFIGURED" | "NO_READY_POINT" | "RECENT_POINT" | "STALE_POINT" | "HISTORY_INCOMPLETE";
  latestReadyAt: string | null;
  maximumAgeHours: number;
  historyIncomplete: boolean;
  history: NativeRecoveryPoint[];
  monitoring: { enabled: boolean; runnerSecretConfigured: boolean; schedulerVerification: "NOT_VERIFIED" };
}
