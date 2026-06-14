import { pgTable, serial, timestamp, text, integer, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { groupsTable } from "./groups";
import { usersTable } from "./users";

export const importSessionsTable = pgTable("import_sessions", {
  id: serial("id").primaryKey(),
  fileName: text("file_name").notNull(),
  groupId: integer("group_id").notNull().references(() => groupsTable.id),
  createdByUserId: integer("created_by_user_id").notNull().references(() => usersTable.id),
  status: text("status").notNull().default("pending"),
  totalRows: integer("total_rows").notNull().default(0),
  importedRows: integer("imported_rows").notNull().default(0),
  skippedRows: integer("skipped_rows").notNull().default(0),
  anomalyCount: integer("anomaly_count").notNull().default(0),
  rawData: jsonb("raw_data"),
  anomalies: jsonb("anomalies"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertImportSessionSchema = createInsertSchema(importSessionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertImportSession = z.infer<typeof insertImportSessionSchema>;
export type ImportSession = typeof importSessionsTable.$inferSelect;
