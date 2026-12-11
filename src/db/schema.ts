import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const CONVERSION_TYPES = ['image_to_text', 'voice_to_text', 'text_to_voice'] as const;
export type ConversionType = (typeof CONVERSION_TYPES)[number];

export const ACCOUNT_STATUSES = ['active', 'suspended', 'disabled'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PROCESSING_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const USAGE_REQUEST_STATUSES = ['success', 'failed', 'rejected'] as const;
export type UsageRequestStatus = (typeof USAGE_REQUEST_STATUSES)[number];

export const SUBSCRIPTION_PLANS = ['free', 'pro', 'enterprise'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

export const SUBSCRIPTION_STATUSES = [
  'active',
  'trialing',
  'past_due',
  'canceled',
  'expired',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    profileImageUrl: text('profile_image_url'),
    role: text('role').$type<UserRole>().notNull().default('user'),
    accountStatus: text('account_status').$type<AccountStatus>().notNull().default('active'),
    emailVerified: boolean('email_verified').notNull().default(false),
    authProvider: text('auth_provider').notNull().default('password'),
    preferredTheme: text('preferred_theme').notNull().default('light'),
    defaultLanguage: text('default_language').notNull().default('auto'),
    defaultTtsVoice: text('default_tts_voice').notNull().default('Kore'),
    sessionVersion: integer('session_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role').on(table.role),
    index('idx_users_account_status').on(table.accountStatus),
    index('idx_users_created_at').on(table.createdAt),
  ]
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    ipAddressHash: text('ip_address_hash'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sessions_user_id').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ]
);

export const conversions = pgTable(
  'conversions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversionType: text('conversion_type').$type<ConversionType>().notNull(),
    originalFilename: text('original_filename'),
    inputMetadata: jsonb('input_metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    outputMetadata: jsonb('output_metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    searchText: text('search_text').notNull().default(''),
    processingStatus: text('processing_status')
      .$type<ProcessingStatus>()
      .notNull()
      .default('pending'),
    errorDetails: text('error_details'),
    processingDurationMs: integer('processing_duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_conversions_user_created').on(table.userId, table.createdAt),
    index('idx_conversions_user_type_created').on(
      table.userId,
      table.conversionType,
      table.createdAt
    ),
    index('idx_conversions_status').on(table.processingStatus),
  ]
);

export const files = pgTable(
  'files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversionId: uuid('conversion_id').references(() => conversions.id, {
      onDelete: 'cascade',
    }),
    originalFilename: text('original_filename').notNull(),
    fileType: text('file_type').notNull(),
    fileSize: integer('file_size').notNull(),
    storageBucket: text('storage_bucket').notNull().default('convertiq-private-storage'),
    privateStorageKey: text('private_storage_key').notNull().unique(),
    fileRole: text('file_role').notNull().default('input'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_files_user_id').on(table.userId),
    index('idx_files_conversion_id').on(table.conversionId),
    index('idx_files_expires_at').on(table.expiresAt),
  ]
);

export const usageLogs = pgTable(
  'usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    conversionId: uuid('conversion_id').references(() => conversions.id, {
      onDelete: 'set null',
    }),
    conversionType: text('conversion_type').$type<ConversionType>().notNull(),
    usageUnits: integer('usage_units').notNull().default(1),
    requestStatus: text('request_status').$type<UsageRequestStatus>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_usage_logs_user_created').on(table.userId, table.createdAt),
    index('idx_usage_logs_type_created').on(table.conversionType, table.createdAt),
    index('idx_usage_logs_status').on(table.requestStatus),
  ]
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planName: text('plan_name').$type<SubscriptionPlan>().notNull().default('free'),
    subscriptionStatus: text('subscription_status')
      .$type<SubscriptionStatus>()
      .notNull()
      .default('active'),
    startDate: timestamp('start_date', { withTimezone: true }).defaultNow().notNull(),
    expirationDate: timestamp('expiration_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_subscriptions_user_id').on(table.userId),
    index('idx_subscriptions_status').on(table.subscriptionStatus),
  ]
);

export const apiLogs = pgTable(
  'api_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversionId: uuid('conversion_id').references(() => conversions.id, {
      onDelete: 'set null',
    }),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    apiEndpoint: text('api_endpoint').notNull(),
    httpStatus: integer('http_status').notNull(),
    errorCode: text('error_code'),
    safeDiagnostics: jsonb('safe_diagnostics')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_api_logs_conversion_id').on(table.conversionId),
    index('idx_api_logs_endpoint').on(table.apiEndpoint),
    index('idx_api_logs_error_code').on(table.errorCode),
    index('idx_api_logs_created_at').on(table.createdAt),
  ]
);

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenType: text('token_type').$type<'password_reset' | 'email_verification'>().notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_verification_tokens_user_type').on(table.userId, table.tokenType),
    index('idx_verification_tokens_expires_at').on(table.expiresAt),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  conversions: many(conversions),
  files: many(files),
  usageLogs: many(usageLogs),
  subscriptions: many(subscriptions),
  apiLogs: many(apiLogs),
  verificationTokens: many(verificationTokens),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const conversionsRelations = relations(conversions, ({ one, many }) => ({
  user: one(users, {
    fields: [conversions.userId],
    references: [users.id],
  }),
  files: many(files),
  usageLogs: many(usageLogs),
  apiLogs: many(apiLogs),
}));

export const filesRelations = relations(files, ({ one }) => ({
  user: one(users, {
    fields: [files.userId],
    references: [users.id],
  }),
  conversion: one(conversions, {
    fields: [files.conversionId],
    references: [conversions.id],
  }),
}));

export const usageLogsRelations = relations(usageLogs, ({ one }) => ({
  user: one(users, {
    fields: [usageLogs.userId],
    references: [users.id],
  }),
  conversion: one(conversions, {
    fields: [usageLogs.conversionId],
    references: [conversions.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
}));

export const apiLogsRelations = relations(apiLogs, ({ one }) => ({
  user: one(users, {
    fields: [apiLogs.userId],
    references: [users.id],
  }),
  conversion: one(conversions, {
    fields: [apiLogs.conversionId],
    references: [conversions.id],
  }),
}));

export const verificationTokensRelations = relations(verificationTokens, ({ one }) => ({
  user: one(users, {
    fields: [verificationTokens.userId],
    references: [users.id],
  }),
}));
