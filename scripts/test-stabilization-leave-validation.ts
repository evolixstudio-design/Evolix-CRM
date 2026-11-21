import assert from "node:assert/strict";
import { leaveCreateSchema, leaveDecisionSchema, leaveListSchema } from "../lib/validation/leave";
let passed = 0;
const check = (condition: unknown, label: string) => { assert(condition, label); passed++; console.log(`PASS ${label}`); };
const input = { startDate: "2028-02-28", endDate: "2028-02-29", type: "SICK", reason: "Synthetic leave request" };
check(leaveCreateSchema.safeParse(input).success, "Real leap-day range is accepted");
for (const patch of [{startDate:"2027-02-29"},{endDate:"2028-02-30"},{startDate:"2028-02-28T00:00:00Z"},{endDate:"2028-02-27"},{startDate:"2019-12-31"},{endDate:"2051-01-01"},{endDate:"2032-01-01"},{reason:"     "},{type:undefined},{type:"OTHER"},{days:2},{status:"APPROVED"},{userId:"11111111-1111-4111-8111-111111111111"},{reviewedById:"11111111-1111-4111-8111-111111111111"}]) {
  check(!leaveCreateSchema.safeParse({...input,...patch}).success, "Invalid dates, geometry and caller-controlled approval/identity fields are rejected");
}
check(!leaveCreateSchema.safeParse({...input,duration:"HALF_DAY"}).success, "Half-day requests cannot span multiple dates");
check(leaveCreateSchema.safeParse({...input,endDate:input.startDate,duration:"HALF_DAY"}).success, "Single-date half-day request is explicit");
check(leaveCreateSchema.parse(input).duration === "FULL_DAY", "Default duration describes whole-day geometry, not paid entitlement");
const approval = { action:"APPROVE",type:"UNPAID",reviewNotes:"Reviewed synthetic allocation",confirmedPayrollImpact:true };
check(leaveDecisionSchema.safeParse(approval).success, "Founder approval requires an explicit category, reason and payroll confirmation");
for (const patch of [{type:undefined},{confirmedPayrollImpact:false},{confirmedPayrollImpact:undefined},{reviewNotes:" "},{days:99},{status:"APPROVED"},{userId:"11111111-1111-4111-8111-111111111111"}]) {
  check(!leaveDecisionSchema.safeParse({...approval,...patch}).success, "Approval cannot omit review or inject identity/days/status");
}
check(leaveDecisionSchema.safeParse({action:"REJECT",reviewNotes:"Synthetic rejection reason"}).success, "Rejection requires a documented decision without payroll confirmation");
check(leaveDecisionSchema.safeParse({action:"CANCEL"}).success, "Owner can request the pending cancellation transition only");
check(!leaveDecisionSchema.safeParse({action:"CANCEL",status:"APPROVED"}).success, "Cancellation cannot smuggle an approval");
check(!leaveDecisionSchema.safeParse({action:"CANCEL_APPROVAL",reviewNotes:"Reviewed synthetic cancellation"}).success, "Cancelling an approval requires explicit payroll review");
check(leaveListSchema.parse({}).limit===20 && leaveListSchema.parse({}).page===1, "Leave list defaults are bounded and paginated");
for(const filter of [{limit:101},{page:0},{userId:"not-a-uuid"},{status:"OTHER"},{include:"passwordHash"}]) check(!leaveListSchema.safeParse(filter).success,"Invalid list filters and unknown fields are rejected");
console.log(`Leave validation: ${passed} assertions passed; no database access.`);
