/**
 * EVOLIX OS — STAGING SEED DATA SCRIPT
 * Seeds realistic non-production fixture data into an isolated staging database.
 * Run with: npx tsx prisma/seed-staging.ts
 */

import { PrismaClient, UserRole, WhatsAppProviderType, WhatsAppConsentStatus, CommunicationChannel } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Starting Evolix OS staging seed execution...");

  // 1. Password Hashing
  const seedPass = process.env.STAGING_SEED_PASSWORD || "StagingSecretTemp";
  const defaultPasswordHash = await bcrypt.hash(seedPass, 10);

  // 2. Users
  const founder = await prisma.user.upsert({
    where: { email: "founder@staging.evolix.io" },
    update: {},
    create: {
      email: "founder@staging.evolix.io",
      name: "Staging Founder",
      passwordHash: defaultPasswordHash,
      role: UserRole.CO_FOUNDER,
      isActive: true,
    },
  });

  const employee = await prisma.user.upsert({
    where: { email: "employee@staging.evolix.io" },
    update: {},
    create: {
      email: "employee@staging.evolix.io",
      name: "Staging Engineer",
      passwordHash: defaultPasswordHash,
      role: UserRole.EMPLOYEE,
      isActive: true,
    },
  });

  const intern = await prisma.user.upsert({
    where: { email: "intern@staging.evolix.io" },
    update: {},
    create: {
      email: "intern@staging.evolix.io",
      name: "Staging Intern",
      passwordHash: defaultPasswordHash,
      role: UserRole.INTERN,
      isActive: true,
    },
  });

  console.log(`✅ Users seeded: Founder (${founder.id}), Employee (${employee.id}), Intern (${intern.id})`);

  // 3. WhatsApp Platform Configuration (Safe Mock Sandbox for Staging)
  await prisma.whatsAppConfig.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: {
      provider: WhatsAppProviderType.MOCK_SANDBOX,
      isLiveSendingEnabled: false,
    },
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      provider: WhatsAppProviderType.MOCK_SANDBOX,
      senderPhoneNumber: "7566035253",
      apiVersion: "v26.0",
      isLiveSendingEnabled: false, // Strict circuit breaker: OFF
      updatedById: founder.id,
      automationRules: {
        leadAutoAck: true,
        overdueInvoiceReminders: true,
        quotationAutoSend: true,
        meetingAlerts: true,
        onboardingWelcome: true,
        projectHandover: true,
      },
    },
  });

  console.log("✅ Staging WhatsApp Configuration initialized (MOCK_SANDBOX, Circuit Breaker ACTIVE).");

  // 4. Staging Leads
  const lead1 = await prisma.lead.upsert({
    where: { id: "00000000-0000-0000-0001-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-0000-0001-000000000001",
      name: "Aarav Sharma",
      companyName: "Apex Retailers Ltd",
      phone: "+919876543210",
      email: "aarav@apexretailers.example.com",
      source: "WEBSITE",
      status: "NEW",
      assignedToId: employee.id,
    },
  });

  // 5. Staging Clients
  const client1 = await prisma.client.upsert({
    where: { id: "00000000-0000-0000-0002-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-0000-0002-000000000001",
      name: "Fatima Al-Sabah",
      companyName: "Gulf Horizon Logistics",
      phone: "+96591234567",
      whatsapp: "+96591234567",
      email: "fatima@gulfhorizon.example.com",
      status: "ACTIVE",
      assignedToId: employee.id,
    },
  });

  // 6. Staging WhatsApp Consent
  await prisma.whatsAppConsent.upsert({
    where: { phoneNumber: "919876543210" },
    update: {},
    create: {
      phoneNumber: "919876543210",
      status: WhatsAppConsentStatus.OPTED_IN,
      consentSource: "STAGING_FIXTURE",
      leadId: lead1.id,
    },
  });

  await prisma.whatsAppConsent.upsert({
    where: { phoneNumber: "96591234567" },
    update: {},
    create: {
      phoneNumber: "96591234567",
      status: WhatsAppConsentStatus.OPTED_IN,
      consentSource: "STAGING_FIXTURE",
      clientId: client1.id,
    },
  });

  console.log("✅ Staging leads, clients, and consent fixtures populated successfully.");
}

main()
  .catch((e) => {
    console.error("❌ Staging seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
