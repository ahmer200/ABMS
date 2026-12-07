import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  APP_FULL_NAME,
  APP_SHORT_NAME,
  BUSINESS_INFO,
  DEVELOPER_CREDIT,
  Invoice,
  InvoicePrintSize,
  LOGO_ASSET_PATH,
} from '../types/abms';
import { formatDateTimeWithDay, formatMoneyPkr, formatQty } from './crypto';

let cachedLogoBase64: string | null = null;
let cachedLogoImage: HTMLImageElement | null = null;

async function loadLogoBase64(): Promise<string | null> {
  if (cachedLogoBase64) return cachedLogoBase64;
  try {
    const res = await fetch(LOGO_ASSET_PATH);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    cachedLogoBase64 = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

async function loadLogoImage(): Promise<HTMLImageElement> {
  if (cachedLogoImage && cachedLogoImage.complete && cachedLogoImage.naturalWidth > 0) {
    return cachedLogoImage;
  }
  const logoImg = new Image();
  logoImg.crossOrigin = 'anonymous';
  await new Promise<void>((resolve) => {
    logoImg.onload = () => resolve();
    logoImg.onerror = () => resolve();
    logoImg.src = LOGO_ASSET_PATH;
  });
  if (logoImg.complete && logoImg.naturalWidth > 0) {
    cachedLogoImage = logoImg;
  }
  return logoImg;
}

async function waitForFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 350)),
    ]);
  } catch {
    // Ignore font readiness errors
  }
}

function getInvoiceDimensionsMm(size: InvoicePrintSize): [number, number] {
  if (size === '4x6') return [101.6, 152.4];
  if (size === '5x6') return [127, 152.4];
  return [210, 297];
}

export async function exportInvoicePdf(invoice: Invoice, size: InvoicePrintSize = 'A4'): Promise<void> {
  const [wMm, hMm] = getInvoiceDimensionsMm(size);
  const compact = size !== 'A4';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [wMm, hMm],
  });

  const margin = compact ? 5 : 12;
  const logoData = await loadLogoBase64();

  // Navy Header Band
  doc.setFillColor(10, 20, 40);
  doc.rect(0, 0, wMm, compact ? 24 : 34, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.6);
  doc.line(0, compact ? 24 : 34, wMm, compact ? 24 : 34);

  if (logoData) {
    try {
      doc.addImage(logoData, 'PNG', margin, compact ? 3 : 4, compact ? 16 : 24, compact ? 16 : 24);
    } catch {
      // ignore
    }
  }

  const textStartX = margin + (compact ? 19 : 28);
  doc.setTextColor(255, 215, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 10 : 14);
  doc.text(`${APP_SHORT_NAME} - ${APP_FULL_NAME}`, textStartX, compact ? 8 : 11);

  doc.setTextColor(212, 175, 55);
  doc.setFontSize(compact ? 7.5 : 10);
  doc.text(BUSINESS_INFO.companyName, textStartX, compact ? 13 : 17);

  doc.setTextColor(245, 236, 213);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 6.5 : 8.5);
  doc.text(BUSINESS_INFO.address, textStartX, compact ? 17.5 : 22.5);
  doc.text(`Phones: ${BUSINESS_INFO.phones}`, textStartX, compact ? 21.5 : 27);

  // Invoice Metadata Block
  let curY = compact ? 28 : 40;
  doc.setTextColor(10, 20, 40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 8 : 10);
  doc.text(`Inv / Order No: ${invoice.orderNo}`, margin, curY);
  doc.text(`Status: ${invoice.status}`, wMm - margin, curY, { align: 'right' });

  curY += compact ? 4.2 : 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 7 : 9);
  doc.text(`Customer: ${invoice.customerName}`, margin, curY);
  doc.text(`Date: ${invoice.date}`, wMm - margin, curY, { align: 'right' });

  curY += compact ? 3.8 : 5;
  doc.text(`Mobile: ${invoice.customerMobile || '-'}`, margin, curY);
  doc.text(`Rec Date: ${invoice.recDate || '-'}  |  Counter: ${invoice.counter || '-'}`, wMm - margin, curY, { align: 'right' });

  curY += compact ? 3.8 : 5;
  const addrLines = doc.splitTextToSize(`Billing Address: ${invoice.billingAddress || '-'}`, wMm - margin * 2);
  doc.text(addrLines, margin, curY);
  curY += addrLines.length * (compact ? 3.2 : 4.2) + 2;

  // Items Table
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin, bottom: compact ? 16 : 22 },
    head: [['Sr.No', 'SKU Item Name', 'Item Unit', 'Quantity', 'Price', 'Amount', 'Box #']],
    body: invoice.items.map((it) => [
      it.srNo,
      it.skuName,
      it.itemUnit,
      formatQty(it.quantity),
      formatMoneyPkr(it.price),
      formatMoneyPkr(it.amount),
      it.boxNo || '-',
    ]),
    styles: {
      fontSize: compact ? 6.5 : 8.5,
      cellPadding: compact ? 1.2 : 2.2,
      lineColor: [212, 175, 55],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [10, 20, 40],
      textColor: [255, 215, 0],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: compact ? 9 : 13 },
      2: { halign: 'center', cellWidth: compact ? 12 : 18 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'center' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? curY + 25;
  let totY = finalY + (compact ? 5 : 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 7.5 : 9.5);
  doc.text(`Goods Amount Total: PKR ${formatMoneyPkr(invoice.goodsAmountTotal)}`, wMm - margin, totY, { align: 'right' });
  totY += compact ? 4 : 5.5;
  doc.text(`Courier Charges: PKR ${formatMoneyPkr(invoice.courierCharges)}`, wMm - margin, totY, { align: 'right' });
  totY += compact ? 4.8 : 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 9 : 11.5);
  doc.text(`Grand Total: PKR ${formatMoneyPkr(invoice.grandTotal)}`, wMm - margin, totY, { align: 'right' });

  // Footer
  const footerY = hMm - (compact ? 8 : 12);
  doc.setDrawColor(212, 175, 55);
  doc.line(margin, footerY - 3.5, wMm - margin, footerY - 3.5);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(compact ? 5.8 : 7.5);
  doc.setTextColor(60, 60, 60);
  doc.text(BUSINESS_INFO.invoiceFooter, wMm / 2, footerY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(180, 138, 25);
  doc.text(DEVELOPER_CREDIT, wMm / 2, footerY + (compact ? 3.5 : 4.5), { align: 'center' });

  doc.save(`ABMS_Invoice_${invoice.orderNo}_${size}.pdf`);
}

