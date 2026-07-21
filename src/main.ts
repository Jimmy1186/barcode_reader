// Improved bootstrap with proper error handling
import { BehaviorSubject, filter, interval, map } from 'rxjs';
import * as SOCKET from './socket';
import { error, success } from './log';
import { LOG_LEVEL, Logger } from './log/logger';
import { SRXScanner } from './SRXScanner';
import { READERS } from './validate';
import { DailyExcelWriter } from './log/DailyExcelWriter';
import os from 'os';

const home = os.homedir();

async function bootstrap() {
  const writer = new DailyExcelWriter(`${home}/Desktop/barcode_log`);
  let countTryTime = 0;
  let latestReadData = new BehaviorSubject('');
  let skipBuffer = false;

  const resetSkipBuffer = () => {
    setTimeout(() => {
      skipBuffer = false;
      console.log('[Buffer] Reset - ready to accept new data');
    }, 1000 * 60 * 2);
  };

  SOCKET.init();
  SOCKET.connect$.subscribe(() => {
    success('交管連線');
    Logger.log(LOG_LEVEL.INFO, '交管連線');
  });

  SOCKET.disconnect$.subscribe(() => {
    error('交管斷線');
    Logger.log(LOG_LEVEL.ERROR, '交管斷線');
  });

  READERS.forEach(({ readerId, ip, port }) => {
    const scanner = new SRXScanner(readerId, ip, port);
    scanner.connect();

    scanner.$onData.subscribe((msg) => {
      latestReadData.next(msg);
      SOCKET.sendData(msg);
    });

    SOCKET.reqLon$.subscribe(() => {
      scanner.startContinuous();
    });
  });

  latestReadData.pipe(filter(() => !skipBuffer)).subscribe(async (data) => {
    const isDateString = /^\d{4}\/\d{2}\/\d{2}$/.test(data);
    const isValidBarcode = /^[A-Za-z]{2}\d{8}$/.test(data);
    countTryTime += 1;

    if (countTryTime > 10) {
      console.log('[Scan] Max retry attempts reached');
      await writer.appendRow('', 10, false);
      countTryTime = 0;
      skipBuffer = true;
      resetSkipBuffer();
      return;
    }

    if (
      data === 'ERROR' ||
      data === 'null' ||
      !data ||
      data.length !== 10 ||
      isDateString ||
      !isValidBarcode
    ) {
      console.log(`[Scan] Invalid data: ${data}`);
      return;
    }

    console.log(`[Scan] Valid barcode received: ${data}`);
    countTryTime = 0;
    skipBuffer = true;
    await writer.appendRow(data, countTryTime, true);
    resetSkipBuffer();
  });

  // interval(3000)
  //   .pipe(
  //     filter(() => !skipBuffer),
  //     map((index) => `TEST-${index}`),
  //   )
  //   .subscribe(async (data) => {
  //     console.log(`[Test] Writing test data: ${data}`);
  //     await writer.appendRow(data, 0, true);
  //     console.log(`[Test] Current file: ${writer.getCurrentFilePath()}`);
  //     console.log(`[Test] Current row: ${writer.getCurrentRowIndex()}`);
  //   });
}

void bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal error:', err);
  process.exit(1);
});
