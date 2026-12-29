import { useMemo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useBusinessSettings } from '@/lib/settings';
import {
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildWebPageSchema,
  useSeo,
  type JsonLdNode,
} from '@/lib/seo';

/* Shared shell for all static information pages. Content is code-managed:
   wording is owner-approved and identical for every visitor, never database-drafted. */

interface StaticInfoPageProps {
  title: string;
  intro: string;
  seoKeywords?: string;
  extraJsonLd?: JsonLdNode[];
  children: ReactNode;
}

function PageShell({ title, intro, seoKeywords, extraJsonLd, children }: StaticInfoPageProps) {
  const location = useLocation();
  const path = location.pathname;

  const pageJsonLd = useMemo(() => {
    const origin = window.location.origin;
    return [
      buildBreadcrumbSchema(origin, [
        { name: 'Home', path: '/' },
        { name: title, path },
      ]),
      buildWebPageSchema({
        origin,
        canonicalPath: path,
        title: `${title} — SHREEJI`,
        description: intro,
      }),
      ...(extraJsonLd ?? []),
    ];
  }, [title, intro, path, extraJsonLd]);

  useSeo({
    title: `${title} — SHREEJI`,
    description: intro,
    keywords: seoKeywords,
    canonicalPath: path,
    jsonLd: pageJsonLd,
  });
  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <nav aria-label="Breadcrumb" className="mb-4">
            <ol className="flex flex-wrap items-center gap-1 text-xs text-ivory-200/70">
              <li>
                <Link to="/" className="hover:text-gold-300">Home</Link>
              </li>
              <li className="flex items-center gap-1">
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                <span className="text-ivory-100">{title}</span>
              </li>
            </ol>
          </nav>
          <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">{title}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ivory-200/80 sm:text-base">{intro}</p>
        </div>
      </div>

      <div className="container-site py-12 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <div className="space-y-10">{children}</div>
          <div className="mt-10">
            <HelpCard path={location.pathname} />
          </div>
        </div>
      </div>
    </div>
  );
}

function HelpCard({ path }: { path: string }) {
  return (
    <aside className="border border-gold-400/40 bg-ivory-100 p-6 sm:p-8">
      <p className="eyebrow text-gold-600">Still need help?</p>
      <p className="mt-3 max-w-lg text-sm leading-relaxed text-indigo-600">
        Our team answers questions about this and any order you have placed. Reach us through the
        contact page, or track an existing order in one tap.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to="/contact" className="btn-outline">Contact SHREEJI</Link>
        {path !== '/track-order' && <Link to="/track-order" className="btn-outline">Track an order</Link>}
      </div>
    </aside>
  );
}

/* ---------- Individual pages ---------- */

