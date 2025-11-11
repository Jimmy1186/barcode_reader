import net, { Socket } from 'net';
import { LOG_LEVEL, Logger } from './log/logger';
import { Subject } from 'rxjs';

export class SRXScanner {
  private client: Socket;
  private isConnected = false;
  private readerId: string;
  private ip: string;
  private port: number;
  private reconnectDelay = 5000; // ms
  private reconnectTimer?: NodeJS.Timeout;
  public $onData: Subject<string> = new Subject();

  constructor(readerId: string, ip: string, port: number) {
    this.readerId = readerId;
    this.ip = ip;
    this.port = port;
    this.client = new net.Socket();
  }

  public connect(): void {
    this.client.connect(this.port, this.ip, () => {
      this.isConnected = true;
      Logger.log(
        LOG_LEVEL.VERBOSE,
        `Connected to SR-X at ${this.ip}:${this.port}`,
      );
      // Clear any reconnect timer if connected successfully
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    });

    this.client.on('data', async (data: Buffer) => {
      const msg = data.toString().trim();
      //EXAMPLE DATA
      //KC18502011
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
      this.isConnected = false;
      Logger.log(LOG_LEVEL.WARN, 'SR-X Connection closed');
      this.handleDisconnect();
    });
  }

  private handleDisconnect() {
    this.isConnected = false;
    if (this.reconnectTimer) return; // Avoid duplicate timers

    this.reconnectTimer = setTimeout(() => {
      Logger.log(
        LOG_LEVEL.WARN,
        `Reconnecting to SR-X ${this.ip}:${this.port}...`,
      );
      this.client.removeAllListeners(); // Clean up old listeners
      this.client = new net.Socket();
      this.connect();
    }, this.reconnectDelay);
  }

  public disconnect(): void {
    if (this.isConnected) {
      this.client.end();
      this.isConnected = false;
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
