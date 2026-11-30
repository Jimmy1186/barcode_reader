import { io, Socket } from 'socket.io-client';
import { fromEventPattern, share } from 'rxjs';
import { LOG_LEVEL, Logger } from '../log/logger';

const RECONNECT_DELAY = 2000;
const CONNECT_ERROR_LOG_INTERVAL = 60 * 1000;

let socket: Socket;
let manualReconnectTimer: NodeJS.Timeout | undefined;

export function init() {
  const url = 'ws://127.0.0.1:4000/peripheral/barcode';
  let lastErrorLogAt = 0;

  socket = io(url, {
    // secure: true,
    // rejectUnauthorized: false,
    reconnection: true, // Enable auto-reconnect
    reconnectionAttempts: Infinity, // Unlimited retries
    reconnectionDelay: RECONNECT_DELAY,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    lastErrorLogAt = 0;
  });

  socket.on('disconnect', (reason) => {
    Logger.log(LOG_LEVEL.WARN, `交管斷線原因: ${reason}`);
    reconnectIfInactive();
  });

  socket.on('connect_error', (err) => {
    const now = Date.now();
    if (now - lastErrorLogAt >= CONNECT_ERROR_LOG_INTERVAL) {
      lastErrorLogAt = now;
      Logger.log(LOG_LEVEL.ERROR, `交管連線失敗: ${err.message}`);
    }
    reconnectIfInactive();
  });
}

/**
 * 由 server 主動斷線（io server disconnect）或拒絕連線時，
 * socket.io 不會自動重連，必須手動 connect()。
 */
function reconnectIfInactive() {
  if (socket.active || manualReconnectTimer) return;
  manualReconnectTimer = setTimeout(() => {
    manualReconnectTimer = undefined;
    socket.connect();
  }, RECONNECT_DELAY);
}

export const connect$ = fromEventPattern<never>((next) =>
  socket.on('connect', next),
).pipe(share());

export const disconnect$ = fromEventPattern<string>((next) =>
  socket.on('disconnect', next),
).pipe(share());

export function sendData(msg: string) {
  socket.volatile.emit('read-data', { data: msg, isReal: true });
}

export const reqLon$ = fromEventPattern<string>((next) =>
  socket.on('LON', next),
).pipe(share());

export function sendHeartbeat(payload: {
  timestamp: number;
  scanners: { readerId: string; connected: boolean }[];
}) {
  // volatile：斷線時直接丟棄，避免心跳無限堆積在記憶體並於重連後一次灌出
  socket.volatile.emit('heartbeat', payload);
}
