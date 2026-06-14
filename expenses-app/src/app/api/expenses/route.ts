import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

export async function GET() {
  try {
    const expenses = await prisma.expense.findMany({
      include: {
        paidBy: { select: { id: true, name: true } },
        splits: {
          include: {
            user: { select: { id: true, name: true } }
          }
        }
      },
      orderBy: { date: "desc" }
    });

    const payments = await prisma.payment.findMany({
      include: {
        payer: { select: { id: true, name: true } },
        payee: { select: { id: true, name: true } }
      },
      orderBy: { date: "desc" }
    });

    return NextResponse.json({ expenses, payments });
  } catch (error: any) {
    console.error("Failed to fetch expenses/payments:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { type, groupId, paidById, payerId, payeeId, description, amount, currency, date, splitType, splits } = body;

    const group = await prisma.group.findFirst();
    if (!group) {
      return NextResponse.json({ error: "No group found" }, { status: 400 });
    }

    const targetGroupId = groupId || group.id;
    const dateObj = new Date(date || new Date());

    if (type === "PAYMENT") {
      if (!payerId || !payeeId || !amount) {
        return NextResponse.json({ error: "Payer, Payee, and Amount are required for payments" }, { status: 400 });
      }

      const payment = await prisma.payment.create({
        data: {
          groupId: targetGroupId,
          payerId,
          payeeId,
          amount: parseFloat(amount),
          currency: currency || "INR",
          date: dateObj
        },
        include: {
          payer: { select: { id: true, name: true } },
          payee: { select: { id: true, name: true } }
        }
      });

      return NextResponse.json({ success: true, type: "PAYMENT", record: payment });
    } else {
      // EXPENSE creation
      if (!paidById || !amount || !description || !splits || !Array.isArray(splits)) {
        return NextResponse.json({ error: "Payer, Amount, Description, and Splits are required for expenses" }, { status: 400 });
      }

      const parsedAmount = parseFloat(amount);

      const dbSplits = splits.map((s: any) => ({
        userId: s.userId,
        amountOwed: parseFloat(s.amountOwed),
        exactAmount: s.exactAmount ? parseFloat(s.exactAmount) : null,
        percentage: s.percentage ? parseFloat(s.percentage) : null,
        splitType: splitType || "EQUAL"
      }));

      const expense = await prisma.expense.create({
        data: {
          groupId: targetGroupId,
          paidById,
          description,
          amount: parsedAmount,
          currency: currency || "INR",
          date: dateObj,
          type: "EXPENSE",
          splits: {
            create: dbSplits
          }
        },
        include: {
          paidBy: { select: { id: true, name: true } },
          splits: {
            include: {
              user: { select: { id: true, name: true } }
            }
          }
        }
      });

      return NextResponse.json({ success: true, type: "EXPENSE", record: expense });
    }

  } catch (error: any) {
    console.error("Failed to create expense/payment:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const type = searchParams.get("type"); // 'EXPENSE' or 'PAYMENT'

    if (!id || !type) {
      return NextResponse.json({ error: "Missing id or type parameter" }, { status: 400 });
    }

    if (type === "EXPENSE") {
      await prisma.expense.delete({
        where: { id }
      });
    } else if (type === "PAYMENT") {
      await prisma.payment.delete({
        where: { id }
      });
    } else {
      return NextResponse.json({ error: "Invalid type parameter" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete record:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
