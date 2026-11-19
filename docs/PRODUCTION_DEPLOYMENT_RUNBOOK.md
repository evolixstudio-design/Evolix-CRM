# Evolix OS — Production Deployment & Rollback Runbook
**Production Target:** `https://crm.evolix-studio.in`  
**Hosting Infrastructure:** Vercel Pro  
**Database Infrastructure:** Neon Serverless PostgreSQL (`production` branch)  
**Release Tag:** `v1.0.0-release.nov2026`  
**Author:** Lead DevOps Engineer & Security Architect  

---

## 1. Pre-Deployment Safety Checklist

Before executing any commands against production, verify the following gates:

- [x] All automated tests pass (`test-payroll-and-nfc.ts`: 32/32 PASS).
- [x] Responsive layout QA passes across all 7 viewports (56/56 PASS).
- [x] Production build passes with 0 compilation errors (`npm run build`).
- [x] TypeScript validation clean (`npx tsc --noEmit`).
- [x] ESLint validation clean (`npm run lint`).
- [x] Working branch is clean (`release/production-release-nov2026`).
- [x] Zero plain-text credentials or `.env` files in git tracking.
- [ ] **Founder Authorization Received** (Mandatory prerequisite).

---

## 2. Phase 1: Database Snapshot & Recovery Point

Never execute production migrations without a verifiable database recovery point.

### Step 1.1: Create Neon Production Branch Snapshot
Using the Neon CLI or web console:
```bash
# Create instant zero-copy recovery branch from production
neon branches create --name pre-release-backup-nov2026 --project-id <PROJECT_ID>
```

### Step 1.2: Take Logical pg_dump Backup (Secondary Safety Net)
```powershell
# Execute encrypted logical schema and data backup
pg_dump "postgres://<PROD_USER>:<PROD_PASS>@<PROD_HOST>/<PROD_DB>?sslmode=require" `
  --format=custom `
  --file="evolix_prod_backup_pre_nov2026.dump"
```
Verify the `.dump` file size is non-zero and stored securely in encrypted offline storage.

---

## 3. Phase 2: Production Database Migration

The release migration `20261118000000_add_payroll_and_leave_management` is strictly backward-compatible, utilizing idempotent `DO $$ BEGIN` blocks and `CREATE TABLE IF NOT EXISTS`.

### Step 2.1: Verify Target Connection
Verify that `DATABASE_URL` resolves to the production Neon database:
```powershell
# In PowerShell:
$env:DATABASE_URL = "postgres://<PROD_USER>:<PROD_PASS>@<PROD_HOST>/<PROD_DB>?sslmode=require"
```

### Step 2.2: Apply Pending Migrations
```bash
npx prisma migrate deploy
```
Expected output:
```
8 migrations found in prisma/migrations
Applying migration `20261118000000_add_payroll_and_leave_management`
The following migration have been successfully applied:
- 20261118000000_add_payroll_and_leave_management
All migrations have been successfully applied.
```

---

## 4. Phase 3: Vercel Production Deployment

### Step 3.1: Environment Variables Audit
In the Vercel Project Settings for **Production**, verify:
- `DATABASE_URL`: Production Neon PostgreSQL connection string.
- `NEXTAUTH_URL`: `https://crm.evolix-studio.in`
- `NEXTAUTH_SECRET`: Production high-entropy secret.
- `AI_WORKER_SECRET`: Production worker shared key.
- `JWT_SECRET`: Production token signing secret.
- `APP_ENV`: `production`

### Step 3.2: Merge to Main & Deploy
```bash
# Push release branch to origin
git push origin release/production-release-nov2026

# Create Pull Request to main on GitHub
# Once Founder approves PR on GitHub:
git checkout main
git merge release/production-release-nov2026
git push origin main
```
Vercel's automated Git integration will trigger the production build and deploy to `https://crm.evolix-studio.in`.

---

## 5. Phase 4: Post-Deployment Smoke Verification Protocol

Perform this live test sequence immediately upon deployment completion:

### Smoke Test 1: Production Domain & Healthcheck
```bash
curl -I https://crm.evolix-studio.in
# Expected: HTTP 200 OK (or HTTP 307 redirect to /login)
```

### Smoke Test 2: Founder Authentication
1. Navigate to `https://crm.evolix-studio.in/login`.
2. Sign in with Founder credentials.
3. Verify session cookie `evolix_session` is issued with `HttpOnly`, `Secure`, and `SameSite=Lax`.

### Smoke Test 3: NFC Tag Management & Desk Status
1. Navigate to `https://crm.evolix-studio.in/attendance`.
2. Verify `<NfcTapScanner />` renders with "Pilot Live Nov 19".
3. Open **NFC Tag Management** and verify desk and exit door tags are active.

### Smoke Test 4: December Payroll Module
1. Navigate to `https://crm.evolix-studio.in/payroll`.
2. Verify "December 1, 2026 Payroll Activation (Shadow / Draft Mode)" banner is visible.
3. Verify existing employee salary settings and reconciliation tables load properly.

---

## 6. Rollback & Emergency Incident Procedures

If an unexpected critical failure occurs during deployment:

### Emergency Procedure A: Instant Vercel Rollback (Downtime: < 30 seconds)
1. Go to **Vercel Dashboard → Evolix CRM → Deployments**.
2. Locate the previous stable production deployment.
3. Click the three dots `...` → **Instant Rollback**.
4. Confirm rollback. Traffic routes to the previous build instantly.

### Emergency Procedure B: Database State Recovery (If Migration Failure Occurs)
Because the new migration only adds new tables without mutating existing tables, rollback does NOT require restoring the entire database unless desired.

To drop only the new release tables cleanly:
```sql
DROP TABLE IF EXISTS "payslips" CASCADE;
DROP TABLE IF EXISTS "payroll_runs" CASCADE;
DROP TABLE IF EXISTS "salary_revision_history" CASCADE;
DROP TABLE IF EXISTS "employee_salary_settings" CASCADE;
DROP TABLE IF EXISTS "leave_requests" CASCADE;
DROP TYPE IF EXISTS "PayrollRunStatus";
DROP TYPE IF EXISTS "PayrollPaymentStatus";
DROP TYPE IF EXISTS "PayrollCalculationBasis";
DROP TYPE IF EXISTS "LeaveType";
DROP TYPE IF EXISTS "LeaveStatus";
```
To restore from the Neon snapshot:
```bash
neon branches restore --name pre-release-backup-nov2026 --target production
```
