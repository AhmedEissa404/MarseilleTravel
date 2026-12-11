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
  List,
  Table as TableIcon,
  Trash2,
  Upload,
  RotateCcw,
} from 'lucide-react';
import { formatDateArabic, getTodayString } from '../utils/arabic';
import { escapeHtml, sanitizeHtmlFragment } from '../utils/html';
import { validateImageFile, imageBytesLookValid, MAX_WATERMARK_IMAGE_BYTES } from '../utils/fileGuards';
import { notifyError } from '../services/notify';

interface CompanyDocumentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CompanyDocumentModal({
  isOpen,
  onClose,
}: CompanyDocumentModalProps) {
  const [docDate, setDocDate] = useState(() => formatDateArabic(getTodayString()));
  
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

  // Auto focus editor when modal opens (blank page, zero default data)
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        editorRef.current?.focus();
      }, 100);
    }
  }, [isOpen]);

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

  if (!isOpen) return null;

  const handleFormat = (command: string, value: string | undefined = undefined) => {
    document.execCommand(command, false, value);
    if (editorRef.current) {
      editorRef.current.focus();
    }
  };

  const handleInsertTable = () => {
    const tableHtml = `
      <table style="width: 100%; border-collapse: collapse; margin: 12px 0; border: 1px solid #cbd5e1; font-size: 11px;">
        <thead>
          <tr style="background-color: #f1f5f9;">
            <th style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: right; color: #0f172a; font-weight: bold;">البند</th>
            <th style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #0f172a; font-weight: bold;">العدد</th>
            <th style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #0f172a; font-weight: bold;">المبلغ</th>
            <th style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: right; color: #0f172a; font-weight: bold;">ملاحظات</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; color: #64748b;"></td>
          </tr>
          <tr style="background-color: #f8fafc;">
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; color: #1e293b;"></td>
            <td style="border: 1px solid #cbd5e1; padding: 6px 10px; color: #64748b;"></td>
          </tr>
        </tbody>
      </table>
      <p><br></p>
    `;
    document.execCommand('insertHTML', false, tableHtml);
  };

  const handleClear = () => {
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
      editorRef.current.focus();
    }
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
      font-family: 'Almarai', 'Tajawal', 'Cairo', system-ui, -apple-system, sans-serif;
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      line-height: 1.6;
      font-size: 11.5px;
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

    table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin: 14px 0 !important;
      font-size: 11px !important;
      border: 1px solid #cbd5e1 !important;
      background-color: #ffffff !important;
      page-break-inside: auto;
    }

    table th, table td {
      border: 1px solid #cbd5e1 !important;
      padding: 6px 10px !important;
      text-align: right !important;
      color: #0f172a !important;
      font-size: 10.5px !important;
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
    <div class="header-date-left">التاريخ: ${escapeHtml(docDate)}</div>
    <div class="logo-circle-container">
      <div class="logo-circle">
        <img src="/marsilia-print-logo.jpg" alt="Marseille Travel Logo" />
      </div>
    </div>
    <div class="company-title">مارسيليا تراڤيل - Marseille Travel</div>
    <div class="company-subtitle">لخدمات النقل</div>
  </div>

  <!-- MAIN DOCUMENT BODY -->
  <div class="document-body">
    ${bodyContent}
  </div>

  <!-- FOOTER (PINNED TO BOTTOM) -->
  <div class="report-footer">
    مارسيليا تراڤيل - لخدمات النقل © Marseille Travel ${currentYear}
  </div>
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 select-none"
      dir="rtl"
    >
      <div className="bg-slate-100 rounded-2xl max-w-4xl w-full h-[94vh] flex flex-col shadow-sm border border-slate-200 overflow-hidden">
        {/* Top Control Bar: Circular Logo for Watermark + Icon Only Print + Close X */}
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            {/* Watermark: Circular Logo Icon Button (Opens watermark settings) */}
            <div className="relative" ref={watermarkPopoverRef}>
              <button
                type="button"
                onClick={() => setIsWatermarkControlsOpen(!isWatermarkControlsOpen)}
                className={`w-8 h-8 rounded-full border-2 transition cursor-pointer overflow-hidden p-0.5 shadow-xs flex items-center justify-center ${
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
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-sm border border-slate-200 p-4 z-30 space-y-3.5 animate-in fade-in zoom-in-95 duration-150">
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
                      <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3.5 after:transition-all peer-checked:bg-slate-900"></div>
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
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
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
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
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
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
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
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-50 hover:text-slate-700 text-slate-700 border border-slate-200 text-2xs font-bold transition cursor-pointer"
                          title="رفع صورة الشعار الأصلية مباشرة من جهازك"
                        >
                          <Upload className="w-3 h-3 text-slate-700" />
                          <span>رفع صورة من جهازك</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleResetWatermarkImage}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-slate-200 transition cursor-pointer"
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
              className="p-2 rounded-xl text-white bg-slate-800 hover:bg-slate-900 active:bg-slate-950 transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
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

        {/* Text & Table Editing Formatting Toolbar */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-slate-700">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleFormat('bold')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="خط عريض"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('italic')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="خط مائل"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('underline')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="تسطير"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-slate-300 mx-1" />

            <button
              type="button"
              onClick={() => handleFormat('justifyRight')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="محاذاة لليمين"
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('justifyCenter')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="محاذاة للوسط"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('justifyLeft')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="محاذاة لليسار"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-slate-300 mx-1" />

            <button
              type="button"
              onClick={() => handleFormat('insertUnorderedList')}
              className="p-1.5 rounded hover:bg-slate-200 transition cursor-pointer"
              title="قائمة نقطية"
            >
              <List className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleInsertTable}
              className="flex items-center gap-1 px-2 py-1 rounded text-2xs font-bold hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              title="إدراج جدول"
            >
              <TableIcon className="w-3.5 h-3.5 text-slate-500" />
              <span>إدراج جدول</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-slate-600 transition cursor-pointer"
              title="مسح الصفحة"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Paper Canvas Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center bg-slate-200/70">
          {/* Printable A4 Styled Sheet */}
          <div
            className="bg-white rounded-xl shadow-md border border-slate-300 w-full max-w-[800px] min-h-[920px] p-8 sm:p-10 relative flex flex-col justify-between"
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
              {/* Header: TOP-LEFT DATE + Centered Circular Logo + Marseille Travel */}
              <div className="relative pb-3 mb-3 border-b-2 border-slate-900 min-h-[82px]">
                {/* Top-Left Date ("فوق خالص عالشمال") */}
                <div className="absolute left-0 top-0" dir="rtl">
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-50/95 px-2.5 py-1 rounded-md border border-slate-200 shadow-2xs">
                    <span className="text-slate-500 font-semibold text-[11px] whitespace-nowrap shrink-0">
                      التاريخ:
                    </span>
                    <input
                      type="text"
                      value={docDate}
                      onChange={(e) => setDocDate(e.target.value)}
                      style={{ width: `${Math.max(docDate.length * 8.5, 88)}px` }}
                      className="font-bold text-slate-800 bg-transparent border-b border-dashed border-transparent hover:border-slate-400 focus:border-slate-300 outline-none text-xs text-right transition-colors"
                      dir="rtl"
                      title="اضغط لتعديل التاريخ"
                    />
                  </div>
                </div>

                {/* Center: Circular Logo & Marseille Travel */}
                <div className="text-center flex flex-col items-center justify-center pt-1">
                  <div className="w-[70px] h-[70px] rounded-full border-2 border-slate-200 bg-white overflow-hidden flex items-center justify-center shadow-xs mb-1.5">
                    <img
                      src="/marsilia-logo.jpg"
                      alt="Logo"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/icon.svg';
                      }}
                    />
                  </div>

                  <h1 className="text-base sm:text-base font-bold text-slate-900">
                    مارسيليا تراڤيل - Marseille Travel
                  </h1>
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-600 mt-0.5">
                    لخدمات النقل
                  </h2>
                </div>
              </div>

              {/* Rich Editable Content Container (starts completely blank) */}
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                className="free-doc-editable flex-1 outline-none text-slate-800 text-xs sm:text-sm leading-relaxed p-2 font-sans select-text min-h-[500px]"
                dir="rtl"
              />
            </div>

            {/* Footer - Marseille Travel copyright only, pinned to bottom */}
            <div className="pt-4 mt-auto border-t border-slate-200 text-center text-[11px] text-slate-400 relative z-10 shrink-0">
              <span>مارسيليا تراڤيل - لخدمات النقل © Marseille Travel {new Date().getFullYear()}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

