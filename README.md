# SplitEase — Shared Expenses App

SplitEase is a relational, full-stack shared expenses web application built using **Next.js 16**, **React 19**, **Tailwind CSS v4**, and **Prisma ORM** with **SQLite**. 

This application was developed as part of the Spreetail shared expenses assignment. It supports time-based roommate memberships, peer-to-peer expense splits, automated debt minimization, and a premium interactive CSV importer to audit and resolve 12 deliberate data anomalies in spreadsheet exports.

---

## 🛠️ Tech Stack & Architecture

- **Framework**: Next.js 16 (App Router)
- **Frontend**: React 19 (Client Components, Context API)
- **Styling**: Tailwind CSS v4 (Harmonious custom UI with CSS variables)
- **Database**: SQLite (Relational database managed via Prisma Client)
- **CSV Parser**: PapaParse
- **Development Tools**: TypeScript, tsx

---

## 🚀 Setup & Execution Instructions

### Prerequisites
- **Node.js** (v18 or higher recommended)
- **npm** or **npx**

### Step 1: Install Dependencies
Navigate to the `expenses-app` directory and install the required packages:
```bash
cd expenses-app
npm install
```

### Step 2: Push Database Schema
Ensure the local SQLite database matches the Prisma relational schema:
```bash
npx prisma db push
```

### Step 3: Seed initial data
Run the seeding script to populate the group, initial roommates, and their active membership periods (e.g., Meera's exit date, Sam's entry date):
```bash
npx tsx prisma/seed.ts
```

### Step 4: Run the Development Server
Launch the Next.js development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser to view the application.

---

## 💎 Features & Roommate Request Alignments

This application resolves each flatmate's request as outlined in the assignment brief:

1. **Aisha ("Who pays whom, how much, done.")**
   - Implements a greedy **debt-simplification algorithm** on the `/api/balances` route. It collapses complex split debt loops into a minimum set of direct, peer-to-peer bank transfers.

2. **Rohan ("No magic numbers... show exactly which expenses make that up.")**
   - Roommate summary cards display net balances. Clicking on any roommate's card opens a detailed sliding **Ledger Drawer** showing the exact ledger items (paid expenses, split shares, sent and received settlements) with clear date stamps, descriptions, and values.

3. **Priya ("Half the trip was in dollars. The sheet pretends a dollar is a rupee.")**
   - The CSV importer automatically detects USD rows, flags them as warnings, and applies a default conversion rate of **83.00** (fully editable by the user during the review stage).

4. **Sam ("I moved in mid-April. Why would March electricity affect my balance?")**
   - The app implements **Time-Based Membership validation**. Sam joined on `2024-04-15` and Meera left on `2024-03-31`. The importer automatically excludes members from splits if the expense date lies outside their active period.

5. **Meera ("Clean up the duplicates — but I want to approve anything the app deletes or changes.")**
   - We built a premium **Two-Phase CSV Importer**:
     - **Phase 1 (Preview)**: Uploading `expenses_export.csv` performs a dry-run parse, highlights all 12 anomalies in a detailed table (warnings, errors, structural rows), and suggests default actions.
     - **Phase 2 (Confirm)**: Meera can toggle actions (Expense, Payment, or Skip), map unknown payers, modify USD rates, and manually adjust splits. Clicking "Confirm" saves the final approved dataset.

---

## 📁 Project Structure

- `SCOPE.md` — Database ER diagram and detail log of the 12 deliberate data anomalies.
- `DECISIONS.md` — Log of architectural decisions, considered options, and rationales.
- `AI_USAGE.md` — Log of AI-copilot tool usage, prompts, and code correction details.
- `expenses-app/prisma/schema.prisma` — Prisma DB schemas (relational SQLite).
- `expenses-app/src/app/api/import/route.ts` — Importer API route (preview/confirm actions).
- `expenses-app/src/app/api/balances/route.ts` — Debt simplification and itemized ledger calculator.
- `expenses-app/src/app/page.tsx` — Main dashboard.
- `expenses-app/src/app/report/page.tsx` — CSV Import history and anomaly report page.
