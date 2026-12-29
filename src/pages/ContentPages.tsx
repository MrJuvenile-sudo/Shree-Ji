import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { IMAGES } from '@/data/images';
import { useBusinessSettings } from '@/lib/settings';
import {
  buildBreadcrumbSchema,
  buildOrganizationAndWebsiteSchema,
  buildWebPageSchema,
  useSeo,
} from '@/lib/seo';

export function AboutPage() {
  const { settings } = useBusinessSettings();
  const storyTitle = settings.about_story_title.trim() || 'Bhakti in every thread. Grace in every design.';
  const storyParagraphs = (settings.about_story_body || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const craftTitle = settings.about_craft_title.trim() || 'Made with Care';
  const craftBody =
    settings.about_craft_body.trim() ||
    'Every garment is crafted from combed cotton with fade-resistant devotional prints and careful quality checks on every stitch.';

  const aboutJsonLd = useMemo(() => {
    const origin = window.location.origin;
    return [
      buildBreadcrumbSchema(origin, [
        { name: 'Home', path: '/' },
        { name: 'About SHREEJI', path: '/about' },
      ]),
      buildWebPageSchema({
        origin,
        canonicalPath: '/about',
        title: 'About SHREEJI — Our Story & Devotional Craft',
        description: craftBody,
        pageType: 'AboutPage',
      }),
      ...buildOrganizationAndWebsiteSchema(origin, settings),
    ];
  }, [craftBody, settings]);

  useSeo({
    title: 'About SHREEJI — Our Story & Craftsmanship',
    description: `${storyTitle} ${craftBody}`.slice(0, 160),
    keywords: 'About SHREEJI, Vrindavan devotional clothing brand, combed cotton bhakti apparel India',
    canonicalPath: '/about',
    jsonLd: aboutJsonLd,
  });

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <nav aria-label="Breadcrumb" className="mb-4">
            <ol className="flex items-center gap-1 text-xs text-ivory-200/70">
              <li>
                <Link to="/" className="hover:text-gold-300">Home</Link>
              </li>
              <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
              <li className="text-ivory-100">About</li>
            </ol>
          </nav>
          <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">About SHREEJI</h1>
        </div>
      </div>

      <div className="container-site grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-2 lg:gap-16">
        <div className="relative aspect-[4/5] overflow-hidden bg-indigo-900">
          <img
            src={IMAGES.weaving}
            alt="Artisan weaving on a traditional handloom"
            loading="lazy"
            decoding="async"
            width={930}
            height={620}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
        <div>
          <p className="eyebrow text-gold-600">Our Story</p>
          <h2 className="mt-3 font-heading text-3xl leading-tight text-indigo-800 sm:text-4xl">
            {storyTitle}
          </h2>
          <span className="mt-4 block h-px w-16 bg-gold-400" aria-hidden="true" />
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-indigo-500 sm:text-base">
            {storyParagraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
          <Link to="/shop" className="btn-gold mt-8">
            Explore the Collection
          </Link>
        </div>
      </div>

      <div className="bg-ivory-100 py-16 sm:py-20">
        <div className="container-site">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow text-gold-600">Our Craft</p>
            <h2 className="mt-3 font-heading text-3xl text-indigo-800">{craftTitle}</h2>
            <p className="mt-4 text-sm leading-relaxed text-indigo-500">
              {craftBody}
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-3 sm:gap-6">
            {[
              { img: IMAGES.weavingLoom, label: 'Careful sourcing' },
              { img: IMAGES.threads, label: 'Meaningful design' },
              { img: IMAGES.yarn, label: 'Honest materials' },
            ].map((c) => (
              <figure key={c.label} className="overflow-hidden bg-ivory-300">
                <img src={c.img} alt={c.label} loading="lazy" decoding="async" width={930} height={620} className="aspect-[3/2] w-full object-cover" />
                <figcaption className="p-4 text-center text-sm font-medium text-indigo-700">{c.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { settings } = useBusinessSettings();

  const contactJsonLd = useMemo(() => {
    const origin = window.location.origin;
    return [
      buildBreadcrumbSchema(origin, [
        { name: 'Home', path: '/' },
        { name: 'Contact', path: '/contact' },
      ]),
      buildWebPageSchema({
        origin,
        canonicalPath: '/contact',
        title: 'Contact SHREEJI — Customer Care & Support',
        description: 'Reach SHREEJI via email, WhatsApp customer care, or our grievance officer.',
        pageType: 'ContactPage',
      }),
      ...buildOrganizationAndWebsiteSchema(origin, settings),
    ];
  }, [settings]);

  useSeo({
    title: 'Contact SHREEJI — Customer Care & WhatsApp Support',
    description: 'Reach SHREEJI customer support via email, phone, WhatsApp, or grievance redressal.',
    keywords: 'Contact SHREEJI, SHREEJI customer care, devotional store support India',
    canonicalPath: '/contact',
    jsonLd: contactJsonLd,
  });
  const details = [
    settings.support_email && {
      label: 'Email',
      value: settings.support_email,
      href: `mailto:${settings.support_email}`,
    },
    settings.support_phone && { label: 'Customer care', value: settings.support_phone },
    (settings.grievance_officer_name || settings.grievance_officer_contact) && {
      label: 'Grievance officer',
      value: [settings.grievance_officer_name, settings.grievance_officer_contact].filter(Boolean).join(' · '),
    },
    (settings.business_name || settings.business_address) && {
      label: 'Registered business & address',
      value: [settings.business_name, settings.business_address].filter(Boolean).join(' · '),
    },
    settings.gstin && { label: 'GSTIN', value: settings.gstin },
  ].filter((item): item is { label: string; value: string; href?: string } => typeof item === 'object' && item.value.trim().length > 0);
  const paymentMethods = [
    settings.upi_enabled && settings.upi_vpa && 'UPI',
    settings.whatsapp_enabled && settings.whatsapp_number && 'WhatsApp orders',
    settings.cod_enabled && 'Cash on delivery',
  ].filter((method): method is string => Boolean(method));

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <nav aria-label="Breadcrumb" className="mb-4">
            <ol className="flex items-center gap-1 text-xs text-ivory-200/70">
              <li><Link to="/" className="hover:text-gold-300">Home</Link></li>
              <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
              <li className="text-ivory-100">Contact</li>
            </ol>
          </nav>
          <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">Contact</h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ivory-200/80 sm:text-base">
            Reach SHREEJI through the details currently published by the store.
          </p>
        </div>
      </div>
      <div className="container-site py-12 sm:py-16">
        <div className="mx-auto max-w-3xl border border-gold-400/40 bg-ivory-100 p-8 sm:p-12">
          <span className="mx-auto block h-px w-16 bg-gold-400" aria-hidden="true" />
          <h2 className="mt-6 text-center font-heading text-2xl text-indigo-800">Reach Us</h2>
          {details.length > 0 && (
            <ul className="mx-auto mt-6 max-w-md space-y-4 text-sm text-indigo-600">
              {details.map(({ label, value, href }) => (
                <li key={label} className="border-b border-gold-400/20 pb-3">
                  <span className="block font-medium text-indigo-800">{label}</span>
                  {href ? (
                    <a href={href} className="mt-1 block break-words text-indigo-600 hover:text-gold-600">{value}</a>
                  ) : (
                    <span className="mt-1 block break-words">{value}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {paymentMethods.length > 0 && (
            <p className="mx-auto mt-6 max-w-md text-sm text-indigo-500">
              Available order methods: {paymentMethods.join(' · ')}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
