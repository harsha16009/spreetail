# DECISIONS.md — Decision Log & Technical Rationale

This document logs the core product and engineering decisions made during the development of the SplitEase application.

---

## 1. Two-Phase CSV Import Flow
* **Context**: Meera wanted duplicate cleanup but requested: *"I want to approve anything the app deletes or changes."*
* **Options Considered**:
  1. **Option A (One-Shot Direct Save)**: Import the CSV and silently skip duplicates, convert USD, and skip errors.
  2. **Option B (Two-Phase Interactive Review)**: Parse the CSV on upload, run a dry-run anomaly detector, return the findings to a Review Dialog in the UI, and let the user override the resolution policies before committing.
* **Decision**: We chose **Option B**.
* **Rationale**: Option A violates Meera's request and makes debugging silent errors impossible. Option B gives full visibility. It lists all 12 anomalies explicitly, marks their severities, and enables room-by-row toggle approvals (like changing USD rates, adjusting split exclusions, and mapping unknown users).

---

## 2. Handling Negative Amounts (Refunds)
* **Context**: The CSV contains a negative Dinner expense (`-1000 INR` paid by Priya).
* **Options Considered**:
  1. **Option A (Throw Error)**: Reject negative amounts as invalid data.
  2. **Option B (Invert Payer/Payee)**: Automatically rewrite the expense so that Priya receives ₹1000 split among others.
  3. **Option C (Refund Class)**: Allow negative numbers in splits, treating it as a refund that reduces the net balance of the payer and splits a credit among the participants.
* **Decision**: We chose **Option C**.
* **Rationale**: Storing negative values in SQLite matches standard financial bookkeeping. A negative expense reduces Priya's net balance (acting as a refund she distributed) and reduces the owed amounts of the participants. This mathematically settles correctly without requiring complex schema overrides.

---

## 3. Separation of Settlements (Payments) and Expenses
* **Context**: Row 18 contains a transaction `"Aisha paid Rohan, Aisha, 1000, INR, SETTLEMENT, Rohan:1000"`.
* **Options Considered**:
  1. **Option A (Store as Expense)**: Create an `Expense` record where Aisha is the payer and Rohan is the sole debtor.
  2. **Option B (Separate Payment Table)**: Map it to a `Payment` entity distinct from `Expense` in the database.
* **Decision**: We chose **Option B**.
* **Rationale**: Storing settlements as expenses artificially inflates the group's "Total Spending" metric (making it look like they spent ₹1000 more than they did). Separating them into a `Payment` table keeps spending analytics clean and isolates peer-to-peer balance repayments.

---

## 4. Time-Based Group Membership for Splits
* **Context**: Sam moved in mid-April and did not want to owe for March electricity. Meera left at the end of March and should not owe for April groceries.
* **Options Considered**:
  1. **Option A (Static Group Membership)**: All expenses are split equally among all members currently registered in the group.
  2. **Option B (Time-Based Membership Validation)**: Match the expense date against each member's `joinedAt` and `leftAt` dates in the database. Exclude inactive members automatically.
* **Decision**: We chose **Option B**.
* **Rationale**: This is a critical requirement. Sam joined `2024-04-15` and Meera left `2024-03-31`. By querying their active dates from the `GroupMember` table, the importer automatically detects out-of-bounds dates and excludes them from splits. This satisfies both Sam's and Meera's request.

---

## 5. Debt Simplification (Aisha's Request)
* **Context**: Aisha requested: *"I just want one number per person. Who pays whom, how much, done."*
* **Options Considered**:
  1. **Option A (Direct Settlements)**: Every roommate pays back every other roommate for their individual splits (results in up to $N(N-1)/2$ transactions).
  2. **Option B (Greedy Debt Simplification)**: Settle the net balances collectively. Settle the largest debtor against the largest creditor recursively.
* **Decision**: We chose **Option B**.
* **Rationale**: This reduces the number of transactions to at most $N-1$. Roommates don't need to make dozens of tiny transfers; they make a single direct payment. It answers Aisha's request perfectly.

---

## 6. Itemized Ledgers (Rohan's Request)
* **Context**: Rohan requested: *"No magic numbers. If the app says I owe 2,300, I want to see exactly which expenses make that up."*
* **Options Considered**:
  1. **Option A (Only Show Net Balances)**: Just show a single green/red number.
  2. **Option B (Itemized Transaction Sidebar)**: Clicking any user opens a detailed drawer. The drawer aggregates every paid expense (positive contribution), split share owed (negative contribution), settlement sent (positive), and settlement received (negative), showing description, date, and share amounts.
* **Decision**: We chose **Option B**.
* **Rationale**: Itemizing all transactions guarantees full auditability. By summing up the precise list of ledger items, Rohan can see exactly how his net balance is calculated, matching his requirement.
