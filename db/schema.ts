import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const activities = sqliteTable(
  "activities",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: text("created_at").notNull(),
    type: text("type").notNull(),
    contact: text("contact").notNull(),
    result: text("result").notNull(),
    duration: integer("duration").notNull(),
    nextAction: text("next_action").notNull(),
    dueDate: text("due_date").notNull(),
    notionPageId: text("notion_page_id"),
    syncStatus: text("sync_status").notNull().default("awaiting_credentials"),
    syncError: text("sync_error"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_activities_user_created").on(table.userId, table.createdAt),
    index("idx_activities_sync_status").on(table.syncStatus),
  ],
);
