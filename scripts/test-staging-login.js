async function testLogin() {
  const res = await fetch("https://evolix-ls5dmrf6v-evolix-studio.vercel.app/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "founder@staging.evolix.io",
      password: process.env.STAGING_USER_PASSWORD || ""
    })
  });
  console.log("Login status:", res.status);
  const data = await res.json();
  console.log("Login body:", data);
  const setCookie = res.headers.get("set-cookie");
  console.log("Set-Cookie:", setCookie ? setCookie.slice(0, 50) + "..." : "none");
}
testLogin().catch(console.error);
