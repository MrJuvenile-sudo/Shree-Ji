import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { IMAGES } from '@/data/images';
import { usePaymentSettings, useSiteSettings } from '@/lib/settings';

export function AboutPage() {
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
            alt="Artisan weaving on a handloom — placeholder image"
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
        <div>
          <p className="eyebrow text-gold-600">Our Story</p>
          <h2 className="mt-3 font-heading text-3xl leading-tight text-indigo-800 sm:text-4xl">
            Bhakti in every thread. Grace in every design.
          </h2>
          <span className="mt-4 block h-px w-16 bg-gold-400" aria-hidden="true" />
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-indigo-500 sm:text-base">
            <p>
              SHREEJI began with a simple feeling: the peace of standing before Radha Rani in
              Vrindavan, and the wish to carry that feeling into everyday life — quietly, elegantly,
              and without noise.
            </p>
            <p>
              We design devotional fashion for people who wear their bhakti not as a costume, but as
              a part of who they are. Every print begins with meaning. Every fabric is chosen with
              care. Nothing is loud; everything is heartfelt.
            </p>
            <p className="italic text-indigo-400">
              The complete brand story will be added here by the founder — this is a placeholder, not
              the final word.
            </p>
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
            <h2 className="mt-3 font-heading text-3xl text-indigo-800">Made with Care</h2>
            <p className="mt-4 text-sm leading-relaxed text-indigo-500">
              Verified fabric, print and craft details will be published here before launch — we
              publish only what we can stand behind.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-3 sm:gap-6">
            {[
              { img: IMAGES.weavingLoom, label: 'Careful sourcing' },
              { img: IMAGES.threads, label: 'Meaningful design' },
              { img: IMAGES.yarn, label: 'Honest materials' },
            ].map((c) => (
              <figure key={c.label} className="overflow-hidden bg-ivory-300">
                <img src={c.img} alt={`${c.label} — placeholder image`} loading="lazy" className="aspect-[3/2] w-full object-cover" />
                <figcaption className="p-4 text-center text-sm text-indigo-600">{c.label} — details to be added</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const settings = useSiteSettings();
  const paymentSettings = usePaymentSettings();
  const contact = settings?.contact ?? {};
  const details = [
    contact.email && {
      label: 'Email',
      value: contact.email,
      href: `mailto:${contact.email}`,
    },
    contact.customer_care && { label: 'Customer care', value: contact.customer_care },
    contact.grievance_name && {
      label: 'Grievance officer',
      value: [contact.grievance_name, contact.grievance_details].filter(Boolean).join(' · '),
    },
    contact.business_name_address && { label: 'Registered address', value: contact.business_name_address },
  ].filter((item): item is { label: string; value: string; href?: string } => typeof item === 'object' && item.value.trim().length > 0);
  const paymentMethods = paymentSettings
    ? [
        paymentSettings.upi_enabled && 'UPI',
        paymentSettings.whatsapp_enabled && 'WhatsApp orders',
        paymentSettings.cod_enabled && 'Cash on delivery',
      ].filter((method): method is string => Boolean(method))
    : [];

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
