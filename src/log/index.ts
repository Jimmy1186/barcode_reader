import chalk from 'chalk';
import moment from 'moment';

export const warning = (message: string) => {
  console.log(
    chalk.bgHex('#e67a00').white(message),
    chalk.yellow(moment().format('YYYY MMMM Do, h:mm:ss')),
  );
};

export const info = (message: string) => {
  console.log(
    chalk.bgHex('#002569').white(message),
    chalk.blue(moment().format('YYYY MMMM Do, h:mm:ss')),
  );
};

export const success = (message: string) => {
  console.log(
    chalk.bgHex('#006957').white(message),
    chalk.greenBright(moment().format('YYYY MMMM Do, h:mm:ss')),
  );
};

export const error = (message: string) => {
  console.log(
    chalk.bgHex('#690000').white(message),
    chalk.redBright(moment().format('YYYY MMMM Do, h:mm:ss')),
  );
};

export const resultMsg = (status: string, error: string, other: string) => {
  console.log(chalk.gray('------回傳值------'));
  console.log(chalk.bgGray.white('狀態'), chalk.gray(status));
  console.log(chalk.bgGray.white('錯誤'), chalk.gray(error));
  console.log(chalk.bgGray.white('其他'), chalk.gray(other));
  console.log(chalk.gray('------------------'));
};
