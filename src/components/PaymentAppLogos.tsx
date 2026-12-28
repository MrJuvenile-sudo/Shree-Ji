export function GPayLogo({ className = 'h-10 w-14' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 74 28" className="h-5 w-auto" fill="none">
        <path
          d="M16.2 14.3c0-.6-.1-1.2-.2-1.8H9.5v3.4h3.8c-.2.9-.7 1.7-1.5 2.3v1.9h2.4c1.4-1.3 2-3.3 2-5.8z"
          fill="#4285F4"
        />
        <path
          d="M9.5 21.2c2 0 3.8-.7 5-1.9l-2.4-1.9c-.7.5-1.6.8-2.6.8-2 0-3.6-1.3-4.2-3.1H2.8v1.9C4.1 19.6 6.6 21.2 9.5 21.2z"
          fill="#34A853"
        />
        <path
          d="M5.3 15.1c-.2-.5-.2-1-.2-1.5s.1-1 .2-1.5v-1.9H2.8C2.3 11.3 2 12.4 2 13.6s.3 2.3.8 3.4l2.5-1.9z"
          fill="#FBBC05"
        />
        <path
          d="M9.5 9.1c1.1 0 2.1.4 2.9 1.1l2.2-2.2C13.3 6.8 11.5 6.1 9.5 6.1 6.6 6.1 4.1 7.7 2.8 10.2l2.5 1.9c.6-1.8 2.2-3 4.2-3z"
          fill="#EA4335"
        />
        <text
          x="21.5"
          y="18.5"
          fill="#5F6368"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="13.5"
          fontWeight="600"
          letterSpacing="-0.3"
        >
          Pay
        </text>
      </svg>
    </div>
  );
}

export function PhonePeLogo({ className = 'h-10 w-14' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-[#5F259F]/25 bg-white px-1.5 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#5F259F] shadow-sm">
        <span className="font-devanagari text-[15px] font-bold leading-none text-white">पे</span>
      </span>
    </div>
  );
}

export function PaytmLogo({ className = 'h-10 w-14' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white px-1.5 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <div className="flex flex-col items-center leading-none">
        <span className="text-[11px] font-extrabold tracking-tight">
          <span className="text-[#002970]">Pay</span>
          <span className="text-[#00BAF2]">tm</span>
        </span>
        <span className="mt-0.5 flex h-[2.5px] w-full overflow-hidden rounded-full">
          <span className="w-1/2 bg-[#002970]" />
          <span className="w-1/2 bg-[#00BAF2]" />
        </span>
      </div>
    </div>
  );
}

export function AmazonPayLogo({ className = 'h-10 w-14' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white px-1.5 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 68 28" className="h-5 w-auto" fill="none">
        <text
          x="5"
          y="15"
          fill="#232F3E"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="12"
          fontWeight="800"
          letterSpacing="-0.4"
        >
          a
        </text>
        <text
          x="13"
          y="15"
          fill="#232F3E"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="11.5"
          fontWeight="600"
        >
          pay
        </text>
        <path
          d="M5.5 19.2c9 4.5 21 4.6 31 .4"
          stroke="#FF9900"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M34 17.8l3.7 1.1-1.3 3.5"
          stroke="#FF9900"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function UpiAppsLogo({ className = 'h-10 w-14' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white px-1.5 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 62 26" className="h-5 w-auto" fill="none">
        <text
          x="4"
          y="17.5"
          fill="#1F2937"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="12.5"
          fontWeight="800"
          letterSpacing="0.4"
        >
          UPI
        </text>
        <path d="M36 5.5l7.5 7.5-7.5 7.5v-4.7l3.8-2.8-3.8-2.8V5.5z" fill="#F47920" />
        <path d="M42.5 5.5l7.5 7.5-7.5 7.5v-4.7l3.8-2.8-3.8-2.8V5.5z" fill="#138808" />
      </svg>
    </div>
  );
}
