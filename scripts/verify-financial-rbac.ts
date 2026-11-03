import { prisma } from "../lib/db/prisma";
import { AuthUser } from "../types";
import { getProjects, getProjectById } from "../lib/services/project.service";
import { getClients, getClientById } from "../lib/services/client.service";
import { signSessionToken } from "../lib/auth/jwt";
import { SESSION_COOKIE_NAME } from "../lib/auth/session";

async function runFinancialRbacVerification() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — FINANCIAL DATA ACCESS & RBAC MASKING VERIFICATION            ");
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

  // 1. Resolve users
  const coFounderDb = await prisma.user.findUniqueOrThrow({ where: { email: "taikhum@evolix.io" } });
  const internDb = await prisma.user.findUniqueOrThrow({ where: { email: "huzefa@evolix.io" } });

  const coFounderUser: AuthUser = {
    id: coFounderDb.id,
    name: coFounderDb.name,
    email: coFounderDb.email,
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

  // Find or create a test project with phases and financial values
  let testProject = await prisma.project.findFirst({
    where: { contractValue: { gt: 0 } },
    include: { phases: true, client: true },
  });

  if (!testProject) {
    const client = await prisma.client.findFirstOrThrow();
    testProject = await prisma.project.create({
      data: {
        name: "RBAC Financial Audit Project",
        clientId: client.id,
        serviceType: "SOFTWARE_DEV",
        status: "IN_PROGRESS",
        priority: "HIGH",
        contractValue: 150000,
        currency: "INR",
        phases: {
          create: [
            { name: "Phase 1 - Discovery", amount: 50000, status: "COMPLETED", progress: 100, order: 1 },
            { name: "Phase 2 - Build", amount: 100000, status: "IN_PROGRESS", progress: 40, order: 2 },
          ],
        },
      },
      include: { phases: true, client: true },
    });
  }

  // Ensure intern is added as a member to testProject so they have read access
  const existingMembership = await prisma.projectMember.findFirst({
    where: { projectId: testProject.id, userId: internUser.id },
  });
  if (!existingMembership) {
    await prisma.projectMember.create({
      data: {
        projectId: testProject.id,
        userId: internUser.id,
        role: "DEVELOPER",
      },
    });
  }

  console.log("--- 1. PROJECT SERVICE RBAC & FINANCIAL MASKING ---");

  // A. Co-Founder views project
  const cfProjectView = await getProjectById(coFounderUser, testProject.id);
  assert(
    cfProjectView.contractValue !== undefined && cfProjectView.contractValue !== null && cfProjectView.contractValue > 0,
    "Co-Founder can view project contractValue",
    `contractValue = ${cfProjectView.contractValue}`
  );
  assert(
    cfProjectView.projectValue !== undefined && cfProjectView.projectValue > 0,
    "Co-Founder can view total projectValue",
    `projectValue = ${cfProjectView.projectValue}`
  );
  assert(
    cfProjectView.paymentStatus !== undefined,
    "Co-Founder can view project paymentStatus",
    `paymentStatus = ${cfProjectView.paymentStatus}`
  );
  if (cfProjectView.phases && cfProjectView.phases.length > 0) {
    assert(
      cfProjectView.phases[0].amount !== undefined && cfProjectView.phases[0].amount > 0,
      "Co-Founder can view phase amounts",
      `phase amount = ${cfProjectView.phases[0].amount}`
    );
  }

  // B. Intern views project
  const internProjectView = await getProjectById(internUser, testProject.id);
  assert(
    internProjectView.contractValue === undefined,
    "Intern receives undefined contractValue (never 0, never raw amount)",
    `contractValue = ${internProjectView.contractValue}`
  );
  assert(
    internProjectView.projectValue === undefined,
    "Intern receives undefined projectValue (never 0)",
    `projectValue = ${internProjectView.projectValue}`
  );
  assert(
    internProjectView.amountReceived === undefined,
    "Intern receives undefined amountReceived (never 0)",
    `amountReceived = ${internProjectView.amountReceived}`
  );
  assert(
    internProjectView.amountPending === undefined,
    "Intern receives undefined amountPending (never 0)",
    `amountPending = ${internProjectView.amountPending}`
  );
  assert(
    internProjectView.paymentStatus === undefined,
    "Intern receives undefined paymentStatus",
    `paymentStatus = ${internProjectView.paymentStatus}`
  );

  // Check Phase Masking for Intern
  if (internProjectView.phases && internProjectView.phases.length > 0) {
    const ph = internProjectView.phases[0];
    assert(
      ph.amount === undefined,
      "Intern receives undefined phase amount (not 0)",
      `ph.amount = ${ph.amount}`
    );
    assert(
      ph.paymentStatus === undefined,
      "Intern receives undefined phase paymentStatus",
      `ph.paymentStatus = ${ph.paymentStatus}`
    );
    assert(
      ph.amountReceived === undefined && ph.amountPending === undefined,
      "Intern receives undefined phase amountReceived/amountPending",
      `amountReceived = ${ph.amountReceived}, amountPending = ${ph.amountPending}`
    );
    assert(
      ph.invoiceId === null && ph.invoiceNumber === null,
      "Intern receives null phase invoiceId/invoiceNumber",
      `invoiceId = ${ph.invoiceId}`
    );
  }

  console.log("\n--- 2. CLIENT SERVICE RBAC & FINANCIAL MASKING ---");

  // Ensure intern has access to client
  await prisma.client.update({
    where: { id: testProject.clientId },
    data: { assignedInternId: internUser.id },
  });

  const cfClientView = await getClientById(coFounderUser, testProject.clientId);
  assert(
    cfClientView.financials !== undefined,
    "Co-Founder receives client financial summary",
    `financials = ${JSON.stringify(cfClientView.financials)}`
  );

  const internClientView = await getClientById(internUser, testProject.clientId);
  assert(
    internClientView.financials === undefined,
    "Intern receives undefined client financials (never leaked, never misleading 0)",
    `financials = ${internClientView.financials}`
  );

  console.log("\n--- 3. LIVE HTTP FINANCIAL ENDPOINTS 403 REJECTION FOR INTERN ---");

  const internToken = await signSessionToken({
    userId: internDb.id,
    name: internDb.name,
    email: internDb.email,
    role: "INTERN",
  });

  const cfToken = await signSessionToken({
    userId: coFounderDb.id,
    name: coFounderDb.name,
    email: coFounderDb.email,
    role: "CO_FOUNDER",
  });

  async function fetchWithCookie(url: string, token: string) {
    return await fetch(url, {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
    });
  }

  // Test /api/invoices
  const invResIntern = await fetchWithCookie("http://localhost:3000/api/invoices", internToken);
  assert(
    invResIntern.status === 403,
    "GET /api/invoices returns 403 Forbidden for INTERN",
    `Status: ${invResIntern.status}`
  );

  const invResCf = await fetchWithCookie("http://localhost:3000/api/invoices", cfToken);
  assert(
    invResCf.status === 200,
    "GET /api/invoices returns 200 OK for CO_FOUNDER",
    `Status: ${invResCf.status}`
  );

  // Test /api/finance/summary
  const finSumIntern = await fetchWithCookie("http://localhost:3000/api/finance/summary", internToken);
  assert(
    finSumIntern.status === 403,
    "GET /api/finance/summary returns 403 Forbidden for INTERN",
    `Status: ${finSumIntern.status}`
  );

  const finSumCf = await fetchWithCookie("http://localhost:3000/api/finance/summary", cfToken);
  assert(
    finSumCf.status === 200,
    "GET /api/finance/summary returns 200 OK for CO_FOUNDER",
    `Status: ${finSumCf.status}`
  );

  // Test /api/finance/payments
  const finPayIntern = await fetchWithCookie("http://localhost:3000/api/finance/payments", internToken);
  assert(
    finPayIntern.status === 403,
    "GET /api/finance/payments returns 403 Forbidden for INTERN",
    `Status: ${finPayIntern.status}`
  );

  const finPayCf = await fetchWithCookie("http://localhost:3000/api/finance/payments", cfToken);
  assert(
    finPayCf.status === 200,
    "GET /api/finance/payments returns 200 OK for CO_FOUNDER",
    `Status: ${finPayCf.status}`
  );

  // Test /api/quotations
  const quoResIntern = await fetchWithCookie("http://localhost:3000/api/quotations", internToken);
  assert(
    quoResIntern.status === 403,
    "GET /api/quotations returns 403 Forbidden for INTERN",
    `Status: ${quoResIntern.status}`
  );

  const quoResCf = await fetchWithCookie("http://localhost:3000/api/quotations", cfToken);
  assert(
    quoResCf.status === 200,
    "GET /api/quotations returns 200 OK for CO_FOUNDER",
    `Status: ${quoResCf.status}`
  );

  // Test /api/workboard
  const wbResIntern = await fetchWithCookie("http://localhost:3000/api/workboard", internToken);
  assert(
    wbResIntern.status === 403,
    "GET /api/workboard returns 403 Forbidden for INTERN",
    `Status: ${wbResIntern.status}`
  );

  const wbResCf = await fetchWithCookie("http://localhost:3000/api/workboard", cfToken);
  assert(
    wbResCf.status === 200,
    "GET /api/workboard returns 200 OK for CO_FOUNDER",
    `Status: ${wbResCf.status}`
  );

  console.log("\n================================================================================");
  console.log(`FINANCIAL RBAC VERIFICATION COMPLETE: ${passed} Passed, ${failed} Failed`);
  console.log("================================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runFinancialRbacVerification()
  .catch((err) => {
    console.error("Verification script error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
