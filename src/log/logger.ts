import chalk from 'chalk';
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
  filename: './logs/%DATE%.log',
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
