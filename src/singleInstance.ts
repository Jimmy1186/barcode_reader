import fs from 'fs';
import os from 'os';
import path from 'path';
import { error } from './log';

const LOCK_FILE = path.join(os.tmpdir(), 'barcode_reader.lock');

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export function acquireSingleInstanceLock(): void {
  if (fs.existsSync(LOCK_FILE)) {
    const existingPid = Number(fs.readFileSync(LOCK_FILE, 'utf-8').trim());

    if (existingPid && isProcessAlive(existingPid)) {
      error(`程式已在執行中 (PID: ${existingPid})，拒絕重複啟動`);
      process.exit(1);
    }
  }

  fs.writeFileSync(LOCK_FILE, String(process.pid));

  const releaseLock = () => {
    try {
      if (fs.readFileSync(LOCK_FILE, 'utf-8').trim() === String(process.pid)) {
        fs.unlinkSync(LOCK_FILE);
      }
    } catch {
      // lock file already gone
    }
  };

  process.on('exit', releaseLock);
  process.on('SIGINT', () => process.exit());
  process.on('SIGTERM', () => process.exit());
}
