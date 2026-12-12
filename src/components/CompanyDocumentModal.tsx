import { useState, useRef, useEffect } from 'react';
import {
  Printer,
  X,
  Bold,
  Italic,
  Underline,
  AlignRight,
  AlignCenter,
  AlignLeft,
  AlignJustify,
  List,
  ListOrdered,
  Table as TableIcon,
  Trash2,
  Upload,
  RotateCcw,
  Undo2,
  Redo2,
  RemoveFormatting,
  FilePlus2,
  PenLine,
  Minus,
  CalendarDays,
} from 'lucide-react';
import { formatDateArabic, getTodayString } from '../utils/arabic';
import { escapeHtml, sanitizeHtmlFragment } from '../utils/html';
import { validateImageFile, imageBytesLookValid, MAX_WATERMARK_IMAGE_BYTES } from '../utils/fileGuards';
import { notifyError } from '../services/notify';
import { confirmDialog } from '../services/dialog';
import {
  countWords,
  DOCUMENT_BASE_FONT_SIZES,
  DOCUMENT_DRAFT_KEY,
  DOCUMENT_FONT_FAMILIES,
  DOCUMENT_LINE_HEIGHTS,
  parseDocumentDraft,
  serializeDocumentDraft,
  type DocumentFontFamily,
} from '../services/documentDraft';

const SELECTION_FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28];
const FONT_STACKS: Record<DocumentFontFamily, string> = {
  Almarai: "'Almarai', 'Tajawal', 'Cairo', sans-serif",
  Cairo: "'Cairo', 'Almarai', 'Tajawal', sans-serif",
  Tajawal: "'Tajawal', 'Almarai', 'Cairo', sans-serif",
};

