# Evolix OS — Physical NFC Tag Configuration Guide
**Target Hardware:** NTAG213 / NTAG215 / NTAG216 (13.56 MHz, ISO 14443A)  
**Pilot Effective Date:** November 19, 2026  
**Intended Audience:** Evolix Studio Founders & Office IT Administrators  

---

## 1. Overview & Hardware Specifications

The founder has acquired physical passive NFC stickers for office attendance. This guide provides exact instructions for encoding, labeling, mounting, and testing each tag.

### 1.1 Supported Chip Types
- **NTAG213:** 144 bytes user memory (More than enough for a 64-character token).
- **NTAG215:** 504 bytes user memory.
- **NTAG216:** 888 bytes user memory.
- **Form Factor:** Adhesive round paper/PET sticker (25mm–30mm diameter).
- **Substrate Notice:** If adhering tags directly to **metal desk legs or metallic door frames**, ensure you use **anti-metal (ferrite shielded)** NFC stickers, as raw metal absorbs RF fields and prevents reading. Standard stickers work perfectly on wood, laminate, plastic, and glass.

---

## 2. Recommended Programming Tools

Use the free, open-source mobile utility **"NFC Tools"** by *wakdev*:
- **Android:** [Google Play Store — NFC Tools](https://play.google.com/store/apps/details?id=com.wakdev.wdnfc)
- **iOS:** [Apple App Store — NFC Tools](https://apps.apple.com/app/nfc-tools/id1252962749)

---

## 3. Step-by-Step Programming Instructions

### Step 1: Obtain the Tag Token from Evolix OS
1. Log in to Evolix OS as a **Co-Founder** at `https://crm.evolix-studio.in` (or local dev environment).
2. Navigate to **Attendance** from the sidebar.
3. Click the **"NFC Tag Management"** button (top right).
4. If setting up for the first time, click **"Initialize Default Founder & Exit Tags"**. This creates:
   - `Desk 1 — Saifuddin` (CHECK_IN_ONLY)
   - `Desk 2 — Taikhum` (CHECK_IN_ONLY)
   - `Desk 3 — Qusai` (CHECK_IN_ONLY)
   - `Office Exit Door` (CHECK_OUT_ONLY)
5. To register an intern or new employee desk tag, switch to the **"Register New Tag"** tab:
   - Tag Name: `Desk 4 — [Employee Name]`
   - Action: `CHECK_IN_ONLY`
   - Assigned User: Select employee from dropdown
   - Description: Desk location notes
   - Click **"Register NFC Tag"**.
6. On the **Registered Tags** list, locate the tag and click **"Copy URL"** or inspect the token (e.g., `4a7b9c...`).

### Step 2: Encode the Tag via NFC Tools Mobile App
1. Open **NFC Tools** on your smartphone.
2. Select **Write** → **Add a record**.
3. **Recommended Method (Zero-Redirect In-Page Scanning):**
   - Select **Text Record**.
   - Paste the opaque token string into the text field (e.g. `evx-tag-sec-a8f4c2e109...`).
   - Tap **OK**.
4. **Alternative Universal Method (Supports both Direct Tap & In-Page):**
   - Select **URL / URI Record**.
   - Paste the full URL: `https://crm.evolix-studio.in/attendance/nfc/[token]`.
   - Tap **OK**.
   *(Note: The Evolix in-page scanner automatically parses the token out of either text or URL records in memory with zero browser redirect).*
5. Tap **Write / [X] Bytes**.
6. Hold the back of your smartphone against the physical NFC sticker until the app displays **"Write Complete!"**.
7. *(Optional but recommended)*: In NFC Tools, select **Other** → **Lock Tag (Read-Only)** to prevent unauthorized rewriting. **Warning:** Once locked, tags cannot be rewritten.

---

## 4. Physical Placement & Labeling Guidelines

```
┌────────────────────────────────────────────────────────┐
│                    EMPLOYEE DESK                       │
│                                                        │
│  [Monitor]                                             │
│                                                        │
│                 [Keyboard & Mouse]                     │
│                                                        │
│  [STICKER HERE] ──► Front-Right Corner                 │
│  (Desk Tag: CHECK_IN_ONLY)                             │
└────────────────────────────────────────────────────────┘
```

1. **Desk Check-In Tags:**
   - Position on the top-right corner of the employee's desk surface.
   - Clean the desk laminate with an alcohol wipe before adhering.
   - Attach a small visible label with the employee's name and desk number.

2. **Common Office Exit Tag:**
   - Mount on the interior wall beside the main office exit door.
   - Recommended height: 1.2 meters (4 feet) from floor level for natural phone reach.
   - Clearly label: **"Evolix Studio — Tap Phone to Check Out"**.

---

## 5. Token Revocation & Replacement Procedure

If an employee loses a tag or an unauthorized party clones a sticker:
1. Navigate to **Settings → Attendance → NFC Tag Management**.
2. Locate the compromised tag in the list.
3. Click the **"Rotate Token"** button (refresh icon).
4. **Immediate Effect:** The previous token is revoked immediately. Any scan with the old physical sticker will be rejected with `NfcScanStatus.REJECTED`.
5. Encode a fresh physical tag with the new token using Step 2 above.
