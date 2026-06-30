#!/usr/bin/env node
/**
 * The `tribunal` binary. Supplies a filesystem- and process-backed {@link CommandIO} to the testable command
 * layer and exits with the command's status code. Spawned as a single Node process, never via a wrapper, so its
 * exit codes are reported faithfully.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type CommandIO, run } from "./commands";

const io: CommandIO = {
  argv: process.argv.slice(2),
  out(text: string): void {
    process.stdout.write(`${text}\n`);
  },
  err(text: string): void {
    process.stderr.write(`${text}\n`);
  },
  readText(path: string): string {
    return readFileSync(resolve(path), "utf8");
  },
  readJson(path: string): unknown {
    return JSON.parse(readFileSync(resolve(path), "utf8"));
  },
  writeJson(path: string, value: unknown): void {
    writeFileSync(resolve(path), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  },
};

run(io)
  .then((code) => {
    process.exit(code);
  })
  .catch((error: unknown) => {
    process.stderr.write(`fatal: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(2);
  });
