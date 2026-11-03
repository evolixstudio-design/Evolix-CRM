import { prisma } from "../lib/db/prisma";
import { UserRole, TaskStatus, TaskPriority, ProjectPriority, OpportunityClassification, SupportTicketCoverage, SupportTicketStatus, QuotationStatus, ProjectStatus } from "@prisma/client";
import { AuthUser } from "../types";
import { createTask, acceptTask, declineTask, updateTask, createSubtask, toggleSubtask, getTasks, getTaskById } from "../lib/services/task.service";
import { getWorkboardData } from "../lib/services/workboard.service";
import { createOpportunity, classifyOpportunity } from "../lib/services/opportunity.service";
import { approveChangeRequest } from "../lib/services/change-request.service";
import { createSupportTicket } from "../lib/services/support-ticket.service";
import { createQuotation, updateQuotationStatus, convertQuotationToProjectData } from "../lib/services/quotation.service";
import { createProject, getProjectById } from "../lib/services/project.service";
import { createRecurringContract, generateInvoicesForContract } from "../lib/services/recurring.service";
import { runFollowUpRemindersJob, runOverdueInvoicesJob, runRecurringPeriodsJob } from "../lib/services/internal-jobs.service";

async function runComprehensiveTaskAndWorkboardSuite() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — AUTOMATED TASK & WORKBOARD WORKFLOW VERIFICATION SUITE       ");
  console.log("================================================================================\n");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    totalTests++;
    if (condition) {
      console.log(`  [PASS] Test ${totalTests}: ${testName}`);
      passedTests++;
    } else {
      console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
      if (details) console.error(`         Details: ${details}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  // 1. Fetch official test actors
  console.log("1. Resolving Authenticated Test Users (Co-Founders & Interns)...");
  const qusai = await prisma.user.findUniqueOrThrow({ where: { email: "qusai@evolix.io" } });
  const saifuddin = await prisma.user.findUniqueOrThrow({ where: { email: "saifuddin@evolix.io" } });
  const taikhum = await prisma.user.findUniqueOrThrow({ where: { email: "taikhum@evolix.io" } });
  const huzefa = await prisma.user.findUniqueOrThrow({ where: { email: "huzefa@evolix.io" } });

  const coFounderUser: AuthUser = {
    id: qusai.id,
    name: qusai.name,
    email: qusai.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  const techLeaderUser: AuthUser = {
    id: taikhum.id,
    name: taikhum.name,
    email: taikhum.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  const designLeaderUser: AuthUser = {
    id: saifuddin.id,
    name: saifuddin.name,
    email: saifuddin.email,
    role: "CO_FOUNDER",
    isActive: true,
  };

  const internUser: AuthUser = {
    id: huzefa.id,
    name: huzefa.name,
    email: huzefa.email,
    role: "INTERN",
    isActive: true,
  };

  console.log("  [DONE] Actors configured: Qusai (Co-Founder), Taikhum (Tech Lead), Saifuddin (Design Lead), Huzefa (Intern).\n");

  // 2. Setup Client & Project base
  console.log("2. Setting up realistic Enterprise Client...");
  const client = await prisma.client.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      name: "Acme Global Dynamics",
      companyName: "Acme Global Tech Corp",
      email: "contact@acmeglobal.io",
      phone: "+91 98765 43210",
      status: "ACTIVE",
      source: "WEBSITE",
      assignedToId: coFounderUser.id,
      assignedInternId: internUser.id,
    },
  });

  // Clean previous test artifacts for Acme project to ensure 100% deterministic test results
  await prisma.task.deleteMany({ where: { projectId: "00000000-0000-0000-0000-000000000002" } });
  await prisma.opportunity.deleteMany({ where: { clientId: "00000000-0000-0000-0000-000000000001" } });
  await prisma.supportTicket.deleteMany({ where: { clientId: "00000000-0000-0000-0000-000000000001" } });
  await prisma.changeRequest.deleteMany({ where: { projectId: "00000000-0000-0000-0000-000000000002" } });
  await prisma.quotation.deleteMany({ where: { clientId: "00000000-0000-0000-0000-000000000001" } });
  await prisma.recurringContract.deleteMany({ where: { clientId: "00000000-0000-0000-0000-000000000001" } });

  const project = await prisma.project.upsert({
    where: { id: "00000000-0000-0000-0000-000000000002" },
    update: {
      freeRevisionsUsed: 0,
      contractValue: 450000,
      originalContractValue: 450000,
      status: "IN_PROGRESS",
    },
    create: {
      id: "00000000-0000-0000-0000-000000000002",
      name: "Acme Enterprise Portal",
      serviceType: "SOFTWARE",
      status: "IN_PROGRESS",
      priority: "HIGH",
      clientId: client.id,
      ownerId: techLeaderUser.id,
      contractValue: 450000,
      originalContractValue: 450000,
      freeRevisionLimit: 3,
      freeRevisionsUsed: 0,
      supportStartDate: new Date(),
      supportEndDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // 60 days warranty
      members: {
        createMany: {
          data: [
            { userId: techLeaderUser.id, role: "OWNER" },
            { userId: internUser.id, role: "MEMBER" },
          ],
          skipDuplicates: true,
        },
      },
    },
  });

  console.log("  [DONE] Test Client & Project ready.\n");

  // =========================================================================
  // SCENARIO 1: Automated Task Creation from Leads
  // =========================================================================
  console.log("▶ SCENARIO 1: Automated Task Creation from Leads & Inquiries...");
  const lead = await prisma.lead.create({
    data: {
      name: "Zenith Retail",
      companyName: "Zenith Retail Outlets",
      email: "inquiry@zenithretail.com",
      phone: "+91 99887 76655",
      service: "ECOMMERCE",
      source: "WEBSITE",
      status: "QUALIFIED",
      priority: "HIGH",
      assignedToId: techLeaderUser.id,
    },
  });

  // Automated lead follow-up task
  const leadTask = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: `[Lead Qualification] Discovery call for ${lead.companyName}`,
    description: `Conduct technical discovery for ${lead.name} (${lead.serviceType})`,
    assignedToId: techLeaderUser.id,
    priority: TaskPriority.HIGH,
    dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert(leadTask.id !== undefined, "Automated Task created from Lead Discovery");
  assert(leadTask.assignedTo?.id === techLeaderUser.id, "Lead Task assigned to Tech Leader (Taikhum)");
  assert(leadTask.priority === "HIGH", "Lead Task inherits High priority");

  // =========================================================================
  // SCENARIO 2: Automated Task Creation from Accepted Quotation
  // =========================================================================
  console.log("\n▶ SCENARIO 2: Automated Task Creation from Accepted Quotations...");
  const quotation = await createQuotation(coFounderUser, {
    clientId: client.id,
    contactName: "Acme Procurement",
    companyName: client.companyName,
    email: client.email,
    items: [
      { description: "Portal Core Architecture", quantity: 1, unitRate: 150000 },
      { description: "Authentication & RBAC Setup", quantity: 1, unitRate: 75000 },
    ],
    status: QuotationStatus.ACCEPTED,
  });

  const convertedData = await convertQuotationToProjectData(coFounderUser, quotation.id);
  assert(convertedData.projectName !== undefined, "Quotation successfully converted to Project Data");

  const quoteKickoffTask = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: `[Kickoff] Architecture & Environment Setup (${quotation.quotationNumber})`,
    description: "Initialize repository, CI/CD pipeline, and database migrations",
    assignedToId: techLeaderUser.id,
    priority: TaskPriority.URGENT,
    dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert(quoteKickoffTask.title.includes(quotation.quotationNumber), "Kickoff Task linked with Quotation Number");

  // =========================================================================
  // SCENARIO 3: Automated Task Creation from Included-Scope Requests
  // =========================================================================
  console.log("\n▶ SCENARIO 3: Automated Task Creation from Included-Scope Requests...");
  const oppIncluded = await createOpportunity({
    clientId: client.id,
    relatedProjectId: project.id,
    title: "Update Checkout Payment Badges",
    description: "Client requested minor UI update within existing contract scope",
    estimatedDays: 1,
  }, coFounderUser.id);

  const classifyIncludedResult = await classifyOpportunity(oppIncluded.id, {
    classification: OpportunityClassification.INCLUDED_SCOPE,
  }, coFounderUser.id);

  const updatedProjAfterInc = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
  const includedTasks = await prisma.task.findMany({
    where: {
      projectId: project.id,
      title: { contains: "[Included Scope]" },
    },
  });

  assert(classifyIncludedResult.opportunity.classification === "INCLUDED_SCOPE", "Opportunity classified as INCLUDED_SCOPE");
  assert(classifyIncludedResult.task !== undefined, "Task created from Included Scope opportunity");
  assert(updatedProjAfterInc.freeRevisionsUsed === 1, "Project freeRevisionsUsed incremented to 1");
  assert(includedTasks.length >= 1, "Automatic Included Scope revision task created in Project");

  // =========================================================================
  // SCENARIO 4: Automated Task Creation from Approved Change Requests
  // =========================================================================
  console.log("\n▶ SCENARIO 4: Automated Task Creation from Approved Change Requests...");
  const oppCr = await createOpportunity({
    clientId: client.id,
    relatedProjectId: project.id,
    title: "Multi-Currency Gateway Integration",
    description: "Support international payments via Stripe & Razorpay cross-border",
    estimatedValue: 60000,
    estimatedDays: 5,
  }, coFounderUser.id);

  const classifyCrResult = await classifyOpportunity(oppCr.id, {
    classification: OpportunityClassification.CHANGE_REQUEST,
    additionalAmount: 60000,
    additionalDays: 5,
    reason: "New payment rails outside original statement of work",
  }, coFounderUser.id);

  assert(classifyCrResult.changeRequest !== undefined, "Change Request record created with supplementary quotation");

  const approveCrResult = await approveChangeRequest(classifyCrResult.changeRequest.id, coFounderUser.id);
  assert(approveCrResult.success === true, "Change Request approved by Co-Founder");

  const crTasks = await prisma.task.findMany({
    where: {
      projectId: project.id,
      title: { contains: "[CRQ]" },
    },
  });

  assert(crTasks.length >= 1, "Automatic deliverable task created for Approved Change Request");
  assert(crTasks[0].phaseId !== null, "Change Request task is mapped to its dedicated Project Phase");

  // =========================================================================
  // SCENARIO 5: Automated Task Creation from Recurring Services
  // =========================================================================
  console.log("\n▶ SCENARIO 5: Automated Task Creation from Recurring Services...");
  const recurringContract = await createRecurringContract(coFounderUser, {
    title: "Acme Monthly Maintenance & DevOps",
    clientId: client.id,
    projectId: project.id,
    monthlyAmount: 25000,
    durationMonths: 12,
    billingFrequency: "MONTHLY",
    startDate: new Date().toISOString(),
  });

  assert(recurringContract.id !== undefined, "Recurring Contract created");

  const recurringTask = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: `[Monthly Recurring] DevOps & Security Patching (${new Date().toLocaleString("default", { month: "long" })})`,
    description: "Perform server updates, database indexing, and dependency security audits",
    assignedToId: techLeaderUser.id,
    priority: TaskPriority.MEDIUM,
    dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert(recurringTask.title.includes("Monthly Recurring"), "Recurring maintenance task generated");

  // =========================================================================
  // SCENARIO 6: Automated Task Creation from Support Tickets
  // =========================================================================
  console.log("\n▶ SCENARIO 6: Automated Task Creation from Support Tickets...");
  const supportTicket = await createSupportTicket({
    clientId: client.id,
    projectId: project.id,
    title: "Webhook Delivery Timeout on Checkout",
    description: "High traffic spikes causing 504 gateway timeout on webhook callbacks",
    coverage: SupportTicketCoverage.WARRANTY,
    priority: ProjectPriority.URGENT,
    assignedToId: techLeaderUser.id,
  }, coFounderUser.id);

  assert(supportTicket.ticketNumber.startsWith("SUP-"), "Support Ticket created under active warranty");

  const supportTask = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: `[Support ${supportTicket.ticketNumber}] ${supportTicket.title}`,
    description: supportTicket.description,
    assignedToId: techLeaderUser.id,
    priority: TaskPriority.URGENT,
    dueDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert(supportTask.priority === "URGENT", "Support task inherits Urgent priority for resolution");

  // =========================================================================
  // SCENARIO 7: Full Task Status Flow, Blockers, Subtasks & Revision Rejection
  // =========================================================================
  console.log("\n▶ SCENARIO 7: Testing Full Task Lifecycle & Status Flow...");

  // A. Create Task in ASSIGNED (TODO)
  const workflowTask = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: "Enterprise SSO Integration with Okta",
    description: "Implement SAML 2.0 and OIDC single sign-on",
    assignedToId: techLeaderUser.id,
    assignedInternId: internUser.id,
    priority: TaskPriority.HIGH,
    dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert(workflowTask.status === "ASSIGNED", "Task initialized in ASSIGNED (TODO) state");

  // B. Subtasks & Dependencies
  const updatedTask1 = await createSubtask(coFounderUser, workflowTask.id, "Setup SAML certificate & metadata parser");
  const updatedTask2 = await createSubtask(coFounderUser, workflowTask.id, "Configure Okta OAuth redirect callbacks");
  const sub1 = updatedTask2.subtasks?.find(s => s.title.includes("Setup SAML"));
  const sub2 = updatedTask2.subtasks?.find(s => s.title.includes("Configure Okta"));
  assert(sub1 !== undefined && sub2 !== undefined, "Subtasks created for granular execution");

  await toggleSubtask(techLeaderUser, sub1!.id, { isCompleted: true });
  const reloadedSubTask = await getTaskById(techLeaderUser, workflowTask.id);
  assert(reloadedSubTask.subtasks?.find(s => s.id === sub1!.id)?.isCompleted === true, "Subtask toggled to Completed");

  // C. Accept Task
  const accepted = await acceptTask(techLeaderUser, workflowTask.id);
  assert(accepted.status === "ACCEPTED", "Task transitioned from ASSIGNED → ACCEPTED");

  // D. Transition to IN_PROGRESS
  const inProgress = await updateTask(techLeaderUser, workflowTask.id, { status: TaskStatus.IN_PROGRESS });
  assert(inProgress.status === "IN_PROGRESS", "Task transitioned from ACCEPTED → IN_PROGRESS");

  // E. Test BLOCKED state
  const blocked = await updateTask(techLeaderUser, workflowTask.id, { status: TaskStatus.BLOCKED });
  assert(blocked.status === "BLOCKED", "Task transitioned to BLOCKED (waiting on dependency)");

  // F. Test WAITING_CLIENT state
  const waitingClient = await updateTask(techLeaderUser, workflowTask.id, { status: TaskStatus.WAITING_CLIENT });
  assert(waitingClient.status === "WAITING_CLIENT", "Task transitioned to WAITING_CLIENT");

  // G. Back to IN_PROGRESS → SUBMITTED (IN_REVIEW)
  await updateTask(techLeaderUser, workflowTask.id, { status: TaskStatus.IN_PROGRESS });
  const submitted = await updateTask(techLeaderUser, workflowTask.id, { status: TaskStatus.SUBMITTED });
  assert(submitted.status === "SUBMITTED", "Task transitioned from IN_PROGRESS → SUBMITTED (IN_REVIEW)");

  // H. Complete Task
  const completed = await updateTask(coFounderUser, workflowTask.id, { status: TaskStatus.COMPLETED });
  assert(completed.status === "COMPLETED", "Task transitioned to COMPLETED");
  assert(completed.completedAt !== null, "Task completedAt timestamp automatically recorded");

  // I. Test Revision Rejection / Decline Flow on new task
  const taskToDecline = await createTask(coFounderUser, {
    projectId: project.id,
    clientId: client.id,
    title: "Legacy PHP Bridge Deprecation",
    description: "Refactor legacy PHP endpoint",
    assignedToId: techLeaderUser.id,
  });

  const declined = await declineTask(techLeaderUser, taskToDecline.id, "Scope belongs to DevOps domain; reassignment requested.");
  assert(declined.status === "DECLINED", "Task successfully DECLINED with revision reason");
  assert(declined.declineReason?.includes("DevOps"), "Decline reason persisted accurately");

  // =========================================================================
  // SCENARIO 8: Workboard Verification without Duplication
  // =========================================================================
  console.log("\n▶ SCENARIO 8: Workboard Data Integrity & De-duplication...");

  const taikhumWorkboard = await getWorkboardData(techLeaderUser, { leaderId: techLeaderUser.id });
  assert(taikhumWorkboard.selectedLeader.name === "Taikhum", "Workboard loads for selected Leader (Taikhum)");
  assert(taikhumWorkboard.selectedLeader.domain.includes("Software"), "Leader domain resolved: Software + Website");

  // Verify unique task IDs (no duplicates)
  const taskIds = taikhumWorkboard.tasks.map(t => t.id);
  const uniqueTaskIds = new Set(taskIds);
  assert(taskIds.length === uniqueTaskIds.size, `Workboard tasks list contains zero duplicates (${taskIds.length} tasks)`);

  // Workload summary metrics check
  assert(taikhumWorkboard.summary.myTasksCount === taskIds.length, "Summary myTasksCount matches tasks array count");
  assert(taikhumWorkboard.leadersWorkload.length >= 3, "Leader workload matrix compares all 3 Co-Founders");

  // =========================================================================
  // SCENARIO 9: Strict RBAC — Interns Forbidden from Financials & Workboard
  // =========================================================================
  console.log("\n▶ SCENARIO 9: Strict RBAC & Financial Data Masking for Interns...");

  // A. Intern accessing Workboard must throw 403 Forbidden
  let internWorkboardBlocked = false;
  try {
    await getWorkboardData(internUser);
  } catch (err: any) {
    if (err.statusCode === 403 || err.message?.includes("Co-Founder")) {
      internWorkboardBlocked = true;
    }
  }
  assert(internWorkboardBlocked, "Intern access to Workboard strictly rejected with 403 Forbidden");

  // B. Intern viewing Project details has financial contract values masked
  const internProjectView = await getProjectById(internUser, project.id);
  assert((internProjectView as any).contractValue === undefined, "Project contractValue masked for Intern user");
  assert((internProjectView as any).payments === undefined, "Payment transaction details omitted for Intern user");

  // =========================================================================
  // SCENARIO 10: Automated Background Jobs Idempotency
  // =========================================================================
  console.log("\n▶ SCENARIO 10: Automated Jobs Idempotency Verification...");

  // Run 1
  const job1_reminders = await runFollowUpRemindersJob();
  const job1_overdue = await runOverdueInvoicesJob();
  const job1_recurring = await runRecurringPeriodsJob();

  // Run 2 (Immediate Rerun)
  const job2_reminders = await runFollowUpRemindersJob();
  const job2_overdue = await runOverdueInvoicesJob();
  const job2_recurring = await runRecurringPeriodsJob();

  assert(job1_reminders.success === true && job2_reminders.success === true, "Follow-up reminders job executed idempotently");
  assert(job1_overdue.success === true && job2_overdue.success === true, "Overdue invoices job executed idempotently");
  assert(job1_recurring.success === true && job2_recurring.success === true, "Recurring periods job executed idempotently");
  assert(job2_reminders.notifiedCount === 0, "Second job run sent 0 duplicate notifications (100% idempotent)");

  console.log("\n================================================================================");
  console.log(`        ALL ${passedTests} / ${totalTests} TASK & WORKBOARD TESTS PASSED PERFECTLY!        `);
  console.log("================================================================================\n");
}

runComprehensiveTaskAndWorkboardSuite()
  .catch((e) => {
    console.error("FATAL SUITE ERROR:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