export function exportInvoiceExcel(invoice: Invoice): void {
  const wb = XLSX.utils.book_new();
  const rows: Array<Array<string | number>> = [
    [`${APP_SHORT_NAME} - ${APP_FULL_NAME}`],
    [BUSINESS_INFO.companyName],
    [BUSINESS_INFO.address, `Phones: ${BUSINESS_INFO.phones}`],
    [],
    ['Inv / Order No', invoice.orderNo, 'Date', invoice.date, 'Status', invoice.status],
    ['Customer', invoice.customerName, 'Mobile', invoice.customerMobile, 'Rec Date', invoice.recDate || '-'],
    ['Billing Address', invoice.billingAddress, 'Counter', invoice.counter || '-'],
    [],
    ['Sr.No', 'SKU Item Name', 'Item Unit', 'Quantity', 'Price (PKR)', 'Amount (PKR)', 'Box #'],
    ...invoice.items.map((it) => [
      it.srNo,
      it.skuName,
      it.itemUnit,
      it.quantity,
      it.price,
      it.amount,
      it.boxNo || '-',
    ]),
    [],
    ['', '', '', '', 'Goods Amount Total', invoice.goodsAmountTotal],
    ['', '', '', '', 'Courier Charges', invoice.courierCharges],
    ['', '', '', '', 'Grand Total', invoice.grandTotal],
    [],
    [BUSINESS_INFO.invoiceFooter],
    [DEVELOPER_CREDIT],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Invoice');
  XLSX.writeFile(wb, `ABMS_Invoice_${invoice.orderNo}.xlsx`);
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = (text || '-').split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

export interface Invoice8kRenderResult {
  blob: Blob;
  width: number;
  height: number;
}

export async function generateInvoice8kImageResult(invoice: Invoice): Promise<Invoice8kRenderResult | null> {
  const logicalWidth = 1920;
  const [logoImg] = await Promise.all([loadLogoImage(), waitForFontsReady()]);

  // Measure dynamic height using a scratch 2D context
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;

  mCtx.font = '28px "DM Sans", sans-serif';
  const addrLines = wrapCanvasLines(mCtx, `Billing Address: ${invoice.billingAddress || '-'}`, logicalWidth - 180);

  const headerHeight = 320;
  const customerHeight = 195 + Math.max(0, addrLines.length - 1) * 38;
  const tableHeaderH = 74;
  const rowHeight = 72;
  const rowsCount = Math.max(1, invoice.items.length);
  const totalsHeight = 230;
  const footerHeight = 135;
  const rawHeight = headerHeight + customerHeight + tableHeaderH + rowsCount * rowHeight + totalsHeight + footerHeight;
  // Minimum 1080 logical height guarantees true 8K UHD >= 7680x4320 at 4x scale
  const logicalHeight = Math.max(1080, rawHeight);

  const candidateScales = [4, 3, 2, 1.5, 1].filter(
    (s) => logicalWidth * s <= 24000 && logicalHeight * s <= 24000
  );
  if (candidateScales.length === 0) candidateScales.push(1);

  for (const scale of candidateScales) {
    const physW = Math.round(logicalWidth * scale);
    const physH = Math.round(logicalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = physW;
    canvas.height = physH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) continue;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Solid Outer Navy Canvas (opaque for crisp JPEG compression)
    ctx.fillStyle = '#0A1428';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    // Inner Card Frame
    ctx.fillStyle = '#12233F';
    ctx.fillRect(40, 40, logicalWidth - 80, logicalHeight - 80);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 6;
    ctx.strokeRect(40, 40, logicalWidth - 80, logicalHeight - 80);

    // Header Band
    ctx.fillStyle = '#0A1428';
    ctx.fillRect(46, 46, logicalWidth - 92, headerHeight - 52);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(46, headerHeight);
    ctx.lineTo(logicalWidth - 46, headerHeight);
    ctx.stroke();

    // Circular Gold-Bordered Logo
    if (logoImg.complete && logoImg.naturalWidth > 0) {
      const lx = 88;
      const ly = 72;
      const lSize = 196;
      ctx.save();
      ctx.beginPath();
      ctx.arc(lx + lSize / 2, ly + lSize / 2, lSize / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(logoImg, lx, ly, lSize, lSize);
      ctx.restore();

      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(lx + lSize / 2, ly + lSize / 2, lSize / 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 46px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${APP_SHORT_NAME} — ${APP_FULL_NAME}`, 320, 125);

    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(BUSINESS_INFO.companyName, 320, 178);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '25px "DM Sans", sans-serif';
    ctx.fillText(BUSINESS_INFO.address, 320, 224);

    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 25px "DM Sans", sans-serif';
    ctx.fillText(`Phones: ${BUSINESS_INFO.phones}`, 320, 266);
    ctx.textAlign = 'left';

    // Customer & Metadata Block
    let y = headerHeight + 66;
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Inv / Order No: #${invoice.orderNo}`, 88, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = invoice.status === 'DISPATCHED' ? '#4ADE80' : '#FACC15';
    ctx.fillText(`STATUS: ${invoice.status}`, logicalWidth - 88, y);
    ctx.textAlign = 'left';

    y += 52;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px "DM Sans", sans-serif';
    ctx.fillText(`Customer: ${invoice.customerName}`, 88, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#D4AF37';
    ctx.font = '26px "DM Sans", sans-serif';
    ctx.fillText(`Date: ${invoice.date}   |   Rec Date: ${invoice.recDate || '-'}`, logicalWidth - 88, y);
    ctx.textAlign = 'left';

    y += 46;
    ctx.fillStyle = '#D4AF37';
    ctx.font = '26px "DM Sans", sans-serif';
    ctx.fillText(`Mobile: ${invoice.customerMobile || '-'}   |   Counter: ${invoice.counter || '-'}`, 88, y);

    y += 44;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '26px "DM Sans", sans-serif';
    addrLines.forEach((line) => {
      ctx.fillText(line, 88, y);
      y += 38;
    });

    // Items Table Header
    const tY = headerHeight + customerHeight;
    const tableLeft = 80;
    const tableWidth = logicalWidth - 160;
    ctx.fillStyle = '#12233F';
    ctx.fillRect(tableLeft, tY, tableWidth, tableHeaderH);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 3;
    ctx.strokeRect(tableLeft, tY, tableWidth, tableHeaderH);

    // Column X anchor positions
    const colSr = tableLeft + 44;
    const colSku = tableLeft + 115;
    const colUnit = tableLeft + 885;
    const colQty = tableLeft + 1090;
    const colPrice = tableLeft + 1320;
    const colAmt = tableLeft + 1585;
    const colBox = tableLeft + 1685;

    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sr', colSr, tY + 46);
    ctx.textAlign = 'left';
    ctx.fillText('SKU Item Name', colSku, tY + 46);
    ctx.textAlign = 'center';
    ctx.fillText('Unit', colUnit, tY + 46);
    ctx.textAlign = 'right';
    ctx.fillText('Qty', colQty, tY + 46);
    ctx.fillText('Price (PKR)', colPrice, tY + 46);
    ctx.fillText('Amount (PKR)', colAmt, tY + 46);
    ctx.textAlign = 'center';
    ctx.fillText('Box #', colBox, tY + 46);

    // Rows
    let rY = tY + tableHeaderH;
    const rows = invoice.items.length > 0 ? invoice.items : [];
    rows.forEach((it, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? '#0A1428' : '#12233F';
      ctx.fillRect(tableLeft, rY, tableWidth, rowHeight);
      ctx.strokeStyle = 'rgba(212,175,55,0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tableLeft, rY, tableWidth, rowHeight);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '25px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(it.srNo), colSr, rY + 45);

      ctx.textAlign = 'left';
      ctx.fillText(it.skuName.slice(0, 44), colSku, rY + 45);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(it.itemUnit, colUnit, rY + 45);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '25px "JetBrains Mono", monospace';
      ctx.fillText(formatQty(it.quantity), colQty, rY + 45);
      ctx.fillText(formatMoneyPkr(it.price), colPrice, rY + 45);

      ctx.font = 'bold 26px "JetBrains Mono", monospace';
      ctx.fillStyle = '#FFD700';
      ctx.fillText(formatMoneyPkr(it.amount), colAmt, rY + 45);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '24px "DM Sans", sans-serif';
      ctx.fillText((it.boxNo || '-').slice(0, 8), colBox, rY + 45);
      rY += rowHeight;
    });

    // Totals Block
    rY += 60;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 30px "DM Sans", sans-serif';
    ctx.fillText(`Goods Amount Total:   PKR ${formatMoneyPkr(invoice.goodsAmountTotal)}`, logicalWidth - 88, rY);

    rY += 48;
    ctx.fillText(`Courier Charges:   PKR ${formatMoneyPkr(invoice.courierCharges)}`, logicalWidth - 88, rY);

    rY += 66;
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`GRAND TOTAL:   PKR ${formatMoneyPkr(invoice.grandTotal)}`, logicalWidth - 88, rY);

    // Footer Divider & Text
    ctx.strokeStyle = 'rgba(212,175,55,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, logicalHeight - 135);
    ctx.lineTo(logicalWidth - 80, logicalHeight - 135);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'italic 24px "DM Sans", sans-serif';
    ctx.fillText(BUSINESS_INFO.invoiceFooter, logicalWidth / 2, logicalHeight - 92);

    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(DEVELOPER_CREDIT, logicalWidth / 2, logicalHeight - 54);

    ctx.restore();

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.96)
      );
      if (blob && blob.size > 4096) {
        return { blob, width: physW, height: physH };
      }
    } catch {
      // Try next lower resolution scale if device GPU rejects texture size
    }
  }

  return null;
}

export async function generateInvoiceHdImageBlob(invoice: Invoice): Promise<Blob | null> {
  const res = await generateInvoice8kImageResult(invoice);
  return res ? res.blob : null;
}

export function buildWhatsAppInvoiceText(invoice: Invoice): string {
  const itemsText = invoice.items
    .map(
      (it) =>
        `${it.srNo}. ${it.skuName} — ${formatQty(it.quantity)} ${it.itemUnit} × PKR ${formatMoneyPkr(it.price)} = *PKR ${formatMoneyPkr(it.amount)}*${it.boxNo && it.boxNo !== '-' ? ` [Box: ${it.boxNo}]` : ''}`
    )
    .join('\n');

  return (
    `*${APP_SHORT_NAME} — ${BUSINESS_INFO.companyName}*\n` +
    `${BUSINESS_INFO.address}\n` +
    `Phones: ${BUSINESS_INFO.phones}\n\n` +
    `Order / Inv No: *#${invoice.orderNo}*\n` +
    `Status: *${invoice.status}*\n` +
    `Date: ${invoice.date}${invoice.recDate ? ` | Rec: ${invoice.recDate}` : ''}\n` +
    `Customer: *${invoice.customerName}*${invoice.customerMobile ? ` (${invoice.customerMobile})` : ''}\n` +
    `Address: ${invoice.billingAddress || '-'}\n\n` +
    `*Items Details:*\n` +
    `${itemsText}\n\n` +
    `Goods Total: PKR ${formatMoneyPkr(invoice.goodsAmountTotal)}\n` +
    `Courier Charges: PKR ${formatMoneyPkr(invoice.courierCharges)}\n` +
    `*GRAND TOTAL: PKR ${formatMoneyPkr(invoice.grandTotal)}*\n\n` +
    `${BUSINESS_INFO.invoiceFooter}\n` +
    `_${DEVELOPER_CREDIT}_`
  );
}

export interface PreparedWhatsAppShare {
  file: File;
  blob: Blob;
  fileName: string;
  shareTitle: string;
  plainText: string;
  customerMobile?: string;
  width: number;
  height: number;
  format: 'JPEG';
  supportsNativeFileShare: boolean;
}

export interface WhatsAppSendOutcome {
  mode: 'shared' | 'needs_chooser' | 'cancelled';
  width: number;
  height: number;
  prepared?: PreparedWhatsAppShare;
}

export function canUseNativeFileShare(file: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function triggerNativeWhatsAppFileShare(
  prepared: PreparedWhatsAppShare
): Promise<'shared' | 'cancelled' | 'not_allowed' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }

  const hasCanShare = typeof navigator.canShare === 'function';
  let shareData: ShareData | null = null;

  if (!hasCanShare || navigator.canShare({ files: [prepared.file], text: prepared.plainText })) {
    shareData = {
      title: prepared.shareTitle,
      text: prepared.plainText,
      files: [prepared.file],
    };
  } else if (navigator.canShare({ files: [prepared.file] })) {
    shareData = {
      title: prepared.shareTitle,
      files: [prepared.file],
    };
  }

  if (!shareData) return 'unsupported';

  try {
    await navigator.share(shareData);
    return 'shared';
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') return 'cancelled';
      if (err.name === 'NotAllowedError') return 'not_allowed';
    }
    return 'unsupported';
  }
}

