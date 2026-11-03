import { PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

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

async function main() {
  console.log("===============================================================");
  console.log("       EVOLIX OS — INITIALIZING CLEAN PRISTINE SYSTEM          ");
  console.log("===============================================================\n");

  const passwordHash = await bcrypt.hash("Password123!", 10);

  // 1. Co-Founders
  console.log("1. Seeding official Co-Founder accounts...");
  await prisma.user.upsert({
    where: { email: "qusai@evolix.io" },
    update: { name: "Qusai", passwordHash, isActive: true, role: UserRole.CO_FOUNDER },
    create: {
      name: "Qusai",
      email: "qusai@evolix.io",
      role: UserRole.CO_FOUNDER,
      passwordHash,
    },
  });

  await prisma.user.upsert({
    where: { email: "saifuddin@evolix.io" },
    update: { name: "Saifuddin", passwordHash, isActive: true, role: UserRole.CO_FOUNDER },
    create: {
      name: "Saifuddin",
      email: "saifuddin@evolix.io",
      role: UserRole.CO_FOUNDER,
      passwordHash,
    },
  });

  await prisma.user.upsert({
    where: { email: "taikhum@evolix.io" },
    update: { name: "Taikhum", passwordHash, isActive: true, role: UserRole.CO_FOUNDER },
    create: {
      name: "Taikhum",
      email: "taikhum@evolix.io",
      role: UserRole.CO_FOUNDER,
      passwordHash,
    },
  });

  // 2. Interns
  console.log("2. Seeding official Intern accounts...");
  await prisma.user.upsert({
    where: { email: "huzefa@evolix.io" },
    update: { name: "Huzefa", passwordHash, isActive: true, role: UserRole.INTERN },
    create: {
      name: "Huzefa",
      email: "huzefa@evolix.io",
      role: UserRole.INTERN,
      passwordHash,
    },
  });

  await prisma.user.upsert({
    where: { email: "intern2@evolix.io" },
    update: { name: "Emma Watson", passwordHash, isActive: true, role: UserRole.INTERN },
    create: {
      name: "Emma Watson",
      email: "intern2@evolix.io",
      role: UserRole.INTERN,
      passwordHash,
    },
  });

  // 3. Default Expense Categories
  console.log("3. Seeding default Expense Categories...");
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

  // 4. Default Communication Templates
  console.log("4. Seeding default Communication Templates...");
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

  console.log("\n  [SUCCESS] Database initialized with clean baseline configuration and ZERO demo records.\n");
}

main()
  .catch((e) => {
    console.error("Error seeding database:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
