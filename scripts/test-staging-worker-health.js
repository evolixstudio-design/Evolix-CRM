async function run() {
  const res1 = await fetch("https://evolix-ls5dmrf6v-evolix-studio.vercel.app/api/ai/worker/health", {
    headers: { "Authorization": "Bearer bad-token" }
  });
  console.log("Bad token status:", res1.status);
  const data1 = await res1.json();
  console.log("Bad token body:", data1);

  const workerSecret = process.env.AI_WORKER_SECRET || "";
  const res2 = await fetch("https://evolix-ls5dmrf6v-evolix-studio.vercel.app/api/ai/worker/health", {
    headers: { "Authorization": `Bearer ${workerSecret}` }
  });
  console.log("Good token status:", res2.status);
  const data2 = await res2.json();
  console.log("Good token body:", JSON.stringify(data2, null, 2));
}
run();
