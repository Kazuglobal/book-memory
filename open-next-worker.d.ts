import type {
  D1Database as WorkerD1Database,
  D1PreparedStatement as WorkerD1PreparedStatement,
  Fetcher as WorkerFetcher,
  R2Bucket as WorkerR2Bucket,
  SendEmail as WorkerSendEmail,
  RateLimit as WorkerRateLimit,
} from "@cloudflare/workers-types";

declare global {
  type D1Database = WorkerD1Database;
  type D1PreparedStatement = WorkerD1PreparedStatement;
  type R2Bucket = WorkerR2Bucket;
  type Fetcher = WorkerFetcher;
  type SendEmail = WorkerSendEmail;

  interface CloudflareEnv {
    DB: D1Database;
    BOOK_ASSETS: R2Bucket;
    ASSETS: Fetcher;
    BOOK_GENERATION_QUEUE: Queue<unknown>;
    API_READ_LIMITER?: WorkerRateLimit;
    API_WRITE_LIMITER?: WorkerRateLimit;
    EMAIL?: SendEmail;
    EMAIL_DRIVER?: string;
    EMAIL_FROM?: string;
    DEPLOYMENT_PLATFORM: "cloudflare";
    DEPLOYMENT_TIER: "staging" | "production";
    BOOK_STORAGE_DRIVER: "r2";
    RATELIMIT_TRUSTED_PROXY: "cloudflare";
    CSP_MODE: string;
    GEMINI_DAILY_CALL_LIMIT: string;
    CRON_SECRET: string;
    NEXT_PUBLIC_BASE_URL: string;
  }
}

export {};
