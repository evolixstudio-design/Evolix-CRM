import { prisma } from "../lib/db/prisma";
import { AiService } from "../lib/services/ai.service";
import { OllamaClient } from "../tools/evolix-ai-worker/src/ollama";
import { processLeadSummaryTask } from "../tools/evolix-ai-worker/src/tasks/lead-summary";
import { leadSummaryResultSchema } from "../lib/validation/ai";
import { AiJobStatus, AiTaskType } from "@prisma/client";

async function runEndToEndWorkerTest() {
  console.log("=== SPRINT 7: END-TO-END LOCAL OLLAMA AI SUMMARY TEST ===");

  // 1. Verify Ollama & Model
  console.log("\n1. Verifying Ollama Engine & Model...");
  const ollama = new OllamaClient();
  const verify = await ollama.verifyModel();
  if (!verify.ok) {
    console.error(`Ollama verification failed: ${verify.message}`);
    process.exit(1);
  }
  console.log("  ✓ Local Ollama connected and model verified.");

  // 2. Fetch or create a test user
  let user = await prisma.user.findFirst({ where: { role: "CO_FOUNDER" } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        name: "Test Co-Founder",
        email: `founder_${Date.now()}@evolix-test.local`,
        role: "CO_FOUNDER",
        isActive: true,
      },
    });
  }

  // 3. Create synthetic test lead with realistic CRM notes
  console.log("\n2. Creating Synthetic Test Lead...");
  const lead = await prisma.lead.create({
    data: {
      name: "Rohan Sharma",
      companyName: "Nexus Retail Solutions",
      email: "rohan@nexusretail.example.com",
      phone: "+919876543210",
      service: "E-Commerce Web Application & WhatsApp CRM",
      source: "WEBSITE",
      status: "QUALIFIED",
      priority: "HIGH",
      estimatedValue: 125000,
      notes: "Client operates 12 retail stores across Mumbai. Needs a headless Next.js online store integrated with WhatsApp for order status notifications. Stated budget is ₹1,20,000 to ₹1,50,000. Urgently wants delivery within 6 weeks.",
      assignedToId: user.id,
      activities: {
        create: [
          {
            userId: user.id,
            type: "CALL",
            content: "Discovery call conducted. Discussed Shopify vs Custom Next.js stack. Client prefers custom stack due to specific inventory sync needs.",
          },
          {
            userId: user.id,
            type: "NOTE",
            content: "Follow-up required with detailed scope document and timeline breakdown.",
          },
        ],
      },
    },
    include: {
      activities: true,
    },
  });
  console.log(`  ✓ Synthetic lead created with ID: ${lead.id}`);

  try {
    // 4. Create AI Job
    console.log("\n3. Creating AI Job in Database Queue...");
    const job = await AiService.createJob(
      {
        taskType: AiTaskType.LEAD_SUMMARY,
        payload: {
          leadId: lead.id,
          leadDetails: {
            name: lead.name,
            companyName: lead.companyName,
            service: lead.service,
            source: lead.source,
            status: lead.status,
            priority: lead.priority,
            estimatedValue: lead.estimatedValue,
            notes: lead.notes,
            recentActivities: lead.activities,
          },
        },
      },
      user.id
    );
    console.log(`  ✓ AI Job queued with ID: ${job.id}`);

    // 5. Claim the Job as Local Worker
    console.log("\n4. Claiming Job via Atomic Leasing (FOR UPDATE SKIP LOCKED)...");
    const claimed = await AiService.claimPendingJob({
      workerId: "local-laptop-e2e-tester",
      leaseSeconds: 60,
    });
    if (!claimed || claimed.id !== job.id) {
      throw new Error(`Failed to claim expected job. Claimed: ${claimed?.id}`);
    }
    console.log(`  ✓ Job claimed! Fencing Token: ${claimed.leaseToken.slice(0, 8)}...`);

    // 6. Execute Local Ollama Inference
    console.log("\n5. Executing Local Ollama Model Inference (qwen3.5:4b)...");
    const startTime = Date.now();
    const taskExecution = await processLeadSummaryTask(claimed.payload, ollama);
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    if (!taskExecution.success || !taskExecution.result) {
      throw new Error(`Ollama task execution failed: ${taskExecution.error}`);
    }
    console.log(`  ✓ Inference completed in ${duration}s!`);

    // 7. Validate Structured Output against Zod Schema
    console.log("\n6. Validating Structured Output Schema...");
    const validation = leadSummaryResultSchema.safeParse(taskExecution.result);
    if (!validation.success) {
      console.error("Schema validation errors:", validation.error.format());
      throw new Error("Model output failed schema validation!");
    }
    console.log("  ✓ Model output conforms 100% to leadSummaryResultSchema.");

    console.log("\n--- GENERATED SUMMARY DOSSIER ---");
    console.log("Summary:             ", validation.data.summary);
    console.log("Customer Requirements:", validation.data.customerRequirements);
    console.log("Services Requested:  ", validation.data.servicesRequested);
    console.log("Extracted Budget:    ", validation.data.budget);
    console.log("Suggested Follow-up: ", validation.data.suggestedFollowUp);
    console.log("Action Items:        ", validation.data.actionItems);
    console.log("Unanswered Questions:", validation.data.unansweredQuestions);
    console.log("---------------------------------\n");

    // 8. Submit Result to Database
    console.log("7. Submitting Result with Lease Fencing Token...");
    const completed = await AiService.completeJob({
      jobId: claimed.id,
      leaseToken: claimed.leaseToken,
      result: validation.data,
    });
    console.log(`  ✓ Job status transitioned to: ${completed.status}`);

    // 9. Verify in Database
    const verifiedJob = await AiService.getJobById(job.id, user as any);
    if (verifiedJob.status !== AiJobStatus.COMPLETED) {
      throw new Error(`Expected COMPLETED status but got: ${verifiedJob.status}`);
    }
    console.log("  ✓ Database record verified with completed result!");

    console.log("\n=================================================");
    console.log("  ALL END-TO-END TESTS PASSED ON REAL HARDWARE!  ");
    console.log("=================================================");

  } finally {
    // Clean up synthetic test data
    console.log("\nCleaning up synthetic test data...");
    await prisma.aiJob.deleteMany({
      where: { payload: { path: ["leadId"], equals: lead.id } },
    });
    await prisma.leadActivity.deleteMany({ where: { leadId: lead.id } });
    await prisma.lead.delete({ where: { id: lead.id } });
    console.log("Cleanup complete.");
  }
}

runEndToEndWorkerTest()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error("E2E Test Failed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });

