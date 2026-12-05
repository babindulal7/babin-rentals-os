# Babin Rentals OS — Staff Training Modules & Bilingual Quick Sheets (T9-07)

**Audience:** Floor (Warehouse & Technician), Desk (Rental Coordinator & Manager), Accounts (Accountant & Admin)  
**Languages:** English & Nepali (नेपाली)  
**Status:** Facilitator instructions and blank practice record

---

## Before the session

Prepare a synthetic booking, client, equipment and evidence files in the approved staging workspace after issue #496 clears the staging preflight. Use separate named test-role sessions. Share only the booking reference and steps with participants. Store evidence in the approved restricted location and record participant codes and links here. Use the desktop and manual-entry path for Phase 1. Schedule physical iPad, scanner and printer assessment separately in Phase 2.

Observe each assigned task without prompting beyond the instructions. Mark Pass when the expected state is visible after reload and any related role denial holds. Mark Blocked if a prerequisite is missing or a task cannot finish. Capture the task ID, what the participant expected, what happened and the evidence link.

## Session 1: Floor Operations (Packing, Handover, Return, Inspection, Reset)
**भूमिका (Roles):** Warehouse, Technician  
**Core Principles:** 
- Find equipment and enter its code manually.
- Use marked synthetic files for required collateral or damage evidence.
- Technician/Warehouse are strictly money-blind (no prices or payment amounts visible).

### Practice Tasks (Floor)
1. **Task F1 (Pack):** Open the assigned synthetic booking and manually check its serialised equipment. Reload and confirm the checked items remain recorded.
2. **Task F2 (Missing item):** Mark 1 consumable item as unavailable/pending, observe red gate blocking Handover.
3. **Task F3 (Handover & Collateral):** Capture a test signature on the desktop and attach a synthetic collateral file if the fixture requires it. Finish Handover and verify the booking is On Rent after reload.
4. **Task F4 (Return & Damage Flag):** Receive the fixture equipment, record the simulated damage and attach the marked synthetic evidence. Verify the damage finding after reload.
5. **Task F5 (Reset & QC):** Perform cleaning and reset QC checklist on returned unit, return status to Available.

---

### Quick Sheet: Floor Operations (English)
| Step | Action | Desktop method | Success check |
|---|---|---|---|
| **1. Pack** | Verify assigned gear | Type the serial number | Checkmark turns green; no missing gear |
| **2. Handover** | Client release | Record test signature and required synthetic evidence | Stage transitions to `On Rent` |
| **3. Return** | Inward check | Inspect serials & physical condition | Flag damage immediately if scratched/broken |
| **4. Damage** | Evidence capture | Take minimum 1 clear photo + notes | Case logged; unit moves to Inspection |
| **5. Reset** | QC & restock | Complete checklist; restock shelf | Status returns to `Available` |

### Quick Sheet: फ्लोर अपरेसन (नेपाली)
| चरण | कार्य | डेस्कटपमा गर्ने तरिका | सफलता जाँच |
|---|---|---|---|
| **१. प्याकिङ** | सामान रुजु गर्ने | सिरियल नम्बर खोज्ने | हरियो चिन्ह आउँछ; कुनै सामान छुट्दैन |
| **२. ह्यान्डओभर** | ग्राहकलाई हस्तान्तरण | परीक्षण हस्ताक्षर र आवश्यक नमुना प्रमाण राख्ने | स्थिति `On Rent` हुन्छ |
| **३. फिर्ता** | फिर्ता सामान जाँच | सिरियल नम्बर र सामानको अवस्था जाँच | सामान बिग्रिएको भए तत्काल जानकारी दर्ता |
| **४. क्षति प्रमाण** | फोटो प्रमाण | कम्तीमा १ स्पष्ट फोटो + विवरण | केस दर्ता हुन्छ; सामान निरीक्षणमा जान्छ |
| **५. रिसेट/QC** | सफाइ र स्टोर फिर्ता | चेकलिस्ट पूरा गर्ने; र्‍याकमा राख्ने | सामान पुन: `उपलब्ध` स्थितिमा आउँछ |

---

## Session 2: Desk Operations (New Rental, Availability, Booking Confirmation)
**भूमिका (Roles):** Rental Coordinator, Manager  
**Core Principles:**
- Availability check is fail-closed across Kathmandu 06:00 to 06:00 operational days.
- Overlapping bookings or Booqable external holds block confirmation.
- Online guest requests must be reviewed and accepted/declined explicitly.

### Practice Tasks (Desk)
1. **Task D1 (New Rental):** Create a quote for the assigned synthetic client and add the designated kit for the fixture dates.
2. **Task D2 (Conflict Check):** Attempt to reserve the same unit for an overlapping period. Verify the refusal and reload the original booking to confirm its reservation remains intact.
3. **Task D3 (Online Request Review):** Open online booking queue, inspect guest inquiry, confirm valid client identity.
4. **Task D4 (Deposit Verification):** Record security deposit as liability (verifying it does not reduce Outstanding).
5. **Task D5 (Handoff to Floor):** Confirm the booking. Verify the `Booked` stage and its Packing entry after reload.

---

### Quick Sheet: Desk Operations (English)
- **Check Availability:** Run query before promising gear to client.
- **Deposit != Rental Total:** Deposit is held as security; never deduct from invoice total.
- **Client Identity:** Verify verified phone number and VAT/PAN if corporate.

### Quick Sheet: डेस्क अपरेसन (नेपाली)
- **उपलब्धता जाँच:** ग्राहकलाई सामान पक्का गर्नुअघि प्रणालीमा मिति अनुसार मौज्दात हेर्ने।
- **धरौटी (Deposit) भाडा होइन:** धरौटी सुरक्षाको लागि मात्र हो; यसलाई कुल भाडा रकमबाट घटाउन पाइँदैन।
- **ग्राहक विवरण:** ग्राहकको फोन नम्बर, ठेगाना र कम्पनी भए पान/भ्याट प्रमाणित गर्ने।

---

## Session 3: Accounts Operations (Invoicing, Payments, VAT, TDS, Daily Closing)
**भूमिका (Roles):** Accounts, Admin, Owner
**Core Principles:**
- Store money in integer paisa and use the ruled whole-rupee display.
- Payments are append-only; corrections require reversal entries (never edit or delete).
- Use the approved synthetic VAT and TDS fixtures. Record the official pre-printed paper VAT invoice reference and review the supporting OS document.

### Practice Tasks (Accounts)
1. **Task A1 (Paper VAT reference):** Record the sample paper VAT invoice number on the synthetic booking. Verify a duplicate is refused and the OS uses its supporting-document label.
2. **Task A2 (Record Payment):** Record the facilitator’s synthetic bank transfer reference. Verify the posted payment after reload.
3. **Task A3 (Payment Correction):** Issue reversal entry for wrong amount and re-enter correct receipt.
4. **Task A4 (Daily Closing):** Reconcile the fixture’s cash, bank receipts and separate deposit ledger for the same Nepal-time reporting window.
5. **Task A5 (TDS Register):** Export monthly TDS deductions report for corporate client settlements.

---

### Quick Sheet: Accounts Operations (English)
- **Invoices:** Use the official paper VAT reference. Preserve the record and check duplicates.
- **Receipts:** Reversals only for corrections; no row editing.
- **Daily Closing:** Must balance cash drawer + digital payments before day ends.

### Quick Sheet: लेखा/एकाउन्ट्स अपरेसन (नेपाली)
- **बिलिङ (Invoicing):** आधिकारिक कागजी VAT बिल नम्बर राख्ने। दोहोरिएको नम्बर जाँच्ने र मूल अभिलेख सुरक्षित राख्ने।
- **भुक्तानी रसिद:** गल्ती भएमा संशोधन (Reversal) प्रविष्टि गर्ने; पुरानो मेटाउन पाइँदैन।
- **दैनिक क्लोजिङ:** दिनको अन्त्यमा नगद र डिजिटल भुक्तानीको हिसाब मिलान अनिवार्य गर्ने।

---

## Phase 1 practice record

Record observed results only. Keep real credentials, client records and payment details in their approved restricted systems.

| Participant code | Assigned role | Session | Tasks and outcomes | Date (NPT) | Evidence or blocker |
|---|---|---|---|---|---|
| — | Warehouse | Floor (F1–F5) | Pending | — | — |
| — | Technician | Floor (F1–F5) | Pending | — | — |
| — | Coordinator | Desk (D1–D5) | Pending | — | — |
| — | Accounts | Accounts (A1–A5) | Pending | — | — |

Use the [U1–U12 usability protocol](../../verification/T9-09_USABILITY_TEST_ROUNDS_PROTOCOL_2026-11-23.md) for desktop observation and defect ranking. Record hardware results in the Phase 2 session.
