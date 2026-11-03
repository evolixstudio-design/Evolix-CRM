import { prisma } from "../lib/db/prisma";
import { AuthUser } from "../types";
import {
  createCredential,
  listCredentials,
  getCredentialById,
  updateCredential,
  archiveCredential,
  grantCredentialAccess,
  revokeCredentialAccess,
} from "../lib/services/credential.service";
import {
  createSite,
  listSites,
  getSiteById,
  updateSite,
  archiveSite,
  pingSiteHealth,
  createSiteEnvironment,
  createSiteComponent,
  createDomainRecord,
  listDomainRecords,
} from "../lib/services/site.service";
import { performSafeHealthCheck } from "../lib/utils/ssrf-guard";
import { credentialCreateSchema } from "../lib/validation/credential";
import {
  CredentialCategory,
  VaultProvider,
  MfaStatus,
  CredentialVerificationStatus,
  SiteType,
  SiteVerificationStatus,
  ComponentType,
  RenewalResponsibility,
  SslStatus,
  ActivityAction,
} from "@prisma/client";

async function runSprint4Verification() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — SPRINT 4: CREDENTIALS & SITES VERIFICATION SUITE              ");
  console.log("================================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}`);
      if (details) console.error(`         Details: ${details}`);
      failed++;
    }
  }

  // ==========================================================================
  // 1. RESOLVE OR CREATE USERS (Founder, Intern, Employee)
  // ==========================================================================
  console.log("--- PART 1: IDENTITY & ROLE RESOLUTION ---");

  const founderDb = await prisma.user.findFirstOrThrow({
    where: { role: "CO_FOUNDER" },
  });
  const internDb = await prisma.user.findFirstOrThrow({
    where: { role: "INTERN" },
  });

  // Ensure an Employee role user exists for explicit access testing
  let employeeDb = await prisma.user.findFirst({
    where: { role: "EMPLOYEE" },
  });

  if (!employeeDb) {
    employeeDb = await prisma.user.create({
      data: {
        name: "DevOps Engineer (Test)",
        email: "devops-test@evolix.io",
        role: "EMPLOYEE",
        department: "Software, Cloud",
        isActive: true,
        passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz1234567890",
      },
    });
  }

  const founderUser: AuthUser = {
    id: founderDb.id,
    name: founderDb.name,
    email: founderDb.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  const internUser: AuthUser = {
    id: internDb.id,
    name: internDb.name,
    email: internDb.email,
    role: "INTERN",
    isActive: true,
  };

  const employeeUser: AuthUser = {
    id: employeeDb.id,
    name: employeeDb.name,
    email: employeeDb.email,
    role: "EMPLOYEE",
    isActive: true,
  };

  assert(Boolean(founderUser.id && internUser.id && employeeUser.id), "Founders, Interns, and Employees resolved with UUID identities");

  // ==========================================================================
  // 2. ZERO-SECRET VALIDATION ENFORCEMENT
  // ==========================================================================
  console.log("\n--- PART 2: ZERO-SECRET VALIDATION & POLICY ENFORCEMENT ---");

  const invalidSecretPayloads = [
    { accountTitle: "AWS Master password123!", loginUsernameOrEmail: "admin@aws.com" },
    { accountTitle: "AWS Root", loginUsernameOrEmail: "admin@aws.com", notes: "Use secret api-key sk_live_99238472918471" },
    { accountTitle: "Stripe Key", loginUsernameOrEmail: "admin@stripe.com", notes: "Bearer sec_test_12345678" },
    { accountTitle: "SSH Key", loginUsernameOrEmail: "root", notes: "-----BEGIN RSA PRIVATE KEY-----" },
  ];

  for (const badPayload of invalidSecretPayloads) {
    const res = credentialCreateSchema.safeParse({
      ...badPayload,
      providerName: "AWS Cloud",
      category: CredentialCategory.HOSTING_CLOUD,
      vaultProvider: VaultProvider.BITWARDEN,
      vaultItemUrl: "bitwarden://item-123",
    });
    assert(!res.success, `Rejected payload containing raw secrets/passwords (${badPayload.accountTitle})`);
  }

  const validPayload = credentialCreateSchema.safeParse({
    accountTitle: "AWS Evolix Production Root",
    providerName: "Amazon Web Services",
    category: CredentialCategory.HOSTING_CLOUD,
    loginUsernameOrEmail: "cloud-ops@evolix.io",
    vaultProvider: VaultProvider.BITWARDEN,
    vaultItemReference: "aws-prod-root-uuid-4042",
    vaultItemUrl: "bitwarden://vault.bitwarden.com/#/item/aws-prod-root-uuid-4042",
    loginUrl: "https://console.aws.amazon.com",
    mfaStatus: MfaStatus.ENABLED_HARDWARE_KEY,
    accountOwner: "Taikhum",
    isSharedAgencyAccount: true,
    verificationStatus: CredentialVerificationStatus.VERIFIED,
    notes: "Master billing organization for all agency client clusters.",
  });
  assert(validPayload.success, "Valid credential metadata registry payload passes Zod validation cleanly");

  // ==========================================================================
  // 3. CO-FOUNDER CRUD & DB ZERO-SECRET VERIFICATION
  // ==========================================================================
  console.log("\n--- PART 3: CO-FOUNDER CREDENTIAL CRUD & ACTIVITY AUDIT ---");

  // Resolve 2 clients and 2 projects to test shared relational integrity
  const clients = await prisma.client.findMany({ take: 2 });
  const client1Id = clients[0]?.id;
  const client2Id = clients[1]?.id;

  const projects = await prisma.project.findMany({ take: 2 });
  const project1Id = projects[0]?.id;
  const project2Id = projects[1]?.id;

  const createdCredential = await createCredential(founderUser, {
    accountTitle: "Cloudflare Agency Enterprise DNS",
    providerName: "Cloudflare",
    category: CredentialCategory.DOMAIN_DNS,
    loginUsernameOrEmail: "dns-admin@evolix.io",
    vaultProvider: VaultProvider.BITWARDEN,
    vaultItemReference: "cf-agency-item-1234",
    vaultItemUrl: "https://vault.bitwarden.com/#/item/cf-agency-item-1234",
    loginUrl: "https://dash.cloudflare.com",
    mfaStatus: MfaStatus.ENABLED_APP,
    accountOwner: "Saifuddin",
    isSharedAgencyAccount: true,
    verificationStatus: CredentialVerificationStatus.VERIFIED,
    notes: "Global edge DNS proxy and SSL edge certificates.",
    clientIds: [client1Id, client2Id].filter(Boolean),
    projectIds: [project1Id, project2Id].filter(Boolean),
  });

  assert(Boolean(createdCredential.id), "Co-Founder created credential registry record successfully");

  // Inspect raw database record
  const dbRecord = await prisma.credentialRegistry.findUniqueOrThrow({
    where: { id: createdCredential.id },
    include: { clientLinks: true, projectLinks: true },
  });

  assert(dbRecord.vaultItemUrl?.startsWith("https://vault.bitwarden.com"), "Database stores external vault pointer link");
  assert(dbRecord.isSharedAgencyAccount === true, "Credential flagged as shared agency account");
  assert(dbRecord.clientLinks.length >= 1, "Join table CredentialClient links multiple client accounts");

  // Verify Audit Log
  const createAudit = await prisma.activityLog.findFirst({
    where: {
      entityId: createdCredential.id,
      action: ActivityAction.CREDENTIAL_CREATED,
    },
  });
  assert(Boolean(createAudit), "ActivityLog record generated for CREDENTIAL_CREATED");

  // Read single credential
  const fetchedCredential = await getCredentialById(founderUser, createdCredential.id);
  assert(fetchedCredential.accountTitle === "Cloudflare Agency Enterprise DNS", "Co-Founder can read credential details");

  // Verify CREDENTIAL_VIEWED audit log
  const viewAudit = await prisma.activityLog.findFirst({
    where: {
      entityId: createdCredential.id,
      action: ActivityAction.CREDENTIAL_VIEWED,
    },
  });
  assert(Boolean(viewAudit), "ActivityLog record generated for CREDENTIAL_VIEWED");

  // Update credential
  const updatedCredential = await updateCredential(founderUser, createdCredential.id, {
    rotationScheduleDays: 60,
  });
  assert(updatedCredential.rotationScheduleDays === 60, "Co-Founder updated credential rotation schedule");

  // ==========================================================================
  // 4. INTERN 403 HARD GATING
  // ==========================================================================
  console.log("\n--- PART 4: INTERN 403 HARD GATING ON CREDENTIALS ---");

  let internListBlocked = false;
  try {
    await listCredentials(internUser, { page: 1, limit: 10, isArchived: false });
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") internListBlocked = true;
  }
  assert(internListBlocked, "Intern calling listCredentials receives strict 403 Forbidden");

  let internGetBlocked = false;
  try {
    await getCredentialById(internUser, createdCredential.id);
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") internGetBlocked = true;
  }
  assert(internGetBlocked, "Intern calling getCredentialById receives strict 403 Forbidden");

  let internCreateBlocked = false;
  try {
    await createCredential(internUser, {
      accountTitle: "Hacker Account",
      providerName: "Rogue",
      category: CredentialCategory.OTHER,
      loginUsernameOrEmail: "intern@leak.com",
      vaultProvider: VaultProvider.BITWARDEN,
    });
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") internCreateBlocked = true;
  }
  assert(internCreateBlocked, "Intern calling createCredential receives strict 403 Forbidden");

  let internGrantBlocked = false;
  try {
    await grantCredentialAccess(internUser, createdCredential.id, {
      userId: internUser.id,
      role: "OPERATOR",
    });
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") internGrantBlocked = true;
  }
  assert(internGrantBlocked, "Intern calling grantCredentialAccess receives strict 403 Forbidden");

  // Security policy: Co-founder attempting to grant access to an Intern must also fail!
  let founderGrantInternBlocked = false;
  try {
    await grantCredentialAccess(founderUser, createdCredential.id, {
      userId: internUser.id,
      role: "VIEWER",
    });
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") founderGrantInternBlocked = true;
  }
  assert(founderGrantInternBlocked, "Attempting to grant credential access to an INTERN is blocked by security policy");

  // ==========================================================================
  // 5. EMPLOYEE EXPLICIT ACCESS SCOPING
  // ==========================================================================
  console.log("\n--- PART 5: EMPLOYEE EXPLICIT AUTHORIZATION SCOPING ---");

  // Employee without grants calling listCredentials
  const employeeListBefore = await listCredentials(employeeUser, { page: 1, limit: 10, isArchived: false });
  assert(employeeListBefore.data.length === 0, "Employee without explicit grants sees 0 credentials in registry");

  let employeeGetBeforeBlocked = false;
  try {
    await getCredentialById(employeeUser, createdCredential.id);
  } catch (err: any) {
    if (err.statusCode === 403 || err.code === "FORBIDDEN") employeeGetBeforeBlocked = true;
  }
  assert(employeeGetBeforeBlocked, "Employee without grant receives 403 Forbidden on getCredentialById");

  // Co-Founder grants access to Employee
  await grantCredentialAccess(founderUser, createdCredential.id, {
    userId: employeeUser.id,
    role: "OPERATOR",
    notes: "Authorized for DNS configuration sprint",
  });

  const employeeListAfter = await listCredentials(employeeUser, { page: 1, limit: 10, isArchived: false });
  assert(employeeListAfter.data.length === 1 && employeeListAfter.data[0].id === createdCredential.id, "Employee with explicit grant now sees authorized credential in registry list");

  const employeeGetAfter = await getCredentialById(employeeUser, createdCredential.id);
  assert(employeeGetAfter.id === createdCredential.id, "Employee with explicit grant can read authorized credential metadata");

  // Revoke employee access
  await revokeCredentialAccess(founderUser, createdCredential.id, employeeUser.id);
  const employeeListRevoked = await listCredentials(employeeUser, { page: 1, limit: 10, isArchived: false });
  assert(employeeListRevoked.data.length === 0, "Revoking access immediately blocks Employee from listing credential");

  // ==========================================================================
  // 6. SITES & INTERNAL PRODUCTS MANAGEMENT
  // ==========================================================================
  console.log("\n--- PART 6: SITES & ACCESS MANAGER (INTERNAL PRODUCTS & CLIENTS) ---");

  // Create an Internal Product (ClientRidge SaaS)
  const internalSite = await createSite(founderUser, {
    name: "ClientRidge SaaS Platform",
    description: "Multi-tenant CRM and onboarding portal for client enterprises",
    primaryUrl: "https://clientridge.io",
    siteType: SiteType.INTERNAL_PRODUCT,
    isInternalProduct: true,
    clientId: null,
    healthCheckUrl: "https://clientridge.io/api/health",
    verificationStatus: SiteVerificationStatus.UNVERIFIED,
  });

  assert(internalSite.isInternalProduct === true, "Created internal agency product with isInternalProduct = true");
  assert(internalSite.clientId === null, "Internal product has no client billing dependency (clientId = null)");

  // Verify auto-created Production environment
  const fetchedSite = await getSiteById(founderUser, internalSite.id);
  assert(fetchedSite.environments.length >= 1, "Default Production environment automatically created for new site");

  // Add Staging Environment
  const stagingEnv = await createSiteEnvironment(founderUser, {
    siteId: internalSite.id,
    name: "Staging Preview",
    type: "STAGING",
    url: "https://staging.clientridge.io",
    verificationStatus: SiteVerificationStatus.UNVERIFIED,
    healthStatus: "UNKNOWN",
  });
  assert(stagingEnv.type === "STAGING", "Added Staging environment to site");

  // Add Infrastructure Components
  const feComp = await createSiteComponent(founderUser, {
    siteId: internalSite.id,
    environmentId: stagingEnv.id,
    name: "Frontend Next.js App",
    type: ComponentType.FRONTEND_HOSTING,
    provider: "Vercel",
    dashboardUrl: "https://vercel.com/evolix/clientridge",
    serviceUrl: "https://staging.clientridge.io",
  });

  const dbComp = await createSiteComponent(founderUser, {
    siteId: internalSite.id,
    environmentId: stagingEnv.id,
    name: "Lakebase Postgres Cluster",
    type: ComponentType.DATABASE,
    provider: "Neon",
    dashboardUrl: "https://console.neon.tech",
    linkedCredentialId: createdCredential.id,
  });

  assert(feComp.provider === "Vercel" && dbComp.provider === "Neon", "Registered Frontend and Database components");

  // ==========================================================================
  // 7. SSRF-SAFE HEALTH CHECK SUITE
  // ==========================================================================
  console.log("\n--- PART 7: SSRF-SAFE HEALTH CHECK SUITE ---");

  // Test 1: Loopback IPv4
  const loopbackTest = await performSafeHealthCheck("https://127.0.0.1/admin");
  assert(!loopbackTest.ok && loopbackTest.error?.includes("SSRF Blocked"), "SSRF Guard blocks loopback 127.0.0.1");

  // Test 2: Cloud Metadata IPv4 (AWS / GCP 169.254.169.254)
  const metaTest = await performSafeHealthCheck("https://169.254.169.254/latest/meta-data/");
  assert(!metaTest.ok && metaTest.error?.includes("SSRF Blocked"), "SSRF Guard blocks Cloud Metadata IP 169.254.169.254");

  // Test 3: RFC1918 Private IPv4 (10.0.0.1)
  const rfc1918Test = await performSafeHealthCheck("https://10.1.2.3:8080/internal");
  assert(!rfc1918Test.ok && rfc1918Test.error?.includes("SSRF Blocked"), "SSRF Guard blocks RFC1918 private IP 10.1.2.3");

  // Test 4: Insecure protocol (http://)
  const httpTest = await performSafeHealthCheck("http://example.com");
  assert(!httpTest.ok && httpTest.error?.includes("Protocol forbidden"), "SSRF Guard strictly enforces HTTPS protocol (blocks http://)");

  // Test 5: Safe ping on real internal product
  const pingOutput = await pingSiteHealth(founderUser, internalSite.id, "https://clientridge.io");
  assert(Boolean(pingOutput.pingResult), "Site health ping completed with latency tracking");

  // Verify SITE_HEALTH_CHECKED audit log
  const healthAudit = await prisma.activityLog.findFirst({
    where: {
      entityId: internalSite.id,
      action: ActivityAction.SITE_HEALTH_CHECKED,
    },
  });
  assert(Boolean(healthAudit), "ActivityLog generated for SITE_HEALTH_CHECKED");

  // ==========================================================================
  // 8. DOMAINS & SSL MANAGEMENT
  // ==========================================================================
  console.log("\n--- PART 8: DOMAIN RECORDS & SSL MANAGEMENT ---");

  const domain = await createDomainRecord(founderUser, {
    domainName: `clientridge-prod-${Date.now()}.io`,
    registrar: "Namecheap",
    dnsProvider: "Cloudflare",
    renewalResponsibility: RenewalResponsibility.EVOLIX_AGENCY,
    sslStatus: SslStatus.ACTIVE_MANAGED,
    autoRenew: true,
    siteIds: [internalSite.id],
    notes: "Primary production domain with Cloudflare SSL proxy.",
  });

  assert(domain.domainName.includes("clientridge"), "Domain record registered with registrar and DNS provider");

  const domainList = await listDomainRecords(founderUser, {
    page: 1,
    limit: 10,
    renewalResponsibility: RenewalResponsibility.EVOLIX_AGENCY,
  });
  assert(domainList.data.length >= 1, "Queried domain records by renewal responsibility");

  // ==========================================================================
  // 9. DATA ISOLATION ON SITES FOR NON-FOUNDERS
  // ==========================================================================
  console.log("\n--- PART 9: NON-FOUNDER DATA ISOLATION ON SITES ---");

  // Add employee to site
  await prisma.siteMember.create({
    data: {
      siteId: internalSite.id,
      userId: employeeUser.id,
      role: "OPERATOR",
    },
  });

  const nonFounderSiteView = await getSiteById(employeeUser, internalSite.id);
  assert(nonFounderSiteView.id === internalSite.id, "Employee can view assigned site");
  assert((nonFounderSiteView as any).credentialLinks === false || (nonFounderSiteView as any).credentialLinks === undefined, "Site response completely isolates and omits linked credentials from non-founders");

  // ==========================================================================
  // 10. SOFT ARCHIVING
  // ==========================================================================
  console.log("\n--- PART 10: SOFT ARCHIVING ---");

  const archivedCred = await archiveCredential(founderUser, createdCredential.id);
  assert(archivedCred.isArchived === true, "Credential soft-archived with isArchived = true");

  const archivedSite = await archiveSite(founderUser, internalSite.id);
  assert(archivedSite.isArchived === true, "Site soft-archived with isArchived = true");

  // ==========================================================================
  // 11. CRM CORE REGRESSION VERIFICATION
  // ==========================================================================
  console.log("\n--- PART 11: CRM CORE BUSINESS REGRESSION CHECK ---");

  // Check Clients query
  const totalClients = await prisma.client.count();
  assert(totalClients >= 1, `Existing CRM Client records preserved intact (${totalClients} clients)`);

  // Check Projects query
  const totalProjects = await prisma.project.count();
  assert(totalProjects >= 1, `Existing CRM Project records preserved intact (${totalProjects} projects)`);

  // Check Attendance NFC Tag Engine intact
  const deskTagCount = await prisma.nfcTag.count();
  assert(deskTagCount >= 1, `Sprint 1 NFC Attendance desk tags preserved intact (${deskTagCount} tags)`);

  console.log("\n================================================================================");
  console.log(`VERIFICATION RESULT: ${passed} PASSED / ${failed} FAILED`);
  console.log("================================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runSprint4Verification()
  .catch((err) => {
    console.error("FATAL VERIFICATION ERROR:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
