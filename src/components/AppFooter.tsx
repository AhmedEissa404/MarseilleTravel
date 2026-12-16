/**
 * The project footer: rights line, ending with the EISSAIVX WhatsApp link.
 */
export default function AppFooter() {
  return (
    <footer className="no-print border-t border-line bg-surface px-4 py-4" dir="ltr">
      <p
        className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[13px] text-muted"
        style={{ fontFamily: "'Anonymous Pro', monospace" }}
      >
        <span>
          © {new Date().getFullYear()} Marseille Travel. All Rights Reserved.
        </span>
        <span aria-hidden className="text-faint">
          |
        </span>
        <a
          href="https://wa.me/201094910238"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold tracking-wide text-brand-700 transition-colors hover:text-brand-900 hover:underline"
          aria-label="EISSAIVX on WhatsApp"
        >
          EISSAIVX
        </a>
      </p>
    </footer>
  );
}
