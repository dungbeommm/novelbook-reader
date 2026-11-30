interface BrandLogoProps {
  className?: string;
  isDark?: boolean;
}

/**
 * Vector recreation of the custom NovelBook open-book + play + waveform logo mark.
 */
export function BrandLogo({ className = "h-8 w-8", isDark = false }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[10px] transition-all duration-300 ${
        isDark
          ? "bg-zinc-900 text-zinc-100 ring-1 ring-white/15 shadow-sm"
          : "bg-white text-stone-900 ring-1 ring-stone-200/90 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.08)]"
      } ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-[78%] w-[78%]"
      >
        {/* Left solid book page with play triangle cutout */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M11 16.5C11 13.7 13.3 11.6 16.1 11.9C22.4 12.6 27.6 15.1 30.2 19.3V50.2C27.5 46.6 22.3 44.6 15.5 44.2C12.9 44 11 42 11 39.4V16.5ZM20.2 23.6C19.3 23.1 18.2 23.7 18.2 24.8V35.2C18.2 36.3 19.3 36.9 20.2 36.4L28 31.2C28.8 30.7 28.8 29.3 28 28.8L20.2 23.6Z"
          fill="var(--nb-accent)"
          className="transition-[fill] duration-300"
        />

        {/* Right outlined book page (split on right edge for waveform exit) */}
        <path
          d="M53 26.8V16.5C53 13.9 50.8 11.9 48.2 12.1C42 12.7 36.8 15.1 34 19.3V49.6C36.8 46.2 42 44.3 48.6 43.9C51.1 43.7 53 41.7 53 39.2V34.6"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Audio / pulse waveform crossing the right page */}
        <path
          d="M34.2 31.2H36.6L38.7 26.8C39.2 25.7 40.7 25.8 41 27L42.6 34.4C42.9 35.6 44.5 35.5 44.8 34.3L46.9 22.8C47.2 21.5 49 21.5 49.3 22.8L50.8 31.2C51 32.1 51.8 32.6 52.6 32.1L53.8 31.2H55.2"
          stroke="var(--nb-accent-text)"
          strokeWidth="3.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-[stroke] duration-300"
        />
      </svg>
    </span>
  );
}
