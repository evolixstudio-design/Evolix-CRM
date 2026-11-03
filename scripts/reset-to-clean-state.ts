import { prisma } from "../lib/db/prisma";
import { UserRole } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const DEFAULT_TEMPLATES = [
  {
    key: "lead_follow_up",
    channel: "WHATSAPP",
    title: "Lead Follow-up",
    body: "Hi {{contact_name}}, this is {{user_name}} from Evolix. Following up on your inquiry for {{company_name}}. Are you available for a brief discovery call?",
    allowedVariables: ["contact_name", "user_name", "company_name"],
  },
  {
    key: "meeting_confirmation",
    channel: "WHATSAPP",
    title: "Meeting Confirmation",
    body: "Hi {{contact_name}}, confirming our upcoming discovery session on {{meeting_date}} at {{meeting_time}}. Looking forward to speaking!",
    allowedVariables: ["contact_name", "meeting_date", "meeting_time"],
  },
  {
    key: "quotation_presentation",
    channel: "WHATSAPP",
    title: "Quotation Presentation",
    body: "Hi {{contact_name}}, we have prepared proposal #{{quotation_number}} for {{project_name}}. Total: ₹{{total_amount}}. Please review when convenient.",
    allowedVariables: ["contact_name", "quotation_number", "project_name", "total_amount"],
  },
  {
    key: "invoice_submission",
    channel: "WHATSAPP",
    title: "Invoice Submission",
    body: "Hi {{contact_name}}, invoice #{{invoice_number}} for ₹{{invoice_amount}} is ready. Due date: {{due_date}}. Thank you for partnering with Evolix!",
    allowedVariables: ["contact_name", "invoice_number", "invoice_amount", "due_date"],
  },
  {
    key: "project_kickoff",
    channel: "WHATSAPP",
    title: "Project Kickoff",
    body: "Hi {{contact_name}}, your project '{{project_name}}' has officially kicked off! Your technical lead is {{lead_name}}.",
    allowedVariables: ["contact_name", "project_name", "lead_name"],
  },
  {
    key: "ticket_resolution",
    channel: "WHATSAPP",
    title: "Support Ticket Resolution",
    body: "Hi {{contact_name}}, support ticket #{{ticket_number}} ('{{ticket_title}}') has been resolved. Please verify on your portal.",
    allowedVariables: ["contact_name", "ticket_number", "ticket_title"],
  },
];

const DEFAULT_EXPENSE_CATEGORIES = [
  "Domain & Hosting",
  "Software Subscriptions",
  "Contractor Payouts",
  "Marketing & Ads",
  "Hardware & Equipment",
  "Office Supplies",
  "Miscellaneous",
];

async function purgeAndResetToCleanState() {
  console.log("================================================================================");
  console.log("             EVOLIX OS — PURGING ALL DEMO & TRANSACTIONAL DATA                  ");
  console.log("================================================================================\n");

  console.log("1. Purging all demo transactional records...");

  // Delete child records first to respect foreign key constraints
  await prisma.subtask.deleteMany();
  await prisma.taskComment.deleteMany();
  await prisma.taskAttachment.deleteMany();
  await prisma.noteAttachment.deleteMany();
  await prisma.task.deleteMany();

  await prisma.recurringBillingPeriod.deleteMany();
  await prisma.recurringContract.deleteMany();

  await prisma.payment.deleteMany();
  await prisma.invoiceItem.deleteMany();
  await prisma.invoice.deleteMany();

  await prisma.quotationItem.deleteMany();
  await prisma.changeRequest.deleteMany();
  await prisma.supportTicket.deleteMany();
  await prisma.quotation.deleteMany();
  await prisma.opportunity.deleteMany();

  await prisma.projectMember.deleteMany();
  await prisma.projectPhase.deleteMany();
  await prisma.project.deleteMany();

  await prisma.onboarding.deleteMany();
  await prisma.clientBusinessContact.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.client.deleteMany();

  await prisma.leadFollowUp.deleteMany();
  await prisma.leadActivity.deleteMany();
  await prisma.meetingReminder.deleteMany();
  await prisma.meeting.deleteMany();
  await prisma.lead.deleteMany();

  await prisma.communicationLog.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.scheduledJobRun.deleteMany();

  console.log("  [DONE] All demo records purged from database.\n");

  console.log("2. Cleaning non-official test users...");
  const officialEmails = [
    "qusai@evolix.io",
    "saifuddin@evolix.io",
    "taikhum@evolix.io",
    "huzefa@evolix.io",
    "intern2@evolix.io",
  ];

  await prisma.user.deleteMany({
    where: {
      email: { notIn: officialEmails },
    },
  });

  console.log("3. Ensuring official user accounts with clean credentials...");
  const passwordHash = await bcrypt.hash("Password123!", 10);

  const team = [
    { name: "Qusai", email: "qusai@evolix.io", role: UserRole.CO_FOUNDER },
    { name: "Saifuddin", email: "saifuddin@evolix.io", role: UserRole.CO_FOUNDER },
    { name: "Taikhum", email: "taikhum@evolix.io", role: UserRole.CO_FOUNDER },
    { name: "Huzefa", email: "huzefa@evolix.io", role: UserRole.INTERN },
    { name: "Emma Watson", email: "intern2@evolix.io", role: UserRole.INTERN },
  ];

  for (const u of team) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, passwordHash, isActive: true },
      create: { name: u.name, email: u.email, role: u.role, passwordHash, isActive: true },
    });
  }
  console.log("  [DONE] 5 official team accounts configured.\n");

  console.log("4. Seeding default expense categories...");
  for (const catName of DEFAULT_EXPENSE_CATEGORIES) {
    const existing = await prisma.expenseCategory.findFirst({ where: { name: catName } });
    if (!existing) {
      await prisma.expenseCategory.create({
        data: {
          name: catName,
          isPredefined: true,
        },
      });
    }
  }

  console.log("5. Seeding default message templates...");
  for (const tpl of DEFAULT_TEMPLATES) {
    await prisma.messageTemplate.upsert({
      where: { key: tpl.key },
      update: {
        channel: tpl.channel as any,
        title: tpl.title,
        body: tpl.body,
        allowedVariables: tpl.allowedVariables,
        isActive: true,
      },
      create: {
        key: tpl.key,
        channel: tpl.channel as any,
        title: tpl.title,
        body: tpl.body,
        allowedVariables: tpl.allowedVariables,
        isActive: true,
      },
    });
  }
  console.log("  [DONE] Default communication templates initialized.\n");

  console.log("================================================================================");
  console.log("        ALL DEMO DATA PURGED — DATABASE IS IN PRISTINE PRODUCTION STATE         ");
  console.log("================================================================================\n");
}

purgeAndResetToCleanState()
  .catch((e) => {
    console.error("Purge Error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
