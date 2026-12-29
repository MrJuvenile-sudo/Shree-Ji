import { Link } from 'react-router-dom';
import { Instagram, Facebook, Youtube, MessageCircle } from 'lucide-react';
import { useBusinessSettings } from '@/lib/settings';
import { buildGeneralWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';

interface LogoProps {
  variant?: 'dark' | 'light';
  size?: 'header' | 'mobile-header' | 'footer' | 'default';
  align?: 'left' | 'center';
  priority?: boolean;
  className?: string;
}

const LOGO_SRC = {
  dark: {
    src: '/Shreeji_Divine_Craft_Logo.webp',
    srcSet: '/Shreeji_Divine_Craft_Logo-sm.webp 420w, /Shreeji_Divine_Craft_Logo.webp 840w',
  },
  light: {
    src: '/SHREEJI_Divine_Craft_Logo_light.webp',
    srcSet: '/SHREEJI_Divine_Craft_Logo_light-sm.webp 420w, /SHREEJI_Divine_Craft_Logo_light.webp 840w',
  },
} as const;

const SIZE_CLASSES: Record<NonNullable<LogoProps['size']>, string> = {
  'mobile-header': 'h-[54px] sm:h-[58px] w-auto max-w-full',
  header: 'h-[68px] xl:h-[74px] w-auto max-w-full',
  footer: 'h-[100px] sm:h-[112px] w-auto max-w-full',
  default: 'h-16 sm:h-[72px] w-auto max-w-full',
};

const SIZE_ATTR: Record<NonNullable<LogoProps['size']>, string> = {
  'mobile-header': '(max-width: 640px) 120px, 140px',
  header: '(max-width: 1280px) 140px, 240px',
  footer: '220px',
  default: '(max-width: 640px) 120px, 200px',
};

export default function Logo({
  variant = 'dark',
  size = 'default',
  align = 'center',
  priority = false,
  className = '',
}: LogoProps) {
  const asset = LOGO_SRC[variant];
  const shadowClass =
    variant === 'light'
      ? 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.28)]'
      : 'drop-shadow-[0_1px_6px_rgba(100,21,47,0.14)]';
  const alignContainer = align === 'left' ? 'justify-start' : 'justify-center';
  const objectPos = align === 'left' ? 'object-left' : 'object-center';

  return (
    <Link
      to="/"
      className={`group relative inline-flex shrink-0 items-center ${alignContainer} ${className}`}
      aria-label="SHREEJI — Divine Craft, Timeless Grace, go to homepage"
    >
      <img
        src={asset.src}
        srcSet={asset.srcSet}
        sizes={SIZE_ATTR[size]}
        alt="SHREEJI — Divine Craft, Timeless Grace"
        width={840}
        height={520}
        loading="eager"
        decoding={priority ? 'sync' : 'async'}
        {...(priority ? ({ fetchpriority: 'high' } as Record<string, string>) : {})}
        className={`${SIZE_CLASSES[size]} ${objectPos} object-contain ${shadowClass} transition-transform duration-300 group-hover:scale-[1.02]`}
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
