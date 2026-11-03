import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import * as crypto from "crypto";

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
      copy[key] = serializeRecord(record[key]);
    }
    return copy;
  }
  return record;
}

// Helper to parse dates and decimals when writing back to DB
function deserializeDate(val: any): Date | null | undefined {
  if (!val) return val;
  return new Date(val);
}

function deserializeDecimal(val: any): Prisma.Decimal | null | undefined {
  if (val === null || val === undefined || val === "") return null;
  return new Prisma.Decimal(val);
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
   * Export database data into a complete structured backup payload.
   * Completely safe and read-only.
   */
  static async createBackup(options?: {
    modules?: string[];
    user?: { id: string; name: string; email: string };
  }): Promise<BackupPayload> {
    const modules = options?.modules || ["all"];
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
      (isAll || modules.includes("users") || modules.includes("team")) ? prisma.user.findMany() : Promise.resolve([]),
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
    };

    return { metadata, data };
  }

  /**
   * Inspect a backup JSON file or object before performing any restore.
   */
  static inspectBackup(rawInput: string | BackupPayload): InspectionSummary {
    let payload: BackupPayload;
    try {
      payload = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
    } catch (e: any) {
      return {
        isValid: false,
        version: "unknown",
        generatedAt: "",
        totalRecords: 0,
        tableCounts: {},
        checksumValid: false,
        tablesPresent: [],
        missingTables: [],
        compatibility: "INCOMPATIBLE",
        notes: [`Invalid JSON format: ${e.message}`],
      };
    }

    if (!payload || !payload.data || typeof payload.data !== "object") {
      return {
        isValid: false,
        version: payload?.metadata?.version || "unknown",
        generatedAt: payload?.metadata?.generatedAt || "",
        totalRecords: 0,
        tableCounts: {},
        checksumValid: false,
        tablesPresent: [],
        missingTables: [],
        compatibility: "INCOMPATIBLE",
        notes: ["Missing 'data' object in backup payload."],
      };
    }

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

    const tablesPresent: string[] = [];
    const missingTables: string[] = [];
    const tableCounts: Record<string, number> = {};
    let totalRecords = 0;

    for (const table of expectedTables) {
      if (Array.isArray((payload.data as any)[table])) {
        tablesPresent.push(table);
        const count = (payload.data as any)[table].length;
        tableCounts[table] = count;
        totalRecords += count;
      } else {
        missingTables.push(table);
      }
    }

    // Verify checksum
    let checksumValid = false;
    try {
      const dataString = JSON.stringify(payload.data);
      const computedHash = crypto.createHash("sha256").update(dataString).digest("hex");
      checksumValid = payload.metadata?.checksum === computedHash;
    } catch {
      checksumValid = false;
    }

    const notes: string[] = [];
    if (missingTables.length > 0) {
      notes.push(`Missing ${missingTables.length} tables (likely a partial modular export).`);
    }
    if (!checksumValid && payload.metadata?.checksum) {
      notes.push("Backup checksum signature mismatch or modified.");
    }

    const compatibility: "FULL" | "PARTIAL" | "INCOMPATIBLE" =
      missingTables.length === 0 ? "FULL" : missingTables.length < expectedTables.length ? "PARTIAL" : "INCOMPATIBLE";

    return {
      isValid: true,
      version: payload.metadata?.version || "1.0.0",
      generatedAt: payload.metadata?.generatedAt || new Date().toISOString(),
      generatedBy: payload.metadata?.generatedBy,
      totalRecords,
      tableCounts,
      checksumValid,
      tablesPresent,
      missingTables,
      compatibility,
      notes,
    };
  }

  /**
   * Restore/Import data into the database.
   * Supports CLEAN_RESTORE and MERGE modes.
   */
  static async restoreBackup(
    backup: BackupPayload,
    options: RestoreOptions = { mode: "CLEAN_RESTORE" }
  ): Promise<RestoreResult> {
    const startTime = Date.now();
    const mode = options.mode || "CLEAN_RESTORE";
    const data = backup.data;

    const recordsProcessed: Record<string, { inserted: number; updated: number; skipped: number }> = {};
    const errors: string[] = [];
    const warnings: string[] = [];

    const initStats = (table: string) => {
      recordsProcessed[table] = { inserted: 0, updated: 0, skipped: 0 };
    };

    try {
      if (mode === "CLEAN_RESTORE") {
        // Reverse dependency deletion to respect all foreign keys cleanly
        await prisma.$transaction(
          async (tx) => {
            // Delete leaf nodes first
            await tx.subtask.deleteMany({});
            await tx.taskAttachment.deleteMany({});
            await tx.taskComment.deleteMany({});
            await tx.task.deleteMany({});

            await tx.communicationLog.deleteMany({});
            await tx.messageTemplate.deleteMany({});
            await tx.supportTicket.deleteMany({});
            await tx.changeRequest.deleteMany({});
            await tx.opportunity.deleteMany({});
            await tx.scheduledJobRun.deleteMany({});

            await tx.projectMember.deleteMany({});
            await tx.payment.deleteMany({});
            await tx.expense.deleteMany({});

            // Break circular relation before deleting phases/invoices
            await tx.projectPhase.deleteMany({});
            await tx.invoiceItem.deleteMany({});
            await tx.recurringBillingPeriod.deleteMany({});
            await tx.invoice.deleteMany({});
            await tx.recurringContract.deleteMany({});

            await tx.project.deleteMany({});
            await tx.onboarding.deleteMany({});
            await tx.clientBusinessContact.deleteMany({});
            await tx.contact.deleteMany({});
            await tx.client.deleteMany({});

            await tx.leadActivity.deleteMany({});
            await tx.leadFollowUp.deleteMany({});
            await tx.meetingReminder.deleteMany({});
            await tx.meeting.deleteMany({});
            await tx.quotationItem.deleteMany({});
            await tx.quotation.deleteMany({});
            await tx.lead.deleteMany({});

            await tx.noteAttachment.deleteMany({});
            await tx.attendance.deleteMany({});
            await tx.notification.deleteMany({});
            await tx.activityLog.deleteMany({});
            await tx.expenseCategory.deleteMany({});

            // If preserveUsers is false or users list is provided, replace users
            if (Array.isArray(data.users) && data.users.length > 0) {
              await tx.user.deleteMany({});
            }
          },
          { timeout: 30000 }
        );
      }

      // ==========================================
      // PHASE 1: PARENT TABLES INSERTION
      // ==========================================

      // 1. Users
      initStats("users");
      if (Array.isArray(data.users)) {
        for (const u of data.users) {
          try {
            const existing = await prisma.user.findUnique({ where: { id: u.id } });
            const emailExisting = !existing && u.email ? await prisma.user.findUnique({ where: { email: u.email } }) : null;

            const userData = {
              name: u.name,
              email: u.email,
              passwordHash: u.passwordHash,
              role: u.role,
              phone: u.phone,
              department: u.department,
              avatarUrl: u.avatarUrl,
              isActive: u.isActive !== undefined ? u.isActive : true,
              createdAt: deserializeDate(u.createdAt) || new Date(),
              updatedAt: deserializeDate(u.updatedAt) || new Date(),
            };

            if (existing) {
              await prisma.user.update({
                where: { id: u.id },
                data: userData,
              });
              recordsProcessed.users.updated++;
            } else if (emailExisting) {
              await prisma.user.update({
                where: { id: emailExisting.id },
                data: userData,
              });
              recordsProcessed.users.updated++;
            } else {
              await prisma.user.create({
                data: { id: u.id, ...userData },
              });
              recordsProcessed.users.inserted++;
            }
          } catch (err: any) {
            warnings.push(`User ${u.email || u.id}: ${err.message}`);
            recordsProcessed.users.skipped++;
          }
        }
      }

      // 2. Expense Categories
      initStats("expenseCategories");
      if (Array.isArray(data.expenseCategories)) {
        for (const ec of data.expenseCategories) {
          try {
            await prisma.expenseCategory.upsert({
              where: { id: ec.id },
              update: {
                name: ec.name,
                isPredefined: ec.isPredefined || false,
                updatedAt: deserializeDate(ec.updatedAt) || new Date(),
              },
              create: {
                id: ec.id,
                name: ec.name,
                isPredefined: ec.isPredefined || false,
                createdAt: deserializeDate(ec.createdAt) || new Date(),
                updatedAt: deserializeDate(ec.updatedAt) || new Date(),
              },
            });
            recordsProcessed.expenseCategories.inserted++;
          } catch (err: any) {
            warnings.push(`ExpenseCategory ${ec.name || ec.id}: ${err.message}`);
            recordsProcessed.expenseCategories.skipped++;
          }
        }
      }

      // 3. Contacts
      initStats("contacts");
      if (Array.isArray(data.contacts)) {
        for (const c of data.contacts) {
          try {
            await prisma.contact.upsert({
              where: { id: c.id },
              update: {
                name: c.name,
                email: c.email,
                normalizedEmail: c.normalizedEmail,
                phone: c.phone,
                normalizedPhone: c.normalizedPhone,
                notes: c.notes,
                updatedAt: deserializeDate(c.updatedAt) || new Date(),
              },
              create: {
                id: c.id,
                name: c.name,
                email: c.email,
                normalizedEmail: c.normalizedEmail,
                phone: c.phone,
                normalizedPhone: c.normalizedPhone,
                notes: c.notes,
                createdAt: deserializeDate(c.createdAt) || new Date(),
                updatedAt: deserializeDate(c.updatedAt) || new Date(),
              },
            });
            recordsProcessed.contacts.inserted++;
          } catch (err: any) {
            warnings.push(`Contact ${c.name || c.id}: ${err.message}`);
            recordsProcessed.contacts.skipped++;
          }
        }
      }

      // 4. Message Templates
      initStats("messageTemplates");
      if (Array.isArray(data.messageTemplates)) {
        for (const mt of data.messageTemplates) {
          try {
            await prisma.messageTemplate.upsert({
              where: { key: mt.key },
              update: {
                title: mt.title,
                body: mt.body,
                channel: mt.channel || "WHATSAPP",
                allowedVariables: mt.allowedVariables,
                isActive: mt.isActive !== undefined ? mt.isActive : true,
                updatedAt: deserializeDate(mt.updatedAt) || new Date(),
              },
              create: {
                id: mt.id,
                key: mt.key,
                title: mt.title,
                body: mt.body,
                channel: mt.channel || "WHATSAPP",
                allowedVariables: mt.allowedVariables,
                isActive: mt.isActive !== undefined ? mt.isActive : true,
                createdAt: deserializeDate(mt.createdAt) || new Date(),
                updatedAt: deserializeDate(mt.updatedAt) || new Date(),
              },
            });
            recordsProcessed.messageTemplates.inserted++;
          } catch (err: any) {
            warnings.push(`MessageTemplate ${mt.key}: ${err.message}`);
            recordsProcessed.messageTemplates.skipped++;
          }
        }
      }

      // 5. Leads
      initStats("leads");
      if (Array.isArray(data.leads)) {
        for (const l of data.leads) {
          try {
            await prisma.lead.upsert({
              where: { id: l.id },
              update: {
                name: l.name,
                companyName: l.companyName,
                email: l.email,
                phone: l.phone,
                country: l.country,
                source: l.source,
                service: l.service,
                status: l.status,
                priority: l.priority,
                estimatedValue: deserializeDecimal(l.estimatedValue),
                assignedToId: l.assignedToId,
                nextFollowUpAt: deserializeDate(l.nextFollowUpAt),
                notes: l.notes,
                convertedAt: deserializeDate(l.convertedAt),
                updatedAt: deserializeDate(l.updatedAt) || new Date(),
              },
              create: {
                id: l.id,
                name: l.name,
                companyName: l.companyName,
                email: l.email,
                phone: l.phone,
                country: l.country,
                source: l.source,
                service: l.service,
                status: l.status,
                priority: l.priority,
                estimatedValue: deserializeDecimal(l.estimatedValue),
                assignedToId: l.assignedToId,
                nextFollowUpAt: deserializeDate(l.nextFollowUpAt),
                notes: l.notes,
                convertedAt: deserializeDate(l.convertedAt),
                createdAt: deserializeDate(l.createdAt) || new Date(),
                updatedAt: deserializeDate(l.updatedAt) || new Date(),
              },
            });
            recordsProcessed.leads.inserted++;
          } catch (err: any) {
            warnings.push(`Lead ${l.name || l.id}: ${err.message}`);
            recordsProcessed.leads.skipped++;
          }
        }
      }

      // 6. Clients
      initStats("clients");
      if (Array.isArray(data.clients)) {
        for (const cl of data.clients) {
          try {
            await prisma.client.upsert({
              where: { id: cl.id },
              update: {
                name: cl.name,
                companyName: cl.companyName,
                email: cl.email,
                phone: cl.phone,
                whatsapp: cl.whatsapp,
                address: cl.address,
                country: cl.country,
                website: cl.website,
                industry: cl.industry,
                status: cl.status,
                source: cl.source,
                assignedToId: cl.assignedToId,
                assignedInternId: cl.assignedInternId,
                convertedFromLeadId: cl.convertedFromLeadId,
                notes: cl.notes,
                updatedAt: deserializeDate(cl.updatedAt) || new Date(),
              },
              create: {
                id: cl.id,
                name: cl.name,
                companyName: cl.companyName,
                email: cl.email,
                phone: cl.phone,
                whatsapp: cl.whatsapp,
                address: cl.address,
                country: cl.country,
                website: cl.website,
                industry: cl.industry,
                status: cl.status,
                source: cl.source,
                assignedToId: cl.assignedToId,
                assignedInternId: cl.assignedInternId,
                convertedFromLeadId: cl.convertedFromLeadId,
                notes: cl.notes,
                createdAt: deserializeDate(cl.createdAt) || new Date(),
                updatedAt: deserializeDate(cl.updatedAt) || new Date(),
              },
            });
            recordsProcessed.clients.inserted++;
          } catch (err: any) {
            warnings.push(`Client ${cl.name || cl.id}: ${err.message}`);
            recordsProcessed.clients.skipped++;
          }
        }
      }

      // 7. Client Business Contacts
      initStats("clientBusinessContacts");
      if (Array.isArray(data.clientBusinessContacts)) {
        for (const cbc of data.clientBusinessContacts) {
          try {
            await prisma.clientBusinessContact.upsert({
              where: { id: cbc.id },
              update: {
                clientId: cbc.clientId,
                contactId: cbc.contactId,
                role: cbc.role,
                isPrimary: cbc.isPrimary || false,
              },
              create: {
                id: cbc.id,
                clientId: cbc.clientId,
                contactId: cbc.contactId,
                role: cbc.role,
                isPrimary: cbc.isPrimary || false,
                createdAt: deserializeDate(cbc.createdAt) || new Date(),
              },
            });
            recordsProcessed.clientBusinessContacts.inserted++;
          } catch (err: any) {
            recordsProcessed.clientBusinessContacts.skipped++;
          }
        }
      }

      // 8. Onboardings
      initStats("onboardings");
      if (Array.isArray(data.onboardings)) {
        for (const ob of data.onboardings) {
          try {
            await prisma.onboarding.upsert({
              where: { id: ob.id },
              update: {
                clientId: ob.clientId,
                status: ob.status,
                businessInfo: ob.businessInfo,
                contactInfo: ob.contactInfo,
                services: ob.services,
                startDate: deserializeDate(ob.startDate),
                targetEndDate: deserializeDate(ob.targetEndDate),
                completedAt: deserializeDate(ob.completedAt),
                dealInfo: ob.dealInfo,
                documents: ob.documents,
                notes: ob.notes,
                updatedAt: deserializeDate(ob.updatedAt) || new Date(),
              },
              create: {
                id: ob.id,
                clientId: ob.clientId,
                status: ob.status,
                businessInfo: ob.businessInfo,
                contactInfo: ob.contactInfo,
                services: ob.services,
                startDate: deserializeDate(ob.startDate),
                targetEndDate: deserializeDate(ob.targetEndDate),
                completedAt: deserializeDate(ob.completedAt),
                dealInfo: ob.dealInfo,
                documents: ob.documents,
                notes: ob.notes,
                createdAt: deserializeDate(ob.createdAt) || new Date(),
                updatedAt: deserializeDate(ob.updatedAt) || new Date(),
              },
            });
            recordsProcessed.onboardings.inserted++;
          } catch (err: any) {
            recordsProcessed.onboardings.skipped++;
          }
        }
      }

      // 9. Projects
      initStats("projects");
      if (Array.isArray(data.projects)) {
        for (const pr of data.projects) {
          try {
            await prisma.project.upsert({
              where: { id: pr.id },
              update: {
                clientId: pr.clientId,
                name: pr.name,
                description: pr.description,
                serviceType: pr.serviceType,
                status: pr.status,
                priority: pr.priority,
                startDate: deserializeDate(pr.startDate),
                deadline: deserializeDate(pr.deadline),
                completedAt: deserializeDate(pr.completedAt),
                contractValue: deserializeDecimal(pr.contractValue),
                originalContractValue: deserializeDecimal(pr.originalContractValue),
                revisedTargetDate: deserializeDate(pr.revisedTargetDate),
                freeRevisionLimit: pr.freeRevisionLimit || 2,
                freeRevisionsUsed: pr.freeRevisionsUsed || 0,
                supportStartDate: deserializeDate(pr.supportStartDate),
                supportEndDate: deserializeDate(pr.supportEndDate),
                currency: pr.currency || "INR",
                paymentStatus: pr.paymentStatus || "UNPAID",
                contractType: pr.contractType || "FIXED_PRICE",
                duration: pr.duration,
                ownerId: pr.ownerId,
                notes: pr.notes,
                updatedAt: deserializeDate(pr.updatedAt) || new Date(),
              },
              create: {
                id: pr.id,
                clientId: pr.clientId,
                name: pr.name,
                description: pr.description,
                serviceType: pr.serviceType,
                status: pr.status,
                priority: pr.priority,
                startDate: deserializeDate(pr.startDate),
                deadline: deserializeDate(pr.deadline),
                completedAt: deserializeDate(pr.completedAt),
                contractValue: deserializeDecimal(pr.contractValue),
                originalContractValue: deserializeDecimal(pr.originalContractValue),
                revisedTargetDate: deserializeDate(pr.revisedTargetDate),
                freeRevisionLimit: pr.freeRevisionLimit || 2,
                freeRevisionsUsed: pr.freeRevisionsUsed || 0,
                supportStartDate: deserializeDate(pr.supportStartDate),
                supportEndDate: deserializeDate(pr.supportEndDate),
                currency: pr.currency || "INR",
                paymentStatus: pr.paymentStatus || "UNPAID",
                contractType: pr.contractType || "FIXED_PRICE",
                duration: pr.duration,
                ownerId: pr.ownerId,
                notes: pr.notes,
                createdAt: deserializeDate(pr.createdAt) || new Date(),
                updatedAt: deserializeDate(pr.updatedAt) || new Date(),
              },
            });
            recordsProcessed.projects.inserted++;
          } catch (err: any) {
            warnings.push(`Project ${pr.name || pr.id}: ${err.message}`);
            recordsProcessed.projects.skipped++;
          }
        }
      }

      // 10. Project Members
      initStats("projectMembers");
      if (Array.isArray(data.projectMembers)) {
        for (const pm of data.projectMembers) {
          try {
            await prisma.projectMember.upsert({
              where: { id: pm.id },
              update: {
                projectId: pm.projectId,
                userId: pm.userId,
                role: pm.role,
              },
              create: {
                id: pm.id,
                projectId: pm.projectId,
                userId: pm.userId,
                role: pm.role,
                createdAt: deserializeDate(pm.createdAt) || new Date(),
              },
            });
            recordsProcessed.projectMembers.inserted++;
          } catch (err: any) {
            recordsProcessed.projectMembers.skipped++;
          }
        }
      }

      // 11. Opportunities
      initStats("opportunities");
      if (Array.isArray(data.opportunities)) {
        for (const opp of data.opportunities) {
          try {
            await prisma.opportunity.upsert({
              where: { id: opp.id },
              update: {
                opportunityNumber: opp.opportunityNumber,
                clientId: opp.clientId,
                relatedProjectId: opp.relatedProjectId,
                title: opp.title,
                description: opp.description,
                serviceType: opp.serviceType || "WEBSITE",
                classification: opp.classification,
                status: opp.status || "NEW",
                estimatedValue: deserializeDecimal(opp.estimatedValue),
                estimatedDays: opp.estimatedDays,
                assignedToId: opp.assignedToId,
                createdById: opp.createdById,
                nextAction: opp.nextAction,
                nextActionAt: deserializeDate(opp.nextActionAt),
                convertedAt: deserializeDate(opp.convertedAt),
                updatedAt: deserializeDate(opp.updatedAt) || new Date(),
              },
              create: {
                id: opp.id,
                opportunityNumber: opp.opportunityNumber,
                clientId: opp.clientId,
                relatedProjectId: opp.relatedProjectId,
                title: opp.title,
                description: opp.description,
                serviceType: opp.serviceType || "WEBSITE",
                classification: opp.classification,
                status: opp.status || "NEW",
                estimatedValue: deserializeDecimal(opp.estimatedValue),
                estimatedDays: opp.estimatedDays,
                assignedToId: opp.assignedToId,
                createdById: opp.createdById,
                nextAction: opp.nextAction,
                nextActionAt: deserializeDate(opp.nextActionAt),
                convertedAt: deserializeDate(opp.convertedAt),
                createdAt: deserializeDate(opp.createdAt) || new Date(),
                updatedAt: deserializeDate(opp.updatedAt) || new Date(),
              },
            });
            recordsProcessed.opportunities.inserted++;
          } catch (err: any) {
            warnings.push(`Opportunity ${opp.title || opp.id}: ${err.message}`);
            recordsProcessed.opportunities.skipped++;
          }
        }
      }

      // 12. Quotations & Items
      initStats("quotations");
      initStats("quotationItems");
      if (Array.isArray(data.quotations)) {
        for (const q of data.quotations) {
          try {
            await prisma.quotation.upsert({
              where: { id: q.id },
              update: {
                quotationNumber: q.quotationNumber,
                leadId: q.leadId,
                clientId: q.clientId,
                opportunityId: q.opportunityId,
                createdById: q.createdById,
                contactName: q.contactName,
                companyName: q.companyName,
                email: q.email,
                phone: q.phone,
                status: q.status,
                currency: q.currency || "INR",
                discountAmount: deserializeDecimal(q.discountAmount) || new Prisma.Decimal(0),
                taxRate: deserializeDecimal(q.taxRate) || new Prisma.Decimal(0),
                subtotal: deserializeDecimal(q.subtotal) || new Prisma.Decimal(0),
                totalAmount: deserializeDecimal(q.totalAmount) || new Prisma.Decimal(0),
                validUntil: deserializeDate(q.validUntil),
                terms: q.terms,
                notes: q.notes,
                updatedAt: deserializeDate(q.updatedAt) || new Date(),
              },
              create: {
                id: q.id,
                quotationNumber: q.quotationNumber,
                leadId: q.leadId,
                clientId: q.clientId,
                opportunityId: q.opportunityId,
                createdById: q.createdById,
                contactName: q.contactName,
                companyName: q.companyName,
                email: q.email,
                phone: q.phone,
                status: q.status,
                currency: q.currency || "INR",
                discountAmount: deserializeDecimal(q.discountAmount) || new Prisma.Decimal(0),
                taxRate: deserializeDecimal(q.taxRate) || new Prisma.Decimal(0),
                subtotal: deserializeDecimal(q.subtotal) || new Prisma.Decimal(0),
                totalAmount: deserializeDecimal(q.totalAmount) || new Prisma.Decimal(0),
                validUntil: deserializeDate(q.validUntil),
                terms: q.terms,
                notes: q.notes,
                createdAt: deserializeDate(q.createdAt) || new Date(),
                updatedAt: deserializeDate(q.updatedAt) || new Date(),
              },
            });
            recordsProcessed.quotations.inserted++;
          } catch (err: any) {
            recordsProcessed.quotations.skipped++;
          }
        }
      }

      if (Array.isArray(data.quotationItems)) {
        for (const qi of data.quotationItems) {
          try {
            await prisma.quotationItem.upsert({
              where: { id: qi.id },
              update: {
                quotationId: qi.quotationId,
                description: qi.description,
                quantity: qi.quantity || 1,
                unitRate: deserializeDecimal(qi.unitRate) || new Prisma.Decimal(0),
                amount: deserializeDecimal(qi.amount) || new Prisma.Decimal(0),
                order: qi.order || 0,
              },
              create: {
                id: qi.id,
                quotationId: qi.quotationId,
                description: qi.description,
                quantity: qi.quantity || 1,
                unitRate: deserializeDecimal(qi.unitRate) || new Prisma.Decimal(0),
                amount: deserializeDecimal(qi.amount) || new Prisma.Decimal(0),
                order: qi.order || 0,
              },
            });
            recordsProcessed.quotationItems.inserted++;
          } catch (err: any) {
            recordsProcessed.quotationItems.skipped++;
          }
        }
      }

      // 13. Invoices & Items
      initStats("invoices");
      initStats("invoiceItems");
      if (Array.isArray(data.invoices)) {
        for (const inv of data.invoices) {
          try {
            await prisma.invoice.upsert({
              where: { id: inv.id },
              update: {
                invoiceNumber: inv.invoiceNumber,
                projectId: inv.projectId,
                clientId: inv.clientId,
                createdById: inv.createdById,
                issueDate: deserializeDate(inv.issueDate) || new Date(),
                dueDate: deserializeDate(inv.dueDate),
                status: inv.status,
                currency: inv.currency || "INR",
                discountAmount: deserializeDecimal(inv.discountAmount) || new Prisma.Decimal(0),
                taxRate: deserializeDecimal(inv.taxRate) || new Prisma.Decimal(0),
                subtotal: deserializeDecimal(inv.subtotal) || new Prisma.Decimal(0),
                totalAmount: deserializeDecimal(inv.totalAmount) || new Prisma.Decimal(0),
                terms: inv.terms,
                notes: inv.notes,
                updatedAt: deserializeDate(inv.updatedAt) || new Date(),
              },
              create: {
                id: inv.id,
                invoiceNumber: inv.invoiceNumber,
                projectId: inv.projectId,
                clientId: inv.clientId,
                createdById: inv.createdById,
                issueDate: deserializeDate(inv.issueDate) || new Date(),
                dueDate: deserializeDate(inv.dueDate),
                status: inv.status,
                currency: inv.currency || "INR",
                discountAmount: deserializeDecimal(inv.discountAmount) || new Prisma.Decimal(0),
                taxRate: deserializeDecimal(inv.taxRate) || new Prisma.Decimal(0),
                subtotal: deserializeDecimal(inv.subtotal) || new Prisma.Decimal(0),
                totalAmount: deserializeDecimal(inv.totalAmount) || new Prisma.Decimal(0),
                terms: inv.terms,
                notes: inv.notes,
                createdAt: deserializeDate(inv.createdAt) || new Date(),
                updatedAt: deserializeDate(inv.updatedAt) || new Date(),
              },
            });
            recordsProcessed.invoices.inserted++;
          } catch (err: any) {
            recordsProcessed.invoices.skipped++;
          }
        }
      }

      if (Array.isArray(data.invoiceItems)) {
        for (const ii of data.invoiceItems) {
          try {
            await prisma.invoiceItem.upsert({
              where: { id: ii.id },
              update: {
                invoiceId: ii.invoiceId,
                description: ii.description,
                quantity: ii.quantity || 1,
                unitRate: deserializeDecimal(ii.unitRate) || new Prisma.Decimal(0),
                amount: deserializeDecimal(ii.amount) || new Prisma.Decimal(0),
                order: ii.order || 0,
              },
              create: {
                id: ii.id,
                invoiceId: ii.invoiceId,
                description: ii.description,
                quantity: ii.quantity || 1,
                unitRate: deserializeDecimal(ii.unitRate) || new Prisma.Decimal(0),
                amount: deserializeDecimal(ii.amount) || new Prisma.Decimal(0),
                order: ii.order || 0,
              },
            });
            recordsProcessed.invoiceItems.inserted++;
          } catch (err: any) {
            recordsProcessed.invoiceItems.skipped++;
          }
        }
      }

      // 14. Change Requests
      initStats("changeRequests");
      if (Array.isArray(data.changeRequests)) {
        for (const cr of data.changeRequests) {
          try {
            await prisma.changeRequest.upsert({
              where: { id: cr.id },
              update: {
                changeRequestNumber: cr.changeRequestNumber,
                projectId: cr.projectId,
                opportunityId: cr.opportunityId,
                title: cr.title,
                description: cr.description,
                reason: cr.reason,
                additionalAmount: deserializeDecimal(cr.additionalAmount) || new Prisma.Decimal(0),
                additionalWorkingDays: cr.additionalWorkingDays || 0,
                status: cr.status || "DRAFT",
                quotationId: cr.quotationId,
                invoiceId: cr.invoiceId,
                approvedAt: deserializeDate(cr.approvedAt),
                approvedById: cr.approvedById,
                completedAt: deserializeDate(cr.completedAt),
                updatedAt: deserializeDate(cr.updatedAt) || new Date(),
              },
              create: {
                id: cr.id,
                changeRequestNumber: cr.changeRequestNumber,
                projectId: cr.projectId,
                opportunityId: cr.opportunityId,
                title: cr.title,
                description: cr.description,
                reason: cr.reason,
                additionalAmount: deserializeDecimal(cr.additionalAmount) || new Prisma.Decimal(0),
                additionalWorkingDays: cr.additionalWorkingDays || 0,
                status: cr.status || "DRAFT",
                quotationId: cr.quotationId,
                invoiceId: cr.invoiceId,
                approvedAt: deserializeDate(cr.approvedAt),
                approvedById: cr.approvedById,
                completedAt: deserializeDate(cr.completedAt),
                createdAt: deserializeDate(cr.createdAt) || new Date(),
                updatedAt: deserializeDate(cr.updatedAt) || new Date(),
              },
            });
            recordsProcessed.changeRequests.inserted++;
          } catch (err: any) {
            recordsProcessed.changeRequests.skipped++;
          }
        }
      }

      // 15. Support Tickets
      initStats("supportTickets");
      if (Array.isArray(data.supportTickets)) {
        for (const st of data.supportTickets) {
          try {
            await prisma.supportTicket.upsert({
              where: { id: st.id },
              update: {
                ticketNumber: st.ticketNumber,
                clientId: st.clientId,
                projectId: st.projectId,
                opportunityId: st.opportunityId,
                title: st.title,
                description: st.description,
                coverage: st.coverage || "WARRANTY",
                priority: st.priority || "MEDIUM",
                status: st.status || "OPEN",
                amount: deserializeDecimal(st.amount) || new Prisma.Decimal(0),
                assignedToId: st.assignedToId,
                createdById: st.createdById,
                resolvedAt: deserializeDate(st.resolvedAt),
                updatedAt: deserializeDate(st.updatedAt) || new Date(),
              },
              create: {
                id: st.id,
                ticketNumber: st.ticketNumber,
                clientId: st.clientId,
                projectId: st.projectId,
                opportunityId: st.opportunityId,
                title: st.title,
                description: st.description,
                coverage: st.coverage || "WARRANTY",
                priority: st.priority || "MEDIUM",
                status: st.status || "OPEN",
                amount: deserializeDecimal(st.amount) || new Prisma.Decimal(0),
                assignedToId: st.assignedToId,
                createdById: st.createdById,
                resolvedAt: deserializeDate(st.resolvedAt),
                createdAt: deserializeDate(st.createdAt) || new Date(),
                updatedAt: deserializeDate(st.updatedAt) || new Date(),
              },
            });
            recordsProcessed.supportTickets.inserted++;
          } catch (err: any) {
            recordsProcessed.supportTickets.skipped++;
          }
        }
      }

      // 16. Communication Logs
      initStats("communicationLogs");
      if (Array.isArray(data.communicationLogs)) {
        for (const cl of data.communicationLogs) {
          try {
            await prisma.communicationLog.upsert({
              where: { id: cl.id },
              update: {
                clientId: cl.clientId,
                leadId: cl.leadId,
                projectId: cl.projectId,
                opportunityId: cl.opportunityId,
                templateId: cl.templateId,
                channel: cl.channel || "WHATSAPP",
                recipientName: cl.recipientName,
                recipientPhone: cl.recipientPhone,
                recipientEmail: cl.recipientEmail,
                renderedBody: cl.renderedBody,
                status: cl.status || "PREPARED",
                preparedById: cl.preparedById,
                preparedAt: deserializeDate(cl.preparedAt) || new Date(),
                sentAt: deserializeDate(cl.sentAt),
                updatedAt: deserializeDate(cl.updatedAt) || new Date(),
              },
              create: {
                id: cl.id,
                clientId: cl.clientId,
                leadId: cl.leadId,
                projectId: cl.projectId,
                opportunityId: cl.opportunityId,
                templateId: cl.templateId,
                channel: cl.channel || "WHATSAPP",
                recipientName: cl.recipientName,
                recipientPhone: cl.recipientPhone,
                recipientEmail: cl.recipientEmail,
                renderedBody: cl.renderedBody,
                status: cl.status || "PREPARED",
                preparedById: cl.preparedById,
                preparedAt: deserializeDate(cl.preparedAt) || new Date(),
                sentAt: deserializeDate(cl.sentAt),
                createdAt: deserializeDate(cl.createdAt) || new Date(),
                updatedAt: deserializeDate(cl.updatedAt) || new Date(),
              },
            });
            recordsProcessed.communicationLogs.inserted++;
          } catch (err: any) {
            recordsProcessed.communicationLogs.skipped++;
          }
        }
      }

      // 17. Project Phases
      initStats("projectPhases");
      if (Array.isArray(data.projectPhases)) {
        for (const ph of data.projectPhases) {
          try {
            await prisma.projectPhase.upsert({
              where: { id: ph.id },
              update: {
                projectId: ph.projectId,
                name: ph.name,
                description: ph.description,
                startDate: deserializeDate(ph.startDate),
                endDate: deserializeDate(ph.endDate),
                dueDate: deserializeDate(ph.dueDate),
                amount: deserializeDecimal(ph.amount) || new Prisma.Decimal(0),
                paymentStatus: ph.paymentStatus || "UNPAID",
                paymentReceivedDate: deserializeDate(ph.paymentReceivedDate),
                invoiceId: ph.invoiceId,
                status: ph.status,
                progress: ph.progress || 0,
                order: ph.order || 0,
                updatedAt: deserializeDate(ph.updatedAt) || new Date(),
              },
              create: {
                id: ph.id,
                projectId: ph.projectId,
                name: ph.name,
                description: ph.description,
                startDate: deserializeDate(ph.startDate),
                endDate: deserializeDate(ph.endDate),
                dueDate: deserializeDate(ph.dueDate),
                amount: deserializeDecimal(ph.amount) || new Prisma.Decimal(0),
                paymentStatus: ph.paymentStatus || "UNPAID",
                paymentReceivedDate: deserializeDate(ph.paymentReceivedDate),
                invoiceId: ph.invoiceId,
                status: ph.status,
                progress: ph.progress || 0,
                order: ph.order || 0,
                createdAt: deserializeDate(ph.createdAt) || new Date(),
                updatedAt: deserializeDate(ph.updatedAt) || new Date(),
              },
            });
            recordsProcessed.projectPhases.inserted++;
          } catch (err: any) {
            recordsProcessed.projectPhases.skipped++;
          }
        }
      }

      // 18. Tasks
      initStats("tasks");
      if (Array.isArray(data.tasks)) {
        for (const t of data.tasks) {
          try {
            await prisma.task.upsert({
              where: { id: t.id },
              update: {
                projectId: t.projectId,
                clientId: t.clientId,
                title: t.title,
                description: t.description,
                status: t.status,
                priority: t.priority,
                assignedToId: t.assignedToId,
                assignedInternId: t.assignedInternId,
                createdById: t.createdById,
                startDate: deserializeDate(t.startDate),
                dueDate: deserializeDate(t.dueDate),
                completedAt: deserializeDate(t.completedAt),
                declineReason: t.declineReason,
                phaseId: t.phaseId,
                updatedAt: deserializeDate(t.updatedAt) || new Date(),
              },
              create: {
                id: t.id,
                projectId: t.projectId,
                clientId: t.clientId,
                title: t.title,
                description: t.description,
                status: t.status,
                priority: t.priority,
                assignedToId: t.assignedToId,
                assignedInternId: t.assignedInternId,
                createdById: t.createdById,
                startDate: deserializeDate(t.startDate),
                dueDate: deserializeDate(t.dueDate),
                completedAt: deserializeDate(t.completedAt),
                declineReason: t.declineReason,
                phaseId: t.phaseId,
                createdAt: deserializeDate(t.createdAt) || new Date(),
                updatedAt: deserializeDate(t.updatedAt) || new Date(),
              },
            });
            recordsProcessed.tasks.inserted++;
          } catch (err: any) {
            recordsProcessed.tasks.skipped++;
          }
        }
      }

      // 19. Subtasks, Comments, Attachments
      initStats("subtasks");
      if (Array.isArray(data.subtasks)) {
        for (const st of data.subtasks) {
          try {
            await prisma.subtask.upsert({
              where: { id: st.id },
              update: {
                taskId: st.taskId,
                title: st.title,
                isCompleted: st.isCompleted || false,
                updatedAt: deserializeDate(st.updatedAt) || new Date(),
              },
              create: {
                id: st.id,
                taskId: st.taskId,
                title: st.title,
                isCompleted: st.isCompleted || false,
                createdAt: deserializeDate(st.createdAt) || new Date(),
                updatedAt: deserializeDate(st.updatedAt) || new Date(),
              },
            });
            recordsProcessed.subtasks.inserted++;
          } catch (err: any) {
            recordsProcessed.subtasks.skipped++;
          }
        }
      }

      initStats("taskComments");
      if (Array.isArray(data.taskComments)) {
        for (const tc of data.taskComments) {
          try {
            await prisma.taskComment.upsert({
              where: { id: tc.id },
              update: {
                taskId: tc.taskId,
                userId: tc.userId,
                content: tc.content,
                updatedAt: deserializeDate(tc.updatedAt) || new Date(),
              },
              create: {
                id: tc.id,
                taskId: tc.taskId,
                userId: tc.userId,
                content: tc.content,
                createdAt: deserializeDate(tc.createdAt) || new Date(),
                updatedAt: deserializeDate(tc.updatedAt) || new Date(),
              },
            });
            recordsProcessed.taskComments.inserted++;
          } catch (err: any) {
            recordsProcessed.taskComments.skipped++;
          }
        }
      }

      initStats("taskAttachments");
      if (Array.isArray(data.taskAttachments)) {
        for (const ta of data.taskAttachments) {
          try {
            await prisma.taskAttachment.upsert({
              where: { id: ta.id },
              update: {
                taskId: ta.taskId,
                uploadedById: ta.uploadedById,
                fileName: ta.fileName,
                fileUrl: ta.fileUrl,
                fileType: ta.fileType,
                fileSize: ta.fileSize,
              },
              create: {
                id: ta.id,
                taskId: ta.taskId,
                uploadedById: ta.uploadedById,
                fileName: ta.fileName,
                fileUrl: ta.fileUrl,
                fileType: ta.fileType,
                fileSize: ta.fileSize,
                createdAt: deserializeDate(ta.createdAt) || new Date(),
              },
            });
            recordsProcessed.taskAttachments.inserted++;
          } catch (err: any) {
            recordsProcessed.taskAttachments.skipped++;
          }
        }
      }

      // 20. Lead Activities & Followups
      initStats("leadActivities");
      if (Array.isArray(data.leadActivities)) {
        for (const la of data.leadActivities) {
          try {
            await prisma.leadActivity.upsert({
              where: { id: la.id },
              update: {
                leadId: la.leadId,
                userId: la.userId,
                type: la.type,
                content: la.content,
                metadata: la.metadata,
              },
              create: {
                id: la.id,
                leadId: la.leadId,
                userId: la.userId,
                type: la.type,
                content: la.content,
                metadata: la.metadata,
                createdAt: deserializeDate(la.createdAt) || new Date(),
              },
            });
            recordsProcessed.leadActivities.inserted++;
          } catch (err: any) {
            recordsProcessed.leadActivities.skipped++;
          }
        }
      }

      initStats("leadFollowUps");
      if (Array.isArray(data.leadFollowUps)) {
        for (const lf of data.leadFollowUps) {
          try {
            await prisma.leadFollowUp.upsert({
              where: { id: lf.id },
              update: {
                leadId: lf.leadId,
                type: lf.type,
                notes: lf.notes,
                dueDate: deserializeDate(lf.dueDate) || new Date(),
                assignedToId: lf.assignedToId,
                isCompleted: lf.isCompleted || false,
                completedAt: deserializeDate(lf.completedAt),
                createdById: lf.createdById,
                updatedAt: deserializeDate(lf.updatedAt) || new Date(),
              },
              create: {
                id: lf.id,
                leadId: lf.leadId,
                type: lf.type,
                notes: lf.notes,
                dueDate: deserializeDate(lf.dueDate) || new Date(),
                assignedToId: lf.assignedToId,
                isCompleted: lf.isCompleted || false,
                completedAt: deserializeDate(lf.completedAt),
                createdById: lf.createdById,
                createdAt: deserializeDate(lf.createdAt) || new Date(),
                updatedAt: deserializeDate(lf.updatedAt) || new Date(),
              },
            });
            recordsProcessed.leadFollowUps.inserted++;
          } catch (err: any) {
            recordsProcessed.leadFollowUps.skipped++;
          }
        }
      }

      // 21. Meetings & Reminders
      initStats("meetings");
      initStats("meetingReminders");
      if (Array.isArray(data.meetings)) {
        for (const m of data.meetings) {
          try {
            await prisma.meeting.upsert({
              where: { id: m.id },
              update: {
                title: m.title,
                leadId: m.leadId,
                clientId: m.clientId,
                meetingDate: deserializeDate(m.meetingDate) || new Date(),
                startTime: m.startTime,
                endTime: m.endTime,
                type: m.type,
                meetingLink: m.meetingLink,
                location: m.location,
                participants: m.participants,
                notes: m.notes,
                status: m.status,
                organizerId: m.organizerId,
                updatedAt: deserializeDate(m.updatedAt) || new Date(),
              },
              create: {
                id: m.id,
                title: m.title,
                leadId: m.leadId,
                clientId: m.clientId,
                meetingDate: deserializeDate(m.meetingDate) || new Date(),
                startTime: m.startTime,
                endTime: m.endTime,
                type: m.type,
                meetingLink: m.meetingLink,
                location: m.location,
                participants: m.participants,
                notes: m.notes,
                status: m.status,
                organizerId: m.organizerId,
                createdAt: deserializeDate(m.createdAt) || new Date(),
                updatedAt: deserializeDate(m.updatedAt) || new Date(),
              },
            });
            recordsProcessed.meetings.inserted++;
          } catch (err: any) {
            recordsProcessed.meetings.skipped++;
          }
        }
      }

      if (Array.isArray(data.meetingReminders)) {
        for (const mr of data.meetingReminders) {
          try {
            await prisma.meetingReminder.upsert({
              where: { id: mr.id },
              update: {
                meetingId: mr.meetingId,
                recipientType: mr.recipientType,
                recipientId: mr.recipientId,
                recipientName: mr.recipientName,
                recipientEmail: mr.recipientEmail,
                remindAt: deserializeDate(mr.remindAt) || new Date(),
                channel: mr.channel || "NOTIFICATION",
                status: mr.status,
                sentAt: deserializeDate(mr.sentAt),
                notes: mr.notes,
              },
              create: {
                id: mr.id,
                meetingId: mr.meetingId,
                recipientType: mr.recipientType,
                recipientId: mr.recipientId,
                recipientName: mr.recipientName,
                recipientEmail: mr.recipientEmail,
                remindAt: deserializeDate(mr.remindAt) || new Date(),
                channel: mr.channel || "NOTIFICATION",
                status: mr.status,
                sentAt: deserializeDate(mr.sentAt),
                notes: mr.notes,
                createdAt: deserializeDate(mr.createdAt) || new Date(),
              },
            });
            recordsProcessed.meetingReminders.inserted++;
          } catch (err: any) {
            recordsProcessed.meetingReminders.skipped++;
          }
        }
      }

      // 22. Recurring Contracts & Periods
      initStats("recurringContracts");
      initStats("recurringBillingPeriods");
      if (Array.isArray(data.recurringContracts)) {
        for (const rc of data.recurringContracts) {
          try {
            await prisma.recurringContract.upsert({
              where: { id: rc.id },
              update: {
                title: rc.title,
                clientId: rc.clientId,
                projectId: rc.projectId,
                createdById: rc.createdById,
                startDate: deserializeDate(rc.startDate) || new Date(),
                endDate: deserializeDate(rc.endDate) || new Date(),
                durationMonths: rc.durationMonths || 12,
                billingFrequency: rc.billingFrequency || "MONTHLY",
                monthlyAmount: deserializeDecimal(rc.monthlyAmount) || new Prisma.Decimal(0),
                currency: rc.currency || "INR",
                status: rc.status || "ACTIVE",
                notes: rc.notes,
                updatedAt: deserializeDate(rc.updatedAt) || new Date(),
              },
              create: {
                id: rc.id,
                title: rc.title,
                clientId: rc.clientId,
                projectId: rc.projectId,
                createdById: rc.createdById,
                startDate: deserializeDate(rc.startDate) || new Date(),
                endDate: deserializeDate(rc.endDate) || new Date(),
                durationMonths: rc.durationMonths || 12,
                billingFrequency: rc.billingFrequency || "MONTHLY",
                monthlyAmount: deserializeDecimal(rc.monthlyAmount) || new Prisma.Decimal(0),
                currency: rc.currency || "INR",
                status: rc.status || "ACTIVE",
                notes: rc.notes,
                createdAt: deserializeDate(rc.createdAt) || new Date(),
                updatedAt: deserializeDate(rc.updatedAt) || new Date(),
              },
            });
            recordsProcessed.recurringContracts.inserted++;
          } catch (err: any) {
            recordsProcessed.recurringContracts.skipped++;
          }
        }
      }

      if (Array.isArray(data.recurringBillingPeriods)) {
        for (const rbp of data.recurringBillingPeriods) {
          try {
            await prisma.recurringBillingPeriod.upsert({
              where: { id: rbp.id },
              update: {
                contractId: rbp.contractId,
                periodNumber: rbp.periodNumber,
                periodStartDate: deserializeDate(rbp.periodStartDate) || new Date(),
                periodEndDate: deserializeDate(rbp.periodEndDate) || new Date(),
                dueDate: deserializeDate(rbp.dueDate) || new Date(),
                amount: deserializeDecimal(rbp.amount) || new Prisma.Decimal(0),
                invoiceId: rbp.invoiceId,
                status: rbp.status,
                updatedAt: deserializeDate(rbp.updatedAt) || new Date(),
              },
              create: {
                id: rbp.id,
                contractId: rbp.contractId,
                periodNumber: rbp.periodNumber,
                periodStartDate: deserializeDate(rbp.periodStartDate) || new Date(),
                periodEndDate: deserializeDate(rbp.periodEndDate) || new Date(),
                dueDate: deserializeDate(rbp.dueDate) || new Date(),
                amount: deserializeDecimal(rbp.amount) || new Prisma.Decimal(0),
                invoiceId: rbp.invoiceId,
                status: rbp.status,
                createdAt: deserializeDate(rbp.createdAt) || new Date(),
                updatedAt: deserializeDate(rbp.updatedAt) || new Date(),
              },
            });
            recordsProcessed.recurringBillingPeriods.inserted++;
          } catch (err: any) {
            recordsProcessed.recurringBillingPeriods.skipped++;
          }
        }
      }

      // 23. Payments & Expenses
      initStats("payments");
      initStats("expenses");
      if (Array.isArray(data.payments)) {
        for (const p of data.payments) {
          try {
            await prisma.payment.upsert({
              where: { id: p.id },
              update: {
                clientId: p.clientId,
                projectId: p.projectId,
                amount: deserializeDecimal(p.amount) || new Prisma.Decimal(0),
                paymentDate: deserializeDate(p.paymentDate) || new Date(),
                method: p.method,
                status: p.status,
                reference: p.reference,
                notes: p.notes,
                recordedById: p.recordedById,
                invoiceId: p.invoiceId,
                phaseId: p.phaseId,
                updatedAt: deserializeDate(p.updatedAt) || new Date(),
              },
              create: {
                id: p.id,
                clientId: p.clientId,
                projectId: p.projectId,
                amount: deserializeDecimal(p.amount) || new Prisma.Decimal(0),
                paymentDate: deserializeDate(p.paymentDate) || new Date(),
                method: p.method,
                status: p.status,
                reference: p.reference,
                notes: p.notes,
                recordedById: p.recordedById,
                invoiceId: p.invoiceId,
                phaseId: p.phaseId,
                createdAt: deserializeDate(p.createdAt) || new Date(),
                updatedAt: deserializeDate(p.updatedAt) || new Date(),
              },
            });
            recordsProcessed.payments.inserted++;
          } catch (err: any) {
            recordsProcessed.payments.skipped++;
          }
        }
      }

      if (Array.isArray(data.expenses)) {
        for (const exp of data.expenses) {
          try {
            await prisma.expense.upsert({
              where: { id: exp.id },
              update: {
                projectId: exp.projectId,
                clientId: exp.clientId,
                category: exp.category,
                description: exp.description,
                amount: deserializeDecimal(exp.amount) || new Prisma.Decimal(0),
                expenseDate: deserializeDate(exp.expenseDate) || new Date(),
                vendor: exp.vendor,
                paymentMethod: exp.paymentMethod,
                recordedById: exp.recordedById,
                notes: exp.notes,
                updatedAt: deserializeDate(exp.updatedAt) || new Date(),
              },
              create: {
                id: exp.id,
                projectId: exp.projectId,
                clientId: exp.clientId,
                category: exp.category,
                description: exp.description,
                amount: deserializeDecimal(exp.amount) || new Prisma.Decimal(0),
                expenseDate: deserializeDate(exp.expenseDate) || new Date(),
                vendor: exp.vendor,
                paymentMethod: exp.paymentMethod,
                recordedById: exp.recordedById,
                notes: exp.notes,
                createdAt: deserializeDate(exp.createdAt) || new Date(),
                updatedAt: deserializeDate(exp.updatedAt) || new Date(),
              },
            });
            recordsProcessed.expenses.inserted++;
          } catch (err: any) {
            recordsProcessed.expenses.skipped++;
          }
        }
      }

      // 24. Attendance, Notifications, Activity Logs, Note Attachments
      initStats("attendance");
      if (Array.isArray(data.attendance)) {
        for (const att of data.attendance) {
          try {
            await prisma.attendance.upsert({
              where: { id: att.id },
              update: {
                userId: att.userId,
                date: deserializeDate(att.date) || new Date(),
                checkIn: deserializeDate(att.checkIn),
                checkOut: deserializeDate(att.checkOut),
                status: att.status,
                notes: att.notes,
                durationMinutes: att.durationMinutes,
                updatedAt: deserializeDate(att.updatedAt) || new Date(),
              },
              create: {
                id: att.id,
                userId: att.userId,
                date: deserializeDate(att.date) || new Date(),
                checkIn: deserializeDate(att.checkIn),
                checkOut: deserializeDate(att.checkOut),
                status: att.status,
                notes: att.notes,
                durationMinutes: att.durationMinutes,
                createdAt: deserializeDate(att.createdAt) || new Date(),
                updatedAt: deserializeDate(att.updatedAt) || new Date(),
              },
            });
            recordsProcessed.attendance.inserted++;
          } catch (err: any) {
            recordsProcessed.attendance.skipped++;
          }
        }
      }

      initStats("notifications");
      if (Array.isArray(data.notifications)) {
        for (const notif of data.notifications) {
          try {
            await prisma.notification.upsert({
              where: { id: notif.id },
              update: {
                userId: notif.userId,
                type: notif.type,
                title: notif.title,
                message: notif.message,
                entityType: notif.entityType,
                entityId: notif.entityId,
                isRead: notif.isRead || false,
              },
              create: {
                id: notif.id,
                userId: notif.userId,
                type: notif.type,
                title: notif.title,
                message: notif.message,
                entityType: notif.entityType,
                entityId: notif.entityId,
                isRead: notif.isRead || false,
                createdAt: deserializeDate(notif.createdAt) || new Date(),
              },
            });
            recordsProcessed.notifications.inserted++;
          } catch (err: any) {
            recordsProcessed.notifications.skipped++;
          }
        }
      }

      initStats("activityLogs");
      if (Array.isArray(data.activityLogs)) {
        for (const al of data.activityLogs) {
          try {
            await prisma.activityLog.upsert({
              where: { id: al.id },
              update: {
                userId: al.userId,
                action: al.action,
                entityType: al.entityType,
                entityId: al.entityId,
                metadata: al.metadata,
              },
              create: {
                id: al.id,
                userId: al.userId,
                action: al.action,
                entityType: al.entityType,
                entityId: al.entityId,
                metadata: al.metadata,
                createdAt: deserializeDate(al.createdAt) || new Date(),
              },
            });
            recordsProcessed.activityLogs.inserted++;
          } catch (err: any) {
            recordsProcessed.activityLogs.skipped++;
          }
        }
      }

      initStats("noteAttachments");
      if (Array.isArray(data.noteAttachments)) {
        for (const na of data.noteAttachments) {
          try {
            await prisma.noteAttachment.upsert({
              where: { id: na.id },
              update: {
                entityType: na.entityType,
                entityId: na.entityId,
                uploadedById: na.uploadedById,
                fileName: na.fileName,
                fileUrl: na.fileUrl,
                fileType: na.fileType,
                fileSize: na.fileSize,
              },
              create: {
                id: na.id,
                entityType: na.entityType,
                entityId: na.entityId,
                uploadedById: na.uploadedById,
                fileName: na.fileName,
                fileUrl: na.fileUrl,
                fileType: na.fileType,
                fileSize: na.fileSize,
                createdAt: deserializeDate(na.createdAt) || new Date(),
              },
            });
            recordsProcessed.noteAttachments.inserted++;
          } catch (err: any) {
            recordsProcessed.noteAttachments.skipped++;
          }
        }
      }

      initStats("scheduledJobRuns");
      if (Array.isArray(data.scheduledJobRuns)) {
        for (const sjr of data.scheduledJobRuns) {
          try {
            await prisma.scheduledJobRun.upsert({
              where: { id: sjr.id },
              update: {
                jobName: sjr.jobName,
                status: sjr.status,
                resultCounts: sjr.resultCounts,
                errorDetails: sjr.errorDetails,
                completedAt: deserializeDate(sjr.completedAt),
              },
              create: {
                id: sjr.id,
                jobName: sjr.jobName,
                status: sjr.status,
                resultCounts: sjr.resultCounts,
                errorDetails: sjr.errorDetails,
                startedAt: deserializeDate(sjr.startedAt) || new Date(),
                completedAt: deserializeDate(sjr.completedAt),
              },
            });
            recordsProcessed.scheduledJobRuns.inserted++;
          } catch (err: any) {
            recordsProcessed.scheduledJobRuns.skipped++;
          }
        }
      }

      let totalInserted = 0;
      let totalUpdated = 0;
      for (const stat of Object.values(recordsProcessed)) {
        totalInserted += stat.inserted;
        totalUpdated += stat.updated;
      }

      return {
        success: errors.length === 0,
        mode,
        durationMs: Date.now() - startTime,
        recordsProcessed,
        totalInserted,
        totalUpdated,
        errors,
        warnings,
      };
    } catch (criticalErr: any) {
      return {
        success: false,
        mode,
        durationMs: Date.now() - startTime,
        recordsProcessed,
        totalInserted: 0,
        totalUpdated: 0,
        errors: [criticalErr.message || "Critical failure during restore."],
        warnings,
      };
    }
  }
}
