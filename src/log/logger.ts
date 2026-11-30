import chalk from 'chalk';
import * as path from 'path';
import * as os from 'os';
import { createLogger, transports, format } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

export const LOG_LEVEL = {
  ERROR: 'error',
  WARN: 'warn',
  INFO: 'info',
  VERBOSE: 'verbose',
  DEBUG: 'debug',
  SILLY: 'silly',
};

export const kenmec_file_path =
  os.homedir() + (os.platform() == 'win32' ? '\\kenmec' : '/kenmec');
export const kenmecDataPath = path.join(kenmec_file_path, '_data');
export const kenmecDBBackUpPath = path.join(kenmec_file_path, 'DB_backup');
export const kenmecLogs = path.join(kenmec_file_path, '_logs');

const getPath = (fileName) => {
  const time = new Date();
  const date = `${time.getFullYear()}-${time.getMonth() + 1}-${time.getDate()}`;
  return path.join(kenmecLogs, `/${fileName}/%DATE%.log`);
};

const standardAnsiFormatter = () => {
  const formatter = (input: {
    timestamp: string;
    level: string;
    message: string;
  }) => {
    return `${chalk.blue(input.timestamp)} ${chalk.bgYellow(
      input.level.toUpperCase(),
    )} ${chalk.gray(input.message)}`;
  };
  return formatter;
};

const plainTextFormatter = () => {
  return format.printf((info) => {
    return `${info.timestamp} ${info.level.toUpperCase()} ${info.message}`;
  });
};

const dailyReport: DailyRotateFile = new DailyRotateFile({
  filename: getPath('barcode_reader'),
  datePattern: 'YYYY-MM-DD-HH',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '14d',
  format: format.combine(
    format.metadata(),
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    plainTextFormatter(),
  ),
});

export const Logger = createLogger({
  level: LOG_LEVEL.INFO,
  transports: [
    dailyReport,
    new transports.Console({
      format: format.combine(
        format.metadata(),
        format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        format.printf(standardAnsiFormatter()),
      ),
    }),
  ],
});

// 沒有監聽 error 時，磁碟滿或無寫入權限會讓整個服務 crash
let lastTransportErrorAt = 0;
const onTransportError = (err: Error) => {
  const now = Date.now();
  if (now - lastTransportErrorAt < 60 * 1000) return;
  lastTransportErrorAt = now;
  console.error(`[Logger] 寫入 log 失敗: ${err?.message ?? err}`);
};
Logger.on('error', onTransportError);
dailyReport.on('error', onTransportError);

// 檔案串流的錯誤不會轉發到 transport，需直接監聽底層串流。
// 發生後檔案 log 會暫停，到下個整點切換新檔時恢復；Console 不受影響。
(
  dailyReport as unknown as { logStream?: NodeJS.EventEmitter }
).logStream?.on('error', onTransportError);