export function SizeGuidePage() {
  return (
    <PageShell
      title="Size Guide"
      intro="Everything you need to pick the right fit the first time — measured flat, in inches, on SHREEJI garments."
    >
      <PageSectionWrapper>
        <section aria-label="How to measure">
          <h2 className="font-heading text-2xl text-indigo-800">How to measure yourself</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Lay a garment you already own flat on a table, then measure straight across with a soft
            tape. Compare the numbers with the charts below and pick the closest match.
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Chest</strong> — measure 2 cm below the armpit, straight across the front.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Length</strong> — from the highest shoulder seam straight down to the hem.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Sleeve</strong> — shoulder seam to the end of the cuff, along the arm seam.
            </li>
          </ul>
        </section>
        <section aria-label="T-shirts and oversized fits">
          <h2 className="font-heading text-2xl text-indigo-800">T-shirts &amp; oversized fits (inches)</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] border border-gold-400/30 bg-ivory-100 text-sm">
              <thead>
                <tr className="bg-indigo-900 text-left text-ivory-100">
                  <th className="px-4 py-2.5 font-medium">Size</th>
                  <th className="px-4 py-2.5 font-medium">Chest (flat)</th>
                  <th className="px-4 py-2.5 font-medium">Length</th>
                  <th className="px-4 py-2.5 font-medium">Sleeve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-400/20 text-indigo-700">
                <tr><td className="px-4 py-2.5 font-medium">S</td><td className="px-4 py-2.5">18″</td><td className="px-4 py-2.5">27″</td><td className="px-4 py-2.5">8″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">M</td><td className="px-4 py-2.5">19″</td><td className="px-4 py-2.5">28″</td><td className="px-4 py-2.5">8.5″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">L</td><td className="px-4 py-2.5">20″</td><td className="px-4 py-2.5">29″</td><td className="px-4 py-2.5">9″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">XL</td><td className="px-4 py-2.5">21″</td><td className="px-4 py-2.5">30″</td><td className="px-4 py-2.5">9.5″</td></tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-indigo-500">
            Oversized fits are cut 2″ wider at the chest than classic fits. If you prefer a relaxed
            drape, order your usual size; for a classic fit in an oversized style, consider one size down.
          </p>
        </section>
        <section aria-label="Hoodies">
          <h2 className="font-heading text-2xl text-indigo-800">Hoodies (inches)</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] border border-gold-400/30 bg-ivory-100 text-sm">
              <thead>
                <tr className="bg-indigo-900 text-left text-ivory-100">
                  <th className="px-4 py-2.5 font-medium">Size</th>
                  <th className="px-4 py-2.5 font-medium">Chest (flat)</th>
                  <th className="px-4 py-2.5 font-medium">Length</th>
                  <th className="px-4 py-2.5 font-medium">Sleeve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-400/20 text-indigo-700">
                <tr><td className="px-4 py-2.5 font-medium">S</td><td className="px-4 py-2.5">21″</td><td className="px-4 py-2.5">27″</td><td className="px-4 py-2.5">22″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">M</td><td className="px-4 py-2.5">22″</td><td className="px-4 py-2.5">28″</td><td className="px-4 py-2.5">23″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">L</td><td className="px-4 py-2.5">23″</td><td className="px-4 py-2.5">29″</td><td className="px-4 py-2.5">24″</td></tr>
                <tr><td className="px-4 py-2.5 font-medium">XL</td><td className="px-4 py-2.5">24″</td><td className="px-4 py-2.5">30″</td><td className="px-4 py-2.5">25″</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section aria-label="Bags">
          <h2 className="font-heading text-2xl text-indigo-800">Bags</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Bag dimensions are listed on every product page under the specifications section, with
            the main compartment size and strap drop measured flat.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

function PageSectionWrapper({ children }: { children: ReactNode }) {
  return <div className="space-y-10">{children}</div>;
}

