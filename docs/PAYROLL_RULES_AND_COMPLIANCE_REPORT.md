# Evolix OS — Payroll Rules & Statutory Compliance Report
**Jurisdiction:** Republic of India (Labour & Taxation Laws)  
**Effective Policy Date:** December 1, 2026  
**Audience:** Founders, HR Leadership, and Legal Compliance Reviewers  
**Author:** Lead Software Architect & Payroll Compliance Specialist  

---

## 1. Statutory Foundations & Principles

The Evolix OS payroll module is engineered to align with Indian labour codes, commercial establishment acts, and income tax regulations.

### Core Legal & Ethical Principles
1. **Zero Arbitrary Fines:** Missing an NFC punch or arriving late does **never** trigger automatic financial penalties. Indian Payment of Wages Act, 1936 prohibits unauthorized wage deductions.
2. **Audited Regularization:** Missing punches are flagged as *exceptions* in the reconciliation view for manager review and manual regularization.
3. **Pro-Rata Absence Deductions:** Deductions for unpaid leave are strictly proportional to the agreed scheduled working days.
4. **Decoupled Fund Execution:** The platform calculates and locks payroll; actual salary disbursement is recorded separately following approved banking transfers (IMPS/NEFT/UPI).

---

## 2. Calculation Bases & Formulas

### 2.1 The Standard 26-Day Working Schedule (`FIXED_26_DAYS`)
In Indian professional service and design agencies operating on a 6-day work week or 5-day week with paid Sundays, the standard statutory formula derives the daily wage rate using **26 days**:

$$\text{Daily Wage Rate} = \frac{\text{Monthly Gross Compensation}}{26}$$

$$\text{Unpaid Absence Deduction} = \frac{\text{Monthly Gross Compensation} \times \text{Unpaid Absence Days}}{26}$$

#### Illustrative Calculation:
- **Monthly Gross:** ₹15,000.00
- **Scheduled Basis:** 26 Days
- **Unpaid Absences:** 2 Days
- **Deduction:** $\frac{₹15,000 \times 2}{26} = ₹1,153.846... \rightarrow ₹1,153.85$
- **Gross Payable:** $₹15,000.00 - ₹1,153.85 = ₹13,846.15$

### 2.2 The Calendar Days Basis (`CALENDAR_DAYS`)
For organizations calculating daily rates on actual calendar days (e.g. 30 days in April/June/Sept/Nov, 31 days in Jan/Mar/May/July/Aug/Oct/Dec):

$$\text{Daily Wage Rate} = \frac{\text{Monthly Gross Compensation}}{\text{Total Days in Month}}$$

Both options are configurable per employee in `EmployeeSalarySetting`.

---

## 3. Shift Duration & Attendance Classification Rules

Attendance events recorded via desk NFC check-in and exit check-out evaluate shift duration:

| Work Duration | Status | Payable Day Value | Notes |
| :--- | :---: | :---: | :--- |
| **$\ge$ 4 Hours (240 mins)** | `PRESENT` | **1.0** | Full working day counted towards payable days |
| **< 4 Hours (< 240 mins)** | `HALF_DAY` | **0.5** | Half-day compensation credit |
| **Approved Leave (Casual/Sick)** | `LEAVE` | **1.0** | Paid leave deducted from monthly entitlement (1.5 days/mo) |
| **Unapproved Absence** | `ABSENT` | **0.0** | Subject to pro-rata unpaid absence deduction |
| **Missing Exit Punch** | `HALF_DAY` (Default) | **0.5** | Flagged as exception until regularized by founder |

---

## 4. Indian Statutory Deductions Framework

The engine provides dedicated toggles and decimal calculations for mandatory Indian deductions:

### 4.1 Employees' Provident Fund (EPF)
- **Governing Law:** Employees' Provident Funds and Miscellaneous Provisions Act, 1952.
- **Threshold:** Mandatory for establishments with $\ge 20$ employees (or voluntary opt-in for startups/studios).
- **Formula:** 12% of Basic Wages + Dearness Allowance (DA).
- **Engine Implementation:** When `pfDeduction: true`, computes $\text{baseSalary} \times 0.12$ using decimal precision.

### 4.2 Professional Tax (PT)
- **Governing Law:** State-specific Acts (e.g., Maharashtra State Tax on Professions Act, 1975).
- **Standard Rates:** 
  - Standard monthly deduction: ₹200.00.
  - Maharashtra February adjustment: ₹300.00.
- **Engine Implementation:** Configurable monthly amount (default ₹200.00).

### 4.3 Tax Deducted at Source (TDS)
- **Governing Law:** Section 192, Income Tax Act, 1961.
- **Regimes:** Evaluated against New Tax Regime (Section 115BAC) default thresholds.
- **Engine Implementation:** Stored as `tdsMonthlyAmount` based on employee declaration.

---

## 5. Privacy & Role-Based Access Control (RBAC)

1. **Founders (`CO_FOUNDER`):**
   - Full access to salary configuration, revision history, attendance reconciliation, draft runs, approval, locking, and payment recording.
2. **Employees / Interns (`EMPLOYEE`, `INTERN`):**
   - Strictly restricted to viewing and printing **their own personal payslips** (`/api/payroll/my-payslips` and `/api/payroll/payslips/[id]`).
   - Server-side guard throws HTTP 403 Forbidden if a non-founder attempts to view another team member's payslip.
3. **Audit Trail Protection:**
   - Raw salary amounts and banking details are never published to shared activity logs or public endpoints.
