# AI_USAGE.md — AI Co-Pilot Collaboration Log

This document outlines the usage of AI tools, key prompts, and the process of debugging/verifying the code.

---

## 1. AI Tools Used

* **AI Agent**: Antigravity (powered by Gemini)
* **IDE Collaboration**: Pair programming via file edits, codebase context retrieval, and command executions.

---

## 2. Key Prompts

1. **Initial Assessment**: *"based on images complete the project"* (Providing screenshots of requirements).
2. **Phase 1 Implementation**: Proposing the design for the two-phase import flow (Preview + Review Wizard + Transactional Confirm).
3. **TypeScript Validation**: Running automated checks using `npx tsc --noEmit` and debugging the type errors.

---

## 3. Concrete Cases of Code Corrections

During development, three code anomalies or type mismatches were caught and corrected to ensure type safety and correctness:

### Case 1: Prisma Configuration Type Mismatch
* **What the AI initially did**: In `prisma.config.ts`, the database URL was assigned directly from `process.env["DATABASE_URL"]`.
* **How it was caught**: The TypeScript compiler failed:
  ```bash
  prisma.config.ts(12,5): error TS2322: Type 'string | undefined' is not assignable to type 'string'.
  ```
* **How we changed it**: We added a fallback string operator (`?? "file:./dev.db"`) to guarantee a non-undefined string, satisfying the compiler and ensuring a local fallback for developers.

### Case 2: Implicit Any Parameter Type Warnings
* **What the AI initially did**: In `src/app/api/import/route.ts`, the array mapping operations used standard ES6 syntax:
  ```typescript
  splitMembers = membersStr.split(",").map(m => m.trim());
  ```
* **How it was caught**: Under strict compiler settings, the TypeScript compiler threw an implicit any error:
  ```bash
  src/app/api/import/route.ts(226,54): error TS7006: Parameter 'm' implicitly has an 'any' type.
  ```
* **How we changed it**: We added explicit type annotations `(m: string) => ...` in both mapping blocks to enforce type safety.

### Case 3: Symmetric Settlement Ledger Signs
* **What the AI initially did**: In the first ledger draft, payments were calculated using absolute values, which did not distinguish between a roommate sending a repayment vs receiving a repayment in their itemized timeline.
* **How it was caught**: Tracing Rohan's balance by hand, we realized that if Rohan received money (cash in hand), his ledger credit should go *down* (represented as a negative adjustment in the ledger) to offset the expense credits, but the absolute value made both transactions look identical.
* **How we changed it**: We defined symmetric positive and negative signs for payments:
  * `PAYMENT_SENT`: `+amount` (increases net balance).
  * `PAYMENT_RECV`: `-amount` (decreases net balance).
  This made the ledger items mathematically sum up to the exact final balance, satisfying Rohan's "no magic numbers" policy.
