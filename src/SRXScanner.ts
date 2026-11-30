import net, { Socket } from 'net';
import { LOG_LEVEL, Logger } from './log/logger';
import { BehaviorSubject, Subject } from 'rxjs';

const CR_LF_OR_FRAME = /[\r\n\x02\x03]+/;
const PROBE_REPLY = /^(OK|ER),NUM\b/;
const MAX_BUFFER_LENGTH = 64 * 1024;
// 斷線期間每隔幾次重試才記一次 log，避免長時間斷線洗版
const LOG_EVERY_N_ATTEMPTS = 12;

export class SRXScanner {
  private client?: Socket;
  private isConnected = false;
  private stopped = true;
  private readerId: string;
  private ip: string;
  port: number;

  private reconnectDelay = 5000;
  private connectTimeout = 5000;
  private keepAliveDelay = 10000;
  // 以 NUM 指令（唯讀）確認 SR-X 是否存活
  private probeInterval = 10000;
  private probeTimeout = 30000;
  // 資料沒有結尾符號時，閒置多久視為一筆完整資料
  private idleFlushDelay = 100;

  private reconnectTimer?: NodeJS.Timeout;
  private connectTimer?: NodeJS.Timeout;
  private probeTimer?: NodeJS.Timeout;
  private flushTimer?: NodeJS.Timeout;

  private buffer = '';
  private lastRxAt = 0;
  // 此機台曾回應過 NUM 才啟用逾時判斷，不回應的機台不會被誤判斷線
  private probeSupported = false;
  private failedAttempts = 0;

  public $onData: Subject<string> = new Subject();
  // 新增狀態 Subject，預設為 false
  public $status: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    false,
  );

  constructor(readerId: string, ip: string, port: number) {
    this.readerId = readerId;
    this.ip = ip;
    this.port = port;
  }

  public get readerInfo() {
    return { readerId: this.readerId, ip: this.ip, port: this.port };
  }

  private get label() {
    return `SR-X ${this.readerId} (${this.ip}:${this.port})`;
  }

  public connect(): void {
    this.stopped = false;
    if (this.client || this.reconnectTimer) return; // 連線中或已排定重連
    this.openSocket();
  }

  private openSocket(): void {
    const socket = new net.Socket();
    this.client = socket;
    this.buffer = '';

    socket.setNoDelay(true);
    socket.setKeepAlive(true, this.keepAliveDelay);

    socket.on('connect', () => {
      clearTimeout(this.connectTimer);
      this.isConnected = true;
      this.failedAttempts = 0;
      this.lastRxAt = Date.now();
      Logger.log(LOG_LEVEL.INFO, `Connected to ${this.label}`);
      this.startProbe(socket);
      this.$status.next(true); // 廣播連線成功
    });

    socket.on('data', (data: Buffer) => this.handleData(data));

    // error 之後 Node 一定會再發 close，重連統一由 close 處理
    socket.on('error', (err: Error) => {
      if (this.shouldLogFailure()) {
        Logger.log(
          LOG_LEVEL.ERROR,
          `${this.label} TCP Error: ${err.message || err}`,
        );
      }
    });

    socket.on('close', () => this.handleClose(socket));

    this.connectTimer = setTimeout(() => {
      socket.destroy(new Error('connect timeout'));
    }, this.connectTimeout);

    try {
      socket.connect(this.port, this.ip);
    } catch (err) {
      // 例如 port 設定錯誤會同步 throw
      socket.destroy(err as Error);
    }
  }

  private shouldLogFailure(): boolean {
    return this.failedAttempts % LOG_EVERY_N_ATTEMPTS === 0;
  }

  private handleClose(socket: Socket): void {
    if (this.client !== socket) return;

    clearTimeout(this.connectTimer);
    clearInterval(this.probeTimer);
    this.flushBuffer();
    this.client = undefined;

    if (this.isConnected) {
      this.isConnected = false;
      Logger.log(LOG_LEVEL.WARN, `${this.label} Connection closed`);
      this.$status.next(false); // 廣播斷線
    }

    if (this.stopped) return;

    if (this.shouldLogFailure()) {
      Logger.log(
        LOG_LEVEL.WARN,
        `${this.label} reconnecting every ${this.reconnectDelay}ms ` +
          `(failed attempts: ${this.failedAttempts})`,
      );
    }
    this.failedAttempts += 1;

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.openSocket();
    }, this.reconnectDelay);
  }

  /**
   * 拔網路線、SR-X 斷電時不會收到 FIN/RST。尚有未確認的封包時 TCP keepalive
   * 也不會作用（Linux 可能要 15 分鐘以上才發現），所以另外用指令確認。
   */
  private startProbe(socket: Socket): void {
    clearInterval(this.probeTimer);
    this.probeTimer = setInterval(() => {
      if (
        this.probeSupported &&
        Date.now() - this.lastRxAt > this.probeTimeout
      ) {
        socket.destroy(new Error('no response from scanner'));
        return;
      }
      if (socket.writable) socket.write('NUM\r');
    }, this.probeInterval);
  }

  // TCP 是串流：一次 data 事件可能是半筆或多筆資料，需自行切割
  private handleData(data: Buffer): void {
    this.lastRxAt = Date.now();
    clearTimeout(this.flushTimer);

    const parts = (this.buffer + data.toString()).split(CR_LF_OR_FRAME);
    this.buffer = parts.pop() ?? '';
    parts.forEach((line) => this.emitLine(line));

    if (this.buffer.length > MAX_BUFFER_LENGTH) {
      Logger.log(LOG_LEVEL.WARN, `${this.label} oversized data discarded`);
      this.buffer = '';
    }
    if (this.buffer) {
      this.flushTimer = setTimeout(
        () => this.flushBuffer(),
        this.idleFlushDelay,
      );
    }
  }

  private flushBuffer(): void {
    clearTimeout(this.flushTimer);
    const rest = this.buffer;
    this.buffer = '';
    this.emitLine(rest);
  }

  private emitLine(line: string): void {
    const msg = line.trim();
    if (!msg) return;

    if (PROBE_REPLY.test(msg)) {
      this.probeSupported = true;
      return;
    }

    Logger.log(LOG_LEVEL.INFO, `${this.readerId}: ${msg}`);
    this.$onData.next(msg);
  }

  public disconnect(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.client?.destroy();
  }

  private sendCommand(cmd: string): void {
    // 未連線時不可寫入：Node 會暫存起來，重連後才送出過期的指令
    if (!this.isConnected || !this.client?.writable) {
      Logger.log(
        LOG_LEVEL.WARN,
        `${this.label} not connected, command dropped: ${cmd}`,
      );
      return;
    }
    const message = cmd.endsWith('\r') ? cmd : cmd + '\r';
    Logger.log(LOG_LEVEL.DEBUG, message.replace('\r', '\\r'));
    this.client.write(message);
  }

  // ===== Common SR-X Commands =====
  public getVersion() {
    this.sendCommand('VER');
  }
  public singleRead() {
    this.sendCommand('RDS');
  }
  public startContinuous() {
    this.sendCommand('LON');
  }
  public stopContinuous() {
    this.sendCommand('LOFF');
  }
  public resetScanner() {
    this.sendCommand('RSR');
  }
  public getParam(param: string) {
    this.sendCommand(`GET,${param}`);
  }
  public setParam(param: string, value: string) {
    this.sendCommand(`SET,${param},${value}`);
  }
}
