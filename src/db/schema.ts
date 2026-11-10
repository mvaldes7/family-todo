import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------- Better Auth core tables (text ids, as Better Auth generates them) ----------
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ---------- Family tables (RLS enabled in migration 0001) ----------
export const families = pgTable("families", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull().references(() => user.id),
  timezone: text("timezone").notNull().default("America/Los_Angeles"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const familyMembers = pgTable(
  "family_members",
  {
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    color: text("color").notNull(),
    role: text("role").notNull().default("member"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
    // Migration 0010: per-user daily 9 AM summary (opt-out) and the user's own time zone.
    timeZone: text("time_zone").notNull().default("America/Los_Angeles"),
    dailySummaryEnabled: boolean("daily_summary_enabled").notNull().default(true),
    // Local date of the last summary claimed; written only by app.claim_daily_summaries() (idempotency guard).
    dailySummarySentOn: date("daily_summary_sent_on", { mode: "string" }),
    // Per-task alerts (migration 0011): this member's opt-out for alerts on tasks assigned to (or created by) them.
    taskAlertsEnabled: boolean("task_alerts_enabled").notNull().default(true),
  },
  (t) => [
    uniqueIndex("family_members_pk").on(t.familyId, t.userId),
    // v1: a user belongs to exactly one family.
    uniqueIndex("family_members_one_family_per_user").on(t.userId),
    check("family_members_role_chk", sql`${t.role} in ('owner', 'member')`),
    check("family_members_color_chk", sql`${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
    check("family_members_name_chk", sql`length(btrim(${t.displayName})) between 1 and 40`),
  ],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    // sha256(token) hex; the raw token only ever lives in the invite link.
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: text("created_by").notNull().references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull().default(sql`now() + interval '7 days'`),
    usedBy: text("used_by").references(() => user.id),
    usedAt: ts("used_at"),
  },
  (t) => [index("invites_family_id_idx").on(t.familyId)],
);

// ---------- Lists & tasks (RLS enabled in migration 0002) ----------
export const lists = pgTable(
  "lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    emoji: text("emoji").notNull().default("📋"),
    sort: integer("sort").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // Target for tasks' composite FK, so a task's list is always in the task's family.
    uniqueIndex("lists_family_id_id_key").on(t.familyId, t.id),
    index("lists_family_sort_idx").on(t.familyId, t.sort),
    check("lists_name_chk", sql`length(btrim(${t.name})) between 1 and 40`),
    check("lists_emoji_chk", sql`length(${t.emoji}) between 1 and 16`),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    listId: uuid("list_id").notNull(),
    title: text("title").notNull(),
    notes: text("notes"),
    // null = Together.
    assigneeId: text("assignee_id"),
    color: text("color"),
    dueAt: ts("due_at"),
    important: boolean("important").notNull().default(false),
    // Eisenhower matrix (migration 0007): urgent axis; the important axis is the existing `important`.
    isUrgent: boolean("is_urgent").notNull().default(false),
    completedAt: ts("completed_at"),
    completedBy: text("completed_by").references(() => user.id, { onDelete: "set null" }),
    sort: integer("sort").notNull().default(0),
    createdBy: text("created_by").notNull().references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    // Recurrence (migration 0003). null unit = doesn't repeat.
    repeatUnit: text("repeat_unit"),
    repeatEvery: smallint("repeat_every").notNull().default(1),
    // Occurrence created when this one was completed (prevents duplicates on re-complete).
    nextTaskId: uuid("next_task_id"),
    // Per-task alerts (migration 0011). alert/alert2 are codes from lib/task-alerts.ts; *_at is computed by the
    // tasks_alert_times trigger from due_at + the family's time zone; *_sent_at dedupes (one send per alert).
    alert: text("alert"),
    alert2: text("alert2"),
    alertAt: ts("alert_at"),
    alert2At: ts("alert2_at"),
    alertSentAt: ts("alert_sent_at"),
    alert2SentAt: ts("alert2_sent_at"),
  },
  (t) => [
    uniqueIndex("tasks_family_id_id_key").on(t.familyId, t.id),
    foreignKey({ name: "tasks_next_task_fk", columns: [t.familyId, t.nextTaskId], foreignColumns: [t.familyId, t.id] }).onDelete("set null"),
    foreignKey({ name: "tasks_list_fk", columns: [t.familyId, t.listId], foreignColumns: [lists.familyId, lists.id] }).onDelete("cascade"),
    // Migration narrows this to ON DELETE SET NULL (assignee_id) so family_id is kept.
    foreignKey({ name: "tasks_assignee_fk", columns: [t.familyId, t.assigneeId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete("set null"),
    index("tasks_family_list_idx").on(t.familyId, t.listId, t.sort),
    index("tasks_family_assignee_idx").on(t.familyId, t.assigneeId),
    check("tasks_title_chk", sql`length(btrim(${t.title})) between 1 and 200`),
    check("tasks_notes_chk", sql`${t.notes} is null or length(${t.notes}) <= 2000`),
    check("tasks_color_chk", sql`${t.color} is null or ${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
    check("tasks_repeat_unit_chk", sql`${t.repeatUnit} is null or ${t.repeatUnit} in ('day','weekday','week','month')`),
    check("tasks_repeat_every_chk", sql`${t.repeatEvery} between 1 and 99 and (${t.repeatUnit} is distinct from 'weekday' or ${t.repeatEvery} = 1)`),
    check("tasks_alert_chk", sql`${t.alert} is null or ${t.alert} in ('at','5m','15m','30m','1h','2h','1d','2d','day')`),
    check("tasks_alert2_chk", sql`${t.alert2} is null or (${t.alert2} in ('at','5m','15m','30m','1h','2h','1d','2d','day') and ${t.alert} is not null)`),
    index("tasks_alert_at_idx").on(t.alertAt).where(sql`${t.alertSentAt} is null`),
    index("tasks_alert2_at_idx").on(t.alert2At).where(sql`${t.alert2SentAt} is null`),
    check("tasks_completed_chk", sql`${t.completedBy} is null or ${t.completedAt} is not null`),
  ],
);

// ---------- Checklist items & comments (RLS enabled in migration 0004) ----------
export const taskChecklistItems = pgTable(
  "task_checklist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    title: text("title").notNull(),
    done: boolean("done").notNull().default(false),
    sort: integer("sort").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // Same-family: the item's task must be in the item's family (uses tasks_family_id_id_key from 0003).
    foreignKey({ name: "task_checklist_items_task_fk", columns: [t.familyId, t.taskId], foreignColumns: [tasks.familyId, tasks.id] }).onDelete("cascade"),
    index("task_checklist_items_task_idx").on(t.taskId, t.sort),
    check("task_checklist_items_title_chk", sql`length(btrim(${t.title})) between 1 and 200`),
  ],
);

export const taskComments = pgTable(
  "task_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "task_comments_task_fk", columns: [t.familyId, t.taskId], foreignColumns: [tasks.familyId, tasks.id] }).onDelete("cascade"),
    // Author must be a member of the comment's family; leaving the family removes their comments.
    foreignKey({ name: "task_comments_author_fk", columns: [t.familyId, t.authorId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete("cascade"),
    index("task_comments_task_idx").on(t.taskId, t.createdAt),
    check("task_comments_body_chk", sql`length(btrim(${t.body})) between 1 and 500`),
  ],
);

// ---------- Activity feed (RLS enabled in migration 0005) ----------
export const ACTIVITY_TYPES = [
  "task_created", "task_completed", "task_uncompleted", "task_reassigned", "task_deleted",
  "list_created", "comment_posted", "checklist_checked",
] as const;

export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    actorId: text("actor_id").notNull(),
    type: text("type").notNull(),
    // Kept when the task is deleted (FK sets only task_id to null); task_title is the snapshot shown then.
    taskId: uuid("task_id"),
    taskTitle: text("task_title"),
    meta: jsonb("meta").notNull().default(sql`'{}'::jsonb`),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "activity_events_actor_fk", columns: [t.familyId, t.actorId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete("cascade"),
    // Migration narrows this to ON DELETE SET NULL (task_id) so family_id is kept.
    foreignKey({ name: "activity_events_task_fk", columns: [t.familyId, t.taskId], foreignColumns: [tasks.familyId, tasks.id] }).onDelete("set null"),
    index("activity_events_family_created_idx").on(t.familyId, t.createdAt.desc(), t.id.desc()),
    check("activity_events_type_chk", sql.raw(`type in (${ACTIVITY_TYPES.map((x) => `'${x}'`).join(",")})`)),
    check("activity_events_title_chk", sql`${t.taskTitle} is null or length(${t.taskTitle}) <= 200`),
    check("activity_events_meta_chk", sql`jsonb_typeof(${t.meta}) = 'object' and pg_column_size(${t.meta}) <= 2048`),
  ],
);

// ---------- Web Push subscriptions (RLS enabled in migration 0008) ----------
// One row per browser/device. A user only sees/inserts/deletes their own rows (RLS); senders read other
// members' rows only through app.push_targets() (SECURITY DEFINER, same-family only).
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    // Migration 0009: per-device lock-screen privacy (generic title/body, no task details).
    hideDetails: boolean("hide_details").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // Leaving the family removes the member's subscriptions.
    foreignKey({ name: "push_subscriptions_member_fk", columns: [t.familyId, t.userId], foreignColumns: [familyMembers.familyId, familyMembers.userId] }).onDelete("cascade"),
    index("push_subscriptions_user_idx").on(t.userId),
    check("push_subscriptions_endpoint_chk", sql`${t.endpoint} ~ '^https://' and length(${t.endpoint}) <= 2048`),
    check("push_subscriptions_keys_chk", sql`length(${t.p256dh}) between 1 and 256 and length(${t.auth}) between 1 and 64`),
    check("push_subscriptions_ua_chk", sql`${t.userAgent} is null or length(${t.userAgent}) <= 512`),
  ],
);
