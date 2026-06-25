#!/usr/bin/env node
// Audit (Phase 4, SEC-007 residual): inventory legacy book image assets.
//
// Background: storage-backed page images are served only through the
// access-checked route /api/books/[bookId]/pages/[pageId]/image, which requires
// a parseable canonical imageStorageKey ("books/<bookId>/pages/<pageId>.png").
// resolveImagePath() (src/lib/bookResponse.ts) returns that gated route ONLY
// when the storage key parses; otherwise it falls back to the raw imagePath.
// Pre-fix records therefore expose a raw "/books/..." static path that the
// browser loads directly, bypassing the gated route. Those static files live
// under public/books/ (gitignored, never deployed) — so in production such
// records 404 (broken image, not a leak); locally they sit ungated.
//
// This script reports, per category:
//   - gated:          imageStorageKey parses canonical -> safe
//   - legacy_ungated: not gated but imagePath set       -> SEC-007 residual
//   - none:           no image at all
// and cross-references public/books/ files against live Page references to find
// orphaned files that are safe to delete.
//
// Usage:
//   node scripts/audit-legacy-image-assets.mjs           # read-only report
//   node scripts/audit-legacy-image-assets.mjs --json    # machine-readable
//   node scripts/audit-legacy-image-assets.mjs --apply   # delete ORPHAN public/books files only
//
// --apply never deletes files still referenced by a Page, never touches DB rows,
// and refuses to run if the database is unreachable (can't confirm orphans).
// Remediate legacy_ungated DB records by regenerating those books.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { PrismaClient } from "../src/generated/prisma/index.js";

const { loadEnvConfig } = nextEnv;
const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnvConfig(APP_ROOT);

const PUBLIC_BOOKS_DIR = path.join(APP_ROOT, "public", "books");
const CANONICAL_KEY = /^books\/([A-Za-z0-9_-]+)\/pages\/([A-Za-z0-9_-]+)\.png$/;

