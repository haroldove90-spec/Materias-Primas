// Utility functions for exporting application data to Excel (CSV with UTF-8 BOM) and PDF (jsPDF + autoTable)
// as well as iframe-based isolated printing (guaranteed to work in iframe & bypass popup blockers)

import { SaleNote, TransferSheet, PayrollRecord, User } from '../types';

export const MIAULOO_LOGO = 'https://mwtzisudncwrlsizmgap.supabase.co/storage/v1/object/public/logo/miauloo.png';
export const MIAULOO_ADDRESS = 'CHABACANO 45, PUEBLO QUIETO 76810 SAN JUAN DEL RIO QUERETARO';
export const MIAULOO_RFC = 'BAMN8611098PA';
export const MIAULOO_PHONE = '(52) 427 116 9640';
export const MIAULOO_EMAIL = 'miauloosolucionesintegrales@gmail.com';

export const SAT_FISCAL_REGIMES: string[] = [
  '601 - General de Ley Personas Morales',
  '603 - Personas Morales con Fines no Lucrativos',
  '605 - Sueldos y Salarios e Ingresos Asimilados a Salarios',
  '606 - Arrendamiento',
  '612 - Personas Físicas con Actividades Empresariales y Profesionales',
  '616 - Sin obligaciones fiscales',
  '620 - Sociedades Cooperativas de Producción',
  '621 - Incorporación Fiscal',
  '625 - Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas',
  '626 - Régimen Simplificado de Confianza (RESICO)'
];

export const SAT_PAYMENT_FORMS: string[] = [
  '01 - Efectivo',
  '02 - Cheque nominativo',
  '03 - Transferencia electrónica de fondos',
  '04 - Tarjeta de crédito',
  '28 - Tarjeta de débito',
  '99 - Por definir',
  'PUE - Pago en una sola exhibición',
  'PPD - Pago en parcialidades o diferido'
];

async function loadPdfTools() {
  const [{ jsPDF }, { default: autoTable }, { MIAULOO_LOGO_BASE64 }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('./miaulooLogoBase64'),
  ]);
  return { jsPDF, autoTable, MIAULOO_LOGO_BASE64 };
}

let cachedLogoBase64: string | null = null;
let logoPreloadPromise: Promise<string> | null = null;

async function loadLogoBase64(): Promise<string> {
  if (cachedLogoBase64) return cachedLogoBase64;
  if (!logoPreloadPromise) {
    logoPreloadPromise = import('./miaulooLogoBase64')
      .then(({ MIAULOO_LOGO_BASE64 }) => {
        const src = MIAULOO_LOGO_BASE64 || MIAULOO_LOGO;
        cachedLogoBase64 = src;
        if (typeof Image !== 'undefined' && src) {
          const img = new Image();
          img.src = src;
        }
        return src;
      })
      .catch(() => {
        cachedLogoBase64 = MIAULOO_LOGO;
        return MIAULOO_LOGO;
      });
  }
  return logoPreloadPromise;
}

