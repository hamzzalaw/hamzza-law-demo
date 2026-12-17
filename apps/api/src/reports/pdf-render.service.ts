import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * تحويل HTML إلى PDF عن طريق Chrome المثبّت على السيرفر (headless print-to-pdf).
 * مفيش مكتبة PDF خارجية، والنص العربي بيطلع صح لأن Chrome بيرسمه بنفس محرك المتصفح.
 */
@Injectable()
export class PdfRenderService {
  private readonly logger = new Logger('Pdf');

  async fromHtml(html: string): Promise<Buffer> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hamzza-pdf-'));
    const htmlPath = path.join(dir, `${randomUUID()}.html`);
    const pdfPath = path.join(dir, `${randomUUID()}.pdf`);
    await fs.writeFile(htmlPath, html, 'utf8');
    const chrome = process.env.CHROME_BIN ?? 'google-chrome';
    try {
      await new Promise<void>((resolve, reject) => {
        execFile(
          chrome,
          [
            '--headless=new',
            '--disable-gpu',
            '--no-sandbox',
            '--no-pdf-header-footer',
            '--print-to-pdf-no-header',
            `--print-to-pdf=${pdfPath}`,
            `file://${htmlPath}`,
          ],
          { timeout: 45000 },
          (err, _stdout, stderr) => {
            if (err) reject(new Error(stderr || err.message));
            else resolve();
          },
        );
      });
      return await fs.readFile(pdfPath);
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
