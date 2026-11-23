# EVOLIX OS — PHYSICAL NFC HARDWARE CONFIGURATION GUIDE
## NDEF Text Programming, Pilot Desk Setup & Zero-Redirect Scanning

This guide provides instructions for setting up and programming physical NFC stickers for Evolix OS.

---

## 1. Why NDEF Text (NOT URL/URI)?

### The Problem with URL/URI Tags:
When an NFC sticker contains an NDEF URI (`https://...`):
- Android OS detects the link and immediately opens Google Chrome.
- It triggers a full browser reload, navigation prompts, and can get stuck if the mobile browser is unauthenticated or has cookie restrictions.

### The Solution: Opaque NDEF Text:
- When an NFC sticker contains an **NDEF Text** record, Android OS does **not** launch Chrome.
- The Evolix OS Web NFC scanner inside the app reads the tag token directly via Chrome DevTools / Web NFC API.
- Check-in, Lunch, Break, and Check-out happen instantaneously on the page with real-time UI updates and zero redirects.

---

## 2. Tag Registry & Token Mapping

Use the table below or open **Attendance > Manage NFC Tags** in the CRM dashboard to retrieve tokens.

| Tag Name | Action | Recommended Location | Target NDEF Content |
| :--- | :--- | :--- | :--- |
| **Desk Tag — [Employee Name]** | `CHECK_IN_ONLY` | Employee Workstation | Opaque UUID token from Tag Registry |
| **Office Exit Door** | `CHECK_OUT_ONLY` | Main Office Exit Door | `c0a80101-0000-0000-0000-000000000002` |
| **Office Lunch Tag** | `LUNCH_TOGGLE` | Cafeteria / Lunch Table | `c0a80101-0000-0000-0000-000000000003` |
| **Office Break Tag** | `BREAK_TOGGLE` | Pantry / Break Room | `c0a80101-0000-0000-0000-000000000004` |

---

## 3. How to Program Tags Using "NFC Tools" (Android / iOS)

**App:** Download **NFC Tools** by wakdev from Google Play Store or Apple App Store.

### Step-by-Step Programming:
1. Open **NFC Tools**.
2. Tap **Write** tab.
3. Tap **Add a record**.
4. Select **Text** (⚠️ **DO NOT select URL/URI**).
5. Paste the exact **Tag Token** (UUID) from the Evolix CRM Tag Management dialog into the text field.
6. Tap **OK**.
7. Tap **Write / [x] Bytes**.
8. Hold the back of your phone against the physical NFC sticker until you hear the confirmation sound and see the green checkmark: *"Write complete!"*.

> ⚠️ **IMPORTANT: DO NOT LOCK TAGS DURING TESTING.**  
> Keep tags writable so tokens can be rotated or updated if needed. Only apply write-protection after full physical acceptance.

---

## 4. How Employees Use the Tags

1. Open `https://crm.evolix-studio.in/attendance` on mobile or laptop.
2. Tap **Start NFC Scan** (if using Web NFC on Android Chrome) or tap the physical tag directly.
3. **Desk Tag:**
   - Tap before 10:00 PM IST: Checks in for the day and starts regular work.
   - Tap after 10:00 PM IST: Starts verified overtime session (Ledger B).
4. **Lunch Tag (Cafeteria):**
   - Tap to leave for lunch (starts 60-minute paid allowance).
   - Tap upon return to resume working state.
5. **Break Tag (Break Room):**
   - Tap to start short break.
   - Tap upon return to end break. Daily 30-minute allowance is cumulative.
6. **Exit Door Tag:**
   - Tap when leaving the office for the day. Calculates total shift duration and checks out.

---

## 5. Viewing Live Attendance

All verified scans appear in real-time on the Evolix OS Attendance dashboard (`/attendance`).
- The page auto-syncs every 4 seconds.
- Manual refresh button is also available on the top-right of the attendance table.
- Lunch and break allowance progress bars display real-time consumed and remaining minutes.
