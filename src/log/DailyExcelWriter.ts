import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';

interface RowData {
  timestamp: string;
  barcode: string;
  retryCount: number;
  status: 'success' | 'failure';
}

export class DailyExcelWriter {
  private workbook: XLSX.WorkBook | null = null;
  private worksheet: XLSX.WorkSheet | null = null;
  private currentDate: string = '';
  private filePath: string = '';
  private logDirectory: string = './logs';
  private rowIndex: number = 2; // Start from row 2 (row 1 is header)

  constructor(logDirectory?: string) {
    if (logDirectory) {
      this.logDirectory = logDirectory;
    }
    this.ensureLogDirectory();
    this.initializeWorkbook();
  }

  /**
   * Ensures the log directory exists
   */
  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.logDirectory)) {
      fs.mkdirSync(this.logDirectory, { recursive: true });
      console.log(`[Excel] Created log directory: ${this.logDirectory}`);
    }
  }

  /**
   * Gets the current date in YYYY-MM-DD format
   */
  private getCurrentDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * Gets the file path for today's log
   */
  private getFilePath(): string {
    const date = this.getCurrentDate();
    return path.join(this.logDirectory, `scan-log-${date}.xlsx`);
  }

  /**
   * Initializes or loads the workbook for today
   */
  private initializeWorkbook(): void {
    const today = this.getCurrentDate();
    const filePath = this.getFilePath();

    // Check if we need to create a new workbook (new day or first run)
    if (this.currentDate !== today) {
      this.currentDate = today;
      this.filePath = filePath;
      this.rowIndex = 2;

      // Try to load existing file for today
      if (fs.existsSync(filePath)) {
        console.log(`[Excel] Loading existing file: ${filePath}`);
        try {
          const fileBuffer = fs.readFileSync(filePath);
          this.workbook = XLSX.read(fileBuffer, { type: 'buffer' });
          this.worksheet = this.workbook.Sheets[this.workbook.SheetNames[0]];

          // Find the next available row
          this.rowIndex = this.findNextEmptyRow();
          console.log(`[Excel] Loaded workbook, next row: ${this.rowIndex}`);
        } catch (error) {
          console.error(`[Excel] Error loading existing file: ${error}`);
          this.backupUnreadableFile();
          this.createNewWorkbook();
        }
      } else {
        console.log(`[Excel] Creating new workbook: ${filePath}`);
        this.createNewWorkbook();
      }
    }
  }

  /**
   * Moves an unreadable file aside so the new workbook never overwrites it
   */
  private backupUnreadableFile(): void {
    const backupPath = `${this.filePath}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(this.filePath, backupPath);
      console.error(`[Excel] Unreadable file kept at: ${backupPath}`);
    } catch (error) {
      console.error(`[Excel] Error backing up unreadable file: ${error}`);
    }
  }

  /**
   * Creates a new workbook with headers
   */
  private createNewWorkbook(): void {
    this.workbook = XLSX.utils.book_new();

    // Create worksheet with headers
    const headers = [['Timestamp', 'Barcode', 'Retry Count', 'Status']];
    this.worksheet = XLSX.utils.aoa_to_sheet(headers);

    // Set column widths
    this.worksheet['!cols'] = [
      { wch: 20 }, // Timestamp
      { wch: 15 }, // Barcode
      { wch: 12 }, // Retry Count
      { wch: 10 }, // Status
    ];

    XLSX.utils.book_append_sheet(this.workbook, this.worksheet, 'Scan Log');
    this.rowIndex = 2;

    // Save the new file immediately
    this.saveWorkbook();
  }

  /**
   * Finds the next empty row in the worksheet
   */
  private findNextEmptyRow(): number {
    if (!this.worksheet) return 2;

    let row = 2;
    while (this.worksheet[`A${row}`]) {
      row++;
    }
    return row;
  }

  /**
   * Saves the workbook to disk
   */
  private saveWorkbook(): void {
    if (!this.workbook || !this.worksheet) {
      console.error('[Excel] Cannot save: workbook or worksheet is null');
      return;
    }

    try {
      // Ensure the workbook has the worksheet
      if (!this.workbook.Sheets['Scan Log']) {
        XLSX.utils.book_append_sheet(this.workbook, this.worksheet, 'Scan Log');
      }

      this.ensureLogDirectory();

      // Write to a temp file then rename, so a crash or power loss
      // mid-write cannot leave a half-written log behind
      const tmpPath = `${this.filePath}.tmp`;
      const content = XLSX.write(this.workbook, {
        type: 'buffer',
        bookType: 'xlsx',
      });
      const fd = fs.openSync(tmpPath, 'w');
      try {
        fs.writeFileSync(fd, content);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmpPath, this.filePath);
      console.log(
        `[Excel] Saved to: ${this.filePath} (row ${this.rowIndex - 1})`,
      );
    } catch (error) {
      console.error(`[Excel] Error saving workbook: ${error}`);
    }
  }

  /**
   * Appends a row to the Excel file
   */
  public async appendRow(
    barcode: string,
    retryCount: number,
    isSuccess: boolean,
  ): Promise<void> {
    // Check if we need to create a new workbook (new day)
    this.initializeWorkbook();

    if (!this.worksheet) {
      console.error('[Excel] Worksheet not initialized');
      return;
    }

    const timestamp = new Date().toLocaleString();
    const status = isSuccess ? 'success' : 'failure';

    // Add data to cells
    const cellA = `A${this.rowIndex}`;
    const cellB = `B${this.rowIndex}`;
    const cellC = `C${this.rowIndex}`;
    const cellD = `D${this.rowIndex}`;

    this.worksheet[cellA] = { t: 's', v: timestamp };
    this.worksheet[cellB] = { t: 's', v: barcode };
    this.worksheet[cellC] = { t: 'n', v: retryCount };
    this.worksheet[cellD] = { t: 's', v: status };

    // Update worksheet range (decode_range is 0-based, rowIndex is 1-based)
    const range = XLSX.utils.decode_range(this.worksheet['!ref'] || 'A1');
    if (this.rowIndex - 1 > range.e.r) {
      range.e.r = this.rowIndex - 1;
      this.worksheet['!ref'] = XLSX.utils.encode_range(range);
    }

    console.log(
      `[Excel] Appending row ${this.rowIndex}: ${timestamp} | ${barcode} | ${retryCount} | ${status}`,
    );

    // Increment row index
    this.rowIndex++;

    // Save immediately
    this.saveWorkbook();
  }

  /**
   * Gets the current file path
   */
  public getCurrentFilePath(): string {
    return this.filePath;
  }

  /**
   * Gets the current row index
   */
  public getCurrentRowIndex(): number {
    return this.rowIndex;
  }

  /**
   * Forces a save of the current workbook
   */
  public forceSave(): void {
    this.saveWorkbook();
  }
}