interface CompanyDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CompanyDocumentModal({
  isOpen,
  onClose,
}: CompanyDocumentModalProps) {
  const [docDate, setDocDate] = useState(() => formatDateArabic(getTodayString()));
  const [subject, setSubject] = useState('');
  const [recipient, setRecipient] = useState('');
  const [baseFontSize, setBaseFontSize] = useState(13);
  const [fontFamily, setFontFamily] = useState<DocumentFontFamily>('Almarai');
  const [lineHeight, setLineHeight] = useState(1.6);
  const [showDate, setShowDate] = useState(true);
  const [showFooter, setShowFooter] = useState(true);
  const [wordCount, setWordCount] = useState(0);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(4);
  const restoredRef = useRef(false);

  // Watermark controls
  const [showWatermark, setShowWatermark] = useState(true);
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.18); // 18% default for clear contrast
  const [watermarkSize, setWatermarkSize] = useState(360); // 360px default
  const [isWatermarkControlsOpen, setIsWatermarkControlsOpen] = useState(false);

  // Watermark Image: supports raster file directly and custom image upload from device
  const [watermarkImage, setWatermarkImage] = useState<string>(() => {
    try {
      return localStorage.getItem('marsilia_custom_watermark') || '/marsilia-watermark.jpg';
    } catch {
      return '/marsilia-watermark.jpg';
    }
  });

  const [isPrinting, setIsPrinting] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const watermarkPopoverRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<(() => void) | null>(null);
  const confirmOpenRef = useRef(false);

  // Restore the autosaved draft once per open, then focus the editor.
  useEffect(() => {
    if (!isOpen) {
      restoredRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if (!restoredRef.current) {
        restoredRef.current = true;
        try {
          const draft = parseDocumentDraft(localStorage.getItem(DOCUMENT_DRAFT_KEY));
          if (editorRef.current && draft.html) {
            editorRef.current.innerHTML = sanitizeHtmlFragment(draft.html);
          }
          setSubject(draft.subject);
          setRecipient(draft.recipient);
          if (draft.docDate) setDocDate(draft.docDate);
          setBaseFontSize(draft.baseFontSize);
          setFontFamily(draft.fontFamily);
          setLineHeight(draft.lineHeight);
          setShowDate(draft.showDate);
          setShowFooter(draft.showFooter);
          setWordCount(countWords(editorRef.current?.innerText || ''));
        } catch {
          // A broken draft must never block the editor.
        }
      }
      editorRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Autosave the draft (debounced). The marsilia_ key is purged on sign-out.
  useEffect(() => {
    if (!isOpen || !restoredRef.current) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          DOCUMENT_DRAFT_KEY,
          serializeDocumentDraft({
            html: editorRef.current?.innerHTML || '',
            subject,
            recipient,
            docDate,
            baseFontSize,
            fontFamily,
            lineHeight,
            showDate,
            showFooter,
          })
        );
      } catch {
        // Storage full/blocked: editing and printing still work.
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [isOpen, subject, recipient, docDate, baseFontSize, fontFamily, lineHeight, showDate, showFooter, wordCount]);

  const saveDraftNow = () => {
    try {
      localStorage.setItem(
        DOCUMENT_DRAFT_KEY,
        serializeDocumentDraft({
          html: editorRef.current?.innerHTML || '',
          subject,
          recipient,
          docDate,
          baseFontSize,
          fontFamily,
          lineHeight,
          showDate,
          showFooter,
        })
      );
    } catch {
      // ignore
    }
  };

  // Close watermark popover when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        watermarkPopoverRef.current &&
        !watermarkPopoverRef.current.contains(event.target as Node)
      ) {
        setIsWatermarkControlsOpen(false);
      }
    }
    if (isWatermarkControlsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isWatermarkControlsOpen]);

  // Handle custom image upload from device
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const refusal = validateImageFile(file, MAX_WATERMARK_IMAGE_BYTES);
    if (refusal) {
      notifyError(refusal);
      e.target.value = '';
      return;
    }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!imageBytesLookValid(head)) {
      notifyError('الملف ده مش صورة حقيقية. اختار صورة PNG أو JPG أو WebP.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        setWatermarkImage(dataUrl);
        try {
          localStorage.setItem('marsilia_custom_watermark', dataUrl);
        } catch (err) {
          console.warn('Could not save watermark to localStorage:', err);
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = ''; // reset input
  };

  const handleResetWatermarkImage = () => {
    setWatermarkImage('/marsilia-watermark.jpg');
    try {
      localStorage.removeItem('marsilia_custom_watermark');
    } catch (err) {
      console.warn('Could not remove custom watermark:', err);
    }
  };

  // Ctrl/Cmd+P prints the document (not the page); Esc closes. The draft is
  // autosaved, so closing never loses work.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        printRef.current?.();
      } else if (event.key === 'Escape' && !confirmOpenRef.current) {
        // With a confirmation on top, Esc belongs to that dialog alone.
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFormat = (command: string, value: string | undefined = undefined) => {
    editorRef.current?.focus();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(command, false, value);
    setWordCount(countWords(editorRef.current?.innerText || ''));
  };

  const selectionCollapsed = () => {
    const sel = window.getSelection();
    return !sel || sel.rangeCount === 0 || sel.isCollapsed;
  };

  /** Font size for the current selection; with no selection it sets the base size. */
  const applySelectionFontSize = (size: number) => {
    if (selectionCollapsed()) {
      if ((DOCUMENT_BASE_FONT_SIZES as readonly number[]).includes(size)) setBaseFontSize(size);
      editorRef.current?.focus();
      return;
    }
    editorRef.current?.focus();
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('fontSize', false, '7');
    // Convert the legacy <font size="7"> markers into sanitizer-safe spans.
    editorRef.current?.querySelectorAll('font[size="7"]').forEach((font) => {
      const span = document.createElement('span');
      span.style.fontSize = `${size}px`;
      span.innerHTML = font.innerHTML;
      font.replaceWith(span);
    });
    setWordCount(countWords(editorRef.current?.innerText || ''));
  };

  const applyFontFamily = (family: DocumentFontFamily) => {
    setFontFamily(family);
    if (!selectionCollapsed()) handleFormat('fontName', FONT_STACKS[family]);
    else editorRef.current?.focus();
  };

  const insertHtml = (html: string) => {
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, html);
    setWordCount(countWords(editorRef.current?.innerText || ''));
  };

  const handleInsertTable = () => {
    const rows = Math.min(12, Math.max(1, tableRows));
    const cols = Math.min(8, Math.max(1, tableCols));
    const head = Array.from({ length: cols }, () =>
      '<th style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: right; color: #0f172a; font-weight: bold;"></th>'
    ).join('');
    const bodyRow = (shaded: boolean) =>
      `<tr${shaded ? ' style="background-color: #f8fafc;"' : ''}>` +
      Array.from({ length: cols }, () =>
        '<td style="border: 1px solid #cbd5e1; padding: 6px 10px; color: #1e293b;"></td>'
      ).join('') +
      '</tr>';
    const body = Array.from({ length: rows }, (_, i) => bodyRow(i % 2 === 1)).join('');
    insertHtml(
      `<table style="width: 100%; border-collapse: collapse; margin: 12px 0; border: 1px solid #cbd5e1;">` +
        `<thead><tr style="background-color: #f1f5f9;">${head}</tr></thead><tbody>${body}</tbody></table><p><br></p>`
    );
  };

  const handleInsertSignature = () => {
    insertHtml(
      '<p><br></p><table style="width: 100%; border-collapse: collapse; margin-top: 24px;">' +
        '<tbody><tr>' +
        '<td style="width: 33%; padding: 6px 10px; text-align: right;">الاسم: ....................</td>' +
        '<td style="width: 33%; padding: 6px 10px; text-align: right;">التوقيع: ....................</td>' +
        '<td style="width: 34%; padding: 6px 10px; text-align: right;">الختم:</td>' +
        '</tr></tbody></table><p><br></p>'
    );
  };

  const handleClear = async () => {
    confirmOpenRef.current = true;
    const ok = await confirmDialog({
      title: 'مسح الصفحة',
      message: 'هيتمسح نص المستند الحالي. المسودة المحفوظة هتتحدث بعد المسح.',
      confirmText: 'مسح',
      destructive: true,
    });
    confirmOpenRef.current = false;
    if (!ok) return;
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
      editorRef.current.focus();
    }
    setWordCount(0);
  };

  const handleNewDocument = async () => {
    confirmOpenRef.current = true;
    const ok = await confirmDialog({
      title: 'مستند جديد',
      message: 'هيتمسح النص والموضوع والجهة والتاريخ، وتبدأ ورقة فاضية.',
      confirmText: 'مستند جديد',
      destructive: true,
    });
    confirmOpenRef.current = false;
    if (!ok) return;
    if (editorRef.current) editorRef.current.innerHTML = '';
    setSubject('');
    setRecipient('');
    setDocDate(formatDateArabic(getTodayString()));
    setWordCount(0);
    try {
      localStorage.removeItem(DOCUMENT_DRAFT_KEY);
    } catch {
      // ignore
    }
    editorRef.current?.focus();
  };

  // Dedicated Print Function using Isolated Iframe
  const handlePrintDocument = () => {
    if (!editorRef.current) return;
    setIsPrinting(true);

    const bodyContent = sanitizeHtmlFragment(editorRef.current.innerHTML);
    const currentYear = new Date().getFullYear();

    const safeWatermark =
      /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i.test(watermarkImage) ||
      /^\/[a-z0-9._/-]+$/i.test(watermarkImage)
        ? watermarkImage
        : '/marsilia-watermark.jpg';
    const watermarkHtml = showWatermark
      ? `
        <div class="watermark-container">
          <img src="${escapeHtml(safeWatermark)}" alt="Watermark" />
        </div>
      `
      : '';

    const printHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>مارسيليا تراڤيل - Marseille Travel</title>
  
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Tajawal:wght@400;500;700;800&family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 7mm 12mm 12mm 12mm;
    }
    
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      font-family: ${FONT_STACKS[fontFamily]};
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      line-height: ${lineHeight};
      font-size: ${baseFontSize}px;
      padding: 4px 10px 10px 10px;
      position: relative;
      min-height: calc(100vh - 20mm);
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
    }

    /* HEADER: TOP-LEFT DATE, CENTERED LOGO & COMPANY NAME */
    .report-header {
      position: relative;
      text-align: center;
      margin-bottom: 14px;
      padding-bottom: 8px;
      border-bottom: 2px solid #0f172a;
      min-height: 75px;
      z-index: 2;
    }

    /* TOP-LEFT DATE */
    .header-date-left {
      position: absolute;
      top: 0;
      left: 0;
      font-size: 11px;
      font-weight: 700;
      color: #475569;
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 3px 10px;
      direction: rtl;
    }

    .logo-circle-container {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 6px;
    }

    .logo-circle {
      width: 94px;
      height: 94px;
      border-radius: 50%;
      border: 2px solid #64748b;
      background-color: #ffffff;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
    }

    .logo-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .company-title {
      font-size: 17px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.2px;
    }

    .company-subtitle {
      font-size: 13.5px;
      font-weight: 800;
      color: #475569;
      margin-top: 2px;
    }

    /* WATERMARK BEHIND CONTENT (Exact Image with Size & Multiply blending) */
    .watermark-container {
      position: absolute;
      top: 35%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: ${watermarkSize}px;
      height: ${watermarkSize}px;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      user-select: none;
      z-index: 0;
      opacity: ${watermarkOpacity} !important;
    }

    .watermark-container img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      mix-blend-mode: multiply !important;
    }

    /* EDITABLE CONTENT & TABLES */
    .document-body {
      position: relative;
      z-index: 2;
      flex: 1;
      padding: 10px 4px;
    }

    .document-meta {
      position: relative;
      z-index: 2;
      margin-bottom: 10px;
      font-size: ${baseFontSize}px;
      line-height: 1.9;
    }
    .document-meta b { font-weight: 800; }
    .document-body h1 { font-size: ${baseFontSize + 9}px; font-weight: 800; margin: 10px 0 6px; }
    .document-body h2 { font-size: ${baseFontSize + 5}px; font-weight: 800; margin: 10px 0 6px; }
    .document-body h3 { font-size: ${baseFontSize + 2}px; font-weight: 700; margin: 8px 0 4px; }
    .document-body ul, .document-body ol { padding-right: 22px; margin: 6px 0; }
    .document-body hr { border: none; border-top: 1px solid #cbd5e1; margin: 14px 0; }

    table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin: 14px 0 !important;
      font-size: ${Math.max(10, baseFontSize - 1)}px !important;
      border: 1px solid #cbd5e1 !important;
      background-color: #ffffff !important;
      page-break-inside: auto;
    }

    table th, table td {
      border: 1px solid #cbd5e1 !important;
      padding: 6px 10px !important;
      text-align: right !important;
      color: #0f172a !important;
      font-size: ${Math.max(10, baseFontSize - 1)}px !important;
    }

    table th {
      background-color: #f1f5f9 !important;
      font-weight: 800 !important;
      color: #0f172a !important;
    }

    table tr:nth-child(even) {
      background-color: #f8fafc !important;
    }

    table tr {
      page-break-inside: avoid;
    }

    /* FOOTER (PINNED TO BOTTOM) */
    .report-footer {
      margin-top: auto;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;
      text-align: center;
      font-size: 9.5px;
      color: #94a3b8;
      position: relative;
      z-index: 2;
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  ${watermarkHtml}

  <!-- HEADER -->
  <div class="report-header">
    ${showDate ? `<div class="header-date-left">التاريخ: ${escapeHtml(docDate)}</div>` : ''}
    <div class="logo-circle-container">
      <div class="logo-circle">
        <img src="/marsilia-print-logo.jpg" alt="Marseille Travel Logo" />
      </div>
    </div>
    <div class="company-title">مارسيليا تراڤيل - Marseille Travel</div>
    <div class="company-subtitle">لخدمات النقل</div>
  </div>

  ${recipient.trim() || subject.trim() ? `<div class="document-meta">${recipient.trim() ? `<div><b>إلى:</b> ${escapeHtml(recipient.trim())}</div>` : ''}${subject.trim() ? `<div><b>الموضوع:</b> ${escapeHtml(subject.trim())}</div>` : ''}</div>` : ''}

  <!-- MAIN DOCUMENT BODY -->
  <div class="document-body">
    ${bodyContent}
  </div>

  ${showFooter ? `<!-- FOOTER (PINNED TO BOTTOM) -->
  <div class="report-footer">
    مارسيليا تراڤيل - لخدمات النقل © Marseille Travel ${currentYear}
  </div>` : ''}
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '-9999px';
    iframe.style.width = '820px';
    iframe.style.height = '1120px';
    iframe.style.border = 'none';
    iframe.style.zIndex = '-99999';

    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      if (iframe.parentNode) document.body.removeChild(iframe);
      setIsPrinting(false);
      return;
    }

    doc.open();
    doc.write(printHtml);
    doc.close();

    let isCleanedUp = false;
    const cleanup = () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      try {
        if (iframe.parentNode) {
          document.body.removeChild(iframe);
        }
      } catch {
        // ignore
      }
      setIsPrinting(false);
    };

    const win = iframe.contentWindow;
    if (win) {
      win.addEventListener('afterprint', () => {
        setTimeout(cleanup, 1500);
      });
    }

    setTimeout(cleanup, 180000);

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Print error:', err);
        cleanup();
      }
    }, 450);
  };

  printRef.current = handlePrintDocument;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in duration-200 select-none"
      dir="rtl"
    >
      <div className="bg-slate-100 rounded-xl max-w-4xl w-full h-[94vh] flex flex-col shadow-sm border border-line overflow-hidden">
        {/* Top Control Bar: Circular Logo for Watermark + Icon Only Print + Close X */}
        <div className="bg-white border-b border-line px-4 py-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {/* Watermark: Circular Logo Icon Button (Opens watermark settings) */}
            <div className="relative" ref={watermarkPopoverRef}>
              <button
                type="button"
                onClick={() => setIsWatermarkControlsOpen(!isWatermarkControlsOpen)}
                className={`w-8 h-8 rounded-full border-2 transition cursor-pointer overflow-hidden p-0.5 shadow-card flex items-center justify-center ${
                  showWatermark
                    ? 'border-slate-300 ring-2 border-slate-300 bg-amber-50 hover:scale-105'
                    : 'border-slate-300 opacity-60 grayscale hover:opacity-100 hover:grayscale-0'
                }`}
                title="العلامة المائية (اضغط للضبط، الشفافية، الحجم، أو رفع صورة)"
                aria-label="إعدادات العلامة المائية"
              >
                <img
                  src={watermarkImage}
                  alt="Watermark Logo"
                  className="w-full h-full object-cover rounded-full"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/marsilia-logo.jpg';
                  }}
                />
              </button>

              {/* Watermark Popover */}
              {isWatermarkControlsOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-sm border border-line p-4 z-30 space-y-3.5 animate-in fade-in zoom-in-95 duration-150">
                  {/* On/Off Switch */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-800">العلامة المائية</span>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showWatermark}
                        onChange={(e) => setShowWatermark(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3.5 after:transition-all peer-checked:bg-brand-800"></div>
                    </label>
                  </div>

                  {showWatermark && (
                    <div className="space-y-3.5">
                      {/* Opacity Control */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-2xs text-slate-600 font-medium">
                          <span>درجة الشفافية:</span>
                          <span className="font-mono font-bold text-slate-700">
                            {Math.round(watermarkOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.04"
                          max="0.55"
                          step="0.01"
                          value={watermarkOpacity}
                          onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                          className="w-full h-1.5 bg-slate-200 rounded-xl appearance-none cursor-pointer accent-amber-500"
                        />
                      </div>

                      {/* Size Control (160px to 560px) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-2xs text-slate-600 font-medium">
                          <span>حجم العلامة المائية:</span>
                          <span className="font-mono font-bold text-slate-700">
                            {watermarkSize}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min="160"
                          max="560"
                          step="10"
                          value={watermarkSize}
                          onChange={(e) => setWatermarkSize(parseInt(e.target.value, 10))}
                          className="w-full h-1.5 bg-slate-200 rounded-xl appearance-none cursor-pointer accent-amber-500"
                        />

                        {/* Quick Presets */}
                        <div className="flex items-center justify-between gap-1 pt-1">
                          <button
                            type="button"
                            onClick={() => setWatermarkSize(240)}
                            className={`flex-1 py-1 rounded text-[11px] font-bold transition cursor-pointer border ${
                              watermarkSize === 240
                                ? 'bg-amber-100 text-slate-700 border-slate-300'
                                : 'bg-canvas text-slate-600 border-line hover:bg-slate-100'
                            }`}
                          >
                            صغير
                          </button>
                          <button
                            type="button"
                            onClick={() => setWatermarkSize(360)}
                            className={`flex-1 py-1 rounded text-[11px] font-bold transition cursor-pointer border ${
                              watermarkSize === 360
                                ? 'bg-amber-100 text-slate-700 border-slate-300'
                                : 'bg-canvas text-slate-600 border-line hover:bg-slate-100'
                            }`}
                          >
                            متوسط
                          </button>
                          <button
                            type="button"
                            onClick={() => setWatermarkSize(480)}
                            className={`flex-1 py-1 rounded text-[11px] font-bold transition cursor-pointer border ${
                              watermarkSize === 480
                                ? 'bg-amber-100 text-slate-700 border-slate-300'
                                : 'bg-canvas text-slate-600 border-line hover:bg-slate-100'
                            }`}
                          >
                            كبير
                          </button>
                        </div>
                      </div>

                      {/* Direct Upload Image Option */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-canvas hover:text-slate-700 text-slate-700 border border-line text-2xs font-bold transition cursor-pointer"
                          title="رفع صورة الشعار الأصلية مباشرة من جهازك"
                        >
                          <Upload className="w-3 h-3 text-slate-700" />
                          <span>رفع صورة من جهازك</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleResetWatermarkImage}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-line transition cursor-pointer"
                          title="استعادة الصورة الأصلية"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>

                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Print Button: ICON ONLY as requested (removed text "طباعة") */}
            <button
              type="button"
              onClick={handlePrintDocument}
              disabled={isPrinting}
              className="p-2 rounded-xl text-white bg-slate-800 hover:bg-brand-800 active:bg-slate-950 transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title="طباعة"
              aria-label="طباعة"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Close Button with X icon */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
              title="إغلاق"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Formatting toolbar: style, font, size, alignment, lists, insert */}
        <div className="bg-canvas border-b border-line px-3 py-1.5 flex flex-wrap items-center gap-x-1 gap-y-1.5 shrink-0 text-slate-700">
          <select
            aria-label="نمط الفقرة"
            title="نمط الفقرة"
            defaultValue="p"
            onChange={(e) => handleFormat('formatBlock', e.target.value)}
            className="h-8 rounded border border-line bg-white px-1.5 text-xs font-semibold"
          >
            <option value="p">نص عادي</option>
            <option value="h1">عنوان رئيسي</option>
            <option value="h2">عنوان فرعي</option>
            <option value="h3">عنوان صغير</option>
          </select>
          <select
            aria-label="نوع الخط"
            title="نوع الخط"
            value={fontFamily}
            onChange={(e) => applyFontFamily(e.target.value as DocumentFontFamily)}
            className="h-8 rounded border border-line bg-white px-1.5 text-xs font-semibold"
          >
            {DOCUMENT_FONT_FAMILIES.map((family) => (
              <option key={family} value={family}>
                {family === 'Almarai' ? 'المراعي' : family === 'Cairo' ? 'القاهرة' : 'تجول'}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            حجم التحديد
            <select
              aria-label="حجم خط التحديد"
              title="حجم خط النص المحدد"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) applySelectionFontSize(Number(e.target.value));
                e.target.value = '';
              }}
              className="num h-8 rounded border border-line bg-white px-1 text-xs font-semibold"
            >
              <option value="">—</option>
              {SELECTION_FONT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            حجم المستند
            <select
              aria-label="حجم خط المستند"
              title="حجم الخط الأساسي للمستند كله"
              value={baseFontSize}
              onChange={(e) => setBaseFontSize(Number(e.target.value))}
              className="num h-8 rounded border border-line bg-white px-1 text-xs font-semibold"
            >
              {DOCUMENT_BASE_FONT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            تباعد الأسطر
            <select
              aria-label="تباعد الأسطر"
              title="تباعد الأسطر"
              value={lineHeight}
              onChange={(e) => setLineHeight(Number(e.target.value))}
              className="num h-8 rounded border border-line bg-white px-1 text-xs font-semibold"
            >
              {DOCUMENT_LINE_HEIGHTS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>

          <div className="h-4 w-px bg-slate-300 mx-1" />

          {(
            [
              ['bold', Bold, 'خط عريض'],
              ['italic', Italic, 'خط مائل'],
              ['underline', Underline, 'تسطير'],
            ] as const
          ).map(([command, Icon, label]) => (
            <button
              key={command}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleFormat(command)}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title={label}
              aria-label={label}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
          <label
            className="flex items-center gap-1 rounded px-1 py-1 text-[11px] font-semibold hover:bg-slate-200 cursor-pointer"
            title="لون النص"
          >
            لون النص
            <input
              type="color"
              aria-label="لون النص"
              defaultValue="#0f172a"
              onChange={(e) => handleFormat('foreColor', e.target.value)}
              className="h-5 w-6 cursor-pointer rounded border border-line bg-white p-0"
            />
          </label>
          <label
            className="flex items-center gap-1 rounded px-1 py-1 text-[11px] font-semibold hover:bg-slate-200 cursor-pointer"
            title="لون التظليل"
          >
            تظليل
            <input
              type="color"
              aria-label="لون التظليل"
              defaultValue="#fef08a"
              onChange={(e) => {
                editorRef.current?.focus();
                if (!document.execCommand('hiliteColor', false, e.target.value)) {
                  document.execCommand('backColor', false, e.target.value);
                }
              }}
              className="h-5 w-6 cursor-pointer rounded border border-line bg-white p-0"
            />
          </label>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleFormat('removeFormat')}
            className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
            title="إزالة التنسيق"
            aria-label="إزالة التنسيق"
          >
            <RemoveFormatting className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-300 mx-1" />

          {(
            [
              ['justifyRight', AlignRight, 'محاذاة لليمين'],
              ['justifyCenter', AlignCenter, 'محاذاة للوسط'],
              ['justifyLeft', AlignLeft, 'محاذاة لليسار'],
              ['justifyFull', AlignJustify, 'ضبط الأسطر'],
              ['insertUnorderedList', List, 'قائمة نقطية'],
              ['insertOrderedList', ListOrdered, 'قائمة مرقمة'],
              ['undo', Undo2, 'تراجع'],
              ['redo', Redo2, 'إعادة'],
            ] as const
          ).map(([command, Icon, label]) => (
            <button
              key={command}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleFormat(command)}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title={label}
              aria-label={label}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}

          <div className="h-4 w-px bg-slate-300 mx-1" />

          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            صفوف
            <select
              aria-label="عدد صفوف الجدول"
              value={tableRows}
              onChange={(e) => setTableRows(Number(e.target.value))}
              className="num h-8 rounded border border-line bg-white px-1 text-xs font-semibold"
            >
              {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            أعمدة
            <select
              aria-label="عدد أعمدة الجدول"
              value={tableCols}
              onChange={(e) => setTableCols(Number(e.target.value))}
              className="num h-8 rounded border border-line bg-white px-1 text-xs font-semibold"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleInsertTable}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
            title="إدراج جدول"
          >
            <TableIcon className="w-3.5 h-3.5 text-slate-500" />
            <span>جدول</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleInsertSignature}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
            title="إدراج خانات الاسم والتوقيع والختم"
          >
            <PenLine className="w-3.5 h-3.5 text-slate-500" />
            <span>توقيع</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertHtml('<hr><p><br></p>')}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
            title="إدراج خط فاصل"
          >
            <Minus className="w-3.5 h-3.5 text-slate-500" />
            <span>فاصل</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertHtml(`${escapeHtml(formatDateArabic(getTodayString()))} `)}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
            title="إدراج تاريخ اليوم"
          >
            <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
            <span>تاريخ اليوم</span>
          </button>

          <div className="ms-auto flex items-center gap-1">
            <span className="num text-[11px] font-semibold text-slate-500" role="status">
              {wordCount} كلمة
            </span>
            <button
              type="button"
              onClick={handleNewDocument}
              className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              title="مستند جديد"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
              <span>مستند جديد</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="p-1.5 rounded text-slate-400 hover:text-danger-700 hover:bg-danger-50 transition cursor-pointer"
              title="مسح الصفحة"
              aria-label="مسح الصفحة"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Document fields + print options */}
        <div className="bg-white border-b border-line px-3 py-2 flex flex-wrap items-center gap-2 shrink-0">
          <label className="flex min-w-44 flex-1 items-center gap-1.5 text-xs font-semibold text-slate-600">
            إلى
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="الجهة أو الشخص (اختياري)"
              className="h-8 min-w-0 flex-1 rounded border border-line bg-canvas px-2 text-xs font-medium text-ink outline-none focus:border-brand-300"
            />
          </label>
          <label className="flex min-w-44 flex-1 items-center gap-1.5 text-xs font-semibold text-slate-600">
            الموضوع
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="موضوع المستند (اختياري)"
              className="h-8 min-w-0 flex-1 rounded border border-line bg-canvas px-2 text-xs font-medium text-ink outline-none focus:border-brand-300"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            التاريخ
            <input
              type="text"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              className="h-8 w-36 rounded border border-line bg-canvas px-2 text-xs font-bold text-ink outline-none focus:border-brand-300"
              title="تاريخ المستند كما يظهر في الطباعة"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showDate}
              onChange={(e) => setShowDate(e.target.checked)}
              className="h-4 w-4 accent-brand-700"
            />
            إظهار التاريخ
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showFooter}
              onChange={(e) => setShowFooter(e.target.checked)}
              className="h-4 w-4 accent-brand-700"
            />
            إظهار التذييل
          </label>
          <span className="text-[11px] font-medium text-slate-400">المسودة بتتحفظ تلقائيًا على الجهاز</span>
        </div>

        {/* Scrollable Paper Canvas Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center bg-slate-200/70">
          {/* Printable A4 Styled Sheet */}
          <div
            className="bg-white rounded-xl shadow-card border border-slate-300 w-full max-w-[800px] min-h-[920px] p-8 sm:p-10 relative flex flex-col justify-between"
            style={{ minHeight: '920px' }}
          >
            {/* Watermark Layer (Real Image with Controlled Size, Opacity, and Multiply Blending) */}
            {showWatermark && (
              <div
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                style={{ opacity: watermarkOpacity }}
              >
                <img
                  src={watermarkImage}
                  alt="Watermark"
                  style={{
                    width: `${watermarkSize}px`,
                    height: `${watermarkSize}px`,
                    mixBlendMode: 'multiply',
                  }}
                  className="object-contain transition-all duration-150"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/marsilia-logo.jpg';
                  }}
                />
              </div>
            )}

            {/* Document Content Wrapper */}
            <div className="relative z-10 flex-1 flex flex-col">
              {/* Header: top-left close mark (screen only) + centered logo */}
              <div className="relative pb-3 mb-3 border-b-2 border-brand-700 min-h-[82px]">
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute left-0 top-0 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-danger-50 hover:text-danger-700 cursor-pointer"
                  title="إغلاق المحرر"
                  aria-label="إغلاق المحرر"
                >
                  <X className="h-5 w-5" />
                </button>

                {/* Center: Circular Logo & Marseille Travel */}
                <div className="text-center flex flex-col items-center justify-center pt-1">
                  <div className="w-[70px] h-[70px] rounded-full border-2 border-line bg-white overflow-hidden flex items-center justify-center shadow-card mb-1.5">
                    <img
                      src="/marsilia-logo.jpg"
                      alt="Logo"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/icon.svg';
                      }}
                    />
                  </div>

                  <h1 className="text-base sm:text-base font-bold text-ink">
                    مارسيليا تراڤيل - Marseille Travel
                  </h1>
                  <h2 className="text-sm sm:text-base font-bold text-slate-600 mt-0.5">
                    لخدمات النقل
                  </h2>
                </div>
              </div>

              {recipient.trim() || subject.trim() ? (
                <div className="px-2 pb-2 text-sm leading-loose text-slate-800" style={{ fontFamily: FONT_STACKS[fontFamily] }}>
                  {recipient.trim() ? (
                    <div>
                      <b>إلى:</b> {recipient.trim()}
                    </div>
                  ) : null}
                  {subject.trim() ? (
                    <div>
                      <b>الموضوع:</b> {subject.trim()}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Rich Editable Content Container */}
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={() => setWordCount(countWords(editorRef.current?.innerText || ''))}
                onBlur={saveDraftNow}
                className="free-doc-editable flex-1 outline-none text-slate-800 p-2 select-text min-h-[500px]"
                style={{ fontFamily: FONT_STACKS[fontFamily], fontSize: `${baseFontSize}px`, lineHeight }}
                dir="rtl"
              />
            </div>

            {showFooter ? (
              <div className="pt-4 mt-auto border-t border-line text-center text-[11px] text-slate-400 relative z-10 shrink-0">
                <span>مارسيليا تراڤيل - لخدمات النقل © Marseille Travel {new Date().getFullYear()}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

