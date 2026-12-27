export function GPayLogo({ className = 'h-10 w-12' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-md border border-slate-200 bg-white px-1.5 shadow-xs ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 28" className="h-5 w-auto" fill="none">
        <path
          d="M15.8 14.2c0-.6-.1-1.2-.2-1.7H9.2v3.3h3.7c-.2.9-.7 1.7-1.5 2.2v1.8h2.4c1.4-1.3 2-3.2 2-5.6z"
          fill="#4285F4"
        />
        <path
          d="M9.2 21c2 0 3.7-.7 4.9-1.8l-2.4-1.8c-.7.5-1.5.7-2.5.7-1.9 0-3.5-1.3-4.1-3H2.6v1.9C3.9 19.4 6.4 21 9.2 21z"
          fill="#34A853"
        />
        <path
          d="M5.1 15.1c-.1-.4-.2-.9-.2-1.4s.1-1 .2-1.4v-1.9H2.6C2.1 11.4 1.8 12.5 1.8 13.7s.3 2.3.8 3.3l2.5-1.9z"
          fill="#FBBC05"
        />
        <path
          d="M9.2 9.4c1.1 0 2.1.4 2.9 1.1l2.1-2.1C12.9 7.2 11.2 6.5 9.2 6.5 6.4 6.5 3.9 8.1 2.6 10.5l2.5 1.9c.6-1.7 2.2-3 4.1-3z"
          fill="#EA4335"
        />
        <text
          x="21"
          y="18.5"
          fill="#3C4043"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="13"
          fontWeight="600"
          letterSpacing="-0.3"
        >
          Pay
        </text>
      </svg>
    </div>
  );
}

export function PhonePeLogo({ className = 'h-10 w-12' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-md border border-purple-200 bg-[#5F259F] shadow-xs ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none">
        <circle cx="16" cy="16" r="13" fill="#5F259F" />
        <path
          d="M11 10.5h10.5v2.2h-2.2v8.8h-2.5v-8.8h-2.4v4.6c0 1.4-.9 2.3-2.3 2.3-.9 0-1.6-.3-2.2-.9l1.3-1.7c.3.3.6.4.9.4.4 0 .6-.2.6-.7v-4.2H11v-2.2z"
          fill="#FFFFFF"
        />
      </svg>
    </div>
  );
}

export function AmazonPayLogo({ className = 'h-10 w-12' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-md border border-slate-200 bg-white px-1 shadow-xs ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 28" className="h-5 w-auto" fill="none">
        <text
          x="5"
          y="15"
          fill="#232F3E"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="11.5"
          fontWeight="800"
          letterSpacing="-0.4"
        >
          a
        </text>
        <text
          x="13"
          y="15"
          fill="#FF9900"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="11.5"
          fontWeight="700"
        >
          pay
        </text>
        <path
          d="M6 19.5c8 4.2 19 4.4 28 .5"
          stroke="#FF9900"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M31.5 18.2l3.6 1.1-1.3 3.4"
          stroke="#FF9900"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function UpiAppsLogo({ className = 'h-10 w-12' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-md border border-slate-200 bg-white px-1 shadow-xs ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 56 26" className="h-5 w-auto" fill="none">
        <text
          x="4"
          y="17.5"
          fill="#374151"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize="12.5"
          fontWeight="800"
          letterSpacing="0.5"
        >
          UPI
        </text>
        <path d="M35 6l7 7-7 7v-4.5L38.5 13 35 10.5V6z" fill="#FF6F00" />
        <path d="M41 6l7 7-7 7v-4.5L44.5 13 41 10.5V6z" fill="#16A34A" />
      </svg>
    </div>
  );
}
