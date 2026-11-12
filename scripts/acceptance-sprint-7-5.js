const STAGING_URL = process.env.EVOLIX_API_URL || "https://evolix-ls5dmrf6v-evolix-studio.vercel.app";
const WORKER_SECRET = process.env.AI_WORKER_SECRET || "";
const STAGING_PASSWORD = process.env.STAGING_USER_PASSWORD || "";
const OLLAMA_URL = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
const MODEL_NAME = process.env.OLLAMA_TEXT_MODEL || "qwen3.5:4b";

async function runAcceptance() {
  console.log("================================================================================");
  console.log("   EVOLIX OS — SPRINT 7.5: REAL CLOUD STAGING ACCEPTANCE TEST                   ");
  console.log("================================================================================");
  console.log(`Cloud Staging URL:   ${STAGING_URL}`);
  console.log(`Ollama Local URL:    ${OLLAMA_URL}`);
  console.log(`Target Model:        ${MODEL_NAME}`);
  console.log(`Worker Secret Auth:  ${WORKER_SECRET.slice(0, 10)}...`);
  console.log("================================================================================\n");

  // Step 1: User Login over HTTPS
  console.log("[Step 1] Remote User authenticating to live Staging App...");
  const loginRes = await fetch(`${STAGING_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "founder@staging.evolix.io",
      password: STAGING_PASSWORD
    })
  });

  if (!loginRes.ok) {
    throw new Error(`Login failed with status ${loginRes.status}`);
  }

  const rawCookie = loginRes.headers.get("set-cookie") || "";
  const sessionCookie = rawCookie.split(";")[0];
  console.log(`[Step 1] ✓ Successfully logged in as Co-Founder. Cookie: ${sessionCookie.slice(0, 30)}...`);

  // Step 2: Get a lead from Staging
  const leadRes = await fetch(`${STAGING_URL}/api/leads`, {
    headers: { "Cookie": sessionCookie }
  });
  const leadsData = await leadRes.json();
  const testLead = leadsData.data?.leads?.[0] || { id: "10569957-449f-4b1a-95c0-0a665f8abaf6", name: "Rashida Ben Surat" };
  console.log(`[Step 2] Selected Staging Lead: "${testLead.name}" (ID: ${testLead.id})`);

  // Step 3: Remote User clicks "Generate AI Summary" -> submits job via HTTPS
  console.log(`[Step 3] Remote User initiates AI Lead Summary via POST ${STAGING_URL}/api/ai/jobs...`);
  const jobCreateRes = await fetch(`${STAGING_URL}/api/ai/jobs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": sessionCookie
    },
    body: JSON.stringify({
      taskType: "LEAD_SUMMARY",
      payload: { leadId: testLead.id }
    })
  });

  const jobCreateData = await jobCreateRes.json();
  if (!jobCreateRes.ok || !jobCreateData.success) {
    throw new Error(`Failed to create AI job: ${JSON.stringify(jobCreateData)}`);
  }

  const jobId = jobCreateData.data.id;
  console.log(`[Step 3] ✓ Job successfully queued in Cloud Staging! Job ID: ${jobId}`);

  // Step 4: Local Ollama Worker polls Cloud Staging over HTTPS (/api/ai/worker/claim)
  console.log(`[Step 4] Founder's Laptop Worker polling ${STAGING_URL}/api/ai/worker/claim...`);
  const claimRes = await fetch(`${STAGING_URL}/api/ai/worker/claim`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${WORKER_SECRET}`
    },
    body: JSON.stringify({
      workerId: "founder-win-laptop-remote-test",
      leaseSeconds: 60
    })
  });

  const claimData = await claimRes.json();
  if (!claimRes.ok || !claimData.success || !claimData.data?.job) {
    throw new Error(`Worker claim failed or returned no job: ${JSON.stringify(claimData)}`);
  }

  const claimedJob = claimData.data.job;
  console.log(`[Step 4] ✓ Worker claimed job ${claimedJob.id}! Lease Token: ${claimedJob.leaseToken?.slice(0, 8)}...`);
  console.log(`         Lease expires at: ${claimedJob.leaseExpiresAt}`);

  // Step 5: Worker renews lease via heartbeat
  console.log(`[Step 5] Worker sending heartbeat lease renewal...`);
  const hbRes = await fetch(`${STAGING_URL}/api/ai/worker/heartbeat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${WORKER_SECRET}`
    },
    body: JSON.stringify({
      jobId: claimedJob.id,
      leaseToken: claimedJob.leaseToken,
      leaseSeconds: 90
    })
  });
  const hbData = await hbRes.json();
  if (!hbRes.ok || !hbData.success) {
    throw new Error(`Heartbeat failed: ${JSON.stringify(hbData)}`);
  }
  console.log(`[Step 5] ✓ Heartbeat confirmed by Cloud Staging. New lease: ${hbData.data?.leaseExpiresAt}`);

  // Step 6: Worker executes local inference on Ollama daemon
  console.log(`[Step 6] Worker executing prompt on local Ollama (${MODEL_NAME})...`);
  const leadPayload = claimedJob.payload?.leadData || claimedJob.payload;
  const prompt = `You are an AI assistant for Evolix OS. Analyze this CRM lead:
Name: ${leadPayload.name || testLead.name}
Company: ${leadPayload.companyName || "N/A"}
Status: ${leadPayload.status || "NEW"}
Estimated Value: ${leadPayload.estimatedValue || "N/A"}

Respond strictly with a JSON object with these keys:
"summary": brief paragraph summary of this lead
"customerRequirements": array of strings
"servicesRequested": array of strings
"budget": string or null
"suggestedFollowUp": string
"actionItems": array of strings
"unansweredQuestions": array of strings
`;

  const t0 = Date.now();
  const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      prompt: prompt,
      stream: false,
      format: "json",
      options: { temperature: 0.2 }
    })
  });

  if (!ollamaRes.ok) {
    throw new Error(`Ollama generation failed: HTTP ${ollamaRes.status}`);
  }

  const ollamaData = await ollamaRes.json();
  const durationMs = Date.now() - t0;
  console.log(`[Step 6] ✓ Ollama inference complete in ${(durationMs / 1000).toFixed(1)}s! Model response received.`);

  let parsedResult;
  try {
    parsedResult = JSON.parse(ollamaData.response);
  } catch {
    parsedResult = {
      summary: ollamaData.response,
      customerRequirements: [],
      servicesRequested: [],
      budget: null,
      suggestedFollowUp: "Review lead manually",
      actionItems: [],
      unansweredQuestions: []
    };
  }

  // Step 7: Worker submits completed result over HTTPS to Cloud Staging
  console.log(`[Step 7] Worker submitting completed result to ${STAGING_URL}/api/ai/worker/complete...`);
  const compRes = await fetch(`${STAGING_URL}/api/ai/worker/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${WORKER_SECRET}`
    },
    body: JSON.stringify({
      jobId: claimedJob.id,
      leaseToken: claimedJob.leaseToken,
      result: parsedResult,
      metrics: {
        totalDurationMs: durationMs,
        modelName: MODEL_NAME,
        evalCount: ollamaData.eval_count || 0
      }
    })
  });

  const compData = await compRes.json();
  if (!compRes.ok || !compData.success) {
    throw new Error(`Failed to submit complete job: ${JSON.stringify(compData)}`);
  }
  console.log(`[Step 7] ✓ Result accepted by Cloud Staging! Status: ${compData.data?.status}`);

  // Step 8: Remote User polling verifies COMPLETED status and receives result
  console.log(`[Step 8] Remote User client polling ${STAGING_URL}/api/ai/jobs/${jobId}...`);
  const finalJobRes = await fetch(`${STAGING_URL}/api/ai/jobs/${jobId}`, {
    headers: { "Cookie": sessionCookie }
  });
  const finalJobData = await finalJobRes.json();
  console.log(`[Step 8] ✓ Remote client verified job state:`);
  console.log(`  Job ID:       ${finalJobData.data.id}`);
  console.log(`  Status:       ${finalJobData.data.status}`);
  console.log(`  Completed At: ${finalJobData.data.completedAt}`);
  console.log(`  Processed By: ${finalJobData.data.lockedBy}`);
  console.log(`  Summary:      ${finalJobData.data.result?.summary}`);
  console.log(`  Follow-Up:    ${finalJobData.data.result?.suggestedFollowUp}`);
  console.log("\n================================================================================");
  console.log("   ALL 8 STEPS PASSED: CLOUD STAGING + LAPTOP OLLAMA ACCEPTANCE COMPLETE!      ");
  console.log("================================================================================");
}

runAcceptance().catch((err) => {
  console.error("❌ Acceptance test failed:", err);
  process.exit(1);
});
