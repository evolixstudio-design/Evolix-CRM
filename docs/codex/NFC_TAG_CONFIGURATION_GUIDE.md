# EVOLIX OS — PHYSICAL NFC HARDWARE CONFIGURATION GUIDE
## NDEF URL & Text Programming, 2-in-1 Cafeteria Setup & Strict Break Policies

This guide provides instructions for setting up and programming physical NFC stickers for Evolix OS.

---

## 1. Supported Physical Tag Formats

Evolix OS supports two complementary modes:

### Mode A: Touch-and-Open from Lock/Home Screen (NDEF URL — Recommended for General Use)
- Program the physical tag as an **NDEF URL**: `https://crm.evolix-studio.in/attendance/nfc/<token>`.
- Any employee can tap their phone against the physical sticker from the Android home screen or lock screen.
- Android OS opens Chrome to the lightweight SSR tap route. If authenticated, it records the punch in <80ms and auto-redirects to `/attendance`.
- For the combined Cafeteria tag, it presents the interactive **Break Selection Card** asking the user to choose Lunch or Short Break.

### Mode B: In-Page Touchless Web NFC (NDEF Text or URL)
- Employee opens `https://crm.evolix-studio.in/attendance` and clicks **"Start NFC scanner"**.
- Tapping any registered tag (NDEF URL or NDEF Text) records the punch touchlessly inside the dashboard without opening new browser tabs or reloading.

---

## 2. Tag Topology & Registry

| Tag Name | Action | Location | Recommended Format | NDEF Content |
| :--- | :--- | :--- | :--- | :--- |
| **Desk Tag — [Employee]** | `CHECK_IN_ONLY` | Personal Workstation | NDEF URL or Text | `https://crm.evolix-studio.in/attendance/nfc/<token>` |
| **Office Exit Door** | `CHECK_OUT_ONLY` | Main Office Exit Door | NDEF URL or Text | `https://crm.evolix-studio.in/attendance/nfc/<token>` |
| **Cafeteria (Lunch & Break 2-in-1)** | `BREAK_LUNCH_COMBINED` | Cafeteria / Break Room | NDEF URL or Text | `https://crm.evolix-studio.in/attendance/nfc/<token>` |

---

## 3. Strict Break & Lunch Policies

### A. 2-in-1 Combined Cafeteria Tag (`BREAK_LUNCH_COMBINED`):
- Both lunch (60m) and short break (30m) are allocated on **one single physical tag** in the cafeteria.
- **Starting a break:** When an employee scans this tag while working, the system displays a selection card:
  - **Lunch Break (60m):** Single session per day. Disabled if lunch was already used today.
  - **Short Break (30m):** Cumulative daily allowance. Shows remaining minutes.
- **Returning to work:** Scanning the tag again while on lunch or break automatically ends the session and resumes active work.
- **Mutual exclusion:** Employees cannot take both breaks at the same time.

### B. Strict Lunch Policy:
- Lunch break can be taken **only once per day**.
- **No remaining time carries over:** If an employee takes lunch and returns after 40 minutes, the remaining 20 minutes are forfeited for that day. They cannot start another lunch break.
- Attempting to take a second lunch on the same day is rejected with: *"Lunch break can only be used once per day. Your lunch for today is already completed."*

### C. Cumulative Short Break Policy:
- Daily allowance: 30 minutes.
- Can be split across multiple sessions throughout the day.
- Unused break minutes are preserved until the daily 30m allowance is exhausted.

---

## 4. How to Program Tags Using "NFC Tools" (Android / iOS)

**App:** Download **NFC Tools** by wakdev from Google Play Store or Apple App Store.

### Step-by-Step URL Programming (Touch-and-Open):
1. Open **NFC Tools**.
2. Tap **Write** tab -> Tap **Add a record**.
3. Select **URL / URI**.
4. In Evolix CRM, open **Attendance > NFC Desk Tags** and click **Copy NDEF URL** on the desired tag.
5. Paste the URL (`https://crm.evolix-studio.in/attendance/nfc/<token>`) into the URL field.
6. Tap **OK** -> Tap **Write / [x] Bytes**.
7. Hold the back of your phone against the physical NFC sticker until you hear the confirmation chime: *"Write complete!"*.

> ⚠️ **IMPORTANT: DO NOT LOCK TAGS DURING TESTING.**  
> Keep tags writable so tokens can be rotated or updated if needed. Only apply write-protection after full physical acceptance.

---

## 5. Live Attendance & Real-Time Sync

All verified scans appear in real-time on the Evolix OS Attendance dashboard (`/attendance`).
- The page auto-syncs every 4 seconds.
- Manual refresh button is available on the top header.
- Lunch and break allowance trackers display real-time consumed and remaining minutes.