function parseArgs(argv) {
  const args = { json: false, apply: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--json") args.json = true;
    else if (argv[i] === "--apply") args.apply = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

// Map a public/books file to the URL/keys that would reference it.
function fileReferences(absPath) {
  const rel = path.relative(path.join(APP_ROOT, "public"), absPath).split(path.sep).join("/");
  // imagePath references look like "/books/<...>"
  const imagePathRef = `/${rel}`;
  // storageKey fallback (local driver) reads public/<storageKey>, i.e. rel without leading slash
  const storageKeyRef = rel;
  return { imagePathRef, storageKeyRef };
}

async function collectDbState(prisma) {
  const pages = await prisma.page.findMany({
    select: {
      id: true,
      bookId: true,
      imagePath: true,
      imageStorageKey: true,
      book: { select: { status: true, isLatest: true } },
    },
  });

  const categories = { gated: [], legacy_ungated: [], none: [] };
  const referencedImagePaths = new Set();
  const referencedStorageKeys = new Set();

  for (const p of pages) {
    const gated = Boolean(p.imageStorageKey && CANONICAL_KEY.test(p.imageStorageKey));
    if (gated) {
      categories.gated.push(p);
      referencedStorageKeys.add(p.imageStorageKey);
    } else if (p.imagePath) {
      categories.legacy_ungated.push(p);
      referencedImagePaths.add(p.imagePath);
    } else {
      categories.none.push(p);
    }
    // A non-canonical storage key still references a file via raw imagePath; the
    // imagePath set above already covers display. Also track imagePath always.
    if (p.imagePath) referencedImagePaths.add(p.imagePath);
  }

  return { total: pages.length, categories, referencedImagePaths, referencedStorageKeys };
}

function classifyFiles(files, db) {
  const referenced = [];
  const orphans = [];
  for (const abs of files) {
    const { imagePathRef, storageKeyRef } = fileReferences(abs);
    const isReferenced =
      db &&
      (db.referencedImagePaths.has(imagePathRef) ||
        db.referencedStorageKeys.has(storageKeyRef));
    (isReferenced ? referenced : orphans).push(abs);
  }
  return { referenced, orphans };
}

function totalBytes(files) {
  return files.reduce((sum, f) => {
    try {
      return sum + fs.statSync(f).size;
    } catch {
      return sum;
    }
  }, 0);
}

function mib(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

async function main() {
  const args = parseArgs(process.argv);

  const files = walkFiles(PUBLIC_BOOKS_DIR);

  let db = null;
  let dbError = null;
  const prisma = new PrismaClient();
  try {
    db = await collectDbState(prisma);
  } catch (error) {
    dbError = error;
  } finally {
    await prisma.$disconnect();
  }

  const { referenced, orphans } = classifyFiles(files, db);

  if (args.json) {
    process.stdout.write(
      JSON.stringify(
        {
          dbAvailable: Boolean(db),
          db: db && {
            totalPages: db.total,
            gated: db.categories.gated.length,
            legacyUngated: db.categories.legacy_ungated.length,
            none: db.categories.none.length,
            legacyUngatedPages: db.categories.legacy_ungated.map((p) => ({
              pageId: p.id,
              bookId: p.bookId,
              imagePath: p.imagePath,
              bookStatus: p.book.status,
              isLatest: p.book.isLatest,
            })),
          },
          publicBooks: {
            totalFiles: files.length,
            totalMiB: Number(mib(totalBytes(files))),
            referencedFiles: db ? referenced.length : null,
            orphanFiles: db ? orphans.length : null,
          },
        },
        null,
        2
      ) + "\n"
    );
  } else {
    console.log("== Legacy book image asset audit (SEC-007 residual) ==\n");

    if (!db) {
      console.log("DB: UNREACHABLE — cross-reference and --apply are disabled.");
      console.log(`  (${dbError?.message?.split("\n")[0] ?? "unknown error"})\n`);
    } else {
      console.log(`DB Page records: ${db.total}`);
      console.log(`  gated (safe, via /api image route):   ${db.categories.gated.length}`);
      console.log(`  legacy_ungated (raw imagePath):        ${db.categories.legacy_ungated.length}`);
      console.log(`  none (no image):                       ${db.categories.none.length}`);
      if (db.categories.legacy_ungated.length > 0) {
        console.log("\n  Legacy ungated records (regenerate these books to migrate):");
        for (const p of db.categories.legacy_ungated.slice(0, 50)) {
          console.log(
            `    - book=${p.bookId} page=${p.id} status=${p.book.status} isLatest=${p.book.isLatest} imagePath=${p.imagePath}`
          );
        }
        if (db.categories.legacy_ungated.length > 50) {
          console.log(`    ... and ${db.categories.legacy_ungated.length - 50} more`);
        }
      }
    }

    console.log(`\npublic/books/ files: ${files.length} (${mib(totalBytes(files))} MiB)`);
    console.log("  (gitignored + untracked — never deployed; ungated only in local dev)");
    if (db) {
      console.log(`  referenced by a live Page: ${referenced.length} (${mib(totalBytes(referenced))} MiB)`);
      console.log(`  orphaned (safe to delete): ${orphans.length} (${mib(totalBytes(orphans))} MiB)`);
    }
  }

  if (args.apply) {
    if (!db) {
      console.error("\nRefusing --apply: database unreachable, cannot confirm orphans safely.");
      process.exitCode = 1;
      return;
    }
    let deleted = 0;
    for (const abs of orphans) {
      try {
        fs.rmSync(abs);
        deleted += 1;
      } catch (error) {
        console.error(`  failed to delete ${abs}: ${error.message}`);
      }
    }
    // Prune now-empty directories under public/books.
    for (const dir of fs.existsSync(PUBLIC_BOOKS_DIR)
      ? fs.readdirSync(PUBLIC_BOOKS_DIR, { withFileTypes: true })
      : []) {
      if (dir.isDirectory()) {
        const sub = path.join(PUBLIC_BOOKS_DIR, dir.name);
        if (walkFiles(sub).length === 0) fs.rmSync(sub, { recursive: true, force: true });
      }
    }
    console.log(`\nDeleted ${deleted} orphaned file(s). Referenced files were left untouched.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
