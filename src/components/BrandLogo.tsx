import { useState } from "react";

interface BrandLogoProps {
  size?: "sm" | "lg";
  className?: string;
}

export const PARLEY_LOGO_PATH = "/src/assets/images/parley_front_logo_1797341997898.jpg";

export function BrandLogo({ size = "sm", className = "" }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  const dimensions = size === "lg" ? "w-20 h-20 rounded-2xl p-2" : "w-7 h-7 rounded-md p-0.5";

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden bg-white border border-[#E5E7EB] shrink-0 ${dimensions} ${className}`}
    >
      {failed ? (
        <svg
          viewBox="0 0 40 40"
          fill="none"
          aria-hidden="true"
          className="w-full h-full"
        >
          <path
            d="M11 22a9 9 0 0 1 15.36-6.36"
            stroke="#2563EB"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M29 18a9 9 0 0 1-15.36 6.36"
            stroke="#111827"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="20" cy="20" r="2.75" fill="#2563EB" />
        </svg>
      ) : (
        <img
          src={PARLEY_LOGO_PATH}
          alt="Parley logo"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      )}
    </span>
  );
}
