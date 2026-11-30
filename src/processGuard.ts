import { error } from './log';
import { LOG_LEVEL, Logger } from './log/logger';

const describe = (err: unknown) =>
  err instanceof Error ? err.stack ?? err.message : String(err);

export function installProcessGuards(): void {
  // 終端機或 pipe 被關閉時，console 輸出會觸發 EPIPE，不應讓服務 crash
  process.stdout.on('error', () => undefined);
  process.stderr.on('error', () => undefined);

  process.on('unhandledRejection', (reason) => {
    Logger.log(LOG_LEVEL.ERROR, `Unhandled rejection: ${describe(reason)}`);
  });

  // 狀態已不可信，留下紀錄後結束，交由 pm2 重啟
  process.on('uncaughtException', (err) => {
    error('未預期的錯誤，程式即將結束');
    Logger.log(LOG_LEVEL.ERROR, `Uncaught exception: ${describe(err)}`);
    setTimeout(() => process.exit(1), 500); // 等 log 寫入檔案
  });
}
