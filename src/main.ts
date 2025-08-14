import { fromEventPattern, interval, share } from 'rxjs';
import * as SOCKET from './socket';
import { error, success } from './log';
import { LOG_LEVEL, Logger } from './log/logger';
import { SRXScanner } from './SRXScanner';
import { READERS } from './validate';

async function bootstrap() {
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
    // scanner.getVersion();
  });
  // scanner.getVersion();
  // scanner.singleRead();
  // scanner.startContinuous();
  // scanner.stopContinuous();
  // scanner.disconnect();
}

void bootstrap();
