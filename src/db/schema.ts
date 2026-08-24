import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const programs = pgTable("programs", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  source: text("source").notNull(),
  concept: text("concept").notNull().default("variables"),
  difficulty: text("difficulty").notNull().default("beginner"),
  isExample: boolean("is_example").notNull().default(false),
  bookmarked: boolean("bookmarked").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const executionRuns = pgTable("execution_runs", {
  id: serial("id").primaryKey(),
  programId: integer("program_id"),
  title: text("title").notNull().default("Untitled program"),
  status: text("status").notNull(),
  eventCount: integer("event_count").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  outputPreview: text("output_preview").notNull().default(""),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conceptProgress = pgTable("concept_progress", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  label: text("label").notNull(),
  orderIndex: integer("order_index").notNull().default(0),
  mastery: integer("mastery").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const challenges = pgTable("challenges", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  concept: text("concept").notNull().default("variables"),
  source: text("source").notNull(),
  question: text("question").notNull(),
  options: jsonb("options").$type<string[]>().notNull(),
  correctIndex: integer("correct_index").notNull(),
  explanation: text("explanation").notNull(),
});

export const challengeAttempts = pgTable("challenge_attempts", {
  id: serial("id").primaryKey(),
  challengeId: integer("challenge_id").notNull(),
  selectedIndex: integer("selected_index").notNull(),
  correct: boolean("correct").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
