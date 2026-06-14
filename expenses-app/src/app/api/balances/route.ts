import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

export async function GET() {
  try {
    const users = await prisma.user.findMany({
      orderBy: { name: "asc" }
    });

    const expenses = await prisma.expense.findMany({
      include: {
        paidBy: { select: { id: true, name: true } },
        splits: {
          include: {
            user: { select: { id: true, name: true } }
          }
        }
      }
    });

    const payments = await prisma.payment.findMany({
      include: {
        payer: { select: { id: true, name: true } },
        payee: { select: { id: true, name: true } }
      }
    });

    // Initialize balance maps
    const balances: Record<string, {
      userId: string;
      userName: string;
      totalPaid: number;
      totalOwed: number;
      netBalance: number;
    }> = {};

    const ledgers: Record<string, Array<{
      id: string;
      date: string;
      description: string;
      type: "PAID_EXPENSE" | "OWED_SPLIT" | "PAYMENT_SENT" | "PAYMENT_RECV";
      amount: number;
      totalAmount?: number;
      payerName: string;
      payeeName?: string;
    }>> = {};

    for (const u of users) {
      balances[u.id] = {
        userId: u.id,
        userName: u.name,
        totalPaid: 0,
        totalOwed: 0,
        netBalance: 0
      };
      ledgers[u.id] = [];
    }

    // Process expenses
    for (const exp of expenses) {
      const payerId = exp.paidById;
      const amount = exp.amount;

      // Payer gets credit for paying
      if (balances[payerId]) {
        balances[payerId].totalPaid += amount;
        balances[payerId].netBalance += amount;

        ledgers[payerId].push({
          id: `${exp.id}-paid`,
          date: exp.date.toISOString().split("T")[0],
          description: exp.description,
          type: "PAID_EXPENSE",
          amount: amount,
          payerName: exp.paidBy.name
        });
      }

      // Process splits (what each user owes)
      for (const split of exp.splits) {
        const debtorId = split.userId;
        const owed = split.amountOwed;

        if (balances[debtorId]) {
          balances[debtorId].totalOwed += owed;
          balances[debtorId].netBalance -= owed;

          ledgers[debtorId].push({
            id: `${exp.id}-split-${split.id}`,
            date: exp.date.toISOString().split("T")[0],
            description: `${exp.description} (Split)`,
            type: "OWED_SPLIT",
            amount: -owed,
            totalAmount: amount,
            payerName: exp.paidBy.name
          });
        }
      }
    }

    // Process payments (settlements)
    for (const pay of payments) {
      const payerId = pay.payerId;
      const payeeId = pay.payeeId;
      const amount = pay.amount;

      // Payer sent payment (makes their net balance more positive, reducing debt)
      if (balances[payerId]) {
        balances[payerId].netBalance += amount;
        ledgers[payerId].push({
          id: `${pay.id}-sent`,
          date: pay.date.toISOString().split("T")[0],
          description: `Settlement: Paid to ${pay.payee.name}`,
          type: "PAYMENT_SENT",
          amount: amount,
          payerName: pay.payer.name,
          payeeName: pay.payee.name
        });
      }

      // Payee received payment (makes their net balance more negative, reducing credit)
      if (balances[payeeId]) {
        balances[payeeId].netBalance -= amount;
        ledgers[payeeId].push({
          id: `${pay.id}-recv`,
          date: pay.date.toISOString().split("T")[0],
          description: `Settlement: Received from ${pay.payer.name}`,
          type: "PAYMENT_RECV",
          amount: -amount,
          payerName: pay.payer.name,
          payeeName: pay.payee.name
        });
      }
    }

    // Sort ledgers by date (descending) for display
    for (const userId of Object.keys(ledgers)) {
      ledgers[userId].sort((a, b) => b.date.localeCompare(a.date));
    }

    // AISHA'S DEBT SIMPLIFICATION ALGORITHM
    // We create a copy of net balances to run the greedy settlement algorithm
    const settlementBalances = Object.values(balances).map(b => ({
      userId: b.userId,
      userName: b.userName,
      netBalance: Number(b.netBalance.toFixed(2)) // avoid floating point issues
    }));

    const transfers: Array<{
      fromId: string;
      fromName: string;
      toId: string;
      toName: string;
      amount: number;
    }> = [];

    // Separate debtors and creditors
    while (true) {
      // Find debtor with largest debt (most negative net balance)
      let debtorIdx = -1;
      let minBal = -0.01; // tolerance
      
      // Find creditor with largest credit (most positive net balance)
      let creditorIdx = -1;
      let maxBal = 0.01; // tolerance

      for (let i = 0; i < settlementBalances.length; i++) {
        const bal = settlementBalances[i].netBalance;
        if (bal < minBal) {
          minBal = bal;
          debtorIdx = i;
        }
        if (bal > maxBal) {
          maxBal = bal;
          creditorIdx = i;
        }
      }

      // If no major debtors/creditors left, we are done
      if (debtorIdx === -1 || creditorIdx === -1) {
        break;
      }

      const debtor = settlementBalances[debtorIdx];
      const creditor = settlementBalances[creditorIdx];

      // Calculate transfer amount
      const transferAmount = Math.min(-debtor.netBalance, creditor.netBalance);
      
      transfers.push({
        fromId: debtor.userId,
        fromName: debtor.userName,
        toId: creditor.userId,
        toName: creditor.userName,
        amount: Number(transferAmount.toFixed(2))
      });

      // Update balances
      debtor.netBalance += transferAmount;
      creditor.netBalance -= transferAmount;
    }

    return NextResponse.json({
      balances: Object.values(balances),
      transfers,
      ledgers
    });

  } catch (error: any) {
    console.error("Failed to calculate balances:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
