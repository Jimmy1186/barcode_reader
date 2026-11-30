import fs from 'fs';
import os from 'os';
import path from 'path';
import { error } from './log';

const LOCK_FILE = path.join(os.tmpdir(), 'barcode_reader.lock');

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM 代表程序存在，只是屬於其他使用者
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
};

// 程序啟動時間（/proc/<pid>/stat 第 22 欄），用來辨識 PID 是否已被其他程式重用
const getStartTime = (pid: number): string => {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf-8');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? '';
  } catch {
    return '';
  }
};

const readLock = (): { pid: number; startTime: string } => {
  try {
    const [pid, startTime = ''] = fs
      .readFileSync(LOCK_FILE, 'utf-8')
      .trim()
      .split(' ');
    return { pid: Number(pid), startTime };
  } catch {
    return { pid: 0, startTime: '' };
  }
};

export function acquireSingleInstanceLock(): void {
  const { pid, startTime } = readLock();

  if (pid && pid !== process.pid && isProcessAlive(pid)) {
    const currentStartTime = getStartTime(pid);
    const pidReused =
      startTime && currentStartTime && startTime !== currentStartTime;

    if (!pidReused) {
      error(`程式已在執行中 (PID: ${pid})，拒絕重複啟動`);
      process.exit(1);
    }
  }

  fs.writeFileSync(
    LOCK_FILE,
    `${process.pid} ${getStartTime(process.pid)}`.trim(),
  );

  const releaseLock = () => {
    try {
      if (readLock().pid === process.pid) fs.unlinkSync(LOCK_FILE);
    } catch {
      // lock file already gone
    }
  };

  process.on('exit', releaseLock);
  process.on('SIGINT', () => process.exit());
  process.on('SIGTERM', () => process.exit());
}
