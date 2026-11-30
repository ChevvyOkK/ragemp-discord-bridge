import type { Generated } from 'kysely';

// Kysely table types: one interface per table, so every query is checked at compile time.
// Must be kept in sync with migrations/ by hand.

export interface ReportsTable {
  id: Generated<number>;
  message_id: string;
  account_id: number;
  character_id: number;
  player_name: string;
  text: string;
  status: Generated<'open' | 'claimed' | 'closed'>;
  discord_message_id: string | null;
  claimed_by_discord_id: string | null;
  claimed_by_name: string | null;
  claimed_at: Date | null;
  first_reply_at: Date | null;
  closed_by_name: string | null;
  closed_at: Date | null;
  created_at: Generated<Date>;
}

export interface ReportRepliesTable {
  id: Generated<number>;
  report_id: number;
  author_discord_id: string;
  author_name: string;
  text: string;
  // MariaDB BOOLEAN is TINYINT(1): mysql2 returns 0/1, writes accept booleans.
  delivered: Generated<number | boolean>;
  created_at: Generated<Date>;
}

export interface FeedPostsTable {
  id: Generated<number>;
  message_id: string;
  kind: 'alert' | 'admin_action';
  discord_message_id: string | null;
  created_at: Generated<Date>;
}

export interface LinkCodesTable {
  id: Generated<number>;
  message_id: string;
  code: string;
  account_id: number;
  expires_at: Date;
  used_at: Date | null;
  created_at: Generated<Date>;
}

export interface AccountLinksTable {
  id: Generated<number>;
  account_id: number;
  discord_id: string;
  created_at: Generated<Date>;
}

export interface Database {
  reports: ReportsTable;
  report_replies: ReportRepliesTable;
  feed_posts: FeedPostsTable;
  link_codes: LinkCodesTable;
  account_links: AccountLinksTable;
}
