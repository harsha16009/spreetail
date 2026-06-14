# SCOPE.md — Database Schema & Anomaly Log

## 1. Database Schema

We use **Prisma ORM** with **SQLite** (a relational database) to store all roommate groups, users, memberships, expenses, split splits, payments (settlements), and import audits.

### Database Tables (Relational Schema)

```mermaid
erDiagram
    User ||--o{ GroupMember : joins
    User ||--o{ Expense : pays
    User ||--o{ ExpenseSplit : owes
    User ||--o{ Payment : payer
    User ||--o{ Payment : payee
    
    Group ||--o{ GroupMember : contains
    Group ||--o{ Expense : has
    Group ||--o{ Payment : has
    
    Expense ||--o{ ExpenseSplit : contains
    ImportLog ||--o{ Anomaly : logs

    User {
        String id PK
        String name
        String email
        DateTime createdAt
        DateTime updatedAt
    }

    Group {
        String id PK
        String name
        DateTime createdAt
        DateTime updatedAt
    }

    GroupMember {
        String id PK
        String groupId FK
        String userId FK
        DateTime joinedAt
        DateTime leftAt
    }

    Expense {
        String id PK
        String groupId FK
        String paidById FK
        String description
        Float amount
        String currency
        DateTime date
        String type
        DateTime createdAt
        DateTime updatedAt
    }

    ExpenseSplit {
        String id PK
        String expenseId FK
        String userId FK
        Float amountOwed
        Float exactAmount
        Float percentage
        String splitType
        DateTime createdAt
    }

    Payment {
        String id PK
        String groupId FK
        String payerId FK
        String payeeId FK
        Float amount
        String currency
        DateTime date
        DateTime createdAt
    }

    ImportLog {
        String id PK
        String filename
        DateTime date
        String status
    }

    Anomaly {
        String id PK
        String importLogId FK
        String rowData
        String issueDetected
        String resolutionAction
        Boolean userApproved
        DateTime createdAt
    }
```

---

## 2. Anomaly Resolution Log

Our application successfully detects and surfaces all **12 deliberate data anomalies** in `expenses_export.csv`. Rather than ignoring them or crashing, we run a **dry-run preview** and allow the user (specifically Meera) to review and override resolutions in the UI before writing to the database.

Here is the log of the 12 problems and our resolution policies:

| Row in CSV | Date | Description | Issue Detected | Anomaly Code | Resolution Policy & Action Taken |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Row 5** | 2024-03-05 | Electricity | Sam included before joining. | `SAM_BEFORE_JOIN` | Sam joined the group on April 15, 2024. The app automatically excludes him from splits before this date. The cost (₹3000) is split equally among the remaining 4 active members (Aisha, Rohan, Priya, Meera) at ₹750 each. |
| **Row 7** | 2024-03-15 | Dinner | Negative amount (`-1000`). | `NEGATIVE_AMOUNT` | Treated as a **Refund**. The split is imported with a negative amount (reducing what members owe the payer, Priya) and recorded correctly as a negative expense split. |
| **Row 9** | 2024-03-20 | Movie | Exact duplicate of Row 8. | `DUPLICATE_EXACT` | The app flags it as a duplicate (same date, description, payer, amount, splits). The default action is set to **SKIP** the row. The user can toggle this. |
| **Row 10** | 2024-03-25 | Trip Flight | USD Currency (`500 USD`). | `USD_CURRENCY` | Priya requested proper dollar conversion. The app flags the USD amount and converts it to INR using a user-adjustable rate (default **83.00**), yielding ₹41,500. |
| **Row 11** | 2024-03-28 | Trip Hotel | USD Currency (`150 USD`). | `USD_CURRENCY` | Flags USD amount and converts it to INR at the configured rate (default **83.00**), yielding ₹12,450. |
| **Row 12** | 2024-03-30 | Meera left | Structural membership row. | `STRUCTURAL_MEERA` | Not a financial transaction (missing payer, amount, splits). The app detects this as a membership event and **SKIPS** expense generation. |
| **Row 13** | 2024-04-05 | Groceries | Meera included after leaving. | `MEERA_AFTER_LEAVE` | Meera left the group on March 31, 2024. The app detects that the expense date (April 5) is after her exit. It excludes Meera from the split, dividing the ₹3500 cost among the 3 active members (Aisha, Rohan, Priya) at ₹1166.67 each. |
| **Row 14** | 2024-04-10 | Dinner | Conflicting duplicate (payer: Aisha, amount: 2500). | `DUPLICATE_CONFLICT` | Aisha and Rohan both logged a dinner on the same date with different amounts. The app flags it as a conflict, allowing the user to select which one wins or import both. |
| **Row 15** | 2024-04-10 | Dinner | Conflicting duplicate (payer: Rohan, amount: 3000). | `DUPLICATE_CONFLICT` | Flags conflict against Aisha's dinner. The user is presented with both to decide. |
| **Row 16** | 2024-04-15 | Sam moved in | Structural membership row. | `STRUCTURAL_SAM` | Not a financial transaction. The app identifies this as a join event and **SKIPS** expense generation. |
| **Row 18** | 2024-04-25 | Aisha paid Rohan | Settlement logged as expense. | `SETTLEMENT_AS_EXPENSE` | Aisha paid Rohan ₹1000 to settle debt. The app flags the `SETTLEMENT` split type and imports it as a **Payment** record rather than an Expense. This correctly reduces Aisha's debt to Rohan without inflating group spending stats. |
| **Row 20** | 2024-05-10 | Unknown Expense | Unknown Payer ("Unknown"). | `UNKNOWN_PAYER` | The payer "Unknown" is not in the system. The app blocks import and sets the action to **SKIP** unless the user manually maps "Unknown" to a valid roommate using the dropdown. |
| **Row 21** | 2024-05-15 | Dinner | Invalid amount ("invalid"). | `INVALID_AMOUNT` | The amount is a non-numeric string. The app flags this as an error and sets the default action to **SKIP** unless corrected. |
