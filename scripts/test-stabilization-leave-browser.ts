import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

async function main() {
  const host="ep-crimson-smoke-azv4sypr.c-3.ap-southeast-1.aws.neon.tech";
  assert(process.env.EVOLIX_TEST_BRANCH_ID==="br-noisy-wildflower-azosc1ga"&&process.env.EVOLIX_TEST_DATABASE_HOST===host&&process.env.DATABASE_URL&&new URL(process.env.DATABASE_URL).hostname===host,"Exact authorized isolated branch required");
  const baseURL=process.env.EVOLIX_TEST_BASE_URL, output=process.env.EVOLIX_TEST_OUTPUT;
  assert(baseURL&&output,"Explicit application target and dated D: evidence required");
  const local=new URL(baseURL).hostname==="127.0.0.1";
  let verifiedTarget: Record<string, unknown> | undefined;
  if(!local) {
    assert(process.env.EVOLIX_VERIFIED_PREVIEW&&/^[a-f0-9]{40}$/.test(process.env.EVOLIX_TEST_SOURCE_COMMIT||""),"Read-only provider verification and exact source required for remote tests");
    verifiedTarget=JSON.parse(await readFile(process.env.EVOLIX_VERIFIED_PREVIEW,"utf8"));
    assert(verifiedTarget?.url===baseURL&&verifiedTarget?.readyState==="READY"&&verifiedTarget?.production===false&&verifiedTarget?.sourceCommit===process.env.EVOLIX_TEST_SOURCE_COMMIT&&verifiedTarget?.isolationBranch==="br-noisy-wildflower-azosc1ga"&&verifiedTarget?.projectId==="prj_tpuUSOynwVLOcjjJvzLp8OTrb7C7"&&/^https:\/\/evolix-[a-z0-9]+-evolix-studio\.vercel\.app$/.test(baseURL),"Only the exact verified isolated preview is permitted");
  }
  const require=createRequire(import.meta.url), browsers=require(process.env.EVOLIX_PLAYWRIGHT_MODULE!);
  const prisma=new PrismaClient({log:[]}), prefix=`leave-ui-${randomUUID()}`, password=`synthetic-${randomUUID()}`;
  const actors=["CO_FOUNDER","EMPLOYEE","EMPLOYEE"].map((role,i)=>({id:randomUUID(),name:`Synthetic leave ${i}`,email:`${prefix}-${i}@example.invalid`,role:role as "CO_FOUNDER"|"EMPLOYEE"}));
  const [founder,employee,other]=actors, ids=actors.map(a=>a.id), cases:{name:string;status:string}[]=[], errors:string[]=[];
  const check=(value:unknown,name:string)=>{cases.push({name,status:value?"PASS":"FAIL"});assert(value,name);console.log(`PASS ${name}`);};
  let browser:any, stage="fixture setup";
  const reason="Private synthetic browser leave reason", otherReason="Other staff private browser reason";
  try {
    await mkdir(output,{recursive:true});
    const passwordHash=await bcrypt.hash(password,10);await prisma.user.createMany({data:actors.map(a=>({...a,passwordHash}))});
    browser=await browsers.chromium.launch({headless:false});
    const staff=await browser.newContext({baseURL,ignoreHTTPSErrors:local,viewport:{width:390,height:844}}), admin=await browser.newContext({baseURL,ignoreHTTPSErrors:local,viewport:{width:1440,height:1000}}), outsider=await browser.newContext({baseURL,ignoreHTTPSErrors:local});
    for(const [context,actor] of [[staff,employee],[admin,founder],[outsider,other]] as const) check((await context.request.post("/api/auth/login",{data:{email:actor.email,password}})).status()===200,"Synthetic role signs in through the real application");
    const page=await staff.newPage(), reviewer=await admin.newPage();
    page.on("pageerror",(e:Error)=>errors.push(e.name));reviewer.on("pageerror",(e:Error)=>errors.push(e.name));
    stage="employee request";
    await page.goto("/attendance",{waitUntil:"load"});
    check(await page.getByText(/auto-checkout/i).count()===0,"Attendance no longer promises checkout that the server does not perform");
    await page.getByRole("link",{name:"Leave requests",exact:true}).click();await page.waitForURL("**/attendance/leave");
    check(await page.getByRole("heading",{name:"Request leave",exact:true}).isVisible(),"Attendance links to the working leave request page");
    check(await page.getByLabel("Requested category",{exact:true}).inputValue()==="","Request form never preselects a paid entitlement");
    const fill=async(date:string,text=reason,duration="FULL_DAY")=>{await page.getByLabel("First day",{exact:true}).fill(date);await page.getByLabel("Last day",{exact:true}).fill(date);await page.getByLabel("Requested category",{exact:true}).selectOption("SICK");await page.getByLabel("Duration",{exact:true}).selectOption(duration);await page.getByLabel("Reason",{exact:true}).fill(text);};
    const submit=async()=>{const result=page.waitForResponse((r:any)=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/leave");await page.getByRole("button",{name:"Submit leave request",exact:true}).click();return result;};
    await fill("2028-06-12");const created=await submit();const item=(await created.json()).data;
    check(created.status()===201&&item.status==="PENDING"&&item.userId===employee.id,"Mobile employee form creates their own pending request");
    const own=page.getByRole("article").filter({hasText:reason});await own.getByRole("button",{name:"Cancel request",exact:true}).waitFor();
    check(await page.getByRole("button",{name:"Review request",exact:true}).count()===0,"Employee has no founder review controls");
    check(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),"Leave request form and card fit a 390px viewport");
    await page.screenshot({path:path.join(output,"leave-employee-pending-390.png"),fullPage:true});
    const foreign=await outsider.request.post("/api/leave",{data:{startDate:"2028-06-13",endDate:"2028-06-13",type:"UNPAID",reason:otherReason}});assert.equal(foreign.status(),201);
    const staffList=await staff.request.get("/api/leave");check(!JSON.stringify(await staffList.json()).includes(otherReason),"Employee API cannot expose another person's leave reason");
    check((await staff.request.get(`/api/leave?userId=${other.id}`)).status()===403,"Employee cannot choose another person in leave filters");
    stage="founder approval";
    await reviewer.goto("/attendance/leave",{waitUntil:"load"});const reviewCard=reviewer.getByRole("article").filter({hasText:reason});await reviewCard.getByRole("button",{name:"Review request",exact:true}).click();
    check(await reviewer.evaluate(()=>document.activeElement?.id==="leave-review-heading"),"Opening inline review moves keyboard focus to its heading");
    await reviewer.getByLabel("Decision",{exact:true}).selectOption("APPROVE");
    check(await reviewer.getByLabel("Approved category",{exact:true}).inputValue()==="","Founder must deliberately select the reviewed category");
    await reviewer.getByLabel("Approved category",{exact:true}).selectOption("SICK");await reviewer.getByLabel("Review note",{exact:true}).fill("Reviewed synthetic browser agreement");
    let patchCount=0;reviewer.on("request",(r:any)=>{if(r.method()==="PATCH"&&new URL(r.url()).pathname.startsWith("/api/leave/"))patchCount++;});
    await reviewer.getByRole("button",{name:"Save review",exact:true}).click();
    check(patchCount===0,"Unconfirmed payroll review cannot submit approval");
    await reviewer.getByRole("checkbox",{name:/I reviewed the dates/}).check();
    const decisionResponse=reviewer.waitForResponse((r:any)=>r.request().method()==="PATCH"&&new URL(r.url()).pathname===`/api/leave/${item.id}`);await reviewer.getByRole("button",{name:"Save review",exact:true}).click();
    check((await decisionResponse).status()===200,"Founder saves an explicitly reviewed approval through the real API");
    await reviewer.getByRole("status").filter({hasText:"Request approved."}).waitFor();
    await page.getByRole("button",{name:"Refresh requests",exact:true}).click();await own.getByText("Approved",{exact:true}).waitFor();
    check(await own.getByRole("button",{name:"Cancel request",exact:true}).count()===0,"Employee sees approval and cannot cancel its payroll effect directly");
    check((await staff.request.patch(`/api/leave/${item.id}`,{data:{action:"APPROVE",type:"PAID",reviewNotes:"Synthetic forbidden approval",confirmedPayrollImpact:true}})).status()===403,"Employee cannot approve through a forged API call");
    await fill("2028-06-12","Duplicate synthetic request");check((await submit()).status()===409,"Overlapping approved dates are rejected by the real form/API");
    await page.getByRole("alert").filter({hasText:/overlap/}).waitFor();
    check(await page.getByLabel("First day",{exact:true}).inputValue()==="2028-06-12"&&await page.getByLabel("Reason",{exact:true}).inputValue()==="Duplicate synthetic request","Rejected form preserves the employee's draft for correction");
    stage="cancellation and rejection";
    await reviewCard.getByRole("button",{name:"Cancel approval",exact:true}).click();await reviewer.getByLabel("Review note",{exact:true}).fill("Reviewed synthetic browser cancellation");await reviewer.getByRole("checkbox",{name:/I reviewed the dates/}).check();
    const cancellation=reviewer.waitForResponse((r:any)=>r.request().method()==="PATCH"&&new URL(r.url()).pathname===`/api/leave/${item.id}`);await reviewer.getByRole("button",{name:"Save review",exact:true}).click();check((await cancellation).status()===200,"Founder can explicitly review cancellation before payroll lock");
    const saved=await prisma.leaveRequest.findUniqueOrThrow({where:{id:item.id}});check(saved.status==="CANCELLED"&&saved.reviewNotes?.includes("Reviewed synthetic browser agreement")&&saved.reviewNotes.includes("Reviewed synthetic browser cancellation"),"Cancellation retains both private review decisions");
    await reviewCard.getByText(/Approval cancelled by/).waitFor();
    check((await reviewCard.textContent()).includes("IST")&&!(await reviewCard.textContent()).includes("CANCEL_APPROVAL"),"Review history uses readable action labels and India time");
    await fill("2028-06-14","Synthetic pending half day","HALF_DAY");const half=await submit();const halfData=(await half.json()).data;check(halfData.days===0.5,"Employee can submit an explicit single-date half day");
    const halfCard=page.getByRole("article").filter({hasText:"Synthetic pending half day"});await halfCard.getByRole("button",{name:"Cancel request",exact:true}).click();await halfCard.getByText("Cancelled",{exact:true}).waitFor();check(true,"Employee can cancel their pending request from mobile");
    const otherCard=reviewer.getByRole("article").filter({hasText:otherReason});await otherCard.getByRole("button",{name:"Review request",exact:true}).click();await reviewer.getByLabel("Decision",{exact:true}).selectOption("REJECT");await reviewer.getByLabel("Review note",{exact:true}).fill("Synthetic browser rejection reason");
    check(await reviewer.getByRole("checkbox",{name:/I reviewed the dates/}).count()===0,"Rejection requires a reason without an unnecessary payroll approval");
    const rejection=reviewer.waitForResponse((r:any)=>r.request().method()==="PATCH"&&new URL(r.url()).pathname.startsWith("/api/leave/"));await reviewer.getByRole("button",{name:"Save review",exact:true}).click();check((await rejection).status()===200,"Founder rejection is saved through the real API");
    const stale=await outsider.request.post("/api/leave",{data:{startDate:"2028-06-16",endDate:"2028-06-16",type:"UNPAID",reason:"Concurrent synthetic review"}});const staleId=(await stale.json()).data.id;
    await reviewer.getByRole("button",{name:"Refresh requests",exact:true}).click();const staleCard=reviewer.getByRole("article").filter({hasText:"Concurrent synthetic review"});await staleCard.getByRole("button",{name:"Review request",exact:true}).click();
    assert.equal((await admin.request.patch(`/api/leave/${staleId}`,{data:{action:"REJECT",reviewNotes:"Reviewed on another synthetic device"}})).status(),200);
    await reviewer.getByRole("button",{name:"Refresh requests",exact:true}).click();await staleCard.getByText("Rejected",{exact:true}).waitFor();
    await reviewer.getByRole("heading",{name:"Review leave request",exact:true}).waitFor({state:"detached"});
    check(await reviewer.getByRole("heading",{name:"Review leave request",exact:true}).count()===0,"Refreshing after a competing decision closes the stale review form");
    for(const width of [390,768,1440]){await reviewer.setViewportSize({width,height:1000});await reviewer.goto("/attendance/leave",{waitUntil:"load"});await reviewer.getByRole("article").filter({hasText:"Concurrent synthetic review"}).waitFor();check(!await reviewer.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),`Founder leave page fits ${width}px`);}
    await reviewer.setViewportSize({width:390,height:844});await reviewer.goto("/attendance/leave",{waitUntil:"load"});await reviewer.getByRole("article").filter({hasText:"Concurrent synthetic review"}).waitFor();
    await reviewer.screenshot({path:path.join(output,"leave-founder-reviewed-390.png"),fullPage:true});
    stage="cross-browser read acceptance";
    for(const engine of ["firefox","webkit"]){const alternate=await browsers[engine].launch({headless:false});try{const ctx=await alternate.newContext({baseURL,ignoreHTTPSErrors:local,viewport:{width:390,height:844}});assert.equal((await ctx.request.post("/api/auth/login",{data:{email:employee.email,password}})).status(),200);const tab=await ctx.newPage();tab.on("pageerror",(e:Error)=>errors.push(e.name));await tab.goto("/attendance/leave",{waitUntil:"load"});await tab.getByText(reason,{exact:true}).waitFor();check(!await tab.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),`${engine} renders scoped leave history at 390px without overflow`);}finally{await alternate.close();}}
    check(errors.length===0,"Leave request and review flows have no browser runtime exceptions");
  } catch(error) {
    const detail = error as { name?: string; code?: string; errorCode?: string; message?: string };
    const code = detail.errorCode || detail.code || "";
    const engineLoad = /unable to (require|load)|query engine.*not.*found|DLL/i.test(detail.message || "");
    errors.push(`${stage}: ${detail.name || "Error"} ${code}${engineLoad ? " engine-load" : ""}`);
  }
  finally {
    await browser?.close();
    await prisma.$transaction(async tx=>{await tx.leaveRequest.deleteMany({where:{userId:{in:ids}}});await tx.activityLog.deleteMany({where:{userId:{in:ids}}});await tx.user.deleteMany({where:{id:{in:ids},email:{startsWith:prefix}}});});await prisma.$disconnect();
    await writeFile(path.join(output,"leave-browser-results.json"),JSON.stringify({buildId:local?process.env.EVOLIX_TEST_BUILD_ID:undefined,target:verifiedTarget,normallyVerifiedHTTPS:!local,cases,errors,limits:"Synthetic isolated leave workflows only; no production changes, entitlement-policy certification or physical NFC acceptance."},null,2));
  }
  console.log(`Leave browser: ${cases.filter(c=>c.status==="PASS").length} passed; ${errors.length} errors.`);assert.equal(errors.length,0,"See sanitized leave-browser-results.json");
}
main().catch(()=>{console.error("Isolated leave browser verification failed; credentials omitted.");process.exitCode=1;});