// Warm-load logo in background so print clicks preserve synchronous user activation
if (typeof window !== 'undefined') {
  void loadLogoBase64();
}

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// 1. EXPORT TO EXCEL (CSV with UTF-8 BOM)
// ============================================================================
export function exportToExcel(
  data: Record<string, any>[],
  fileName: string,
  columns?: { key: string; label: string }[]
) {
  if (!data || data.length === 0) {
    console.warn('No hay datos para exportar.');
    return;
  }

  // Determine columns
  const cols = columns || Object.keys(data[0]).map(key => ({ key, label: key.toUpperCase() }));

  // Create CSV Header
  const headerRow = cols.map(c => `"${String(c.label).replace(/"/g, '""')}"`).join(',');

  // Create CSV Rows
  const bodyRows = data.map(row => {
    return cols.map(c => {
      let val = row[c.key];
      if (val === null || val === undefined) val = '';
      if (typeof val === 'object') val = JSON.stringify(val);
      return `"${String(val).replace(/"/g, '""')}"`;
    }).join(',');
  });

  // Combine with UTF-8 BOM so Excel opens with correct Spanish accents (ñ, á, é, etc.)
  const csvContent = '\uFEFF' + [headerRow, ...bodyRows].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${fileName}_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ============================================================================
// 2. NATIVE ISOLATED PRINT ENGINE (Works in Chrome, Edge, Safari, Firefox & Mobile)
//    Uses a dedicated #miauloo-print-root isolated via @media print (index.css)
//    so there are zero iframe opacity bugs, zero 4s premature removals, and
//    zero popup-blocker issues.
// ============================================================================
let activePrintCleanup: (() => void) | null = null;

export function printElement(
  elementOrHtml: string | HTMLElement,
  title: string = 'Documento de Impresión'
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      // Clean up any leftover print session cleanly before starting a new one
      if (activePrintCleanup) {
        activePrintCleanup();
        activePrintCleanup = null;
      }

      const oldRoot = document.getElementById('miauloo-print-root');
      if (oldRoot && oldRoot.parentNode) {
        oldRoot.parentNode.removeChild(oldRoot);
      }

      // Resolve HTML payload
      let contentHtml = '';
      if (typeof elementOrHtml === 'string') {
        const trimmed = elementOrHtml.trim();
        if (trimmed.startsWith('<')) {
          contentHtml = trimmed;
        } else {
          const el = document.getElementById(elementOrHtml);
          if (el) {
            contentHtml = el.innerHTML;
          } else {
            console.warn(`Element with ID "${elementOrHtml}" not found in DOM.`);
            contentHtml = `<div style="padding: 20px; font-family: sans-serif;"><h3>Documento: ${escapeHtml(title)}</h3><p>Contenido no disponible para impresión directa.</p></div>`;
          }
        }
      } else if (elementOrHtml && elementOrHtml.innerHTML) {
        contentHtml = elementOrHtml.innerHTML;
      }

      // Mount isolated print container directly under <body>
      const printRoot = document.createElement('div');
      printRoot.id = 'miauloo-print-root';
      printRoot.setAttribute('aria-hidden', 'true');
      printRoot.innerHTML = contentHtml;
      document.body.appendChild(printRoot);

      const previousTitle = document.title;
      document.title = `${title} - MIAULOO`;
      document.body.classList.add('miauloo-printing-active');

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        window.removeEventListener('afterprint', cleanup);
        document.body.classList.remove('miauloo-printing-active');
        document.title = previousTitle;
        if (printRoot.parentNode) {
          printRoot.parentNode.removeChild(printRoot);
        }
        if (activePrintCleanup === cleanup) {
          activePrintCleanup = null;
        }
      };

      activePrintCleanup = cleanup;
      window.addEventListener('afterprint', cleanup, { once: true });

      // Fallback listener for older WebKit / Safari browsers where afterprint may not fire reliably
      if (typeof window.matchMedia === 'function') {
        const mediaQueryList = window.matchMedia('print');
        const handleMediaChange = (mql: MediaQueryListEvent) => {
          if (!mql.matches) {
            mediaQueryList.removeEventListener?.('change', handleMediaChange);
            cleanup();
          }
        };
        mediaQueryList.addEventListener?.('change', handleMediaChange);
      }

      // Single-fire guard prevents duplicate print dialogs if images & safety timeout race
      let printed = false;
      let safetyTimer: number | null = null;

      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        if (safetyTimer !== null) {
          window.clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        try {
          window.focus();
          window.print();
          resolve(true);
        } catch (e) {
          console.error('Error during native print:', e);
          cleanup();
          resolve(false);
        }
      };

      // Wait for any unloaded images (excluding already-ready data/cached images)
      const images = Array.from(printRoot.querySelectorAll('img'));
      const pendingImages = images.filter(img => !img.complete || (img.src && !img.src.startsWith('data:') && img.naturalWidth === 0));

      if (pendingImages.length === 0) {
        // One animation frame ensures DOM is committed while keeping browser user activation alive
        window.requestAnimationFrame(() => {
          triggerPrint();
        });
      } else {
        let remaining = pendingImages.length;
        const onImgReady = () => {
          remaining--;
          if (remaining <= 0) {
            window.requestAnimationFrame(() => triggerPrint());
          }
        };
        pendingImages.forEach(img => {
          img.addEventListener('load', onImgReady, { once: true });
          img.addEventListener('error', onImgReady, { once: true });
        });
        // Safety timeout so broken remote images never block the print dialog
        safetyTimer = window.setTimeout(() => {
          triggerPrint();
        }, 1200);
      }
    } catch (err) {
      console.error('Print engine init error:', err);
      document.body.classList.remove('miauloo-printing-active');
      try {
        window.print();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

// ============================================================================
// 3. EXPORT TABLE REPORT TO PDF (Generates true .pdf and downloads immediately)
// ============================================================================
export async function exportToPDF(
  title: string,
  columns: string[],
  rows: (string | number)[][],
  fileName?: string
) {
  if (!rows || rows.length === 0) {
    console.warn('No hay datos para exportar.');
    return;
  }

  const { jsPDF, autoTable, MIAULOO_LOGO_BASE64 } = await loadPdfTools();
  const orientation = columns.length > 5 ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4'
  });

  const dateStr = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  
  // Header background
  doc.setFillColor(3, 43, 78); // #032B4E
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Miauloo Logo (PNG base64: ratio ~0.815 -> width 14mm, height 17mm)
  try {
    if (MIAULOO_LOGO_BASE64) {
      doc.addImage(MIAULOO_LOGO_BASE64, 'PNG', 12, 3.5, 14, 17);
    }
  } catch (err) {
    console.warn('Could not render logo in table PDF header:', err);
  }

  // Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text('MIAULOO ERP • ' + title.toUpperCase(), 30, 11);

  // Subtitle / Date
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generado el: ${dateStr} • Registros totales: ${rows.length}`, 30, 17);

  // AutoTable
  autoTable(doc, {
    startY: 28,
    head: [columns],
    body: rows.map(r => r.map(c => (c !== null && c !== undefined ? String(c) : ''))),
    theme: 'striped',
    headStyles: {
      fillColor: [3, 43, 78],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [30, 41, 59]
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 12, right: 12 }
  });

  // Footer on each page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Página ${i} de ${totalPages} • Miauloo ERP • ${MIAULOO_ADDRESS}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: 'center' }
    );
  }

  const safeFileName = (fileName || title.replace(/[^a-zA-Z0-9_-]/g, '_')) + '.pdf';
  doc.save(safeFileName);
}

/**
 * Direct printer layout for any tabular report or list across all ERP modules
 */
export async function printTableReport(
  title: string,
  columns: string[],
  rows: (string | number)[][],
  docTitle?: string
) {
  const logoSrc = cachedLogoBase64 || await loadLogoBase64();
  const dateStr = new Date().toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const safeRows = Array.isArray(rows) ? rows : [];
  const tbodyHtml = safeRows.length > 0
    ? safeRows.map((row, idx) => `
        <tr style="border-bottom: 1px solid #e2e8f0; background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          ${row.map(cell => `<td style="padding: 7px 10px; border-right: 1px solid #e2e8f0; word-break: break-word;">${escapeHtml(cell)}</td>`).join('')}
        </tr>
      `).join('')
    : `
        <tr>
          <td colspan="${Math.max(columns.length, 1)}" style="padding: 18px; text-align: center; color: #64748b; font-style: italic;">
            Sin registros disponibles para los filtros actuales.
          </td>
        </tr>
      `;

  const tableHtml = `
    <div style="font-family: system-ui, -apple-system, sans-serif; padding: 14px; color: #0f172a; max-width: 1000px; margin: 0 auto;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #032b4e; padding-bottom: 12px; margin-bottom: 16px;">
        <div style="display: flex; align-items: center; gap: 14px;">
          <img src="${logoSrc}" alt="Miauloo" style="height: 48px; width: auto; object-fit: contain;" />
          <div>
            <h1 style="margin: 0; font-size: 20px; font-weight: 900; color: #032b4e; text-transform: uppercase; letter-spacing: 0.5px;">MIAULOO ERP</h1>
            <p style="margin: 2px 0 0 0; font-size: 11px; color: #64748b; font-weight: 700;">${escapeHtml(title.toUpperCase())}</p>
          </div>
        </div>
        <div style="text-align: right; font-size: 11px; color: #475569;">
          <div><strong>Fecha de emisión:</strong> ${escapeHtml(dateStr)}</div>
          <div><strong>Total de registros:</strong> ${safeRows.length}</div>
        </div>
      </div>

      <table style="width: 100%; border-collapse: collapse; font-size: 10.5px; margin-bottom: 20px; border: 1px solid #cbd5e1;">
        <thead>
          <tr style="background: #032b4e; color: #ffffff;">
            ${columns.map(c => `<th style="padding: 8px 10px; text-align: left; font-weight: bold; border-right: 1px solid #1e40af; font-size: 10px; text-transform: uppercase;">${escapeHtml(c)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${tbodyHtml}
        </tbody>
      </table>

      <div style="border-top: 1px solid #cbd5e1; padding-top: 10px; text-align: center; font-size: 9.5px; color: #94a3b8;">
        Documento Oficial emitido por Sistema ERP Miauloo • ${escapeHtml(MIAULOO_ADDRESS)} • Tel: 427 116 9640
      </div>
    </div>
  `;

  return printElement(tableHtml, docTitle || title);
}

// ============================================================================
// 4. PRINT AND PDF EXPORT FOR INDIVIDUAL SALE NOTES (NOTAS DE VENTA MIAULOO)
// ============================================================================

export async function exportSaleNoteToPDF(note: SaleNote) {
  const { jsPDF, autoTable, MIAULOO_LOGO_BASE64 } = await loadPdfTools();
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter'
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Top header banner
  doc.setFillColor(30, 58, 138); // #1E3A8A
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Miauloo Logo (PNG base64)
  try {
    if (MIAULOO_LOGO_BASE64) {
      doc.addImage(MIAULOO_LOGO_BASE64, 'PNG', 12, 3, 14, 17);
    }
  } catch (err) {
    console.warn('Could not render logo in sale note PDF:', err);
  }

  // Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('MIAULOO', 30, 11);

  // Verse / slogan
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(224, 242, 254);
  doc.text('"PURIFICAME CON HISOPO, Y SERÉ LIMPIO; LÁVAME, Y SERÉ MÁS BLANCO QUE LA NIEVE"', 30, 18);

  // Red Note badge
  doc.setFillColor(254, 242, 242);
  doc.rect(pageWidth - 65, 5, 50, 14, 'F');
  doc.setDrawColor(220, 38, 38);
  doc.rect(pageWidth - 65, 5, 50, 14, 'D');

  doc.setTextColor(220, 38, 38);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('NOTA DE VENTA', pageWidth - 40, 10, { align: 'center' });
  doc.setFontSize(11);
  doc.text(`No. ${note.noteNo}`, pageWidth - 40, 16, { align: 'center' });

  // Client info card
  doc.setFillColor(254, 243, 199); // amber-50
  doc.setDrawColor(251, 191, 36);
  doc.rect(14, 30, pageWidth - 28, 20, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 58, 138);
  doc.text('CLIENTE:', 18, 37);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.clientName.toUpperCase(), 38, 37);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('FECHA:', pageWidth - 70, 37);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.date, pageWidth - 52, 37);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('TELÉFONO:', 18, 45);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.phone || '4271169640', 40, 45);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('CIUDAD:', pageWidth - 70, 45);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.city || 'San Juan del Río, Qro.', pageWidth - 52, 45);

  // Items Table
  const tableData = note.items.map(it => [
    String(it.pieces || 0),
    (it.product || '').toUpperCase(),
    (it.containerType || '—').toUpperCase(),
    `$${Number(it.unitPrice || 0).toFixed(2)}`,
    `$${Number(it.total || 0).toFixed(2)}`
  ]);

  autoTable(doc, {
    startY: 55,
    head: [['PIEZA', 'DESCRIPCIÓN DEL PRODUCTO', 'TIPO DE ENVASE', 'P. UNITARIO', 'IMPORTE']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 16 },
      1: { halign: 'left' },
      2: { halign: 'center', cellWidth: 34 },
      3: { halign: 'right', cellWidth: 28 },
      4: { halign: 'right', cellWidth: 28 }
    },
    styles: {
      fontSize: 8.2,
      cellPadding: 2.8,
      textColor: [15, 23, 42]
    },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 120;

  // Summary totals box
  const totalsBoxX = pageWidth - 79;
  const totalsBoxY = finalY + 8;
  const noteDiscountPct = Number(note.discountPercent || 0);
  const noteDiscountAmt = Number(note.discountAmount || 0);
  const hasNoteDiscount = noteDiscountPct > 0;
  const totalsBoxH = hasNoteDiscount ? 30 : 24;
  
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(totalsBoxX, totalsBoxY, 65, totalsBoxH, 'FD');

  const noteTax = Number(note.tax || 0);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('SUBTOTAL:', totalsBoxX + 4, totalsBoxY + 6);
  doc.text(`$${Number(note.subtotal || 0).toFixed(2)}`, totalsBoxX + 61, totalsBoxY + 6, { align: 'right' });

  let nextRowY = totalsBoxY + 12;
  if (hasNoteDiscount) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 83, 9);
    doc.text(`DESC. DIST. (${noteDiscountPct}%):`, totalsBoxX + 4, nextRowY);
    doc.text(`-$${noteDiscountAmt.toFixed(2)}`, totalsBoxX + 61, nextRowY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    nextRowY += 6;
  }

  doc.text(noteTax > 0 ? 'IVA (16%):' : 'IVA (0% / Exento):', totalsBoxX + 4, nextRowY);
  doc.text(`$${noteTax.toFixed(2)}`, totalsBoxX + 61, nextRowY, { align: 'right' });

  const totalBarY = nextRowY + 3;
  doc.setFillColor(30, 58, 138);
  doc.rect(totalsBoxX, totalBarY, 65, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('TOTAL:', totalsBoxX + 4, totalBarY + 6);
  doc.text(`$${Number(note.total || 0).toFixed(2)}`, totalsBoxX + 61, totalBarY + 6, { align: 'right' });

  const tierLabelMap: Record<string, string> = {
    lista: 'Precio de Lista (Adquisición)',
    menudeo: 'Precio Menudeo',
    medio_mayoreo: 'Precio Medio Mayoreo',
    mayoreo: 'Precio Mayoreo'
  };

  // Notes / Price Tier info
  if (note.notes || note.priceTier) {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, totalsBoxY, pageWidth - 99, totalsBoxH, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    let leftY = totalsBoxY + 6;
    if (note.priceTier && tierLabelMap[note.priceTier]) {
      doc.setTextColor(30, 58, 138);
      doc.text(`TARIFA APLICADA: ${tierLabelMap[note.priceTier]}`, 18, leftY);
      leftY += 5.5;
      doc.setTextColor(71, 85, 105);
    }
    if (note.notes) {
      doc.text('OBSERVACIONES:', 18, leftY);
      doc.setFont('helvetica', 'normal');
      const splitNotes = doc.splitTextToSize(note.notes, pageWidth - 107);
      doc.text(splitNotes, 18, leftY + 5);
    }
  }

  // Signatures
  const signY = totalsBoxY + totalsBoxH + 16;
  doc.setDrawColor(148, 163, 184);
  doc.line(25, signY, 85, signY);
  doc.line(pageWidth - 85, signY, pageWidth - 25, signY);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('RECIBÍ DE CONFORMIDAD (CLIENTE)', 55, signY + 5, { align: 'center' });
  doc.text('ENTREGADO POR (MIAULOO)', pageWidth - 55, signY + 5, { align: 'center' });

  // Contact Footer
  const footerY = doc.internal.pageSize.getHeight() - 12;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, footerY - 4, pageWidth - 14, footerY - 4);

  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`MIAULOO • ${MIAULOO_ADDRESS} • Tel: 427 116 9640`, pageWidth / 2, footerY, { align: 'center' });

  const fileName = `Nota_Venta_${note.noteNo.replace(/\s+/g, '_')}.pdf`;
  doc.save(fileName);
}

