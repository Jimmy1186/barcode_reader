import { Subject, filter, interval } from 'rxjs';
import * as SOCKET from './socket';
import { error, success } from './log';
import { LOG_LEVEL, Logger } from './log/logger';
import { SRXScanner } from './SRXScanner';
import { READERS } from './validate';
import { DailyExcelWriter } from './log/DailyExcelWriter';
import { acquireSingleInstanceLock } from './singleInstance';
import { installProcessGuards } from './processGuard';
import os from 'os';

const home = os.homedir();
const MAX_RETRY = 10;

async function bootstrap() {
  installProcessGuards();
  acquireSingleInstanceLock();

  Logger.info('==========================================');
  Logger.info('🚀 BARCODE READER 服務啟動中...');
  Logger.info('==========================================');
  const writer = new DailyExcelWriter(`${home}/Desktop/barcode_log`);
  let countTryTime = 0;
  const latestReadData = new Subject<string>();
  let skipBuffer = false;

  const resetSkipBuffer = () => {
    setTimeout(() => {
      skipBuffer = false;
      console.log('[Buffer] Reset - ready to accept new data');
    }, 1000 * 60 * 2);
  };

  const record = async (
    barcode: string,
    retryCount: number,
    isSuccess: boolean,
  ) => {
    countTryTime = 0;
    skipBuffer = true;
    // 先排定解除，確保寫檔失敗時不會永遠停止紀錄
    resetSkipBuffer();
    try {
      await writer.appendRow(barcode, retryCount, isSuccess);
    } catch (err) {
      Logger.log(LOG_LEVEL.ERROR, `Excel 寫入失敗: ${err}`);
    }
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

  const scanners: SRXScanner[] = [];

  READERS.forEach(({ readerId, ip, port }) => {
    const scanner = new SRXScanner(readerId, ip, port);
    scanner.connect();
    scanners.push(scanner);

    scanner.$onData.subscribe((msg) => {
      latestReadData.next(msg);
      SOCKET.sendData(msg);
    });

    SOCKET.reqLon$.subscribe(() => {
      scanner.startContinuous();
    });
  });

  interval(1000).subscribe(() => {
    const scannerStatuses = scanners.map((s) => ({
      readerId: s.readerInfo.readerId,
      connected: true,
    }));
    SOCKET.sendHeartbeat({
      timestamp: Date.now(),
      scanners: scannerStatuses,
    });
  });

  latestReadData.pipe(filter(() => !skipBuffer)).subscribe(async (data) => {
    const isDateString = /^\d{4}\/\d{2}\/\d{2}$/.test(data);
    // 2 英文 + 8 碼: 前 7 碼數字, 最後一碼數字或英文 (KC12345678 / KC1234567A)
    const isValidBarcode = /^[A-Za-z]{2}\d{7}[\dA-Za-z]$/.test(data);
    const isValid = isValidBarcode && !isDateString;

    if (isValid) {
      console.log(`[Scan] Valid barcode received: ${data}`);
      const retryCount = countTryTime;
      await record(data, retryCount, true);
      return;
    }

    console.log(`[Scan] Invalid data: ${data}`);
    countTryTime += 1;

    if (countTryTime > MAX_RETRY) {
      console.log('[Scan] Max retry attempts reached');
      await record('', MAX_RETRY, false);
    }
  });
}

void bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal error:', err);
  process.exit(1);
});
