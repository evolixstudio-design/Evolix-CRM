async function check() {
  const loginRes = await fetch("https://evolix-ls5dmrf6v-evolix-studio.vercel.app/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "founder@staging.evolix.io", password: process.env.STAGING_USER_PASSWORD || "" })
  });
  const cookie = loginRes.headers.get("set-cookie").split(";")[0];
  const res = await fetch("https://evolix-ls5dmrf6v-evolix-studio.vercel.app/api/ai/jobs/bd753515-4dee-4a53-93be-09f9b636ba5b", {
    headers: { "Cookie": cookie }
  });
  const data = await res.json();
  console.log("Job ID:", data.data?.id);
  console.log("Job status:", data.data?.status);
  console.log("Completed At:", data.data?.completedAt);
  console.log("Processed By:", data.data?.lockedBy);
  console.log("Result:", JSON.stringify(data.data?.result, null, 2));
}
check().catch(console.error);
