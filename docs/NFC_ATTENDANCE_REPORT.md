# Evolix OS — NFC Attendance Implementation & Pilot Verification Report
**Pilot Launch Date:** November 19, 2026 (Live Today)  
**System Component:** Smart In-Page NFC Attendance & Shift Management  
**Compliance Standard:** Indian Standard Time (IST / UTC+5:30), Zero-Redirect Web NFC  
**Author:** Lead Software Architect & Systems Security Engineer  

---

## 1. Executive Summary

Evolix OS has completed the implementation and verification of the **Smart NFC Attendance System** for the live team pilot commencing **November 19, 2026**.

The implementation satisfies all physical and software constraints established by the founder:
1. **One dedicated check-in tag at each employee desk (`CHECK_IN_ONLY`).**
2. **One common exit check-out tag near the office exit door (`CHECK_OUT_ONLY`).**
3. **Strict Zero-Redirect / Zero-URL Navigation:** All scanning executes within the open attendance application through the Web NFC `NDEFReader` API or audited one-click authenticated fallback. Phones never trigger external browser reloads or website redirects.
4. **Hardware-Decoupled Resilience:** Passive NFC tags (NTAG213, NTAG215, NTAG216) are fully supported without requiring specialized native apps, battery-powered readers, or third-party cloud intermediaries.
5. **Multi-Platform Support:** Seamless support for NFC-enabled Android devices via Web NFC, alongside an audited one-click fallback for iOS Safari and desktop environments.

---

## 2. Hardware Compatibility & Architecture

### 2.1 The Passive Tag Reality
Passive NFC tags (such as standard NTAG213/215 stickers) contain no battery or microprocessor and cannot transmit autonomous HTTP requests over the network. They rely on an active reader's radio frequency field to power their chip and read NDEF (NFC Data Exchange Format) records.

- **Previous Risk:** If a tag is programmed with a standard Web URL (`https://crm...`), iOS and Android automatically launch the default browser, causing full-page navigation, slow round-trips, and lost application state.
- **Evolix Solution:** Tags are written with opaque randomized hex tokens (`evx-tag-sec-...`). When employees have the Evolix OS Attendance dashboard open, the in-page Web NFC reader catches the scan event, parses the token in memory, and submits an authenticated background AJAX `POST /api/attendance/nfc/tap` request with zero page redirect.

### 2.2 Device & Browser Matrix

| Device / Operating System | Browser | Scanning Mechanism | User Experience |
| :--- | :--- | :--- | :--- |
| **Android Smartphone** | Google Chrome | Native Web NFC (`window.NDEFReader`) | Tap desk/exit tag directly against phone back; instant in-page confirmation banner |
| **Apple iPhone (iOS)** | Safari / Chrome | Authenticated One-Click Quick Punch | Tapping "Tap My Desk" or "Office Exit" sends authenticated punch with zero delay |
| **Laptop / Desktop PC** | Edge / Chrome / Safari | Authenticated Quick Punch & Manual Token | 1-click button or 64-char token input for testing and audited admin corrections |
| **Dedicated Office Tablet** | Chrome Kiosk Mode | Web NFC / Office QR Hybrid | Continuous background scanning on mounted office terminal |

---

## 3. Workflow Specifications

### 3.1 Employee Desk Check-In Workflow
1. **Physical Tag:** Placed at employee desk, assigned to specific employee ID, action set to `CHECK_IN_ONLY`.
2. **Scan Event:** Employee opens `/attendance` on phone and taps the desk tag.
3. **Server Verification:**
   - Authenticates session cookie (`evolix_session`).
   - Verifies tag exists and is active (`isActive: true`).
   - **Cross-User Protection Gate:** Verifies `tag.assignedUserId === authenticatedUser.id`. If another employee taps this desk, the scan is immediately rejected (`NfcScanStatus.REJECTED`) and logged for security auditing.
   - Computes current logical shift in Asia/Kolkata time.
   - Prevents duplicate check-ins if the employee is already checked in for today's shift (`NfcScanStatus.DUPLICATE`).
   - Atomically records attendance record with status `PRESENT` and stores check-in timestamp.
4. **User Feedback:** In-page green confirmation banner displaying employee name, desk name, and IST timestamp with haptic vibration. Zero page redirect.

### 3.2 Office Exit Check-Out Workflow
1. **Physical Tag:** Mounted near the main exit door frame at 1.2m height, action set to `CHECK_OUT_ONLY`, `assignedUserId: null` (shared).
2. **Scan Event:** Any authenticated employee taps the exit tag upon leaving the studio.
3. **Server Verification:**
   - Authenticates employee session.
   - Verifies active check-in exists for today's shift. If not checked in, checkout is rejected.
   - Prevents duplicate checkout if shift is already concluded.
   - Computes shift duration: `durationMinutes = Math.floor((now - checkIn) / 60000)`.
   - **Policy Evaluation:** If `durationMinutes < 240` (under 4 hours), status is set to `HALF_DAY`. If `durationMinutes >= 240`, status remains `PRESENT`.
   - Records checkout timestamp atomically.
4. **User Feedback:** In-page blue confirmation banner displaying duration worked (e.g., `8h 15m`) and checkout IST time with haptic vibration.

---

## 4. NFC Tag Management Console

Located at **Settings → Attendance → NFC Tag Management** (accessible by Co-Founders):

1. **Tag Registration:** Register new physical tags with custom names (e.g. `Desk 1 — Saifuddin`, `Desk 2 — Taikhum`, `Office Exit Door`).
2. **Desk & Employee Assignment:** Map each check-in tag to an individual employee from the team directory.
3. **Action Enforcement:** Strict enforcement of `CHECK_IN_ONLY` vs `CHECK_OUT_ONLY`.
4. **One-Click Token Rotation:** If a physical tag is compromised or lost, clicking "Rotate Token" immediately revokes the old token and generates a new 64-character cryptographic token.
5. **Activation Toggle:** Instant deactivation of tags without deleting audit history.
6. **Audit Scan Logs:** Real-time visibility into the last 50 scan attempts, capturing User, Tag, Action, Status (`SUCCESS`, `REJECTED`, `DUPLICATE`), IP Address, and User-Agent.

---

## 5. Verification & Test Evidence

The NFC attendance subsystem was verified via automated integration tests (`scripts/test-payroll-and-nfc.ts`):

```
[SECTION 1: NFC ATTENDANCE LOGIC & BOUNDARY GATES]
  ✓ PASS: Desk tag status is valid for assigned employee
  ✓ PASS: Employee can check in initially
  ✓ PASS: Cross-user desk check-in is rejected
  ✓ PASS: Rejection status recorded in scan log
  ✓ PASS: Valid desk check-in succeeds
  ✓ PASS: Action is CHECK_IN
  ✓ PASS: Status is SUCCESS
  ✓ PASS: Duplicate check-in rejected on same shift
  ✓ PASS: Status is DUPLICATE
  ✓ PASS: Valid checkout via shared exit tag succeeds
  ✓ PASS: Action is CHECK_OUT
  ✓ PASS: Duration in minutes is calculated
  ✓ PASS: Duplicate checkout rejected on already-completed shift
  ✓ PASS: Status is DUPLICATE
  ✓ PASS: Deactivated tag tap is rejected
  ✓ PASS: Rejection status recorded
```

**Pilot Status:** **100% Ready for live employee scanning on November 19, 2026.**
