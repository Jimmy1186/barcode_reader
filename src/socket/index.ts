import { io, Socket } from 'socket.io-client';
let socket: Socket;
import { fromEventPattern, share, shareReplay, tap } from 'rxjs';

export function init() {
  const url = 'ws://127.0.0.1:4000/peripheral/barcode';
  socket = io(url, {
    // secure: true,
    // rejectUnauthorized: false,
    reconnection: true, // Enable auto-reconnect
    reconnectionAttempts: 0, // Unlimited retries
    reconnectionDelay: 2000,
  });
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
  socket.emit('heartbeat', payload);
}