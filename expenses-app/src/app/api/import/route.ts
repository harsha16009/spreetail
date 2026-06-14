import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import Papa from "papaparse";

// Utility to normalize date to UTC midnight for comparison
function normalizeDate(d: Date | string) {
  const date = new Date(d);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    
    if (contentType.includes("multipart/form-data")) {
      // PHASE 1: PREVIEW
      const formData = await request.formData();
      const file = formData.get("file") as File;
      const action = formData.get("action") as string || "preview";

      if (!file) {
        return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
      }

      const text = await file.text();
      const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
      
      if (parsed.errors.length > 0) {
        return NextResponse.json({ error: "CSV parsing error", details: parsed.errors }, { status: 400 });
      }

      const rows = parsed.data as any[];

      // Fetch users and their group membership details
      const group = await prisma.group.findFirst();
      if (!group) {
        return NextResponse.json({ error: "No group found. Please seed the database first." }, { status: 400 });
      }

      const members = await prisma.groupMember.findMany({
        where: { groupId: group.id },
        include: { user: true }
      });
      
      const memberMap = new Map(members.map(m => [m.user.name.toLowerCase(), m]));
      const userList = members.map(m => ({ id: m.user.id, name: m.user.name }));

      const previewRows = [];
      const seenRowKeys = new Map<string, number[]>(); // key -> index array for duplicate checks

      // First pass to identify duplicate keys
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const dateStr = (row.date || "").trim();
        const desc = (row.description || "").trim();
        const paidBy = (row.paid_by || "").trim();
        const amount = (row.amount || "").trim();
        const currency = (row.currency || "").trim();
        const splitType = (row.split_type || "").trim();
        const membersStr = (row.members || "").trim();

        // Skip completely empty rows
        if (!dateStr && !desc && !paidBy && !amount && !currency && !splitType && !membersStr) {
          continue;
        }

        const key = `${dateStr}|${desc}|${paidBy}|${amount}|${currency}|${splitType}|${membersStr}`;
        if (!seenRowKeys.has(key)) {
          seenRowKeys.set(key, []);
        }
        seenRowKeys.get(key)!.push(i);
      }

      // Second pass: process rows and flag anomalies
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const dateStr = (row.date || "").trim();
        const desc = (row.description || "").trim();
        const paidBy = (row.paid_by || "").trim();
        const amount = (row.amount || "").trim();
        const currency = (row.currency || "").trim();
        const splitType = (row.split_type || "").trim();
        const membersStr = (row.members || "").trim();
        const notes = (row.notes || "").trim();

        const anomalies = [];
        let suggestedAction = "IMPORT_EXPENSE";
        let resolvedAmount = parseFloat(amount);
        let resolvedCurrency = currency;
        let resolvedPayerId = "";
        let resolvedPayerName = paidBy;
        let defaultExclude: string[] = [];
        let isPayment = false;
        let shouldSkip = false;

        // 1. Check if structural membership update row
        const isStructural = !paidBy && !amount && !splitType && (desc.toLowerCase().includes("moved in") || desc.toLowerCase().includes("left") || desc.toLowerCase().includes("joined"));
        
        if (isStructural) {
          anomalies.push({
            type: "INFO",
            code: desc.toLowerCase().includes("left") ? "STRUCTURAL_MEERA" : "STRUCTURAL_SAM",
            message: `Membership event: "${desc}". Skipping expense creation.`
          });
          suggestedAction = "SKIP";
          shouldSkip = true;
          previewRows.push({
            index: i,
            original: row,
            anomalies,
            suggestedAction,
            resolution: {
              action: "SKIP",
              amount: 0,
              currency: "INR",
              paidById: "",
              payerName: "",
              excludeMembers: [],
              shouldSkip: true
            }
          });
          continue;
        }

        // 2. Validate essential fields
        if (!dateStr || !desc || !paidBy || !amount || !currency || !splitType || !membersStr) {
          anomalies.push({
            type: "ERROR",
            code: "MISSING_FIELDS",
            message: "Row has missing required fields."
          });
          suggestedAction = "SKIP";
          shouldSkip = true;
        }

        // 3. Parse and check Date
        const expDate = new Date(dateStr);
        const expDateNorm = normalizeDate(expDate);
        const isInvalidDate = isNaN(expDate.getTime());
        if (isInvalidDate && !shouldSkip) {
          anomalies.push({
            type: "ERROR",
            code: "INVALID_DATE",
            message: `Invalid date format: "${dateStr}".`
          });
          suggestedAction = "SKIP";
          shouldSkip = true;
        }

        // 4. Validate Payer
        if (paidBy && !shouldSkip) {
          const payerMember = memberMap.get(paidBy.toLowerCase());
          if (!payerMember) {
            anomalies.push({
              type: "ERROR",
              code: "UNKNOWN_PAYER",
              message: `Payer "${paidBy}" is not a registered roommate.`
            });
            suggestedAction = "SKIP";
            shouldSkip = true; // Block import until payer is mapped
          } else {
            resolvedPayerId = payerMember.user.id;
            resolvedPayerName = payerMember.user.name;

            // Check if payer was active on this date
            const joined = normalizeDate(payerMember.joinedAt);
            const left = payerMember.leftAt ? normalizeDate(payerMember.leftAt) : null;
            if (expDateNorm < joined || (left && expDateNorm > left)) {
              anomalies.push({
                type: "WARNING",
                code: "INACTIVE_PAYER",
                message: `Payer "${payerMember.user.name}" was not active in the group on ${dateStr}.`
              });
            }
          }
        }

        // 5. Parse and check Amount
        if (!shouldSkip) {
          if (isNaN(resolvedAmount)) {
            anomalies.push({
              type: "ERROR",
              code: "INVALID_AMOUNT",
              message: `Amount "${amount}" is not a valid number.`
            });
            suggestedAction = "SKIP";
            shouldSkip = true;
          } else if (resolvedAmount < 0) {
            anomalies.push({
              type: "WARNING",
              code: "NEGATIVE_AMOUNT",
              message: "Amount is negative. This will be imported as a Refund."
            });
          }
        }

        // 6. Check Currency
        if (currency === "USD" && !shouldSkip) {
          anomalies.push({
            type: "WARNING",
            code: "USD_CURRENCY",
            message: "USD amount. Will convert to INR (default rate: 83.00)."
          });
          resolvedAmount = resolvedAmount * 83;
          resolvedCurrency = "INR";
        }

        // 7. Check Settlement Logged as Expense
        if (splitType === "SETTLEMENT" && !shouldSkip) {
          anomalies.push({
            type: "WARNING",
            code: "SETTLEMENT_AS_EXPENSE",
            message: "Logged as SETTLEMENT. Will import as a Payment record to reduce debt."
          });
          suggestedAction = "IMPORT_PAYMENT";
          isPayment = true;
        }

        // 8. Check Split Members & Time-based activity
        let splitMembers: string[] = [];
        if (membersStr && !shouldSkip) {
          // If EXACT, members format is Rohan:500,Priya:1000
          if (splitType === "EXACT") {
            splitMembers = membersStr.split(",").map((m: string) => m.split(":")[0].trim());
          } else {
            splitMembers = membersStr.split(",").map((m: string) => m.trim());
          }

          for (const mName of splitMembers) {
            const mInfo = memberMap.get(mName.toLowerCase());
            if (!mInfo) {
              anomalies.push({
                type: "WARNING",
                code: "UNKNOWN_SPLIT_MEMBER",
                message: `Split member "${mName}" is not registered. They will be excluded from the split.`
              });
              defaultExclude.push(mName);
            } else {
              const joined = normalizeDate(mInfo.joinedAt);
              const left = mInfo.leftAt ? normalizeDate(mInfo.leftAt) : null;
              
              if (expDateNorm < joined) {
                anomalies.push({
                  type: "WARNING",
                  code: mInfo.user.name === "Sam" ? "SAM_BEFORE_JOIN" : "INACTIVE_SPLIT_MEMBER",
                  message: `Roommate "${mInfo.user.name}" joined on ${mInfo.joinedAt.toISOString().split('T')[0]} and shouldn't owe for expenses on ${dateStr}. Excluded.`
                });
                defaultExclude.push(mInfo.user.name);
              } else if (left && expDateNorm > left) {
                anomalies.push({
                  type: "WARNING",
                  code: mInfo.user.name === "Meera" ? "MEERA_AFTER_LEAVE" : "INACTIVE_SPLIT_MEMBER",
                  message: `Roommate "${mInfo.user.name}" left on ${mInfo.leftAt?.toISOString().split('T')[0]} and shouldn't owe for expenses on ${dateStr}. Excluded.`
                });
                defaultExclude.push(mInfo.user.name);
              }
            }
          }
        }

        // 9. Check Duplicates (Exact and Conflicting)
        if (!shouldSkip) {
          // Check for exact duplicate (same key and this is not the first occurrence)
          const key = `${dateStr}|${desc}|${paidBy}|${amount}|${currency}|${splitType}|${membersStr}`;
          const indices = seenRowKeys.get(key) || [];
          if (indices.length > 1 && indices[0] !== i) {
            anomalies.push({
              type: "WARNING",
              code: "DUPLICATE_EXACT",
              message: "Exact duplicate of another row. Recommended to skip."
            });
            suggestedAction = "SKIP";
            shouldSkip = true;
          } else {
            // Check for conflicting duplicate: same date and description but different payer/amount
            // Let's search other rows in the CSV
            for (let j = 0; j < rows.length; j++) {
              if (i === j) continue;
              const other = rows[j];
              if (other.date === dateStr && other.description === desc) {
                if (other.paid_by !== paidBy || other.amount !== amount || other.currency !== currency) {
                  anomalies.push({
                    type: "WARNING",
                    code: "DUPLICATE_CONFLICT",
                    message: `Conflicting duplicate: Same date/desc but different details in row ${j + 1} (${other.paid_by || 'Unknown'} - ${other.amount || '0'} ${other.currency || 'INR'}).`
                  });
                  break; // Only push once
                }
              }
            }
          }
        }

        previewRows.push({
          index: i,
          original: row,
          anomalies,
          suggestedAction,
          resolution: {
            action: suggestedAction,
            amount: isNaN(resolvedAmount) ? 0 : resolvedAmount,
            currency: resolvedCurrency,
            paidById: resolvedPayerId,
            payerName: resolvedPayerName,
            excludeMembers: defaultExclude,
            shouldSkip: shouldSkip,
            isPayment: isPayment
          }
        });
      }

      return NextResponse.json({
        action: "preview",
        filename: file.name,
        previewRows,
        users: userList
      });

    } else {
      // PHASE 2: CONFIRM & APPLY IMPORT
      const body = await request.json();
      const { action, filename, resolvedRows } = body;

      if (action !== "confirm") {
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
      }

      if (!resolvedRows || !Array.isArray(resolvedRows)) {
        return NextResponse.json({ error: "No resolved rows provided" }, { status: 400 });
      }

      const group = await prisma.group.findFirst();
      if (!group) {
        return NextResponse.json({ error: "No group found" }, { status: 400 });
      }

      const users = await prisma.user.findMany();
      const userMap = new Map(users.map(u => [u.name.toLowerCase(), u]));

      // Create the ImportLog
      const importLog = await prisma.importLog.create({
        data: {
          filename: filename || "manual_import.csv",
          status: "COMPLETED",
        }
      });

      const anomaliesToInsert: any[] = [];
      let importedCount = 0;
      let paymentCount = 0;
      let skippedCount = 0;

      // Wrap everything in a sequential process to handle custom resolution
      for (const resolvedRow of resolvedRows) {
        const { original, resolution, anomalies } = resolvedRow;
        
        // Log detected anomalies to the database
        if (anomalies && anomalies.length > 0) {
          for (const anomaly of anomalies) {
            anomaliesToInsert.push({
              importLogId: importLog.id,
              rowData: JSON.stringify(original),
              issueDetected: `${anomaly.code}: ${anomaly.message}`,
              resolutionAction: resolution.action === "SKIP" ? "Skipped row" : `Imported with action: ${resolution.action}. Excluded members: ${resolution.excludeMembers?.join(", ") || "None"}. Amount: ${resolution.amount} INR`,
              userApproved: true,
            });
          }
        }

        if (resolution.action === "SKIP") {
          skippedCount++;
          continue;
        }

        const expenseDate = new Date(original.date);

        if (resolution.action === "IMPORT_PAYMENT") {
          // This was a payment settlement (SETTLEMENT split type)
          // Look up payee. The format of members in SETTLEMENT is payee:amount, e.g. Rohan:1000
          let payeeUser = null;
          const splitMembersRaw = (original.members || "").split(",");
          if (splitMembersRaw.length > 0) {
            const parts = splitMembersRaw[0].split(":");
            payeeUser = userMap.get(parts[0].trim().toLowerCase());
          }

          if (!payeeUser) {
            // Fallback: If no payee found, create anomaly log and skip
            anomaliesToInsert.push({
              importLogId: importLog.id,
              rowData: JSON.stringify(original),
              issueDetected: "SETTLEMENT_ERROR: Payee not found in split members",
              resolutionAction: "Skipped payment import due to missing payee mapping",
              userApproved: true
            });
            skippedCount++;
            continue;
          }

          await prisma.payment.create({
            data: {
              groupId: group.id,
              payerId: resolution.paidById,
              payeeId: payeeUser.id,
              amount: parseFloat(resolution.amount),
              currency: "INR",
              date: expenseDate,
            }
          });
          paymentCount++;
          continue;
        }

        if (resolution.action === "IMPORT_EXPENSE") {
          // Create splits
          let splits: any[] = [];
          const splitType = original.split_type;
          const splitAmount = parseFloat(resolution.amount);
          
          let membersList: string[] = [];
          const rawMembers = (original.members || "").split(",");
          
          if (splitType === "EXACT") {
            // Extract member names
            membersList = rawMembers.map((m: string) => m.split(":")[0].trim());
          } else {
            membersList = rawMembers.map((m: string) => m.trim());
          }

          // Filter out excluded members
          const activeMembers = membersList.filter(name => !resolution.excludeMembers.includes(name));

          if (activeMembers.length === 0) {
            // Cannot split among 0 people
            anomaliesToInsert.push({
              importLogId: importLog.id,
              rowData: JSON.stringify(original),
              issueDetected: "ZERO_SPLIT_MEMBERS: All members excluded from split",
              resolutionAction: "Skipped expense import due to empty split group",
              userApproved: true
            });
            skippedCount++;
            continue;
          }

          if (splitType === "EQUAL") {
            const equalOwed = splitAmount / activeMembers.length;
            // Let's create splits
            for (const mName of activeMembers) {
              const u = userMap.get(mName.toLowerCase());
              if (u) {
                splits.push({
                  userId: u.id,
                  amountOwed: equalOwed,
                  splitType: "EQUAL"
                });
              }
            }
          } else if (splitType === "EXACT") {
            // Find EXACT amounts
            let exactTotal = 0;
            const tempSplits = [];
            for (const item of rawMembers) {
              const [mName, mAmountStr] = item.split(":");
              if (resolution.excludeMembers.includes(mName.trim())) continue;
              const u = userMap.get(mName.trim().toLowerCase());
              const mAmount = parseFloat(mAmountStr || "0");
              if (u && !isNaN(mAmount)) {
                exactTotal += mAmount;
                tempSplits.push({
                  userId: u.id,
                  amountOwed: mAmount,
                  exactAmount: mAmount,
                  splitType: "EXACT"
                });
              }
            }
            splits = tempSplits;
          } else {
            // Fallback to EQUAL split if type not matched
            const equalOwed = splitAmount / activeMembers.length;
            for (const mName of activeMembers) {
              const u = userMap.get(mName.toLowerCase());
              if (u) {
                splits.push({
                  userId: u.id,
                  amountOwed: equalOwed,
                  splitType: "EQUAL"
                });
              }
            }
          }

          await prisma.expense.create({
            data: {
              groupId: group.id,
              paidById: resolution.paidById,
              description: original.description,
              amount: splitAmount,
              currency: "INR",
              date: expenseDate,
              type: "EXPENSE",
              splits: {
                create: splits
              }
            }
          });
          importedCount++;
        }
      }

      // Bulk insert anomalies if any
      if (anomaliesToInsert.length > 0) {
        await prisma.anomaly.createMany({ data: anomaliesToInsert });
      }

      return NextResponse.json({
        success: true,
        importLogId: importLog.id,
        importedCount,
        paymentCount,
        skippedCount,
        anomaliesRecorded: anomaliesToInsert.length
      });
    }

  } catch (error: any) {
    console.error("Import API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
