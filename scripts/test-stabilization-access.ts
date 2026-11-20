import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AuthUser } from "../types";

async function main() {
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  assert(expectedHost?.startsWith("ep-") && databaseUrl, "Explicit isolated Neon test host and DATABASE_URL are required.");
  assert.equal(new URL(databaseUrl).hostname, expectedHost, "Refusing a database outside the explicitly selected test host.");

  // Import database consumers only after the explicit isolation gate passes.
  const { prisma } = await import("../lib/db/prisma");
  const clients = await import("../lib/services/client.service");
  const projects = await import("../lib/services/project.service");
  const tasks = await import("../lib/services/task.service");
  const attendance = await import("../lib/services/attendance.service");
  const nfc = await import("../lib/services/nfc-attendance.service");
  const { AppError } = await import("../lib/errors");

  const run = `stabilization-${randomUUID()}`;
  const users: AuthUser[] = ["CO_FOUNDER", "EMPLOYEE", "INTERN", "EMPLOYEE"].map((role, index) => ({
    id: randomUUID(), name: `${run}-user-${index}`, email: `${run}-${index}@example.invalid`,
    role: role as AuthUser["role"], isActive: true,
  }));
  const [founder, employee, intern, other] = users;
  const clientIds = [randomUUID(), randomUUID()];
  const projectIds = [randomUUID(), randomUUID()];
  const phaseIds = [randomUUID(), randomUUID()];
  const taskIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const tagIds = [randomUUID(), randomUUID()];
  const previousAuthSecret = process.env.AUTH_SECRET;
  let passed = 0;
  function check(condition: unknown, label: string) {
    assert(condition, label);
    passed++;
    console.log(`PASS ${label}`);
  }
  async function rejects(action: () => Promise<unknown>, status: number, label: string) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.statusCode === status, label);
    passed++;
    console.log(`PASS ${label}`);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.createMany({ data: users });
      await tx.client.createMany({ data: [
        { id: clientIds[0], name: `${run}-own`, assignedToId: employee.id, assignedInternId: intern.id },
        { id: clientIds[1], name: `${run}-private`, assignedToId: other.id },
      ] });
      await tx.project.createMany({ data: projectIds.map((id, index) => ({
        id, clientId: clientIds[index], name: `${run}-${index ? "private" : "own"}`,
        serviceType: "WEBSITE" as const, ownerId: index ? other.id : employee.id,
      })) });
      await tx.projectMember.create({ data: { projectId: projectIds[0], userId: intern.id } });
      await tx.projectPhase.createMany({ data: phaseIds.map((id, index) => ({ id, projectId: projectIds[index], name: `${run}-phase-${index}` })) });
      await tx.task.createMany({ data: [
        { id: taskIds[0], projectId: projectIds[0], clientId: clientIds[0], title: `${run}-own`, createdById: founder.id, assignedToId: employee.id, assignedInternId: intern.id },
        { id: taskIds[1], projectId: projectIds[1], clientId: clientIds[1], title: `${run}-private`, createdById: founder.id, assignedToId: other.id },
        { id: taskIds[2], projectId: projectIds[0], clientId: clientIds[0], title: `${run}-colleague`, createdById: founder.id, assignedToId: other.id },
      ] });
      await tx.attendance.createMany({ data: [employee, intern, other].map((user) => ({ userId: user.id, date: attendance.getCurrentShiftDate(), status: "PRESENT" as const })) });
    });

    for (const user of [employee, intern]) {
      const role = user.role;
      const clientList = await clients.getClients(user, { search: run });
      check(clientList.clients.length === 1 && clientList.clients[0].id === clientIds[0], `${role} client search retains access scope`);
      const projectList = await projects.getProjects(user, { search: run });
      check(projectList.projects.length === 1 && projectList.projects[0].id === projectIds[0], `${role} project search retains membership scope`);
      const taskList = await tasks.getTasks(user, { search: run });
      check(taskList.tasks.length === 1 && taskList.tasks[0].id === taskIds[0], `${role} task search retains assignment scope`);
      check((await tasks.getTasks(user, { search: run, assignedToId: other.id })).total === 0, `${role} assignee filter cannot widen scope`);
      check((await tasks.getTasks(user, { search: run, assignedToId: employee.id, assignedInternId: intern.id })).total === 1, `${role} explicit assignee filters remain effective`);
      check((await clients.getClients(user, {})).clients.every((client) => client.id !== clientIds[1]), `${role} client list excludes unrelated client`);
      check((await projects.getProjects(user, {})).projects.every((project) => project.id !== projectIds[1]), `${role} project list excludes unrelated project`);
      check((await tasks.getTasks(user, {})).tasks.every((task) => task.id !== taskIds[1] && task.id !== taskIds[2]), `${role} task list excludes unrelated tasks`);
      const clientDetail = await clients.getClientById(user, clientIds[0]);
      check(clientDetail.tasks?.length === 1 && clientDetail.tasks[0].id === taskIds[0], `${role} client detail hides colleague tasks`);
      const projectDetail = await projects.getProjectById(user, projectIds[0]);
      check(projectDetail.tasks?.length === 1 && projectDetail.tasks[0].id === taskIds[0], `${role} project detail hides colleague tasks`);
      check((await tasks.getTaskById(user, taskIds[0])).id === taskIds[0], `${role} assigned task detail is accessible`);
      await rejects(() => clients.getClientById(user, clientIds[1]), 403, `${role} unrelated client detail denied`);
      await rejects(() => projects.getProjectById(user, projectIds[1]), 403, `${role} unrelated project detail denied`);
      await rejects(() => tasks.getTaskById(user, taskIds[1]), 403, `${role} unrelated task detail denied`);
      const ownAttendance = await attendance.getAttendanceList(user, {});
      check(ownAttendance.records.length === 1 && ownAttendance.records[0].userId === user.id, `${role} attendance is self-scoped`);
      check(ownAttendance.summary.totalActiveTeam === 1 && ownAttendance.summary.presentToday === 1, `${role} attendance totals are self-scoped`);
      await rejects(() => attendance.getAttendanceList(user, { userId: other.id }), 403, `${role} cross-user attendance filter denied`);
    }

    check((await clients.getClients(founder, { search: run })).total === 2, "Founder can list both synthetic clients");
    check((await projects.getProjects(founder, { search: run })).total === 2, "Founder can list both synthetic projects");
    check((await tasks.getTasks(founder, { search: run })).total === 3, "Founder can list all synthetic tasks");
    check((await tasks.getTasks(founder, { search: run, myTasksOnly: true })).total === 0, "Founder my-tasks filter requires assignment rather than creation");
    check((await attendance.getAttendanceList(founder, { userId: other.id })).records[0]?.userId === other.id, "Founder can filter another employee's attendance");
    await rejects(() => tasks.createTask(founder, { title: run, projectId: projectIds[0], clientId: clientIds[1] }), 422, "Task creation rejects another client's project");
    await rejects(() => tasks.createTask(founder, { title: run, projectId: projectIds[0], clientId: clientIds[0], phaseId: phaseIds[1] }), 422, "Task creation rejects another project's phase");
    await rejects(() => tasks.updateTask(founder, taskIds[0], { phaseId: phaseIds[1] }), 422, "Task update rejects another project's phase");
    await rejects(() => tasks.updateTask(founder, taskIds[0], { clientId: clientIds[1] }), 422, "Task update rejects silent client reassignment");
    check((await tasks.updateTask(founder, taskIds[0], { phaseId: phaseIds[0] })).phaseId === phaseIds[0], "Task accepts its own project's phase");

    for (const payload of [
      { status: "COMPLETED" }, { assignedToId: other.id }, { assignedInternId: other.id },
      { phaseId: phaseIds[0] }, { clientId: clientIds[1] }, { projectId: projectIds[1] },
      { title: "Unauthorized rewrite" }, { priority: "URGENT" }, { dueDate: new Date().toISOString() },
    ]) {
      await rejects(() => tasks.updateTask(intern, taskIds[0], payload), 403, `Assigned intern cannot change administrative field ${Object.keys(payload)[0]}`);
    }
    await rejects(() => tasks.updateTask(intern, taskIds[1], { assignedInternId: intern.id }), 403, "Intern cannot self-assign an unrelated task to gain client access");
    await rejects(() => clients.getClientById(intern, clientIds[1]), 403, "Denied task reassignment leaves unrelated client access blocked");
    const unchangedAssignment = await prisma.task.findUniqueOrThrow({ where: { id: taskIds[0] } });
    check(unchangedAssignment.assignedToId === employee.id && unchangedAssignment.assignedInternId === intern.id && unchangedAssignment.clientId === clientIds[0], "Denied administrative writes preserve all assignments and client links");

    // Invoke the real API handler with an actual signed synthetic session; no server or network mocks.
    process.env.AUTH_SECRET = randomUUID() + randomUUID();
    const { signSessionToken } = await import("../lib/auth/jwt");
    const { PATCH: patchTask } = await import("../app/api/tasks/[id]/route");
    const internSession = await signSessionToken({ userId: intern.id, email: intern.email, role: intern.role, name: intern.name });
    for (const payload of [{ status: "COMPLETED" }, { assignedToId: other.id }, { assignedInternId: other.id }]) {
      const response = await patchTask(new Request(`http://stabilization.local/api/tasks/${taskIds[0]}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", cookie: `evolix_session=${internSession}` }, body: JSON.stringify(payload),
      }), { params: Promise.resolve({ id: taskIds[0] }) });
      check(response.status === 403, `Signed intern API request rejects administrative field ${Object.keys(payload)[0]}`);
    }
    check((await tasks.acceptTask(employee, taskIds[0])).status === "ACCEPTED", "Assigned employee can accept a new task");
    for (const status of ["IN_PROGRESS", "BLOCKED", "WAITING_CLIENT", "IN_PROGRESS", "SUBMITTED"]) {
      check((await tasks.updateTask(employee, taskIds[0], { status })).status === status, `Employee work transition ${status} remains operational`);
    }
    await rejects(() => tasks.updateTask(intern, taskIds[0], { status: "IN_PROGRESS" }), 403, "Submitted work waits for founder review");
    const approvedTask = await tasks.updateTask(founder, taskIds[0], { status: "COMPLETED" });
    check(approvedTask.status === "COMPLETED" && !!approvedTask.completedAt, "Founder approves submitted work and records completion time");
    await rejects(() => tasks.updateTask(intern, taskIds[0], { status: "IN_PROGRESS" }), 403, "Assigned intern cannot reopen founder-completed work");
    await rejects(() => tasks.acceptTask(intern, taskIds[0]), 403, "Accept action cannot bypass founder completion");
    await rejects(() => tasks.declineTask(intern, taskIds[0], "Synthetic late decline"), 403, "Decline action cannot bypass founder completion");

    const afterCutoff = new Date("2026-12-01T21:30:00+05:30");
    check(attendance.getISTDateString(attendance.getCurrentShiftDate(new Date("2026-12-01T20:59:00+05:30"))) === "2026-12-01", "Before-cutoff check-in retains the current IST date");
    check(attendance.getISTDateString(attendance.getCurrentShiftDate(new Date("2026-12-01T21:00:00+05:30"))) === "2026-12-02", "Exactly 21:00 starts the next logical check-in date");
    check(attendance.getISTDateString(attendance.getCurrentShiftDate(afterCutoff)) === "2026-12-02", "21:00 check-in cutoff is explicitly evaluated in IST");
    const priorDate = new Date(attendance.getCurrentShiftDate().getTime() - 86400000);
    const now = new Date();
    const twoHoursAgo = new Date(now.getTime() - 120 * 60000);
    const otherRecord = await prisma.attendance.findFirstOrThrow({ where: { userId: other.id } });
    await prisma.attendance.update({ where: { id: otherRecord.id }, data: { notes: "NFC Tap: a note is not proof of scanning" } });
    check((await attendance.getAttendanceList(other, {})).records[0].isNfcVerified === false, "Notes alone cannot claim verified NFC attendance");
    const deskToken = nfc.generateNfcTagToken();
    const exitToken = nfc.generateNfcTagToken();
    await prisma.nfcTag.createMany({ data: [
      { id: tagIds[0], name: `${run}-desk`, token: deskToken, action: "CHECK_IN_ONLY", assignedUserId: other.id },
      { id: tagIds[1], name: `${run}-exit`, token: exitToken, action: "CHECK_OUT_ONLY" },
    ] });
    const deskResults = await Promise.all([1, 2].map(() => nfc.processNfcTap({ user: other, token: deskToken })));
    check(deskResults.filter((result) => result.success).length === 1 && deskResults.filter((result) => result.status === "DUPLICATE").length === 1, "Concurrent desk scans produce one check-in and one duplicate");
    check(deskResults.some((result) => result.record?.isNfcVerified === true), "NFC check-in response uses persisted successful scan evidence");
    check((await attendance.getTodayStatus(other)).record?.isNfcVerified === true, "Today's attendance includes real NFC scan evidence");
    check((await attendance.getAttendanceList(other, {})).records[0].isNfcVerified === true, "Attendance history includes real NFC scan evidence");
    await prisma.attendance.update({ where: { id: otherRecord.id }, data: { date: priorDate, checkIn: twoHoursAgo } });
    check((await attendance.getTodayStatus(other)).record?.id === otherRecord.id, "Today status retains an open prior-date shift");
    check((await nfc.getNfcTagStatus(other, exitToken)).userAttendanceState?.canCheckOut === true, "Exit scan status finds an open prior-date shift");
    const exitResults = await Promise.all([1, 2].map(() => nfc.processNfcTap({ user: other, token: exitToken })));
    check(exitResults.filter((result) => result.success).length === 1 && exitResults.filter((result) => result.status === "DUPLICATE").length === 1, "Concurrent exit scans close the prior-date shift exactly once");
    const closedShift = await prisma.attendance.findUniqueOrThrow({ where: { id: otherRecord.id } });
    check(!!closedShift.checkOut && closedShift.durationMinutes === 120 && closedShift.status === "PRESENT", "Short shift retains present status and exact duration pending review");
    check(closedShift.notes?.includes("Pending Founder Review"), "Sub-threshold shift is marked for review without salary docking");
    check(await prisma.nfcScanLog.count({ where: { attendanceId: otherRecord.id, status: "SUCCESS" } }) === 2, "Only one successful check-in and checkout log are persisted");

    const employeeRecord = await prisma.attendance.findFirstOrThrow({ where: { userId: employee.id } });
    await prisma.attendance.update({ where: { id: employeeRecord.id }, data: { date: priorDate, checkIn: twoHoursAgo } });
    const manualCheckout = await attendance.checkOutUser(employee);
    check(manualCheckout.id === employeeRecord.id && manualCheckout.durationMinutes === 120 && manualCheckout.isNfcVerified === false, "Manual checkout pairs a prior-date shift without claiming NFC verification");
    await prisma.attendance.update({ where: { id: employeeRecord.id }, data: { checkIn: new Date(now.getTime() - 25 * 3600000), checkOut: null } });
    check(await attendance.findOpenAttendance(employee.id) === null, "Open punches older than one daily cycle require correction");
    await rejects(() => attendance.checkOutUser(employee), 400, "Manual checkout does not pair stale missing punches");

    const overnightRecord = await prisma.attendance.create({ data: { userId: founder.id, date: attendance.getISTStartOfDay("2026-12-01"), checkIn: new Date("2026-12-01T10:00:00+05:30") } });
    check((await attendance.findOpenAttendance(founder.id, afterCutoff))?.id === overnightRecord.id, "Open shift remains resolvable after the 21:00 cutoff");
    check((await attendance.findOpenAttendance(founder.id, new Date("2026-12-02T02:00:00+05:30")))?.id === overnightRecord.id, "Open shift remains resolvable after midnight");
    check(await attendance.findOpenAttendance(founder.id, new Date("2026-12-02T11:00:00+05:30")) === null, "Open shift pairing stops at the explicit 24-hour limit");
    await prisma.attendance.delete({ where: { id: overnightRecord.id } });

    const correctionRecord = await prisma.attendance.findFirstOrThrow({ where: { userId: intern.id } });
    const correctionIn = new Date(Date.now() - 3 * 3600000).toISOString();
    const correctionOut = new Date(Date.now() - 3600000).toISOString();
    const firstCorrection = await attendance.updateAttendanceRecord(founder, correctionRecord.id, {
      checkIn: correctionIn, checkOut: correctionOut, notes: "First correction note", reason: "Synthetic first correction evidence",
    });
    const secondCorrection = await attendance.updateAttendanceRecord(founder, correctionRecord.id, { notes: "", reason: "Synthetic second correction evidence" });
    check(secondCorrection.notes?.includes("First correction note") && secondCorrection.notes.includes("Synthetic first correction evidence") && secondCorrection.notes.includes("Synthetic second correction evidence"), "Successive corrections retain prior notes and both actor/reason stamps");
    check(firstCorrection.durationMinutes === 120 && secondCorrection.durationMinutes === 120, "Audited corrections preserve exact duration without automatic deductions");
    const correctionAudit = await prisma.activityLog.findMany({ where: { entityType: "ATTENDANCE", entityId: correctionRecord.id, userId: founder.id } });
    check(correctionAudit.length === 2 && correctionAudit.every((entry) => (entry.metadata as { operation?: string })?.operation === "ATTENDANCE_CORRECTION"), "Each correction commits a separate actor-linked audit record");
    await rejects(() => attendance.updateAttendanceRecord(founder, correctionRecord.id, { checkOut: new Date(Date.now() - 4 * 3600000).toISOString(), reason: "Synthetic invalid chronology" }), 400, "Correction rejects checkout earlier than check-in");
    await rejects(() => attendance.updateAttendanceRecord(founder, correctionRecord.id, { checkIn: "not-a-date", reason: "Synthetic invalid timestamp" }), 400, "Correction rejects invalid datetime input");
    await rejects(() => attendance.updateAttendanceRecord(founder, correctionRecord.id, { checkIn: "2026-11-20T10:00:00", reason: "Synthetic ambiguous timezone" }), 400, "Correction requires an explicit timezone");
    await rejects(() => attendance.updateAttendanceRecord(founder, correctionRecord.id, { checkOut: new Date(Date.now() + 3600000).toISOString(), reason: "Synthetic future punch rejection" }), 400, "Correction cannot fabricate future attendance");
    check(await prisma.activityLog.count({ where: { entityType: "ATTENDANCE", entityId: correctionRecord.id, userId: founder.id } }) === 2, "Rejected corrections leave no additional audit records or partial writes");

    await prisma.task.create({ data: { id: taskIds[3], projectId: projectIds[1], clientId: clientIds[1], createdById: intern.id, assignedToId: other.id, title: `${run}-legacy-creator` } });
    check((await tasks.getTaskById(intern, taskIds[3])).id === taskIds[3], "Legacy task creator retains existing read access");
    await rejects(() => tasks.updateTask(intern, taskIds[3], { status: "IN_PROGRESS" }), 403, "Creator read access does not grant unassigned workflow writes");
    await rejects(() => tasks.updateTask(intern, taskIds[3], { assignedToId: intern.id }), 403, "Creator read access does not grant reassignment authority");
    console.log(`Access regression: ${passed} assertions passed.`);
  } finally {
    if (previousAuthSecret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = previousAuthSecret;
    // Every cleanup predicate uses IDs allocated by this run, including partial setup failures.
    try {
      await prisma.$transaction(async (tx) => {
        await tx.nfcScanLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.nfcTag.deleteMany({ where: { id: { in: tagIds } } });
        await tx.task.deleteMany({ where: { id: { in: taskIds } } });
        await tx.projectPhase.deleteMany({ where: { id: { in: phaseIds } } });
        await tx.projectMember.deleteMany({ where: { projectId: { in: projectIds } } });
        await tx.project.deleteMany({ where: { id: { in: projectIds } } });
        await tx.client.deleteMany({ where: { id: { in: clientIds } } });
        await tx.attendance.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.activityLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
        await tx.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
      });
    } finally {
      await prisma.$disconnect();
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof assert.AssertionError ? error.message : "Access regression failed; inspect the isolated test environment.");
  process.exitCode = 1;
});
