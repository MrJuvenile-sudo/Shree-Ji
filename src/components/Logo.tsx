import { Link } from 'react-router-dom';
import { Instagram, Facebook, Youtube, MessageCircle } from 'lucide-react';
import { useBusinessSettings } from '@/lib/settings';
import { buildGeneralWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';

interface LogoProps {
  variant?: 'dark' | 'light';
  className?: string;
}

const LOGO_SRC = {
  dark: {
    src: '/Shreeji_Divine_Craft_Logo.webp',
    srcSet: '/Shreeji_Divine_Craft_Logo-sm.webp 210w, /Shreeji_Divine_Craft_Logo.webp 420w',
  },
  light: {
    src: '/SHREEJI_Divine_Craft_Logo_light.webp',
    srcSet: '/SHREEJI_Divine_Craft_Logo_light-sm.webp 210w, /SHREEJI_Divine_Craft_Logo_light.webp 420w',
  },
} as const;

export default function Logo({ variant = 'dark', className = '' }: LogoProps) {
  const asset = LOGO_SRC[variant];
  return (
    <Link
      to="/"
      className={`group relative inline-flex max-w-[210px] items-center ${className}`}
      aria-label="SHREEJI — Divine Craft, Timeless Grace, go to homepage"
    >
      <img
        src={asset.src}
        srcSet={asset.srcSet}
        sizes="(max-width: 640px) 140px, 210px"
        alt="SHREEJI — Divine Craft, Timeless Grace"
        width={420}
        height={210}
        decoding="async"
        className="h-auto max-h-16 w-full object-contain drop-shadow-[0_2px_10px_rgba(100,21,47,0.18)] transition-all duration-500 group-hover:scale-[1.03] group-hover:drop-shadow-[0_4px_16px_rgba(198,161,91,0.45)] sm:max-h-[76px]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-0.5 left-1/2 h-px w-0 -translate-x-1/2 bg-gold-400/80 transition-all duration-500 group-hover:w-4/5"
      />
    </Link>
  );
}

const SOCIALS = [
  { name: 'Instagram', Icon: Instagram, key: 'instagram' },
  { name: 'Facebook', Icon: Facebook, key: 'facebook' },
  { name: 'YouTube', Icon: Youtube, key: 'youtube' },
  { name: 'WhatsApp', Icon: MessageCircle, key: 'whatsapp' },
] as const;

function resolveWhatsAppUrl(rawLink?: string, fallbackNumber?: string, header?: string): string {
  const prefilled = buildGeneralWhatsAppMessage(header ? { whatsapp_message_header: header } : null);
  const trimmed = rawLink?.trim() ?? '';
  if (trimmed) {
    if (/^[0-9+\s()-]{7,}$/.test(trimmed)) {
      return buildWhatsAppChatUrl(trimmed, prefilled);
    }
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.hostname.includes('wa.me') || parsed.hostname.includes('whatsapp.com')) &&
        !parsed.searchParams.has('text')
      ) {
        parsed.searchParams.set('text', prefilled);
        return parsed.toString();
      }
    } catch {
      // return trimmed as-is if not a parseable URL
    }
    return trimmed;
  }
  if (fallbackNumber?.trim()) {
    return buildWhatsAppChatUrl(fallbackNumber, prefilled);
  }
  return '';
}

export function SocialIcons({
  variant = 'dark',
  links,
  whatsappNumber,
}: {
  variant?: 'dark' | 'light';
  links?: { instagram?: string; facebook?: string; youtube?: string; whatsapp?: string };
  whatsappNumber?: string;
}) {
  const { settings } = useBusinessSettings();
  const effectiveWhatsappNumber = whatsappNumber ?? settings.whatsapp_number;
  const effectiveLinks = links ?? settings.social_links;
  const color = variant === 'dark' ? 'text-indigo-600 hover:text-pink-600' : 'text-ivory-200 hover:text-gold-300';

  const activeItems: { name: string; Icon: typeof Instagram; href: string }[] = [];
  const seenUrls = new Set<string>();
  for (const { name, Icon, key } of SOCIALS) {
    const raw =
      key === 'whatsapp'
        ? resolveWhatsAppUrl(effectiveLinks?.whatsapp, effectiveWhatsappNumber, settings.whatsapp_message_header)
        : effectiveLinks?.[key];
    const clean = raw?.trim();
    if (!clean || clean === '#' || seenUrls.has(clean)) continue;
    seenUrls.add(clean);
    activeItems.push({ name, Icon, href: clean });
  }

  if (activeItems.length === 0) return null;

  return (
    <div className="flex items-center gap-1">
      {activeItems.map(({ name, Icon, href }) => (
        <a
          key={name}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`SHREEJI on ${name}`}
          className={`flex h-11 w-11 items-center justify-center transition-colors ${color}`}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}
