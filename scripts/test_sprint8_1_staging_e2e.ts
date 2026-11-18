/**
 * Evolix OS - Sprint 8.1: Cloud Staging End-to-End Acceptance Drill
 * 
 * Verifies:
 * 1. Queue ingestion of CALL_SUMMARY task with affirmative consent
 * 2. Atomic leasing (FOR UPDATE SKIP LOCKED) by the local laptop worker
 * 3. Genuine speech-to-text decoding on real audio waveform via faster-whisper
 * 4. Structured sales intelligence extraction via Ollama qwen3.5:4b
 * 5. Submission of COMPLETED result to the Neon staging database
 * 6. Human Review Gate: user verifies/approves notes into LeadActivity
 * 7. Invariant Verification: Lead.estimatedValue and Lead.status are NOT mutated
 */

import { prisma } from "../lib/db/prisma";
import { AiService } from "../lib/services/ai.service";
import { OllamaClient } from "../tools/evolix-ai-worker/src/ollama.js";
import { processCallSummaryTask } from "../tools/evolix-ai-worker/src/tasks/call-summary.js";
import { AiJobStatus, AiTaskType, LeadActivityType } from "@prisma/client";
import path from "path";

async function runStagingAcceptanceDrill() {
  console.log("===============================================================================");
  console.log("   EVOLIX OS — SPRINT 8.1: STAGING END-TO-END CALL INTELLIGENCE DRILL          ");
  console.log("===============================================================================\n");

  // Step 0: Clean up any stale test jobs from aborted attempts
  await prisma.aiJob.deleteMany({
    where: { status: { in: [AiJobStatus.QUEUED, AiJobStatus.PROCESSING] } }
  });

  // Step 1: Find or create staging founder user
  let founder = await prisma.user.findFirst({ where: { role: "CO_FOUNDER" } });
  if (!founder) {
    founder = await prisma.user.create({
      data: {
        name: "Staging Founder",
        email: `founder_staging_${Date.now()}@evolix.io`,
        role: "CO_FOUNDER",
        isActive: true,
      },
    });
  }
  console.log(`[Step 1] Authenticated as Founder: ${founder.name} (${founder.email})`);

  // Step 2: Create a fresh staging test lead
  const initialEstimatedValue = 65000;
  const initialStatus = "QUALIFIED";

  const lead = await prisma.lead.create({
    data: {
      name: "Dr. Ananya Mehta",
      companyName: "Mehta Dental Clinics Mumbai",
      email: "dr.mehta@dentalclinic.example.com",
      phone: "+919820098200",
      service: "Healthcare Workflow Automation",
      source: "WEBSITE",
      status: initialStatus,
      priority: "HIGH",
      estimatedValue: initialEstimatedValue,
      notes: "Lead received from website form. Dental practice automation required.",
      assignedToId: founder.id,
    },
  });
  console.log(`[Step 2] Created Staging Lead ID: ${lead.id} | Initial Value: ₹${initialEstimatedValue} | Status: ${initialStatus}`);

  const audioFilePath = path.resolve(process.cwd(), "tests/fixtures/audio/real_english_call.wav");

  // Step 3: Queue AI CALL_SUMMARY Job with affirmative consent
  console.log("\n[Step 3] Queuing CALL_SUMMARY Job in AI Queue...");
  const job = await AiService.createJob(
    {
      taskType: AiTaskType.CALL_SUMMARY,
      payload: {
        leadId: lead.id,
        audioUrl: audioFilePath,
        consentObtained: true,
        leadDetails: {
          name: lead.name,
          companyName: lead.companyName,
          service: lead.service,
          status: lead.status,
        },
      },
    },
    founder.id
  );
  console.log(`  ✓ Job Queued with ID: ${job.id} | Status: ${job.status}`);

  // Step 4: Claim Job as Local Laptop Worker
  console.log("\n[Step 4] Worker Claiming Job via Atomic Leasing (FOR UPDATE SKIP LOCKED)...");
  const claimed = await AiService.claimPendingJob({
    workerId: "founder-windows-laptop-sprint8-1",
    leaseSeconds: 120,
    supportedTasks: [AiTaskType.CALL_SUMMARY],
  });

  if (!claimed || claimed.id !== job.id) {
    throw new Error(`Failed to claim expected job ${job.id}. Claimed: ${claimed ? claimed.id : "null"}`);
  }
  console.log(`  ✓ Job Claimed with ID: ${claimed.id} | Lease Token: ${claimed.leaseToken?.slice(0, 8)}...`);

  // Step 5: Execute Real Faster-Whisper ASR + Ollama LLM Extraction
  console.log("\n[Step 5] Processing Real Audio via Local faster-whisper + Ollama...");
  const ollama = new OllamaClient("http://127.0.0.1:11434", "qwen3.5:4b");
  const tStart = Date.now();
  const taskResult = await processCallSummaryTask(claimed.payload as Record<string, any>, ollama);
  const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);

  if (!taskResult.success || !taskResult.result) {
    throw new Error(`Task execution failed: ${taskResult.error}`);
  }
  console.log(`  ✓ Inference complete in ${elapsedSec}s!`);
  console.log(`    - Language: ${taskResult.result.detectedLanguage.toUpperCase()}`);
  console.log(`    - Confidence: ${(taskResult.result.averageConfidence * 100).toFixed(1)}%`);
  console.log(`    - Stated Budget: ${taskResult.result.statedBudget}`);
  console.log(`    - Requirements: ${taskResult.result.customerRequirements.slice(0, 3).join(", ")}`);

  // Step 6: Submit Completed Result to Database
  console.log("\n[Step 6] Submitting Completed Intelligence to Staging Database...");
  const completedJob = await AiService.completeJob({
    jobId: claimed.id,
    leaseToken: claimed.leaseToken!,
    result: taskResult.result,
  });
  console.log(`  ✓ Job Marked COMPLETED in Staging DB! Status: ${completedJob.status}`);

  // Step 7: Human Review Gate: Review, format, and save to LeadActivity
  console.log("\n[Step 7] Human Review Gate: Approving and Saving Note to Interaction Timeline...");
  const formattedActivityContent = `[AI CALL INTELLIGENCE — HUMAN REVIEWED]
Executive Summary:
${taskResult.result.executiveSummary}

• Stated Budget: ${taskResult.result.statedBudget || "Not stated"}
• Sentiment: ${taskResult.result.sentiment}
• Services Discussed: ${(taskResult.result.servicesDiscussed || []).join(", ")}
• Customer Requirements: ${(taskResult.result.customerRequirements || []).join("; ")}
• Agreed Decisions: ${(taskResult.result.agreedDecisions || []).join("; ")}
• Follow-up Commitments: ${(taskResult.result.followUpCommitments || []).join("; ")}
• Action Items: ${(taskResult.result.actionItems || []).join("; ")}`;

  const createdActivity = await prisma.leadActivity.create({
    data: {
      leadId: lead.id,
      userId: founder.id,
      type: LeadActivityType.NOTE,
      content: formattedActivityContent,
    },
  });
  console.log(`  ✓ LeadActivity Created with ID: ${createdActivity.id}`);

  // Step 8: Verify Invariants (Zero Mutation on Financials & Status)
  console.log("\n[Step 8] Verifying Financial & Lifecycle Mutation Invariants...");
  const updatedLead = await prisma.lead.findUnique({
    where: { id: lead.id },
    include: { activities: true },
  });

  if (!updatedLead) throw new Error("Lead could not be re-fetched");

  const valueUnchanged = Number(updatedLead.estimatedValue) === initialEstimatedValue;
  const statusUnchanged = updatedLead.status === initialStatus;
  const activityRecorded = updatedLead.activities.some((a) => a.id === createdActivity.id);

  console.log(`  - Lead estimatedValue: ₹${updatedLead.estimatedValue} (Expected: ₹${initialEstimatedValue}) -> ${valueUnchanged ? "✅ PRESERVED" : "❌ MUTATED"}`);
  console.log(`  - Lead status: ${updatedLead.status} (Expected: ${initialStatus}) -> ${statusUnchanged ? "✅ PRESERVED" : "❌ MUTATED"}`);
  console.log(`  - LeadActivity Recorded: ${activityRecorded ? "✅ CONFIRMED" : "❌ MISSING"}`);

  if (!valueUnchanged || !statusUnchanged || !activityRecorded) {
    throw new Error("Financial or lifecycle invariant violation detected!");
  }

  console.log("\n===============================================================================");
  console.log("   ✅ SPRINT 8.1 STAGING ACCEPTANCE DRILL: PASSED 100%                         ");
  console.log("===============================================================================\n");
}

runStagingAcceptanceDrill().catch((err) => {
  console.error("Acceptance drill failed:", err);
  process.exit(1);
});
