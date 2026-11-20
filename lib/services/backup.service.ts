import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import * as crypto from "crypto";
import { z } from "zod";

export const RESTORE_DISABLED_MESSAGE = "Application JSON restore is disabled because legacy exports are incomplete. Restore a verified Neon recovery point into an isolated branch, validate schema and data, and obtain explicit approval before any production cutover.";

export interface BackupMetadata {
  version: string;
  generatedAt: string;
  generatedBy?: {
    id: string;
    name: string;
    email: string;
  };
  environment: string;
  totalRecords: number;
  tableCounts: Record<string, number>;
  checksum: string;
  includedModules: string[];
  exportScope?: "LEGACY_PARTIAL";
  warnings?: string[];
}

export interface BackupData {
  users: any[];
  expenseCategories: any[];
  contacts?: any[];
  clientBusinessContacts?: any[];
  leads: any[];
  clients: any[];
  onboardings: any[];
  projects: any[];
  projectMembers: any[];
  projectPhases: any[];
  tasks: any[];
  subtasks: any[];
  taskComments: any[];
  taskAttachments: any[];
  noteAttachments: any[];
  leadActivities: any[];
  leadFollowUps: any[];
  meetings: any[];
  meetingReminders: any[];
  opportunities?: any[];
  changeRequests?: any[];
  supportTickets?: any[];
  messageTemplates?: any[];
  communicationLogs?: any[];
  scheduledJobRuns?: any[];
  quotations: any[];
  quotationItems: any[];
  recurringContracts: any[];
  recurringBillingPeriods: any[];
  invoices: any[];
  invoiceItems: any[];
  payments: any[];
  expenses: any[];
  attendance: any[];
  notifications: any[];
  activityLogs: any[];
}

export interface BackupPayload {
  metadata: BackupMetadata;
  data: BackupData;
}

export interface RestoreOptions {
  mode: "CLEAN_RESTORE" | "MERGE";
  preserveUsers?: boolean;
  actingUserEmail?: string;
}

export interface RestoreResult {
  success: boolean;
  mode: "CLEAN_RESTORE" | "MERGE";
  durationMs: number;
  recordsProcessed: Record<string, { inserted: number; updated: number; skipped: number }>;
  totalInserted: number;
  totalUpdated: number;
  errors: string[];
  warnings: string[];
}

export interface InspectionSummary {
  isValid: boolean;
  version: string;
  generatedAt: string;
  generatedBy?: { id: string; name: string; email: string };
  totalRecords: number;
  tableCounts: Record<string, number>;
  checksumValid: boolean;
  tablesPresent: string[];
  missingTables: string[];
  compatibility: "FULL" | "PARTIAL" | "INCOMPATIBLE";
  notes: string[];
}

// Convert dates and Prisma.Decimal to standard serializable formats
function serializeRecord(record: any): any {
  if (record === null || record === undefined) return record;
  if (record instanceof Date) return record.toISOString();
  if (typeof record === "object") {
    if (Prisma.Decimal.isDecimal(record)) {
      return record.toString();
    }
    if (Array.isArray(record)) {
      return record.map(serializeRecord);
    }
    const copy: any = {};
    for (const key of Object.keys(record)) {
      // Exported audit metadata must not carry authentication material either.
      if (/^(password(?:Hash)?|apiKey|apiSecret|accessToken|refreshToken|authorization|secret|token)$/i.test(key)) continue;
      copy[key] = serializeRecord(record[key]);
    }
    return copy;
  }
  return record;
}

export class BackupService {
  /**
   * Get live row counts across all 36 tables in the database.
   */
  static async getDatabaseStats(): Promise<Record<string, number>> {
    const [
      users,
      expenseCategories,
      contacts,
      clientBusinessContacts,
      leads,
      clients,
      onboardings,
      projects,
      projectMembers,
      projectPhases,
      tasks,
      subtasks,
      taskComments,
      taskAttachments,
      noteAttachments,
      leadActivities,
      leadFollowUps,
      meetings,
      meetingReminders,
      opportunities,
      changeRequests,
      supportTickets,
      messageTemplates,
      communicationLogs,
      scheduledJobRuns,
      quotations,
      quotationItems,
      recurringContracts,
      recurringBillingPeriods,
      invoices,
      invoiceItems,
      payments,
      expenses,
      attendance,
      notifications,
      activityLogs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.expenseCategory.count(),
      prisma.contact.count(),
      prisma.clientBusinessContact.count(),
      prisma.lead.count(),
      prisma.client.count(),
      prisma.onboarding.count(),
      prisma.project.count(),
      prisma.projectMember.count(),
      prisma.projectPhase.count(),
      prisma.task.count(),
      prisma.subtask.count(),
      prisma.taskComment.count(),
      prisma.taskAttachment.count(),
      prisma.noteAttachment.count(),
      prisma.leadActivity.count(),
      prisma.leadFollowUp.count(),
      prisma.meeting.count(),
      prisma.meetingReminder.count(),
      prisma.opportunity.count(),
      prisma.changeRequest.count(),
      prisma.supportTicket.count(),
      prisma.messageTemplate.count(),
      prisma.communicationLog.count(),
      prisma.scheduledJobRun.count(),
      prisma.quotation.count(),
      prisma.quotationItem.count(),
      prisma.recurringContract.count(),
      prisma.recurringBillingPeriod.count(),
      prisma.invoice.count(),
      prisma.invoiceItem.count(),
      prisma.payment.count(),
      prisma.expense.count(),
      prisma.attendance.count(),
      prisma.notification.count(),
      prisma.activityLog.count(),
    ]);

