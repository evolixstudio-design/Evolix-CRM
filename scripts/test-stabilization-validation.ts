import assert from "node:assert/strict";
import * as client from "../lib/validation/client";
import * as credential from "../lib/validation/credential";
import * as finance from "../lib/validation/finance";
import * as invoice from "../lib/validation/invoice";
import * as lead from "../lib/validation/lead";
import * as project from "../lib/validation/project";
import * as quotation from "../lib/validation/quotation";
import * as recurring from "../lib/validation/recurring";
import * as site from "../lib/validation/site";
import * as task from "../lib/validation/task";

let checks = 0;
for (const schemas of [client, credential, finance, invoice, lead, project, quotation, recurring, site, task]) {
  for (const [name, schema] of Object.entries(schemas)) {
    if (!name.endsWith("UpdateSchema") || name.includes("Status") || name === "onboardingUpdateSchema" || name === "leadFollowUpUpdateSchema") continue;
    if (!("parse" in schema)) continue;
    assert.deepEqual(schema.parse({}), {}, `${name} must not inject create defaults into an empty PATCH`);
    checks++;
  }
}
assert.deepEqual(site.siteUpdateSchema.parse({ memberUserIds: [] }), { memberUserIds: [] }); checks++;
assert.deepEqual(site.siteUpdateSchema.parse({ isInternalProduct: false }), { isInternalProduct: false }); checks++;
assert.deepEqual(finance.paymentUpdateSchema.parse({ invoiceId: null }), { invoiceId: null }); checks++;
assert.deepEqual(client.clientUpdateSchema.parse({ notes: "only this change" }), { notes: "only this change" }); checks++;
assert.equal(project.projectUpdateSchema.safeParse({ status: "INVALID" }).success, false); checks++;
assert.equal(site.siteUpdateSchema.safeParse([]).success, false); checks++;
const created = site.siteCreateSchema.parse({ name: "Synthetic site", primaryUrl: "https://example.invalid" });
assert.equal(created.verificationStatus, "UNVERIFIED");
assert.deepEqual(created.memberUserIds, []); checks += 2;
console.log(`Validation migration: ${checks} assertions passed; omitted PATCH fields remain absent and creation defaults remain intact.`);