export function downloadPreparedJpeg(prepared: PreparedWhatsAppShare): void {
  const url = URL.createObjectURL(prepared.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = prepared.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function normalizeWhatsAppPhoneIntl(customerMobile?: string): string {
  const digits = (customerMobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `92${digits.slice(1)}`;
  if (digits.startsWith('92')) return digits;
  return `92${digits}`;
}

export function openWhatsAppAppChooserLink(prepared: PreparedWhatsAppShare): void {
  downloadPreparedJpeg(prepared);
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    void navigator.clipboard.writeText(prepared.plainText).catch(() => undefined);
  }

  const phoneIntl = normalizeWhatsAppPhoneIntl(prepared.customerMobile);
  const msg = encodeURIComponent(prepared.plainText);
  const isMobile =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  // On Android/iOS, whatsapp://send lets the OS display WhatsApp, WhatsApp Business & Dual WhatsApp chooser;
  // on desktop, api.whatsapp.com opens WhatsApp Web / Desktop smoothly.
  const href = isMobile
    ? phoneIntl
      ? `whatsapp://send?phone=${phoneIntl}&text=${msg}`
      : `whatsapp://send?text=${msg}`
    : phoneIntl
      ? `https://api.whatsapp.com/send?phone=${phoneIntl}&text=${msg}`
      : `https://api.whatsapp.com/send?text=${msg}`;

  const link = document.createElement('a');
  link.href = href;
  if (!isMobile) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function deliverImageAndTextToWhatsApp(params: {
  rendered: Invoice8kRenderResult | null;
  fileName: string;
  shareTitle: string;
  plainText: string;
  customerMobile?: string;
}): Promise<WhatsAppSendOutcome> {
  const { rendered, fileName, shareTitle, plainText, customerMobile } = params;
  if (!rendered) {
    return { mode: 'cancelled', width: 0, height: 0 };
  }

  const { width, height, blob } = rendered;
  const imageFile =
    typeof File !== 'undefined'
      ? new File([blob], fileName, { type: 'image/jpeg' })
      : (blob as unknown as File);

  const supportsNativeFileShare = typeof File !== 'undefined' && canUseNativeFileShare(imageFile);

  const prepared: PreparedWhatsAppShare = {
    file: imageFile,
    blob,
    fileName,
    shareTitle,
    plainText,
    customerMobile,
    width,
    height,
    format: 'JPEG',
    supportsNativeFileShare,
  };

  if (supportsNativeFileShare) {
    const shareOutcome = await triggerNativeWhatsAppFileShare(prepared);
    if (shareOutcome === 'shared') {
      return { mode: 'shared', width, height, prepared };
    }
    if (shareOutcome === 'cancelled') {
      return { mode: 'cancelled', width, height, prepared };
    }
    // If gesture expired during async DB save/8K rendering ('not_allowed') or platform rejected,
    // fall through to chooser modal so user gets an instant 0ms tap for WhatsApp / Business / Dual App!
  }

  return {
    mode: 'needs_chooser',
    width,
    height,
    prepared,
  };
}

export async function downloadAndOpenWhatsAppInvoice(invoice: Invoice): Promise<WhatsAppSendOutcome> {
  const rendered = await generateInvoice8kImageResult(invoice);
  const plainText = buildWhatsAppInvoiceText(invoice);
  return deliverImageAndTextToWhatsApp({
    rendered,
    fileName: `ABMS_Invoice_${invoice.orderNo}_8K_HD.jpg`,
    shareTitle: `${APP_SHORT_NAME} Invoice #${invoice.orderNo}`,
    plainText,
    customerMobile: invoice.customerMobile,
  });
}

export async function generateReportImageResult(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): Promise<Invoice8kRenderResult | null> {
  const [logoImg] = await Promise.all([loadLogoImage(), waitForFontsReady()]);

  const mCanvas = document.createElement('canvas');
  const mCtx = mCanvas.getContext('2d');
  if (!mCtx) return null;

  mCtx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
  const colWidths = params.headers.map((h, ci) => {
    let maxW = mCtx.measureText(h).width + 38;
    params.rows.slice(0, 80).forEach((r) => {
      const txt = String(r[ci] ?? '');
      const w = mCtx.measureText(txt).width + 34;
      if (w > maxW) maxW = w;
    });
    return Math.min(360, Math.max(105, Math.ceil(maxW)));
  });

  const tableWidth = colWidths.reduce((s, w) => s + w, 0);
  const logicalWidth = Math.max(1920, tableWidth + 140);
  const extraPerCol =
    tableWidth < logicalWidth - 140 ? Math.floor((logicalWidth - 140 - tableWidth) / Math.max(1, colWidths.length)) : 0;
  const finalColWidths = colWidths.map((w) => w + extraPerCol);
  const finalTableWidth = finalColWidths.reduce((s, w) => s + w, 0);

  const headerHeight = 250;
  const tableHeaderH = 62;
  const rowHeight = 56;
  const rowsList = params.rows.length > 0 ? params.rows : [['No records in selected filter range']];
  const footerHeight = 120;
  const rawHeight = headerHeight + 36 + tableHeaderH + rowsList.length * rowHeight + footerHeight;
  // Minimum 1080 logical height guarantees true 8K UHD >= 7680x4320 at 4x scale
  const logicalHeight = Math.max(1080, rawHeight);

  const candidateScales = [4, 3, 2, 1.5, 1].filter(
    (s) => logicalWidth * s <= 24000 && logicalHeight * s <= 24000
  );
  if (candidateScales.length === 0) candidateScales.push(1);

  for (const scale of candidateScales) {
    const physW = Math.round(logicalWidth * scale);
    const physH = Math.round(logicalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = physW;
    canvas.height = physH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) continue;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Solid Outer Navy Frame (opaque for crisp JPEG compression)
    ctx.fillStyle = '#0A1428';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    ctx.fillStyle = '#12233F';
    ctx.fillRect(34, 34, logicalWidth - 68, logicalHeight - 68);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 5;
    ctx.strokeRect(34, 34, logicalWidth - 68, logicalHeight - 68);

    // Header Band
    ctx.fillStyle = '#0A1428';
    ctx.fillRect(40, 40, logicalWidth - 80, headerHeight - 44);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, headerHeight);
    ctx.lineTo(logicalWidth - 40, headerHeight);
    ctx.stroke();

    if (logoImg.complete && logoImg.naturalWidth > 0) {
      const lx = 76;
      const ly = 64;
      const lSize = 152;
      ctx.save();
      ctx.beginPath();
      ctx.arc(lx + lSize / 2, ly + lSize / 2, lSize / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(logoImg, lx, ly, lSize, lSize);
      ctx.restore();

      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(lx + lSize / 2, ly + lSize / 2, lSize / 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 36px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${APP_SHORT_NAME} — ${APP_FULL_NAME}  |  ${BUSINESS_INFO.shortCompanyName}`, 260, 102);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(params.title, 260, 150);

    ctx.fillStyle = '#D4AF37';
    ctx.font = '22px "DM Sans", sans-serif';
    ctx.fillText(params.subtitle || formatDateTimeWithDay(), 260, 190);
    ctx.fillText(`${BUSINESS_INFO.address}  |  ${BUSINESS_INFO.phones}`, 260, 224);

    // Table Header
    const tableLeft = 70;
    const tY = headerHeight + 36;
    ctx.fillStyle = '#12233F';
    ctx.fillRect(tableLeft, tY, finalTableWidth, tableHeaderH);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(tableLeft, tY, finalTableWidth, tableHeaderH);

    let colX = tableLeft;
    ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#FFD700';
    ctx.textAlign = 'left';
    params.headers.forEach((h, ci) => {
      const w = finalColWidths[ci];
      ctx.fillText(h.slice(0, 24), colX + 14, tY + 38, w - 24);
      if (ci > 0) {
        ctx.strokeStyle = 'rgba(212,175,55,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(colX, tY);
        ctx.lineTo(colX, tY + tableHeaderH);
        ctx.stroke();
      }
      colX += w;
    });

    // Rows
    let rY = tY + tableHeaderH;
    rowsList.forEach((row, idx) => {
      const isBlank = row.every((c) => String(c ?? '').trim() === '');
      const firstCell = String(row[0] ?? '').toUpperCase();
      const isTotal = firstCell.includes('TOTAL');

      if (isBlank) {
        ctx.fillStyle = '#12233F';
        ctx.fillRect(tableLeft, rY, finalTableWidth, rowHeight);
        rY += rowHeight;
        return;
      }

      ctx.fillStyle = isTotal ? '#1A3154' : idx % 2 === 0 ? '#0A1428' : '#12233F';
      ctx.fillRect(tableLeft, rY, finalTableWidth, rowHeight);
      ctx.strokeStyle = isTotal ? '#D4AF37' : 'rgba(212,175,55,0.35)';
      ctx.lineWidth = isTotal ? 2 : 1;
      ctx.strokeRect(tableLeft, rY, finalTableWidth, rowHeight);

      let cX = tableLeft;
      row.forEach((cell, ci) => {
        const w = finalColWidths[ci] ?? 140;
        const txt = String(cell ?? '');
        ctx.font = isTotal ? 'bold 20px "JetBrains Mono", monospace' : '19px "DM Sans", sans-serif';
        if (isTotal) {
          ctx.fillStyle = '#FFD700';
        } else if (txt === 'DISPATCHED') {
          ctx.fillStyle = '#4ADE80';
        } else if (txt === 'PENDING') {
          ctx.fillStyle = '#FACC15';
        } else {
          ctx.fillStyle = '#FFFFFF';
        }
        ctx.fillText(txt, cX + 14, rY + 36, w - 24);
        cX += w;
      });
      rY += rowHeight;
    });

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(DEVELOPER_CREDIT, logicalWidth / 2, logicalHeight - 54);

    ctx.restore();

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.96)
      );
      if (blob && blob.size > 4096) {
        return { blob, width: physW, height: physH };
      }
    } catch {
      // Try next lower resolution scale if device GPU rejects texture size
    }
  }

  return null;
}

export async function shareReportOnWhatsApp(params: {
  title: string;
  subtitle?: string;
  summary: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}): Promise<WhatsAppSendOutcome> {
  const rendered = await generateReportImageResult({
    title: params.title,
    subtitle: params.subtitle,
    headers: params.headers,
    rows: params.rows,
  });

  const plainText =
    `*${APP_SHORT_NAME} — ${BUSINESS_INFO.companyName}*\n` +
    `*${params.title}*\n` +
    (params.subtitle ? `${params.subtitle}\n\n` : '\n') +
    `${params.summary}\n\n` +
    `_${DEVELOPER_CREDIT}_`;

  return deliverImageAndTextToWhatsApp({
    rendered,
    fileName: `${params.filename}_8K_HD.jpg`,
    shareTitle: `${APP_SHORT_NAME} — ${params.title}`,
    plainText,
  });
}

export function printInvoiceHtml(invoice: Invoice, size: InvoicePrintSize): void {
  const pageDims = size === '4x6' ? '4in 6in' : size === '5x6' ? '5in 6in' : 'A4 portrait';
  const compact = size !== 'A4';
  const rowsHtml = invoice.items
    .map(
      (it) => `
      <tr>
        <td style="text-align:center">${it.srNo}</td>
        <td>${escapeHtml(it.skuName)}</td>
        <td style="text-align:center">${escapeHtml(it.itemUnit)}</td>
        <td style="text-align:right">${formatQty(it.quantity)}</td>
        <td style="text-align:right">${formatMoneyPkr(it.price)}</td>
        <td style="text-align:right;font-weight:700">${formatMoneyPkr(it.amount)}</td>
        <td style="text-align:center">${escapeHtml(it.boxNo || '-')}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>ABMS Invoice ${escapeHtml(invoice.orderNo)}</title>
    <style>
      @page { size: ${pageDims}; margin: ${compact ? '6mm' : '12mm'}; }
      body { font-family: Arial, sans-serif; color: #0A1428; margin: 0; font-size: ${compact ? '10px' : '12px'}; }
      .hdr { background: #0A1428; color: #FFD700; padding: ${compact ? '8px' : '14px'}; display:flex; align-items:center; gap:12px; border-bottom: 3px solid #D4AF37; }
      .hdr img { width: ${compact ? '42px' : '64px'}; height: ${compact ? '42px' : '64px'}; border-radius: 50%; border: 2px solid #D4AF37; }
      .meta { display:flex; justify-content:space-between; margin: 10px 0; border-bottom: 1px solid #D4AF37; padding-bottom: 6px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th { background: #0A1428; color: #FFD700; padding: 6px; border: 1px solid #D4AF37; font-size: ${compact ? '9px' : '11px'}; }
      td { padding: 5px; border: 1px solid #cbd5e1; }
      .totals { text-align:right; margin-top: 10px; line-height: 1.6; }
      .footer { margin-top: 16px; border-top: 1px solid #D4AF37; padding-top: 6px; text-align:center; font-size: ${compact ? '9px' : '11px'}; }
    </style>
  </head>
  <body>
    <div class="hdr">
      <img src="${LOGO_ASSET_PATH}" alt="ABMS Logo" />
      <div>
        <div style="font-size:${compact ? '13px' : '17px'};font-weight:800">${APP_SHORT_NAME} - ${APP_FULL_NAME}</div>
        <div style="font-weight:700;color:#D4AF37">${escapeHtml(BUSINESS_INFO.companyName)}</div>
        <div style="color:#f5ecd5;font-size:${compact ? '9px' : '11px'}">${escapeHtml(BUSINESS_INFO.address)} | ${escapeHtml(BUSINESS_INFO.phones)}</div>
      </div>
    </div>
    <div class="meta">
      <div>
        <div><strong>Customer:</strong> ${escapeHtml(invoice.customerName)}</div>
        <div><strong>Mobile:</strong> ${escapeHtml(invoice.customerMobile || '-')}</div>
        <div><strong>Billing Address:</strong> ${escapeHtml(invoice.billingAddress || '-')}</div>
      </div>
      <div style="text-align:right">
        <div><strong>Inv / Order No:</strong> ${escapeHtml(invoice.orderNo)}</div>
        <div><strong>Date:</strong> ${escapeHtml(invoice.date)} | <strong>Rec Date:</strong> ${escapeHtml(invoice.recDate || '-')}</div>
        <div><strong>Counter:</strong> ${escapeHtml(invoice.counter || '-')} | <strong>Status:</strong> ${escapeHtml(invoice.status)}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Sr.No</th><th>SKU Item Name</th><th>Item Unit</th><th>Quantity</th><th>Price</th><th>Amount</th><th>Box #</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="totals">
      <div>Goods Amount Total: <strong>PKR ${formatMoneyPkr(invoice.goodsAmountTotal)}</strong></div>
      <div>Courier Charges: <strong>PKR ${formatMoneyPkr(invoice.courierCharges)}</strong></div>
      <div style="font-size:${compact ? '13px' : '16px'};font-weight:800;margin-top:4px">Grand Total: PKR ${formatMoneyPkr(invoice.grandTotal)}</div>
    </div>
    <div class="footer">
      <div>${escapeHtml(BUSINESS_INFO.invoiceFooter)}</div>
      <div style="font-weight:700;color:#B48A19;margin-top:4px">${DEVELOPER_CREDIT}</div>
    </div>
  </body>
  </html>`;

  printViaHiddenIframe(html);
}

export async function exportReportTablePdf(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
  landscape?: boolean;
}): Promise<void> {
  const doc = new jsPDF({
    orientation: params.landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const wMm = doc.internal.pageSize.getWidth();
  const hMm = doc.internal.pageSize.getHeight();
  const logoData = await loadLogoBase64();

  const drawHeaderFooter = () => {
    doc.setFillColor(10, 20, 40);
    doc.rect(0, 0, wMm, 25, 'F');
    doc.setDrawColor(212, 175, 55);
    doc.line(0, 25, wMm, 25);
    if (logoData) {
      try {
        doc.addImage(logoData, 'PNG', 8, 3.5, 17, 17);
      } catch {
        // ignore
      }
    }
    doc.setTextColor(255, 215, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`${APP_SHORT_NAME} - ${APP_FULL_NAME}  |  ${BUSINESS_INFO.shortCompanyName}`, 29, 9);

    doc.setTextColor(245, 236, 213);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(params.title, 29, 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(212, 175, 55);
    doc.text(params.subtitle || formatDateTimeWithDay(), 29, 21);

    doc.setFontSize(7.5);
    doc.setTextColor(160, 125, 20);
    doc.text(DEVELOPER_CREDIT, 10, hMm - 5);
    doc.text(`Page ${doc.getNumberOfPages()}`, wMm - 10, hMm - 5, { align: 'right' });
  };

  autoTable(doc, {
    startY: 29,
    margin: { top: 29, left: 7, right: 7, bottom: 11 },
    head: [params.headers],
    body: params.rows,
    showHead: 'everyPage',
    styles: {
      fontSize: params.headers.length > 10 ? 6.2 : 8,
      cellPadding: 1.5,
      lineColor: [212, 175, 55],
      lineWidth: 0.12,
    },
    headStyles: {
      fillColor: [10, 20, 40],
      textColor: [255, 215, 0],
      fontStyle: 'bold',
    },
    didParseCell: (data) => {
      const firstCell = String(data.row.raw && Array.isArray(data.row.raw) ? data.row.raw[0] : '');
      if (firstCell.includes('TOTAL') || firstCell.includes('Total') || firstCell.includes('GRAND')) {
        data.cell.styles.fillColor = [243, 235, 208];
        data.cell.styles.fontStyle = 'bold';
      }
    },
    didDrawPage: () => {
      drawHeaderFooter();
    },
  });

  doc.save(`${params.filename}.pdf`);
}

export function exportReportTableExcel(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}): void {
  const wb = XLSX.utils.book_new();
  const sheetRows: Array<Array<string | number>> = [
    [`${APP_SHORT_NAME} - ${APP_FULL_NAME} (${BUSINESS_INFO.companyName})`],
    [params.title, params.subtitle || formatDateTimeWithDay()],
    [],
    params.headers,
    ...params.rows,
    [],
    [DEVELOPER_CREDIT],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${params.filename}.xlsx`);
}

export function printReportHtml(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): void {
  const thHtml = params.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const tbHtml = params.rows
    .map((r) => {
      const isTotal = String(r[0] ?? '').toUpperCase().includes('TOTAL');
      const tds = r.map((c) => `<td>${escapeHtml(String(c ?? ''))}</td>`).join('');
      return `<tr style="${isTotal ? 'background:#f5ecd5;font-weight:700;' : ''}">${tds}</tr>`;
    })
    .join('');

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(params.title)}</title>
    <style>
      @page { size: A4 landscape; margin: 10mm; }
      body { font-family: Arial, sans-serif; color: #0A1428; font-size: 9px; margin: 0; }
      .hdr { background:#0A1428; color:#FFD700; padding:10px 14px; display:flex; align-items:center; gap:12px; border-bottom: 3px solid #D4AF37; margin-bottom:10px; }
      .hdr img { width:44px; height:44px; border-radius:50%; border:2px solid #D4AF37; }
      table { width:100%; border-collapse:collapse; }
      thead { display: table-header-group; }
      th { background:#0A1428; color:#FFD700; border:1px solid #D4AF37; padding:4px; text-align:left; }
      td { border:1px solid #cbd5e1; padding:4px; }
      .ftr { margin-top:10px; text-align:right; font-weight:700; color:#B48A19; }
    </style>
  </head>
  <body>
    <div class="hdr">
      <img src="${LOGO_ASSET_PATH}" alt="ABMS Logo" />
      <div>
        <div style="font-size:13px;font-weight:800">${APP_SHORT_NAME} - ${APP_FULL_NAME} | ${escapeHtml(BUSINESS_INFO.companyName)}</div>
        <div style="font-size:11px;font-weight:700;color:#fff">${escapeHtml(params.title)}</div>
        <div style="font-size:9px;color:#D4AF37">${escapeHtml(params.subtitle || formatDateTimeWithDay())}</div>
      </div>
    </div>
    <table><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table>
    <div class="ftr">${DEVELOPER_CREDIT}</div>
  </body>
  </html>`;

  printViaHiddenIframe(html);
}

export function buildCustomerKhataWhatsAppText(params: {
  customerName: string;
  balancePkr: number;
  asOfDate: string;
  transactionCount: number;
}): string {
  return `Assalam-o-Alaikum ${params.customerName}, Your Balance is PKR ${formatMoneyPkr(params.balancePkr)} - ABMS - ${params.customerName} | Khata Summary - As of ${params.asOfDate} - ${params.transactionCount} Transactions`;
}

export async function shareCustomerKhataOnWhatsApp(params: {
  customerName: string;
  customerMobile?: string;
  balancePkr: number;
  asOfDate: string;
  transactionCount: number;
  subtitle: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}): Promise<WhatsAppSendOutcome> {
  const rendered = await generateReportImageResult({
    title: `${params.customerName} | Khata Summary`,
    subtitle: `${params.subtitle} · Closing Balance: PKR ${formatMoneyPkr(params.balancePkr)}`,
    headers: params.headers,
    rows: params.rows,
  });

  const plainText = buildCustomerKhataWhatsAppText({
    customerName: params.customerName,
    balancePkr: params.balancePkr,
    asOfDate: params.asOfDate,
    transactionCount: params.transactionCount,
  });

  return deliverImageAndTextToWhatsApp({
    rendered,
    fileName: `${params.filename}_8K_HD.jpg`,
    shareTitle: `ABMS - ${params.customerName} | Khata Summary`,
    plainText,
    customerMobile: params.customerMobile,
  });
}

export function printCustomerKhataA4Html(params: {
  title: string;
  subtitle: string;
  summaryLine: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): void {
  const thHtml = params.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const tbHtml = params.rows
    .map((r) => {
      const first = String(r[0] ?? '').toUpperCase();
      const isTotal = first.includes('TOTAL') || first.includes('CURRENT BALANCE') || first.includes('CLOSING');
      const tds = r.map((c) => `<td>${escapeHtml(String(c ?? ''))}</td>`).join('');
      return `<tr style="${isTotal ? 'background:#f5ecd5;font-weight:700;' : ''}">${tds}</tr>`;
    })
    .join('');

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(params.title)}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, sans-serif; color: #0A1428; font-size: 11px; margin: 0; }
      .hdr { background:#0A1428; color:#FFD700; padding:12px 14px; display:flex; align-items:center; gap:12px; border-bottom: 3px solid #D4AF37; margin-bottom:10px; }
      .hdr img { width:48px; height:48px; border-radius:50%; border:2px solid #D4AF37; }
      .summary { background:#f8fafc; border:1px solid #D4AF37; padding:8px 10px; margin-bottom:10px; font-weight:700; }
      table { width:100%; border-collapse:collapse; }
      thead { display: table-header-group; }
      th { background:#0A1428; color:#FFD700; border:1px solid #D4AF37; padding:6px; text-align:left; font-size:10px; }
      td { border:1px solid #cbd5e1; padding:6px; font-size:10px; }
      .ftr { margin-top:12px; border-top:1px solid #D4AF37; padding-top:6px; text-align:right; font-weight:700; color:#B48A19; font-size:10px; }
    </style>
  </head>
  <body>
    <div class="hdr">
      <img src="${LOGO_ASSET_PATH}" alt="ABMS Logo" />
      <div>
        <div style="font-size:14px;font-weight:800">${APP_SHORT_NAME} - ${APP_FULL_NAME} | ${escapeHtml(BUSINESS_INFO.companyName)}</div>
        <div style="font-size:12px;font-weight:700;color:#fff">${escapeHtml(params.title)}</div>
        <div style="font-size:10px;color:#D4AF37">${escapeHtml(params.subtitle)}</div>
      </div>
    </div>
    <div class="summary">${escapeHtml(params.summaryLine)}</div>
    <table><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table>
    <div class="ftr">${DEVELOPER_CREDIT}</div>
  </body>
  </html>`;

  printViaHiddenIframe(html);
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function printViaHiddenIframe(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => document.body.removeChild(iframe), 2000);
      }
    }, 350);
  } else {
    document.body.removeChild(iframe);
  }
}
