import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function holdBalanceLock(lockPath, label, owner) {
  mkdirSync(dirname(lockPath), { recursive: true });
  let lock;
  try {
    lock = openSync(lockPath, "wx");
  } catch (error) {
    if (error.code === "EEXIST")
      throw new Error(`${label} is locked: ${lockPath}. Verify its owner before recovery.`, { cause: error });
    throw error;
  }

  process.once("exit", () => {
    try {
      // Recovery may have replaced the lock while this process was running.
      const owned = fstatSync(lock);
      const current = lstatSync(lockPath);
      if (current.dev === owned.dev && current.ino === owned.ino) unlinkSync(lockPath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    } finally {
      closeSync(lock);
    }
  });
  writeFileSync(lock, JSON.stringify({ pid: process.pid, owner }));
}