export function FabricCarePage() {
  return (
    <PageShell
      title="Fabric & Wash Care"
      intro="What each SHREEJI piece is made of, and exactly how to keep the print and the fabric looking new."
    >
      <PageSectionWrapper>
        <section aria-label="Fabrics we use">
          <h2 className="font-heading text-2xl text-indigo-800">Fabrics we use</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            The exact fabric, GSM and print method for every piece is printed on its product page and
            on the care label sewn into the garment. If a detail matters to you, always check the
            product page before ordering — we only publish specifications that are verified with our
            production partner.
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">T-shirts &amp; oversized tees</strong> — soft breathable cotton knits, printed to hold detail wash after wash.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Hoodies</strong> — warm brushed fleece with a soft inner face, built for aarti mornings and winter evenings.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Bags</strong> — sturdy everyday carry fabrics with reinforced stitching at stress points.
            </li>
          </ul>
        </section>
        <section aria-label="Washing instructions">
          <h2 className="font-heading text-2xl text-indigo-800">Washing instructions</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Printed devotional artwork deserves gentle handling. Follow these five rules and your
            piece will age gracefully:
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">Turn the garment inside out before washing, always.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Machine wash cold on a gentle cycle, or hand wash with a mild detergent.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Never bleach. Never dry-clean printed pieces.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Tumble dry low, or hang in shade to dry — direct harsh sun fades prints.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Iron inside out on low heat, never directly over the print.</li>
          </ul>
        </section>
        <section aria-label="Making prints last">
          <h2 className="font-heading text-2xl text-indigo-800">Making the print last</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            The first wash matters most: wash the garment alone the first time, in cold water. Avoid
            wringing the printed area, and store the garment folded with the print facing out rather
            than hung by the shoulders.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function TechSpecsPage() {
  return (
    <PageShell
      title="Tech Specs"
      intro="How each piece is made: fabric weights, print methods, stitching and finish, in plain language."
    >
      <PageSectionWrapper>
        <section aria-label="Where to find each product's specs">
          <h2 className="font-heading text-2xl text-indigo-800">Where to find each product’s specs</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Every product page carries a specifications block listing the verified fabric composition,
            fabric weight (GSM), print method, fit type, care instructions and country of origin for
            that exact piece. We publish a specification only after confirming it with our production
            partner, so what you read there is what you receive.
          </p>
        </section>
        <section aria-label="What the specs cover">
          <h2 className="font-heading text-2xl text-indigo-800">What the specs cover</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Fabric composition &amp; GSM</strong> — what the garment is made of and how heavy the knit or fleece is.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Print method</strong> — the technique used for the devotional artwork, and how it behaves over time.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Fit type</strong> — classic, relaxed or oversized, matched with the measurements in the Size Guide.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Care</strong> — the wash, dry and iron rules on the Fabric &amp; Wash Care page.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              <strong className="text-indigo-800">Origin</strong> — SHREEJI pieces are printed and finished in India.
            </li>
          </ul>
        </section>
        <section aria-label="Custom orders">
          <h2 className="font-heading text-2xl text-indigo-800">Custom orders</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            For pieces designed through Design Your Own, the final specification is confirmed with you
            before production begins — the artwork description and base product details are frozen at
            the moment the order is accepted, and both appear on your order tracking page.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function ShippingPage() {
  const { settings } = useBusinessSettings();
  const freeLabel =
    settings.free_shipping_threshold <= 0
      ? 'Free Pan-India shipping on all orders.'
      : `Standard shipping is ₹${settings.shipping_fee.toLocaleString('en-IN')}, with free shipping on orders ₹${settings.free_shipping_threshold.toLocaleString('en-IN')} and above.`;
  const codRules = settings.cod_enabled
    ? `Cash on Delivery is enabled${settings.cod_fee > 0 ? ` with a ₹${settings.cod_fee.toLocaleString('en-IN')} COD fee` : ''}${settings.cod_min_total != null ? ` for orders ₹${settings.cod_min_total.toLocaleString('en-IN')}+` : ''}${settings.cod_max_total != null ? ` up to ₹${settings.cod_max_total.toLocaleString('en-IN')}` : ''}.`
    : 'Cash on Delivery is currently disabled.';

  const shippingFaqs = useMemo(
    () => [
      buildFaqSchema([
        { question: 'What are SHREEJI shipping charges?', answer: freeLabel },
        { question: 'Is Cash on Delivery available?', answer: codRules },
      ]),
    ],
    [freeLabel, codRules]
  );

  return (
    <PageShell
      title="Shipping"
      intro="Where we deliver, shipping charges, and how your order travels after confirmation."
      seoKeywords="SHREEJI shipping charges, free shipping India, Cash on Delivery rules"
      extraJsonLd={shippingFaqs}
    >
      <PageSectionWrapper>
        <section aria-label="Order flow">
          <h2 className="font-heading text-2xl text-indigo-800">How your order moves</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Every SHREEJI order passes through clear checkpoints — you can follow each
            one from the Track Order page using your order number and phone:
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Pending</strong> — we receive your order and verify UPI credit or WhatsApp/COD confirmation.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Confirmed → Packed</strong> — stock is reserved, quality checked, and packed for dispatch.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Shipped → Delivered</strong> — courier tracking takes over until the parcel reaches you.</li>
          </ul>
        </section>
        <section aria-label="Delivery timelines">
          <h2 className="font-heading text-2xl text-indigo-800">Delivery timelines</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Orders dispatch promptly after verification. Exact dispatch and delivery
            updates appear on your tracking page{settings.support_phone ? ` or via customer care at ${settings.support_phone}` : ''}.
          </p>
        </section>
        <section aria-label="Shipping charges">
          <h2 className="font-heading text-2xl text-indigo-800">Shipping charges &amp; COD</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">{freeLabel}</p>
          <p className="mt-2 text-base leading-relaxed text-indigo-600">{codRules}</p>
        </section>
        <section aria-label="Deliverability">
          <h2 className="font-heading text-2xl text-indigo-800">Where we deliver</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            We deliver across India through established courier networks. If a pincode is not
            serviceable at checkout, we will ask you to reach us on the contact page and we will do
            our best to find a way.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function ReturnsPolicyPage() {
  const returnsFaqs = useMemo(
    () => [
      buildFaqSchema([
        {
          question: 'When can I return a SHREEJI order?',
          answer:
            'Reach out within 7 days of delivery with photos if an item arrives damaged, defective, or incorrect, unworn and unwashed with tags intact.',
        },
        {
          question: 'Are exchanges supported?',
          answer:
            'For manufacturing defects we exchange or remake the piece with return shipping covered by SHREEJI.',
        },
      ]),
    ],
    []
  );
  return (
    <PageShell
      title="Return Policy"
      intro="Straightforward returns, honest conditions, and what to do when something is not right."
      seoKeywords="SHREEJI return policy, 7-day devotional clothing exchange"
      extraJsonLd={returnsFaqs}
    >
      <PageSectionWrapper>
        <section aria-label="When you can return">
          <h2 className="font-heading text-2xl text-indigo-800">When you can return</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            If your piece arrives damaged, defective, or not the item you ordered, tell us — we accept
            returns in these cases and make them right.
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">Reach out within 7 days of delivery through the contact page or your order tracking link as soon as the parcel arrives.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Keep the piece unworn and unwashed, with its tags and packaging intact.</li>
            <li className="text-sm leading-relaxed text-indigo-600">Share a photo of the issue so we can verify it quickly.</li>
          </ul>
        </section>
        <section aria-label="What we cannot accept">
          <h2 className="font-heading text-2xl text-indigo-800">What we cannot accept</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Because every piece is printed on demand for you, we cannot accept returns for change of
            mind, size exchanges on custom-designed pieces, or items that have been worn, washed, or
            altered. The Size Guide exists so your first order fits.
          </p>
        </section>
        <section aria-label="Exchanges">
          <h2 className="font-heading text-2xl text-indigo-800">Exchanges</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            For manufacturing defects we will exchange the piece or remake it — whichever you prefer.
            Exchange shipping within India is handled by us when the fault is ours.
          </p>
        </section>
        <section aria-label="How refunds work">
          <h2 className="font-heading text-2xl text-indigo-800">How refunds work</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Approved refunds are returned to your original payment method. Full details, including
            timelines, are on the Refund Policy page.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function RefundPolicyPage() {
  return (
    <PageShell
      title="Refund Policy"
      intro="When a refund is due, how it is processed, and what to expect."
    >
      <PageSectionWrapper>
        <section aria-label="When refunds are issued">
          <h2 className="font-heading text-2xl text-indigo-800">When refunds are issued</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">A returned piece passes our verification after arriving damaged, defective, or wrong.</li>
            <li className="text-sm leading-relaxed text-indigo-600">An order cannot be fulfilled — for example, an unserviceable pincode or a stock error on our side.</li>
            <li className="text-sm leading-relaxed text-indigo-600">A payment was made twice for the same order, or a payment reference was verified in error.</li>
          </ul>
        </section>
        <section aria-label="How the money comes back">
          <h2 className="font-heading text-2xl text-indigo-800">How the money comes back</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Because payments reach us through manual UPI transfers, WhatsApp orders and cash on
            delivery, refunds are arranged person-to-person:
          </p>
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">UPI payments</strong> — refunded to the same UPI ID or bank account that made the payment.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">WhatsApp orders</strong> — refunded over UPI to an account you name during the refund conversation.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Cash on delivery</strong> — refunded over UPI after we confirm an account with you.</li>
          </ul>
        </section>
        <section aria-label="Refund timelines">
          <h2 className="font-heading text-2xl text-indigo-800">Refund timelines</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            We initiate every approved refund as soon as verification completes. Your bank or UPI app
            may take a few additional business days to credit the amount — we will share the transfer
            reference so you can follow it on your side.
          </p>
        </section>
        <section aria-label="Custom orders">
          <h2 className="font-heading text-2xl text-indigo-800">Custom orders</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            For custom-designed pieces, the advance covers artwork and setup once production begins.
            If a custom order is cancelled before production starts, the advance is refundable; after
            production begins, refunds follow the Return Policy rules for defects only. The stage of
            your order is always visible on its tracking page.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function PackagePolicyPage() {
  return (
    <PageShell
      title="Package Policy"
      intro="How your order is packed, checked, and protected on its way to you."
    >
      <PageSectionWrapper>
        <section aria-label="Quality check before packing">
          <h2 className="font-heading text-2xl text-indigo-800">Quality check before packing</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Every piece passes a quality check — print alignment, fabric finish, stitching, and size
            against the Size Guide — before it is folded and packed. Nothing ships without a second
            look.
          </p>
        </section>
        <section aria-label="How we pack">
          <h2 className="font-heading text-2xl text-indigo-800">How we pack</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Printed garments are packed flat with the print protected from abrasion. Hoodies and bags
            ship in weather-resistant outer packaging. Every parcel includes your order details so you
            can confirm the contents on delivery.
          </p>
        </section>
        <section aria-label="If a parcel arrives damaged">
          <h2 className="font-heading text-2xl text-indigo-800">If a parcel arrives damaged</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Photograph the outer packaging and the contents before opening further, then reach out
            through the contact page or your tracking link. Damaged-in-transit parcels are covered by
            the Return Policy and, where a refund applies, the Refund Policy.
          </p>
        </section>
        <section aria-label="Gift notes">
          <h2 className="font-heading text-2xl text-indigo-800">A note on bhakti</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            A SHREEJI parcel is more than clothing — it is devotion, packed by hand. We treat every
            parcel the way we would want a gift to Radha Rani to arrive.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function TermsPage() {
  return (
    <PageShell
      title="Terms & Conditions"
      intro="The terms that govern your use of this store and every order you place with SHREEJI."
    >
      <PageSectionWrapper>
        <section aria-label="Using the store">
          <h2 className="font-heading text-2xl text-indigo-800">Using the store</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            By browsing shreeji or placing an order, you agree to these terms. If you disagree with
            any part of them, please contact us before ordering — we would rather answer a question
            than have a misunderstanding.
          </p>
        </section>
        <section aria-label="Orders and acceptance">
          <h2 className="font-heading text-2xl text-indigo-800">Orders and acceptance</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            An order becomes final when we verify its payment. We may decline or cancel an order in
            cases of pricing errors, stock problems, suspected fraud, or an unserviceable delivery
            address — and we refund in full whenever we do, under the Refund Policy.
          </p>
        </section>
        <section aria-label="Payments">
          <h2 className="font-heading text-2xl text-indigo-800">Payments</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            We accept manual UPI transfers, WhatsApp order confirmations, and cash on delivery where
            enabled at checkout. UPI orders require the 12-digit payment reference printed by your
            payment app; each reference is accepted for one order only. We never ask for your UPI PIN,
            card numbers, or passwords — anyone asking for those is not SHREEJI.
          </p>
        </section>
        <section aria-label="Product representations">
          <h2 className="font-heading text-2xl text-indigo-800">Product representations</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Product photographs are taken with care, but screen colours vary slightly from garment to
            garment. Specifications on each product page are verified before publication; garment
            measurements follow the Size Guide within a small manufacturing tolerance.
          </p>
        </section>
        <section aria-label="Custom orders">
          <h2 className="font-heading text-2xl text-indigo-800">Custom orders</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Design Your Own pieces are produced from the artwork description frozen at order creation.
            Changes after production begins may not be possible; the advance payment covers artwork
            and setup once production starts. The artwork you approve is licensed to you for personal
            wear — it is not a transfer of our design rights.
          </p>
        </section>
        <section aria-label="Liability">
          <h2 className="font-heading text-2xl text-indigo-800">Liability</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            To the extent permitted by law, SHREEJI's liability for any order is limited to the amount
            you paid for it. Nothing in these terms limits your rights as a consumer under Indian law.
          </p>
        </section>
        <section aria-label="Governing law">
          <h2 className="font-heading text-2xl text-indigo-800">Governing law</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            These terms are governed by the laws of India. Disputes are subject to the jurisdiction of
            the courts where our registered business address is located — see the contact page.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function PrivacyPage() {
  return (
    <PageShell
      title="Privacy Policy"
      intro="What we collect when you shop with SHREEJI, why we collect it, and the choices you have."
    >
      <PageSectionWrapper>
        <section aria-label="What we collect">
          <h2 className="font-heading text-2xl text-indigo-800">What we collect</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Order details</strong> — your name, contact details and delivery address, so the parcel reaches you.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Payment references</strong> — the 12-digit UPI reference you share, to verify your payment. We never see or store your UPI PIN, card numbers, or passwords.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Account details</strong> — your email and password if you create an account, kept secure by our sign-in provider.</li>
            <li className="text-sm leading-relaxed text-indigo-600"><strong className="text-indigo-800">Design requests</strong> — artwork images and descriptions you upload, so we can quote and produce your custom piece.</li>
          </ul>
        </section>
        <section aria-label="How we use it">
          <h2 className="font-heading text-2xl text-indigo-800">How we use it</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Your details are used to process orders, verify manual payments, produce and deliver custom
            pieces, and contact you about an order you placed. We use your email only for transactional
            communication about your orders — marketing messages go only to customers who have opted in.
          </p>
        </section>
        <section aria-label="What we never do">
          <h2 className="font-heading text-2xl text-indigo-800">What we never do</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">We never sell your personal information to anyone.</li>
            <li className="text-sm leading-relaxed text-indigo-600">We never ask for your UPI PIN, OTP, or full card number — by email, phone, or WhatsApp.</li>
            <li className="text-sm leading-relaxed text-indigo-600">We never keep card data; our manual payment methods mean it never reaches us.</li>
          </ul>
        </section>
        <section aria-label="Sharing">
          <h2 className="font-heading text-2xl text-indigo-800">Sharing</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Delivery partners receive only the address and contact details needed to hand over your
            parcel. Our technology providers (the store platform, sign-in service, and database) hold
            data under strict agreements. Otherwise, your details stay with us.
          </p>
        </section>
        <section aria-label="Your choices">
          <h2 className="font-heading text-2xl text-indigo-800">Your choices</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            You can ask us what we hold about you, ask for corrections, or ask for deletion of details
            we no longer need for a legal purpose. Write to us through the contact page and we will
            act within a reasonable time.
          </p>
        </section>
        <section aria-label="Cookies">
          <h2 className="font-heading text-2xl text-indigo-800">Cookies and local storage</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            This store uses your browser's local storage to keep your cart, wishlist and sign-in
            session on your own device. These stay with you — clearing your browser data removes them.
          </p>
        </section>
      </PageSectionWrapper>
    </PageShell>
  );
}

export function GrievancePage() {
  return (
    <PageShell
      title="Grievance Redressal"
      intro="Every complaint is recorded, acknowledged and resolved — this page explains the process and who to reach."
    >
      <PageSectionWrapper>
        <section aria-label="How to raise a grievance">
          <h2 className="font-heading text-2xl text-indigo-800">How to raise a grievance</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            Write to the grievance officer through the contact page, including your order number and a
            short description of the issue. Every complaint is recorded in our system with a ticket.
          </p>
        </section>
        <section aria-label="What happens next">
          <h2 className="font-heading text-2xl text-indigo-800">What happens next</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-2 border-l-2 border-gold-400/50 pl-4">
            <li className="text-sm leading-relaxed text-indigo-600">
              Your complaint is <strong>acknowledged within 48 hours</strong> and a ticket reference is shared with you.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              The grievance officer investigates and responds with a resolution or a status update.
            </li>
            <li className="text-sm leading-relaxed text-indigo-600">
              Every grievance is <strong>resolved within one month</strong> of receipt, with progress updates along the way.
            </li>
          </ul>
        </section>
        <section aria-label="Escalation">
          <h2 className="font-heading text-2xl text-indigo-800">Escalation</h2>
          <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <p className="mt-4 text-base leading-relaxed text-indigo-600">
            If a resolution does not feel right, reply to the grievance thread and ask for escalation —
            the owner of SHREEJI personally reviews escalated complaints.
          </p>
        </section>
        <GrievanceOfficerCard />
      </PageSectionWrapper>
    </PageShell>
  );
}

function GrievanceOfficerCard() {
  const { settings } = useBusinessSettings();
  const rows: { label: string; value?: string }[] = [
    { label: 'Grievance officer', value: settings.grievance_officer_name },
    { label: 'Contact', value: settings.grievance_officer_contact || settings.support_phone || settings.support_email },
    { label: 'Business name', value: settings.business_name },
    { label: 'Business address', value: settings.business_address },
    { label: 'GSTIN', value: settings.gstin },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value?.trim()));

  return (
    <aside className="border border-gold-400/40 bg-ivory-100 p-6 sm:p-8">
      <p className="eyebrow text-gold-600">Grievance officer</p>
      {rows.length > 0 ? (
        <ul className="mt-4 space-y-2 text-sm text-indigo-600">
          {rows.map((row) => (
            <li key={row.label}>
              <strong className="text-indigo-800">{row.label}:</strong> {row.value}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-indigo-500">
          The grievance officer's details are published here as soon as they are finalised. Until
          then, reach us through the contact page and your message will reach the right person.
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to="/contact" className="btn-outline">Contact SHREEJI</Link>
      </div>
    </aside>
  );
}