export async function printSaleNoteReceipt(note: SaleNote) {
  const logoSrc = cachedLogoBase64 || await loadLogoBase64();
  const htmlContent = `
    <div style="max-width: 800px; margin: 0 auto; padding: 20px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a;">
      <!-- Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1E3A8A; padding-bottom: 12px; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <img src="${logoSrc}" alt="Miauloo" style="height: 48px; width: auto; object-fit: contain;" onerror="this.style.display='none'" />
          <div>
            <h1 style="font-size: 24px; font-weight: 900; letter-spacing: 1px; color: #1E3A8A; margin: 0; font-family: serif; text-transform: uppercase;">
              MIAULOO
            </h1>
            <p style="font-size: 8px; font-style: italic; font-weight: 600; color: #164e63; margin: 2px 0 0 0;">
              "PURIFICAME CON HISOPO, Y SERÉ LIMPIO; LÁVAME, Y SERÉ MÁS BLANCO QUE LA NIEVE"
            </p>
          </div>
        </div>

        <div style="text-align: right;">
          <div style="background: #1E3A8A; color: white; padding: 4px 12px; border-radius: 4px; font-weight: bold; font-size: 13px; display: inline-block;">
            NOTA DE VENTA
          </div>
          <div style="color: #dc2626; font-weight: 900; font-size: 17px; margin-top: 4px;">
            No. ${note.noteNo}
          </div>
          <div style="font-size: 10px; font-weight: 600; color: #475569; margin-top: 2px;">
            FECHA: <u>${note.date}</u>
          </div>
        </div>
      </div>

      <!-- Client Info -->
      <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 10px 14px; margin-bottom: 16px; font-size: 11px;">
        <div style="margin-bottom: 4px;">
          <strong style="color: #1E3A8A;">NOMBRE:</strong>
          <span style="font-weight: 700; text-transform: uppercase; margin-left: 6px;">${note.clientName}</span>
        </div>
        <div style="display: flex; gap: 24px;">
          <div>
            <strong style="color: #1E3A8A;">TELÉFONO:</strong>
            <span style="margin-left: 4px;">${note.phone || '4271169640'}</span>
          </div>
          <div>
            <strong style="color: #1E3A8A;">CIUDAD:</strong>
            <span style="margin-left: 4px;">${note.city || 'San Juan del Río, Qro.'}</span>
          </div>
        </div>
      </div>

      <!-- Items Table -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; border: 1px solid #1E3A8A; border-radius: 4px; overflow: hidden;">
        <thead>
          <tr style="background: #1E3A8A; color: white; font-weight: bold; font-size: 10px; text-transform: uppercase;">
            <th style="padding: 8px; text-align: center; width: 55px; border-right: 1px solid #1e40af;">PIEZA</th>
            <th style="padding: 8px; text-align: left; border-right: 1px solid #1e40af;">PRODUCTO</th>
            <th style="padding: 8px; text-align: center; width: 125px; border-right: 1px solid #1e40af;">TIPO DE ENVASE</th>
            <th style="padding: 8px; text-align: right; width: 90px; border-right: 1px solid #1e40af;">P.U</th>
            <th style="padding: 8px; text-align: right; width: 95px;">IMPORTE</th>
          </tr>
        </thead>
        <tbody>
          ${note.items.map((it, idx) => `
            <tr style="border-bottom: 1px solid #e2e8f0; background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
              <td style="padding: 7px; text-align: center; border-right: 1px solid #e2e8f0; font-weight: 600;">${it.pieces || 0}</td>
              <td style="padding: 7px; border-right: 1px solid #e2e8f0; font-weight: 700; text-transform: uppercase;">${escapeHtml(it.product || '')}</td>
              <td style="padding: 7px; text-align: center; border-right: 1px solid #e2e8f0; color: #334155; font-weight: 600;">${escapeHtml(it.containerType || '—')}</td>
              <td style="padding: 7px; text-align: right; border-right: 1px solid #e2e8f0;">$${Number(it.unitPrice || 0).toFixed(2)}</td>
              <td style="padding: 7px; text-align: right; font-weight: 900; color: #0f172a;">$${Number(it.total || 0).toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <!-- Totals & Notes -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div style="max-width: 440px;">
          ${note.priceTier ? `
            <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 5px 10px; border-radius: 4px; font-size: 10px; color: #1E3A8A; font-weight: 700; margin-bottom: 6px; display: inline-block;">
              Tarifa aplicada: ${
                note.priceTier === 'lista' ? 'Precio de Lista (Adquisición)' :
                note.priceTier === 'medio_mayoreo' ? 'Precio Medio Mayoreo' :
                note.priceTier === 'mayoreo' ? 'Precio Mayoreo' :
                'Precio Menudeo'
              }
            </div>
          ` : ''}
          ${note.notes ? `
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 8px 12px; border-radius: 4px; font-size: 10px; color: #475569;">
              <strong style="color: #0f172a;">Observaciones:</strong> ${note.notes}
            </div>
          ` : '<div></div>'}
        </div>

        <div style="width: 245px; border: 1px solid #1E3A8A; border-radius: 4px; overflow: hidden; font-size: 11px;">
          <div style="display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #e2e8f0;">
            <span style="font-weight: 600;">SUBTOTAL:</span>
            <span>$${Number(note.subtotal || 0).toFixed(2)}</span>
          </div>
          ${Number(note.discountPercent || 0) > 0 ? `
            <div style="display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; background: #fffbeb; color: #92400e; font-weight: 700;">
              <span>DESC. DISTINGUIDO (${note.discountPercent}%):</span>
              <span>-$${Number(note.discountAmount || 0).toFixed(2)}</span>
            </div>
          ` : ''}
          <div style="display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; color: ${Number(note.tax || 0) > 0 ? '#1E3A8A' : '#64748b'}; font-weight: ${Number(note.tax || 0) > 0 ? '600' : '400'};">
            <span>${Number(note.tax || 0) > 0 ? 'IVA (16%):' : 'IVA (0%):'}</span>
            <span>$${Number(note.tax || 0).toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 10px; background: #1E3A8A; color: white; font-weight: 900; font-size: 13px;">
            <span>TOTAL:</span>
            <span>$${Number(note.total || 0).toFixed(2)}</span>
          </div>
        </div>
      </div>

      <!-- Signatures -->
      <div style="display: flex; justify-content: space-around; margin-top: 40px; margin-bottom: 30px; text-align: center; font-size: 9px; color: #64748b;">
        <div>
          <div style="width: 180px; border-bottom: 1px solid #94a3b8; margin-bottom: 6px;"></div>
          <span>RECIBÍ DE CONFORMIDAD (CLIENTE)</span>
        </div>
        <div>
          <div style="width: 180px; border-bottom: 1px solid #94a3b8; margin-bottom: 6px;"></div>
          <span>ENTREGADO POR (MIAULOO)</span>
        </div>
      </div>

      <!-- Footer -->
      <div style="border-top: 1px solid #cbd5e1; padding-top: 10px; text-align: center; font-size: 9px; color: #64748b;">
        MIAULOO • Soluciones Integrales de Abasto • ${MIAULOO_ADDRESS} • Tel: 427 116 9640
      </div>
    </div>
  `;

  return printElement(htmlContent, `Nota_Venta_${note.noteNo}`);
}

// ============================================================================
// 5. PRINT AND PDF EXPORT FOR TRANSFER SHEETS (HOJAS DE TRASLADO)
// ============================================================================

export async function exportTransferSheetToPDF(sheet: TransferSheet) {
  const { jsPDF, autoTable, MIAULOO_LOGO_BASE64 } = await loadPdfTools();
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter'
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Top header banner
  doc.setFillColor(11, 37, 69); // #0B2545
  doc.rect(0, 0, pageWidth, 22, 'F');

  // Miauloo Logo (PNG base64)
  try {
    if (MIAULOO_LOGO_BASE64) {
      doc.addImage(MIAULOO_LOGO_BASE64, 'PNG', 12, 2.5, 13, 16);
    }
  } catch (err) {
    console.warn('Could not render logo in transfer sheet PDF:', err);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('HOJA DE TRASLADO DE PRODUCTOS', 28, 11);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('MIAULOO • Control Logístico de Mercancía en Tránsito', 28, 16.5);

  // Folio badge
  doc.setFillColor(238, 242, 255);
  doc.rect(pageWidth - 60, 4, 46, 14, 'F');
  doc.setTextColor(11, 37, 69);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('FOLIO:', pageWidth - 37, 9, { align: 'center' });
  doc.setFontSize(11);
  doc.text(sheet.folio, pageWidth - 37, 15, { align: 'center' });

  // Metadata Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, 26, pageWidth - 28, 33, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('EXPEDIDO EN:', 18, 31.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(MIAULOO_ADDRESS, 43, 31.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CLIENTE DESTINO:', 18, 38);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.clientName, 48, 38);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('FECHA:', pageWidth - 70, 38);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.date, pageWidth - 54, 38);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('DESTINO:', 18, 44.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.destination || 'Entrega a domicilio', 35, 44.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('OPERADOR:', 18, 51);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.operator || 'No asignado', 38, 51);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('PLACAS:', pageWidth - 70, 51);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.plateNo || 'S/P', pageWidth - 54, 51);

  // Items table
  const tableData = sheet.items.map(it => [
    `${it.quantity} ${it.unit}`,
    it.description,
    it.containerType || '—',
    it.unitPrice !== undefined && it.unitPrice !== null ? `$${Number(it.unitPrice || 0).toFixed(2)}` : 'S/P',
    it.total !== undefined && it.total !== null ? `$${Number(it.total || 0).toFixed(2)}` : 'S/P'
  ]);

  autoTable(doc, {
    startY: 60,
    head: [['CANTIDAD', 'DESCRIPCIÓN DE MERCANCÍA / INSUMOS', 'TIPO DE ENVASE', 'P. UNITARIO', 'IMPORTE']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [11, 37, 69],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 24 },
      1: { halign: 'left' },
      2: { halign: 'center', cellWidth: 32 },
      3: { halign: 'right', cellWidth: 26 },
      4: { halign: 'right', cellWidth: 26 }
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.4
    },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 130;

  // Summary totals box (Subtotal, Descuento Distinguido, IVA, Total)
  const sheetSubtotal = Number(sheet.subtotal || 0);
  const sheetDiscountPct = Number(sheet.discountPercent || 0);
  const sheetDiscountAmt = Number(sheet.discountAmount || 0);
  const hasSheetDiscount = sheetDiscountPct > 0;
  const sheetTax = Number(sheet.tax || 0);
  const sheetTotal = Number(sheet.total || 0);
  const totalsBoxX = pageWidth - 82;
  const totalsBoxY = finalY + 6;
  const totalsBoxH = hasSheetDiscount ? 30 : 24;

  const sheetTierMap: Record<string, string> = {
    lista: 'Precio de Lista (Adquisición)',
    menudeo: 'Precio Menudeo',
    medio_mayoreo: 'Precio Medio Mayoreo',
    mayoreo: 'Precio Mayoreo'
  };
  if (sheet.priceTier && sheetTierMap[sheet.priceTier]) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(11, 37, 69);
    doc.text(`TARIFA APLICADA: ${sheetTierMap[sheet.priceTier]}`, 14, totalsBoxY + 6);
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(11, 37, 69);
  doc.rect(totalsBoxX, totalsBoxY, 68, totalsBoxH, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('SUBTOTAL:', totalsBoxX + 4, totalsBoxY + 6);
  doc.text(`$${sheetSubtotal.toFixed(2)}`, totalsBoxX + 64, totalsBoxY + 6, { align: 'right' });

  let tsNextRowY = totalsBoxY + 12;
  if (hasSheetDiscount) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 83, 9);
    doc.text(`DESC. DIST. (${sheetDiscountPct}%):`, totalsBoxX + 4, tsNextRowY);
    doc.text(`-$${sheetDiscountAmt.toFixed(2)}`, totalsBoxX + 64, tsNextRowY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    tsNextRowY += 6;
  }

  doc.text(sheetTax > 0 ? 'I.V.A. (16%):' : 'I.V.A. (0%):', totalsBoxX + 4, tsNextRowY);
  doc.text(`$${sheetTax.toFixed(2)}`, totalsBoxX + 64, tsNextRowY, { align: 'right' });

  const tsTotalBarY = tsNextRowY + 3;
  doc.setFillColor(11, 37, 69);
  doc.rect(totalsBoxX, tsTotalBarY, 68, 9, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL:', totalsBoxX + 4, tsTotalBarY + 6);
  doc.text(`$${sheetTotal.toFixed(2)}`, totalsBoxX + 64, tsTotalBarY + 6, { align: 'right' });

  const footerY = doc.internal.pageSize.getHeight() - 10;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`MIAULOO • ${MIAULOO_ADDRESS} • Tel: 427 116 9640`, pageWidth / 2, footerY, { align: 'center' });

  doc.save(`Hoja_Traslado_${sheet.folio.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export async function printTransferSheetReceipt(sheet: TransferSheet) {
  const logoSrc = cachedLogoBase64 || await loadLogoBase64();
  const htmlContent = `
    <div style="max-width: 820px; margin: 0 auto; padding: 20px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a;">
      <div style="background: #0B2545; color: white; font-weight: 900; text-align: center; padding: 8px; font-size: 15px; letter-spacing: 1px; text-transform: uppercase; border-radius: 4px 4px 0 0;">
        HOJA DE TRASLADO DE PRODUCTOS
      </div>

      <div style="display: flex; border: 1px solid #0B2545; border-top: none; font-size: 11px;">
        <div style="width: 35%; padding: 12px; border-right: 1px solid #0B2545; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: #f8fafc;">
          <img src="${logoSrc}" alt="Miauloo" style="height: 48px; width: auto; object-fit: contain; margin-bottom: 6px;" />
          <div style="font-weight: 800; font-size: 9px; text-transform: uppercase; color: #0B2545; line-height: 1.2;">
            SOLUCIONES INTEGRALES DE ABASTO, LIMPIEZA Y RECOLECCION
          </div>
        </div>

        <div style="width: 65%; font-size: 10px;">
          <div style="display: flex; border-bottom: 1px solid #0B2545;">
            <div style="width: 50%; padding: 5px 8px; border-right: 1px solid #0B2545;"><strong>RFC:</strong> ${MIAULOO_RFC}</div>
            <div style="width: 50%; padding: 5px 8px;"><strong>E-MAIL:</strong> ${MIAULOO_EMAIL}</div>
          </div>
          <div style="padding: 5px 8px; border-bottom: 1px solid #0B2545;">
            <strong>MOVIL:</strong> ${MIAULOO_PHONE}
          </div>
          <div style="padding: 5px 8px; border-bottom: 1px solid #0B2545;">
            <strong>Expedido en:</strong> ${MIAULOO_ADDRESS}
          </div>
          <div style="display: flex; border-bottom: 1px solid #0B2545;">
            <div style="width: 50%; padding: 5px 8px; border-right: 1px solid #0B2545;"><strong>Fecha:</strong> ${sheet.date}</div>
            <div style="width: 50%; padding: 5px 8px; font-weight: bold; color: #1e3a8a; background: #eff6ff;"><strong>Folio:</strong> ${sheet.folio}</div>
          </div>
          <div style="display: flex;">
            <div style="width: 50%; padding: 5px 8px; border-right: 1px solid #0B2545;"><strong>Lugar:</strong> ${sheet.expeditedIn || 'San Juan del Rio, Qro.'}</div>
            <div style="width: 50%; padding: 5px 8px;"><strong>Elaborado por:</strong> ${sheet.elaboratedBy || 'Areli Antonia Mireles Cruz'}</div>
          </div>
        </div>
      </div>

      <div style="border: 1px solid #0B2545; border-top: none; padding: 10px; font-size: 10.5px; background: #ffffff;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <div><strong>Cliente:</strong> <span style="text-transform: uppercase; font-weight: bold;">${sheet.clientName}</span></div>
          <div><strong>Destino:</strong> <span style="text-transform: uppercase;">${sheet.destination || ''}</span></div>
        </div>
        <div style="display: flex; gap: 16px; border-top: 1px solid #e2e8f0; padding-top: 4px; margin-bottom: 4px;">
          <div><strong>Dirección:</strong> ${sheet.address || ''}</div>
          <div><strong>C.P.:</strong> ${sheet.cp || ''}</div>
          <div><strong>Colonia:</strong> ${sheet.colonia || ''}</div>
        </div>
        <div style="display: flex; gap: 16px; border-top: 1px solid #e2e8f0; padding-top: 4px; margin-bottom: 4px;">
          <div><strong>Régimen Fiscal:</strong> ${sheet.fiscalRegimen || ''}</div>
          <div><strong>Tel:</strong> ${sheet.phone || ''}</div>
        </div>
        <div style="display: flex; gap: 24px; border-top: 1px solid #e2e8f0; padding-top: 4px; margin-bottom: 4px;">
          <div><strong>No. Cliente:</strong> ${sheet.clientNo || ''}</div>
          <div><strong>R.F.C.:</strong> ${sheet.rfc || ''}</div>
        </div>
        <div style="border-top: 1px solid #e2e8f0; padding-top: 4px; margin-bottom: 4px;">
          <strong>Forma de Pago:</strong> ${sheet.paymentForm || ''}
        </div>
        <div style="display: flex; gap: 20px; border-top: 1px solid #e2e8f0; padding-top: 4px; background: #f8fafc; padding: 4px 6px;">
          <div><strong>Operador:</strong> ${sheet.operator || ''}</div>
          <div><strong>No. de Placas:</strong> ${sheet.plateNo || ''}</div>
        </div>
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-top: 10px; border: 1px solid #0B2545; font-size: 10.5px;">
        <thead>
          <tr style="background: #0B2545; color: white; text-transform: uppercase; font-size: 9.5px;">
            <th style="padding: 7px; text-align: center; width: 60px; border-right: 1px solid #1e3a8a;">Cantidad</th>
            <th style="padding: 7px; text-align: center; width: 55px; border-right: 1px solid #1e3a8a;">Unidad</th>
            <th style="padding: 7px; text-align: left; border-right: 1px solid #1e3a8a;">Descripción</th>
            <th style="padding: 7px; text-align: center; width: 115px; border-right: 1px solid #1e3a8a;">Tipo de Envase</th>
            <th style="padding: 7px; text-align: right; width: 82px; border-right: 1px solid #1e3a8a;">P/U</th>
            <th style="padding: 7px; text-align: right; width: 92px;">Importe</th>
          </tr>
        </thead>
        <tbody>
          ${sheet.items.map((it, idx) => `
            <tr style="border-bottom: 1px solid #cbd5e1; background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
              <td style="padding: 6px; text-align: center; border-right: 1px solid #cbd5e1; font-weight: 600;">${it.quantity}</td>
              <td style="padding: 6px; text-align: center; border-right: 1px solid #cbd5e1; text-transform: uppercase;">${escapeHtml(it.unit || '')}</td>
              <td style="padding: 6px; border-right: 1px solid #cbd5e1; font-weight: 700; text-transform: uppercase;">${escapeHtml(it.description || '')}</td>
              <td style="padding: 6px; text-align: center; border-right: 1px solid #cbd5e1; color: #334155; font-weight: 600;">${escapeHtml(it.containerType || '—')}</td>
              <td style="padding: 6px; text-align: right; border-right: 1px solid #cbd5e1;">$${Number(it.unitPrice || 0).toFixed(2)}</td>
              <td style="padding: 6px; text-align: right; font-weight: 900;">$${Number(it.total || 0).toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-top: 10px;">
        <div>
          ${sheet.priceTier ? `
            <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 5px 10px; border-radius: 4px; font-size: 10px; color: #0B2545; font-weight: 700;">
              Tarifa aplicada: ${
                sheet.priceTier === 'lista' ? 'Precio de Lista (Adquisición)' :
                sheet.priceTier === 'medio_mayoreo' ? 'Precio Medio Mayoreo' :
                sheet.priceTier === 'mayoreo' ? 'Precio Mayoreo' :
                'Precio Menudeo'
              }
            </div>
          ` : ''}
        </div>
        <div style="width: 270px; border: 1px solid #0B2545; font-size: 11px;">
          <div style="display: flex; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid #cbd5e1;">
            <strong>SUBTOTAL:</strong>
            <span>$${Number(sheet.subtotal || 0).toFixed(2)}</span>
          </div>
          ${Number(sheet.discountPercent || 0) > 0 ? `
            <div style="display: flex; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid #cbd5e1; background: #fffbeb; color: #92400e; font-weight: 700;">
              <span>DESC. DISTINGUIDO (${sheet.discountPercent}%):</span>
              <span>-$${Number(sheet.discountAmount || 0).toFixed(2)}</span>
            </div>
          ` : ''}
          <div style="display: flex; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid #cbd5e1; color: ${Number(sheet.tax || 0) > 0 ? '#0B2545' : '#64748b'}; font-weight: ${Number(sheet.tax || 0) > 0 ? '600' : '400'};">
            <span>${Number(sheet.tax || 0) > 0 ? 'I.V.A (16%):' : 'I.V.A (0%):'}</span>
            <span>$${Number(sheet.tax || 0).toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 7px 10px; background: #0B2545; color: white; font-weight: 900; font-size: 13px;">
            <span>TOTAL:</span>
            <span>$${Number(sheet.total || 0).toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div style="border: 1px solid #0B2545; padding: 10px; margin-top: 12px; font-size: 9.5px; background: #f8fafc;">
        <p style="margin: 0 0 6px 0; line-height: 1.3;">
          <strong style="color: #b91c1c;">NOTA:</strong> Al momento de la entrega de su pedido, por favor revise que este sea correcto en cuanto a cantidad y producto de acuerdo a lo solicitado. En caso de que todo esté conforme, por favor agregue la siguiente leyenda: <strong>"Recibí mi pedido completo"</strong>, su nombre, firma y fecha.
        </p>
        ${sheet.notes ? `<div style="border-top: 1px solid #e2e8f0; padding-top: 4px; margin-top: 4px;"><strong>Observaciones:</strong> ${sheet.notes}</div>` : ''}

        <div style="margin-top: 35px; display: flex; justify-content: center; text-align: center;">
          <div style="width: 240px; border-top: 2px solid #0f172a; padding-top: 4px;">
            <div style="font-weight: bold; text-transform: uppercase;">${sheet.clientName}</div>
            <div style="color: #64748b; font-size: 9px;">Acepto de Conformidad (Firma)</div>
          </div>
        </div>
      </div>

      <div style="margin-top: 10px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 6px;">
        MIAULOO • Soluciones Integrales de Abasto • ${MIAULOO_ADDRESS} • Tel: 427 116 9640
      </div>
    </div>
  `;

  return printElement(htmlContent, `Hoja_Traslado_${sheet.folio}`);
}

// ============================================================================
// 6. PRINT AND PDF EXPORT FOR HR PAYROLL RECEIPTS (RECIBOS DE NÓMINA MIAULOO)
// ============================================================================

export async function exportPayrollReceiptToPDF(payroll: PayrollRecord, employee?: User) {
  const { jsPDF, autoTable, MIAULOO_LOGO_BASE64 } = await loadPdfTools();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFillColor(3, 43, 78);
  doc.rect(0, 0, pageWidth, 24, 'F');
  try {
    if (MIAULOO_LOGO_BASE64) {
      doc.addImage(MIAULOO_LOGO_BASE64, 'PNG', 12, 3.5, 14, 17);
    }
  } catch { /* ignore */ }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('RECIBO DE NÓMINA', 30, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`MIAULOO • RFC: ${MIAULOO_RFC} • ${MIAULOO_ADDRESS}`, 30, 17);

  // Folio badge
  doc.setFillColor(239, 246, 255);
  doc.rect(pageWidth - 56, 5, 42, 14, 'F');
  doc.setTextColor(3, 43, 78);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('FOLIO NÓMINA', pageWidth - 35, 10, { align: 'center' });
  doc.setFontSize(10.5);
  doc.text(payroll.folio, pageWidth - 35, 16, { align: 'center' });

  // Employee & Period Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, 29, pageWidth - 28, 32, 'FD');

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('EMPLEADO:', 18, 36);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(payroll.employeeName.toUpperCase(), 42, 36);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('PERIODO:', pageWidth - 82, 36);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${payroll.periodType} (${payroll.periodStart} a ${payroll.periodEnd})`, pageWidth - 62, 36);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('PUESTO / ÁREA:', 18, 43);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${payroll.jobTitle || employee?.jobTitle || 'Colaborador'} • ${payroll.department || employee?.department || 'General'}`, 48, 43);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('FECHA DE PAGO:', pageWidth - 82, 43);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(payroll.paymentDate, pageWidth - 52, 43);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('RFC / CURP / NSS:', 18, 50);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`RFC: ${employee?.rfc || 'N/A'}  •  CURP: ${employee?.curp || 'N/A'}  •  NSS: ${employee?.nss || 'N/A'}`, 52, 50);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('MÉTODO DE PAGO:', 18, 57);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${payroll.paymentMethod}  •  Estatus: ${payroll.status.toUpperCase()}`, 52, 57);

  // Concept breakdown table
  const rows: string[][] = [
    ['PERCEPCIÓN', `Sueldo Base (${payroll.periodType})`, `$${Number(payroll.baseSalary || 0).toFixed(2)}`, '$0.00'],
  ];
  if (Number(payroll.overtimeHours || 0) > 0 || Number(payroll.overtimeAmount || 0) > 0) {
    rows.push(['PERCEPCIÓN', `Horas Extras (${Number(payroll.overtimeHours || 0)} hrs)`, `$${Number(payroll.overtimeAmount || 0).toFixed(2)}`, '$0.00']);
  }
  if (Number(payroll.bonuses || 0) > 0) {
    rows.push(['PERCEPCIÓN', `Bonos e Incentivos${payroll.bonusNotes ? ` (${payroll.bonusNotes})` : ''}`, `$${Number(payroll.bonuses || 0).toFixed(2)}`, '$0.00']);
  }
  if (Number(payroll.deductions || 0) > 0) {
    rows.push(['DEDUCCIÓN', `Descuentos / Retenciones${payroll.deductionNotes ? ` (${payroll.deductionNotes})` : ''}`, '$0.00', `$${Number(payroll.deductions || 0).toFixed(2)}`]);
  }

  const totalPercepciones = Number(payroll.baseSalary || 0) + Number(payroll.overtimeAmount || 0) + Number(payroll.bonuses || 0);
  const totalDeducciones = Number(payroll.deductions || 0);

  autoTable(doc, {
    startY: 66,
    head: [['TIPO', 'CONCEPTO', 'PERCEPCIONES', 'DEDUCCIONES']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [3, 43, 78], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: 'bold' },
      2: { halign: 'right', cellWidth: 34 },
      3: { halign: 'right', cellWidth: 34 }
    },
    styles: { fontSize: 8.5, cellPadding: 3 },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 120;
  const boxX = pageWidth - 84;
  const boxY = finalY + 8;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(3, 43, 78);
  doc.rect(boxX, boxY, 70, 26, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('TOTAL PERCEPCIONES:', boxX + 4, boxY + 6);
  doc.text(`$${totalPercepciones.toFixed(2)}`, boxX + 66, boxY + 6, { align: 'right' });

  doc.text('TOTAL DEDUCCIONES:', boxX + 4, boxY + 12.5);
  doc.text(`-$${totalDeducciones.toFixed(2)}`, boxX + 66, boxY + 12.5, { align: 'right' });

  doc.setFillColor(3, 43, 78);
  doc.rect(boxX, boxY + 16, 70, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('NETO A PAGAR:', boxX + 4, boxY + 22.5);
  doc.text(`$${Number(payroll.netTotal || 0).toFixed(2)}`, boxX + 66, boxY + 22.5, { align: 'right' });

  if (payroll.notes) {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, boxY, pageWidth - 104, 26, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('OBSERVACIONES:', 18, boxY + 6);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(payroll.notes, pageWidth - 112), 18, boxY + 12);
  }

  // Legal acknowledgement & signatures
  const ackY = boxY + 34;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Recibí de conformidad la cantidad neta expresada en este recibo por concepto de salarios, horas extras y bonos del periodo indicado.',
    pageWidth / 2,
    ackY,
    { align: 'center' }
  );

  const signY = ackY + 24;
  doc.setDrawColor(148, 163, 184);
  doc.line(25, signY, 85, signY);
  doc.line(pageWidth - 85, signY, pageWidth - 25, signY);
  doc.setFontSize(7.5);
  doc.text(`FIRMA DEL EMPLEADO (${payroll.employeeName.toUpperCase()})`, 55, signY + 5, { align: 'center' });
  doc.text('AUTORIZACIÓN / RECURSOS HUMANOS (MIAULOO)', pageWidth - 55, signY + 5, { align: 'center' });

  doc.save(`Recibo_Nomina_${payroll.folio.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export async function printPayrollReceipt(payroll: PayrollRecord, employee?: User) {
  const logoSrc = cachedLogoBase64 || await loadLogoBase64();
  const totalPercepciones = Number(payroll.baseSalary || 0) + Number(payroll.overtimeAmount || 0) + Number(payroll.bonuses || 0);
  const totalDeducciones = Number(payroll.deductions || 0);

  const html = `
    <div style="max-width: 780px; margin: 0 auto; padding: 18px; font-family: system-ui, -apple-system, sans-serif; color: #0f172a;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #032B4E; padding-bottom: 12px; margin-bottom: 16px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <img src="${logoSrc}" alt="Miauloo" style="height: 46px; width: auto; object-fit: contain;" />
          <div>
            <h1 style="margin: 0; font-size: 19px; font-weight: 900; color: #032B4E; letter-spacing: 0.5px;">RECIBO DE NÓMINA — MIAULOO</h1>
            <div style="font-size: 10px; color: #64748b; margin-top: 2px;">RFC: ${escapeHtml(MIAULOO_RFC)} • ${escapeHtml(MIAULOO_ADDRESS)}</div>
          </div>
        </div>
        <div style="text-align: right; background: #eff6ff; border: 1px solid #bfdbfe; padding: 6px 12px; border-radius: 6px;">
          <div style="font-size: 9px; font-weight: 700; color: #1e40af; text-transform: uppercase;">Folio Nómina</div>
          <div style="font-size: 15px; font-weight: 900; color: #032B4E;">${escapeHtml(payroll.folio)}</div>
        </div>
      </div>

      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 14px; margin-bottom: 16px; font-size: 11px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <div><strong>Empleado:</strong> <span style="text-transform: uppercase; font-weight: 800;">${escapeHtml(payroll.employeeName)}</span></div>
          <div><strong>Periodo:</strong> ${escapeHtml(payroll.periodType)} (${escapeHtml(payroll.periodStart)} al ${escapeHtml(payroll.periodEnd)})</div>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <div><strong>Puesto / Área:</strong> ${escapeHtml(payroll.jobTitle || employee?.jobTitle || 'Colaborador')} • ${escapeHtml(payroll.department || employee?.department || 'General')}</div>
          <div><strong>Fecha de Pago:</strong> ${escapeHtml(payroll.paymentDate)}</div>
        </div>
        <div style="display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 6px;">
          <div><strong>RFC:</strong> ${escapeHtml(employee?.rfc || 'N/A')} &nbsp;|&nbsp; <strong>CURP:</strong> ${escapeHtml(employee?.curp || 'N/A')} &nbsp;|&nbsp; <strong>NSS:</strong> ${escapeHtml(employee?.nss || 'N/A')}</div>
          <div><strong>Pago:</strong> ${escapeHtml(payroll.paymentMethod)}</div>
        </div>
      </div>

      <table style="width: 100%; border-collapse: collapse; border: 1px solid #032B4E; font-size: 11px; margin-bottom: 16px;">
        <thead>
          <tr style="background: #032B4E; color: #ffffff; text-transform: uppercase; font-size: 10px;">
            <th style="padding: 8px; text-align: left; width: 100px;">Tipo</th>
            <th style="padding: 8px; text-align: left;">Concepto</th>
            <th style="padding: 8px; text-align: right; width: 115px;">Percepciones</th>
            <th style="padding: 8px; text-align: right; width: 115px;">Deducciones</th>
          </tr>
        </thead>
        <tbody>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 7px 8px; font-weight: 700; color: #047857;">PERCEPCIÓN</td>
            <td style="padding: 7px 8px;">Sueldo Base (${escapeHtml(payroll.periodType)})</td>
            <td style="padding: 7px 8px; text-align: right; font-weight: 700;">$${Number(payroll.baseSalary || 0).toFixed(2)}</td>
            <td style="padding: 7px 8px; text-align: right; color: #94a3b8;">$0.00</td>
          </tr>
          ${Number(payroll.overtimeHours || 0) > 0 || Number(payroll.overtimeAmount || 0) > 0 ? `
          <tr style="border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
            <td style="padding: 7px 8px; font-weight: 700; color: #047857;">PERCEPCIÓN</td>
            <td style="padding: 7px 8px;">Horas Extras (${Number(payroll.overtimeHours || 0)} hrs)</td>
            <td style="padding: 7px 8px; text-align: right; font-weight: 700;">$${Number(payroll.overtimeAmount || 0).toFixed(2)}</td>
            <td style="padding: 7px 8px; text-align: right; color: #94a3b8;">$0.00</td>
          </tr>` : ''}
          ${Number(payroll.bonuses || 0) > 0 ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 7px 8px; font-weight: 700; color: #047857;">PERCEPCIÓN</td>
            <td style="padding: 7px 8px;">Bonos e Incentivos${payroll.bonusNotes ? ` (${escapeHtml(payroll.bonusNotes)})` : ''}</td>
            <td style="padding: 7px 8px; text-align: right; font-weight: 700;">$${Number(payroll.bonuses || 0).toFixed(2)}</td>
            <td style="padding: 7px 8px; text-align: right; color: #94a3b8;">$0.00</td>
          </tr>` : ''}
          ${Number(payroll.deductions || 0) > 0 ? `
          <tr style="border-bottom: 1px solid #e2e8f0; background: #fef2f2;">
            <td style="padding: 7px 8px; font-weight: 700; color: #dc2626;">DEDUCCIÓN</td>
            <td style="padding: 7px 8px;">Descuentos / Retenciones${payroll.deductionNotes ? ` (${escapeHtml(payroll.deductionNotes)})` : ''}</td>
            <td style="padding: 7px 8px; text-align: right; color: #94a3b8;">$0.00</td>
            <td style="padding: 7px 8px; text-align: right; font-weight: 700; color: #dc2626;">-$${Number(payroll.deductions || 0).toFixed(2)}</td>
          </tr>` : ''}
        </tbody>
      </table>

      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; margin-bottom: 24px;">
        <div style="flex: 1;">
          ${payroll.notes ? `<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; font-size: 10px; color: #475569;"><strong>Observaciones:</strong> ${escapeHtml(payroll.notes)}</div>` : ''}
        </div>
        <div style="width: 260px; border: 1px solid #032B4E; border-radius: 4px; overflow: hidden; font-size: 11px;">
          <div style="display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #cbd5e1;">
            <span>Total Percepciones:</span><strong>$${totalPercepciones.toFixed(2)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #cbd5e1; color: #dc2626;">
            <span>Total Deducciones:</span><strong>-$${totalDeducciones.toFixed(2)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 10px; background: #032B4E; color: #ffffff; font-weight: 900; font-size: 13px;">
            <span>NETO A PAGAR:</span><span>$${Number(payroll.netTotal || 0).toFixed(2)}</span>
          </div>
        </div>
      </div>

      <p style="font-size: 9.5px; color: #64748b; text-align: center; margin: 12px 0 36px 0;">
        Recibí de conformidad la cantidad neta indicada en este recibo por concepto de salarios, horas extras y bonos correspondientes al periodo señalado.
      </p>

      <div style="display: flex; justify-content: space-around; text-align: center; font-size: 9.5px; color: #475569;">
        <div>
          <div style="width: 210px; border-bottom: 1px solid #64748b; margin-bottom: 6px;"></div>
          <div style="font-weight: 700; text-transform: uppercase;">${escapeHtml(payroll.employeeName)}</div>
          <div>Firma de Conformidad (Empleado)</div>
        </div>
        <div>
          <div style="width: 210px; border-bottom: 1px solid #64748b; margin-bottom: 6px;"></div>
          <div style="font-weight: 700;">MIAULOO — RECURSOS HUMANOS</div>
          <div>Autorización y Pago</div>
        </div>
      </div>
    </div>
  `;

  return printElement(html, `Recibo_Nomina_${payroll.folio}`);
}

