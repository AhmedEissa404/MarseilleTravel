export default function Footer() {
  return (
    <footer
      className="py-3 px-6 sm:px-8 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-center gap-2 mt-auto no-print select-none"
      dir="rtl"
    >
      <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]" dir="ltr">
        <span>All Rights Reserved - Marseille Travel © {new Date().getFullYear()}</span>
        <span>•</span>
        <a
          href="https://wa.me/201094910238"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-orange-600 transition-colors cursor-pointer"
          title="WhatsApp"
        >
          eissaivx
        </a>
      </div>
    </footer>
  );
}
