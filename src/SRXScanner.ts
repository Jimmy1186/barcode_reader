import net, { Socket } from 'net';
import { LOG_LEVEL, Logger } from './log/logger';
import { BehaviorSubject, Subject } from 'rxjs';

export class SRXScanner {
  private client: Socket;
  private isConnected = false;
  private readerId: string;
  private ip: string;
  port: number;
  private reconnectDelay = 5000;
  private reconnectTimer?: NodeJS.Timeout;

  public $onData: Subject<string> = new Subject();
  // 新增狀態 Subject，預設為 false
  public $status: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    false,
  );

  constructor(readerId: string, ip: string, port: number) {
    this.readerId = readerId;
    this.ip = ip;
    this.port = port;
    this.client = new net.Socket();
  }

  public get readerInfo() {
    return { readerId: this.readerId, ip: this.ip, port: this.port };
  }

  public connect(): void {
    this.client.connect(this.port, this.ip, () => {
      this.isConnected = true;
      this.$status.next(true); // 廣播連線成功
      Logger.log(
        LOG_LEVEL.VERBOSE,
        `Connected to SR-X at ${this.ip}:${this.port}`,
      );
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    });

    this.client.on('data', async (data: Buffer) => {
      const msg = data.toString().trim();
      Logger.log(LOG_LEVEL.INFO, {
        message: `${this.readerId}: ${msg}`,
      });
      this.$onData.next(msg);
    });

    this.client.on('error', (err: Error) => {
      Logger.log(LOG_LEVEL.ERROR, `SR-X TCP Error: ${err.message}`);
      this.handleDisconnect();
    });

    this.client.on('close', () => {
      this.handleDisconnect();
    });
  }

  private handleDisconnect() {
    if (this.isConnected) {
      this.isConnected = false;
      this.$status.next(false); // 廣播斷線
      Logger.log(LOG_LEVEL.WARN, 'SR-X Connection closed');
    }

    if (this.reconnectTimer) return;

    this.reconnectTimer = setTimeout(() => {
      Logger.log(
        LOG_LEVEL.WARN,
        `Reconnecting to SR-X ${this.ip}:${this.port}...`,
      );
      this.client.removeAllListeners();
      this.client = new net.Socket();
      this.connect();
    }, this.reconnectDelay);
  }

  public disconnect(): void {
    if (this.isConnected) {
      this.client.end();
      this.isConnected = false;
      this.$status.next(false);
    }
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
  }

  private sendCommand(cmd: string): void {
    // if (!this.isConnected) {
    //   Logger.log(LOG_LEVEL.ERROR, 'Not connected to SR-X');
    //   return;
    // }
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