    return {
      users,
      expenseCategories,
      contacts,
      clientBusinessContacts,
      leads,
      clients,
      onboardings,
      projects,
      projectMembers,
      projectPhases,
      tasks,
      subtasks,
      taskComments,
      taskAttachments,
      noteAttachments,
      leadActivities,
      leadFollowUps,
      meetings,
      meetingReminders,
      opportunities,
      changeRequests,
      supportTickets,
      messageTemplates,
      communicationLogs,
      scheduledJobRuns,
      quotations,
      quotationItems,
      recurringContracts,
      recurringBillingPeriods,
      invoices,
      invoiceItems,
      payments,
      expenses,
      attendance,
      notifications,
      activityLogs,
    };
  }

  /**
   * Export the legacy CRM tables as a partial, read-only JSON data export.
   * This does not replace a native database backup or a restore rehearsal.
   */
  static async createBackup(options?: {
    modules?: string[];
    user?: { id: string; name: string; email: string };
  }): Promise<BackupPayload> {
    const modules = z.array(z.enum([
      "all", "users", "team", "finance", "clients", "contacts", "leads", "onboarding",
      "projects", "tasks", "attachments", "activity", "meetings", "opportunities",
      "changeRequests", "supportTickets", "communications", "system", "quotations",
      "recurring", "invoices", "payments", "expenses", "attendance", "notifications",
    ])).min(1).parse(options?.modules || ["all"]);
    const isAll = modules.includes("all");

    // Fetch data table by table
    const [
      users,
      expenseCategories,
      contacts,
      clientBusinessContacts,
      leads,
      clients,
      onboardings,
      projects,
      projectMembers,
      projectPhases,
      tasks,
      subtasks,
      taskComments,
      taskAttachments,
      noteAttachments,
      leadActivities,
      leadFollowUps,
      meetings,
      meetingReminders,
      opportunities,
      changeRequests,
      supportTickets,
      messageTemplates,
      communicationLogs,
      scheduledJobRuns,
      quotations,
      quotationItems,
      recurringContracts,
      recurringBillingPeriods,
      invoices,
      invoiceItems,
      payments,
      expenses,
      attendance,
      notifications,
      activityLogs,
    ] = await Promise.all([
      (isAll || modules.includes("users") || modules.includes("team")) ? prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, avatarUrl: true, phone: true, department: true, isActive: true, createdAt: true, updatedAt: true } }) : Promise.resolve([]),
      (isAll || modules.includes("finance")) ? prisma.expenseCategory.findMany() : Promise.resolve([]),
      (isAll || modules.includes("clients") || modules.includes("contacts")) ? prisma.contact.findMany() : Promise.resolve([]),
      (isAll || modules.includes("clients") || modules.includes("contacts")) ? prisma.clientBusinessContact.findMany() : Promise.resolve([]),
      (isAll || modules.includes("leads")) ? prisma.lead.findMany() : Promise.resolve([]),
      (isAll || modules.includes("clients")) ? prisma.client.findMany() : Promise.resolve([]),
      (isAll || modules.includes("clients") || modules.includes("onboarding")) ? prisma.onboarding.findMany() : Promise.resolve([]),
      (isAll || modules.includes("projects")) ? prisma.project.findMany() : Promise.resolve([]),
      (isAll || modules.includes("projects")) ? prisma.projectMember.findMany() : Promise.resolve([]),
      (isAll || modules.includes("projects")) ? prisma.projectPhase.findMany() : Promise.resolve([]),
      (isAll || modules.includes("tasks")) ? prisma.task.findMany() : Promise.resolve([]),
      (isAll || modules.includes("tasks")) ? prisma.subtask.findMany() : Promise.resolve([]),
      (isAll || modules.includes("tasks")) ? prisma.taskComment.findMany() : Promise.resolve([]),
      (isAll || modules.includes("tasks")) ? prisma.taskAttachment.findMany() : Promise.resolve([]),
      (isAll || modules.includes("attachments")) ? prisma.noteAttachment.findMany() : Promise.resolve([]),
      (isAll || modules.includes("leads") || modules.includes("activity")) ? prisma.leadActivity.findMany() : Promise.resolve([]),
      (isAll || modules.includes("leads")) ? prisma.leadFollowUp.findMany() : Promise.resolve([]),
      (isAll || modules.includes("meetings")) ? prisma.meeting.findMany() : Promise.resolve([]),
      (isAll || modules.includes("meetings")) ? prisma.meetingReminder.findMany() : Promise.resolve([]),
      (isAll || modules.includes("opportunities") || modules.includes("projects")) ? prisma.opportunity.findMany() : Promise.resolve([]),
      (isAll || modules.includes("changeRequests") || modules.includes("projects")) ? prisma.changeRequest.findMany() : Promise.resolve([]),
      (isAll || modules.includes("supportTickets") || modules.includes("projects")) ? prisma.supportTicket.findMany() : Promise.resolve([]),
      (isAll || modules.includes("communications")) ? prisma.messageTemplate.findMany() : Promise.resolve([]),
      (isAll || modules.includes("communications")) ? prisma.communicationLog.findMany() : Promise.resolve([]),
      (isAll || modules.includes("system")) ? prisma.scheduledJobRun.findMany() : Promise.resolve([]),
      (isAll || modules.includes("quotations")) ? prisma.quotation.findMany() : Promise.resolve([]),
      (isAll || modules.includes("quotations")) ? prisma.quotationItem.findMany() : Promise.resolve([]),
      (isAll || modules.includes("recurring")) ? prisma.recurringContract.findMany() : Promise.resolve([]),
      (isAll || modules.includes("recurring")) ? prisma.recurringBillingPeriod.findMany() : Promise.resolve([]),
      (isAll || modules.includes("invoices") || modules.includes("finance")) ? prisma.invoice.findMany() : Promise.resolve([]),
      (isAll || modules.includes("invoices") || modules.includes("finance")) ? prisma.invoiceItem.findMany() : Promise.resolve([]),
      (isAll || modules.includes("finance") || modules.includes("payments")) ? prisma.payment.findMany() : Promise.resolve([]),
      (isAll || modules.includes("finance") || modules.includes("expenses")) ? prisma.expense.findMany() : Promise.resolve([]),
      (isAll || modules.includes("attendance")) ? prisma.attendance.findMany() : Promise.resolve([]),
      (isAll || modules.includes("notifications")) ? prisma.notification.findMany() : Promise.resolve([]),
      (isAll || modules.includes("activity")) ? prisma.activityLog.findMany() : Promise.resolve([]),
    ]);

    const data: BackupData = {
      users: serializeRecord(users),
      expenseCategories: serializeRecord(expenseCategories),
      contacts: serializeRecord(contacts),
      clientBusinessContacts: serializeRecord(clientBusinessContacts),
      leads: serializeRecord(leads),
      clients: serializeRecord(clients),
      onboardings: serializeRecord(onboardings),
      projects: serializeRecord(projects),
      projectMembers: serializeRecord(projectMembers),
      projectPhases: serializeRecord(projectPhases),
      tasks: serializeRecord(tasks),
      subtasks: serializeRecord(subtasks),
      taskComments: serializeRecord(taskComments),
      taskAttachments: serializeRecord(taskAttachments),
      noteAttachments: serializeRecord(noteAttachments),
      leadActivities: serializeRecord(leadActivities),
      leadFollowUps: serializeRecord(leadFollowUps),
      meetings: serializeRecord(meetings),
      meetingReminders: serializeRecord(meetingReminders),
      opportunities: serializeRecord(opportunities),
      changeRequests: serializeRecord(changeRequests),
      supportTickets: serializeRecord(supportTickets),
      messageTemplates: serializeRecord(messageTemplates),
      communicationLogs: serializeRecord(communicationLogs),
      scheduledJobRuns: serializeRecord(scheduledJobRuns),
      quotations: serializeRecord(quotations),
      quotationItems: serializeRecord(quotationItems),
      recurringContracts: serializeRecord(recurringContracts),
      recurringBillingPeriods: serializeRecord(recurringBillingPeriods),
      invoices: serializeRecord(invoices),
      invoiceItems: serializeRecord(invoiceItems),
      payments: serializeRecord(payments),
      expenses: serializeRecord(expenses),
      attendance: serializeRecord(attendance),
      notifications: serializeRecord(notifications),
      activityLogs: serializeRecord(activityLogs),
    };

    const tableCounts: Record<string, number> = {};
    let totalRecords = 0;
    for (const [table, records] of Object.entries(data)) {
      const count = Array.isArray(records) ? records.length : 0;
      tableCounts[table] = count;
      totalRecords += count;
    }

    const dataString = JSON.stringify(data);
    const checksum = crypto.createHash("sha256").update(dataString).digest("hex");

    const metadata: BackupMetadata = {
      version: "1.0.0",
      generatedAt: new Date().toISOString(),
      generatedBy: options?.user,
      environment: process.env.NODE_ENV || "production",
      totalRecords,
      tableCounts,
      checksum,
      includedModules: modules,
      exportScope: "LEGACY_PARTIAL",
      warnings: ["Partial legacy CRM export; excludes payroll, leave, NFC configuration, sites, credentials, AI jobs and WhatsApp platform data. Authentication material is omitted. JSON is not encrypted and is not a complete recovery point."],
    };

    return { metadata, data };
  }

  /**
   * Inspect legacy JSON format and checksum without establishing restorability.
   */
  static inspectBackup(rawInput: unknown): InspectionSummary {
    const invalid = (note: string): InspectionSummary => ({
      isValid: false, version: "unknown", generatedAt: "", totalRecords: 0,
      tableCounts: {}, checksumValid: false, tablesPresent: [], missingTables: [],
      compatibility: "INCOMPATIBLE", notes: [note],
    });
    let raw: unknown;
    try {
      raw = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
    } catch {
      return invalid("Invalid JSON format.");
    }
    const validation = z.object({
      metadata: z.object({
        version: z.string().min(1),
        generatedAt: z.string().datetime({ offset: true }),
        checksum: z.string().regex(/^[a-f0-9]{64}$/i),
        generatedBy: z.object({ id: z.string(), name: z.string(), email: z.string() }).optional(),
      }),
      data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
    }).safeParse(raw);
    if (!validation.success) return invalid("Expected export metadata, a SHA-256 checksum, and tables containing record objects.");
    const payload = validation.data;

    const expectedTables = [
      "users",
      "expenseCategories",
      "contacts",
      "clientBusinessContacts",
      "leads",
      "clients",
      "onboardings",
      "projects",
      "projectMembers",
      "projectPhases",
      "tasks",
      "subtasks",
      "taskComments",
      "taskAttachments",
      "noteAttachments",
      "leadActivities",
      "leadFollowUps",
      "meetings",
      "meetingReminders",
      "opportunities",
      "changeRequests",
      "supportTickets",
      "messageTemplates",
      "communicationLogs",
      "scheduledJobRuns",
      "quotations",
      "quotationItems",
      "recurringContracts",
      "recurringBillingPeriods",
      "invoices",
      "invoiceItems",
      "payments",
      "expenses",
      "attendance",
      "notifications",
      "activityLogs",
    ];

    const unknownTables = Object.keys(payload.data).filter((table) => !expectedTables.includes(table));
    if (unknownTables.length || !Object.keys(payload.data).length) {
      return invalid("Export contains no supported tables or contains unsupported tables.");
    }
    const tablesPresent = expectedTables.filter((table) => Array.isArray(payload.data[table]));
    const missingTables = expectedTables.filter((table) => !tablesPresent.includes(table));
    const tableCounts = Object.fromEntries(tablesPresent.map((table) => [table, payload.data[table].length]));
    const totalRecords = Object.values(tableCounts).reduce((total, count) => total + count, 0);
    // Hash the original parsed data to preserve field order and legacy checksum compatibility.
    const originalData = (raw as { data: unknown }).data;
    const computedHash = crypto.createHash("sha256").update(JSON.stringify(originalData)).digest("hex");
    const checksumValid = payload.metadata.checksum.toLowerCase() === computedHash;
    const notes = ["Legacy JSON exports cover only part of the current database. Inspection does not establish restorability."];
    if (missingTables.length) notes.push(`Missing ${missingTables.length} legacy tables.`);
    if (!checksumValid) notes.push("Checksum mismatch: the export is corrupt or has changed.");
    return {
      isValid: checksumValid,
      version: payload.metadata.version,
      generatedAt: payload.metadata.generatedAt,
      generatedBy: payload.metadata.generatedBy,
      totalRecords, tableCounts, checksumValid, tablesPresent, missingTables,
      compatibility: checksumValid ? "PARTIAL" : "INCOMPATIBLE",
      notes,
    };
  }

  /** Legacy restore is blocked at the shared service so CLI callers cannot bypass the API guard. */
  static async restoreBackup(
    _backup: BackupPayload,
    options: RestoreOptions = { mode: "CLEAN_RESTORE" }
  ): Promise<RestoreResult> {
    return {
      success: false,
      mode: options.mode,
      durationMs: 0,
      recordsProcessed: {},
      totalInserted: 0,
      totalUpdated: 0,
      errors: [RESTORE_DISABLED_MESSAGE],
      warnings: [],
    };
  }
}
