/**
 * Copies of the database, for the day it is damaged or an update goes wrong.
 *
 * `VACUUM INTO` and not a copy of the file: with write-ahead logging the latest
 * writes are in a second file, so `app.db` on its own is old at best and torn at
 * worst. This reads one consistent state while app and worker go on writing, and
 * leaves a single file that can take the place of the original.
 *
 * Without an entry point of its own on purpose. The migration imports this file,
 * and in a bundle every module believes it is the one that was started.
 */
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

import Database from "better-sqlite3";

const KEEP_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/** Our own files, finished or not. Whatever else lies there is not ours. */
const OWN_FILE = /^preisalarm-\d{4}-\d{2}-\d{2}-\d{4}[\w-]*\.db(\.part)?$/;

export interface BackupOptions {
  /** Why this copy exists, if not because it is time again. Part of the name. */
  occasion?: string;
  now?: Date;
}

/** Beside the database, so one volume holds both. */
export function resolveBackupFolder(url: string): string {
  return join(dirname(resolve(url)), "backup");
}

/** 2026-12-31-0230, in local time: it is read by a person choosing one. */
function stamp(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    two(date.getMonth() + 1),
    two(date.getDate()),
    two(date.getHours()) + two(date.getMinutes()),
  ].join("-");
}

function deleteOwnFiles(
  folder: string,
  isDue: (name: string) => boolean,
): void {
  for (const name of readdirSync(folder)) {
    if (OWN_FILE.test(name) && isDue(name)) rmSync(join(folder, name));
  }
}

/** Reads the whole copy back. One that nobody has read is only a hope. */
function check(path: string): void {
  // SQLite does not wait for the disk after VACUUM INTO.
  const file = openSync(path, "r+");
  fsyncSync(file);
  closeSync(file);

  const copy = new Database(path, { readonly: true });
  try {
    const result = copy.pragma("integrity_check", { simple: true });
    if (result !== "ok") throw new Error(`Beschädigte Kopie: ${result}`);
  } finally {
    copy.close();
  }
}

/**
 * Writes one copy into `folder` and returns its path.
 *
 * It gets its final name only when it is complete and has been read back.
 * Copies older than two weeks go afterwards, never before: as long as no new
 * one can be made, the old ones are all there is.
 */
export function backupDatabase(
  sqlite: Database.Database,
  folder: string,
  { occasion, now = new Date() }: BackupOptions = {},
): string {
  mkdirSync(folder, { recursive: true });
  deleteOwnFiles(folder, (name) => name.endsWith(".part"));

  const name = ["preisalarm", stamp(now), occasion].filter(Boolean).join("-");
  const path = join(folder, `${name}.db`);
  const unfinished = `${path}.part`;

  sqlite.prepare("VACUUM INTO ?").run(unfinished);
  check(unfinished);
  renameSync(unfinished, path);

  const oldest = now.getTime() - KEEP_FOR_MS;
  deleteOwnFiles(folder, (old) => statSync(join(folder, old)).mtimeMs < oldest);
  return path;
}
