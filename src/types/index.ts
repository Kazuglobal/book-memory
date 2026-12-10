import type { BookProfile } from "@/lib/bookProfile";

// --- Re-export from constants (Single Source of Truth) ---
export type { IllustrationStyle, PricingPlan, CheckoutPlan, FreePlanKey } from "@/lib/constants";

// --- API Response ---
export type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string };

// --- Interview ---
export type InterviewStatus = "active" | "completed" | "abandoned";
export type TurnRole = "assistant" | "user";

export interface InterviewWithTurns {
  id: string;
  status: InterviewStatus;
  createdAt: string;
  turns: TurnData[];
}

export interface TurnData {
  id: string;
  turnIndex: number;
  role: TurnRole;
  content: string;
}

// --- Book ---
export type BookStatus = "generating" | "completed" | "partial" | "failed";
export type ImageStatus = "pending" | "generating" | "completed" | "failed";

export interface BookWithPages {
  id: string;
  title: string;
  authorName: string | null;
  illustrationStyle: string;
  status: BookStatus;
  createdAt: string;
  pages: PageData[];
  profile?: BookProfile | null;
  /** 表紙の絵（専用表紙、無ければ1ページ目）。共有 API が返す。 */
  coverImagePath?: string | null;
}

export interface PageData {
  id: string;
  pageIndex: number;
  text: string;
  imagePath: string | null;
  imageStatus: ImageStatus;
  /**
   * 持ち主がアップロードした写真が出ているか。持ち主の「絵をかえる」（OwnerImageTools）が
   * 「AI の絵にもどす」を出すのに使う。持ち主の /book、共有 API（toPageResponse）を読む
   * 共有ページと本棚の「よむ」が渡す。絵の見せ方には関わらない（PageArtImage は写真も
   * 生成した絵も、切り抜かずに全体を見せる）。
   */
  imageUploaded?: boolean;
}

export interface BookSummary {
  id: string;
  title: string;
  authorName: string | null;
  groupName?: string | null;
  isLatest: boolean;
  illustrationStyle: string;
  status: BookStatus;
  createdAt: string;
  coverImagePath: string | null;
  likeCount: number;
  commentCount: number;
  publicShareUuid?: string | null;
}

export interface Shelf {
  id: string;
  name: string;
  eventDate: string | null;
  description: string | null;
  groups?: string[];
  joinToken: string;
  shareUuid: string;
  createdAt: string;
}

export interface ShelfBook {
  id: string;
  shelfId: string;
  bookId: string;
  createdAt: string;
}

export interface ShelfWithBooks extends Shelf {
  books: BookSummary[];
}

// --- Share ---
export interface ShareData {
  uuid: string;
  isPublic: boolean;
  expiresAt: string;
  book: BookWithPages;
  navigation?: ShareNavigation | null;
  shelf?: ShelfLink | null;
}

// 本が並んでいる同窓会の本棚（公開の /shelf/[shareUuid]）への導線。
export interface ShelfLink {
  shareUuid: string;
  name: string;
}

export interface ShareNavigationItem {
  uuid: string;
  bookId: string;
  title: string;
}

export interface ShareNavigationPosition {
  current: number;
  total: number;
}

export interface ShareNavigation {
  previous: ShareNavigationItem | null;
  next: ShareNavigationItem | null;
  position: ShareNavigationPosition | null;
}

export interface BookCommentData {
  id: string;
  displayName: string;
  body: string;
  createdAt: string;
}

export interface BookEngagementData {
  likeCount: number;
  commentCount: number;
  viewerLiked: boolean;
  comments: BookCommentData[];
  /** Book owner or shelf organizer: may delete comments (review PR-3). */
  canModerate: boolean;
}

// --- Generation ---
export interface BookContent {
  title: string;
  /** 全ページの画像プロンプトへ注入される固定キャラクター記述（英語・PALETTE行つき） */
  characterSheet?: string;
  pages: GeneratedPage[];
}

export interface GeneratedPage {
  text: string;
  imagePrompt: string;
}

// --- Gemini Image ---
export interface GeminiImageRequest {
  prompt: string;
  aspectRatio?: "1:1" | "16:9" | "9:16" | "4:3" | "3:4";
}

export interface GeminiImageResult {
  success: boolean;
  imageBytes?: Uint8Array;
  contentType?: "image/png";
  error?: string;
}

// --- Payment ---
export type PaymentStatus =
  | "pending"
  | "paid"
  | "paid_generation_failed"
  | "failed"
  | "refunded";

export interface CheckoutRequest {
  interviewId?: string;
  illustrationStyle: string;
  plan: string;
  email: string;
  type?: "initial" | "regenerate";
  bookId?: string;
  customPageCount?: number;
}
