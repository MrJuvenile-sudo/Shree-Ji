import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Feather, Sparkles, ChevronRight, Check, Heart, ArrowUpRight, CheckCircle2, Banknote, MessageCircle, RotateCcw, ShieldCheck, Smartphone, Truck } from 'lucide-react';
import { IMAGES } from '@/data/images';
import { SectionHeading, DbProductCard, CarouselSkeleton, ErrorState } from '@/components/CatalogUI';
import ProductCarousel from '@/components/ProductCarousel';
import QuickViewModal from '@/components/QuickViewModalDb';
import { supabase } from '@/lib/supabase';
import { fetchCategories, fetchProducts, imageSrcSet, type Category, type Product } from '@/lib/products';
import { fetchPublishedVerses, fetchPublishedDivineNames, fetchActiveMedia, createMediaUrl, type Verse, type MediaSlot, type DivineName } from '@/lib/content';
import { fetchHomepageContent, type HomepageContent } from '@/lib/homepageContent';
import { fetchActiveCampaigns, campaignBannerUrl, campaignWindowLabel, isCampaignLive, resolveCampaignProducts, type Campaign } from '@/lib/campaigns';
import { buildBreadcrumbSchema, buildCatalogSchema, buildOrganizationAndWebsiteSchema, useSeo } from '@/lib/seo';
import { triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import { useBusinessSettings } from '@/lib/settings';
import { preloadHeroImage, readHomeCache, writeHomeCache } from '@/lib/perf';
import Reveal from '@/components/Reveal';

const COLLECTION_CARDS = [
  { label: 'T-Shirts', to: '/shop/category/tshirts', img: IMAGES.krishnaFlute, slot: 'collection_tshirts' as MediaSlot, desc: 'Everyday devotion, softly spoken' },
  { label: 'Oversized T-Shirts', to: '/shop/category/oversized', img: IMAGES.krishnaTemple, slot: 'collection_oversized' as MediaSlot, desc: 'Easy fit, deeper meaning' },
  { label: 'Hoodies', to: '/shop/category/hoodies', img: IMAGES.premMandir, slot: 'collection_hoodies' as MediaSlot, desc: 'Warmth for aarti mornings' },
  { label: 'Bags', to: '/shop/category/bags', img: IMAGES.vrindavanDoor, slot: 'collection_bags' as MediaSlot, desc: 'Carry bhakti with you' },
];

const STYLE_CARDS = [
  { eyebrow: '01 · Traditional Devotional Art', title: 'Stories in every line.', body: 'Radha Rani, Shri Krishna, temple arches and the visual poetry of Braj.', image: IMAGES.radhaKrishna2, slot: 'style_traditional' as MediaSlot, to: '/shop', cta: 'Shop Traditional' },
  { eyebrow: '02 · Minimal Typography', title: 'Quiet words. Deep feeling.', body: 'A modern devotional wardrobe for the days you want your faith to speak softly.', image: IMAGES.weaving, slot: 'style_minimal' as MediaSlot, to: '/shop', cta: 'Shop Minimal' },
  { eyebrow: '03 · Modern Streetwear', title: 'Bhakti, but make it yours.', body: 'Bold silhouettes, expressive back prints and the spirit of a new generation.', image: IMAGES.weavingLoom, slot: 'style_streetwear' as MediaSlot, to: '/customize', cta: 'Design Your Own' },
];

export default function HomePage() {
  const [tab, setTab] = useState<string>('all');
  const [quickView, setQuickView] = useState<Product | null>(null);
  const [categories, setCategories] = useState<Category[]>(() => readHomeCache<Category[]>('categories') ?? []);
  const [products, setProducts] = useState<Product[] | null>(() => readHomeCache<Product[]>('products'));

  const { settings } = useBusinessSettings();

  const homeJsonLd = useMemo(() => {
    const origin = window.location.origin;
    const baseSchemas = [
      ...buildOrganizationAndWebsiteSchema(origin, settings),
      buildBreadcrumbSchema(origin, [{ name: 'Home', path: '/' }]),
    ];
    if (products && products.length > 0) {
      baseSchemas.push(
        buildCatalogSchema({
          origin,
          canonicalPath: '/',
          title: 'SHREEJI — Divine Craft, Timeless Grace',
          description:
            'Devotional fashion inspired by Radha Rani, Shri Krishna and Vrindavan. T-shirts, oversized fits, hoodies and bags — bhakti in every thread. Radhe Radhe.',
          products,
        })
      );
    }
    return baseSchemas;
  }, [products, settings]);

  useSeo({
    title: 'SHREEJI — Divine Craft, Timeless Grace',
    description:
      'Devotional fashion inspired by Radha Rani, Shri Krishna and Vrindavan. T-shirts, oversized fits, hoodies and bags — bhakti in every thread. Radhe Radhe.',
    keywords:
      'SHREEJI, devotional fashion India, Radha Krishna t-shirts, Vrindavan apparel, oversized devotional tees, bhakti streetwear',
    canonicalPath: '/',
    jsonLd: homeJsonLd,
  });
  const [error, setError] = useState<string | null>(null);
  const [verses, setVerses] = useState<Record<'hero_verse' | 'story_verse' | 'vrindavan_verse', Verse | null> | null>(() =>
    readHomeCache<Record<'hero_verse' | 'story_verse' | 'vrindavan_verse', Verse | null>>('verses')
  );
  const [divineNames, setDivineNames] = useState<DivineName[]>(() => readHomeCache<DivineName[]>('divineNames') ?? []);
  const [media, setMedia] = useState<Partial<Record<MediaSlot, { slot_key: MediaSlot; storage_path: string; alt_text: string }>>>(() => {
    const cached = readHomeCache<Partial<Record<MediaSlot, { slot_key: MediaSlot; storage_path: string; alt_text: string }>>>('media');
    if (cached?.home_hero?.storage_path) preloadHeroImage(cached.home_hero.storage_path);
    return cached ?? {};
  });
  const [mediaLoaded, setMediaLoaded] = useState<boolean>(() => Boolean(readHomeCache('media')));
  const [homeContent, setHomeContent] = useState<HomepageContent | null>(() => readHomeCache<HomepageContent>('homeContent'));
  const [campaigns, setCampaigns] = useState<Campaign[]>(() => readHomeCache<Campaign[]>('campaigns') ?? []);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterWhatsapp, setNewsletterWhatsapp] = useState(false);
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletterDone, setNewsletterDone] = useState(false);
  const [newsletterError, setNewsletterError] = useState<string | null>(null);
  const show = settings.section_visibility;
  const when = (flag: boolean | undefined, node: React.ReactNode) => (show && flag === false ? null : node);
  const contentReady = homeContent !== null;

  useEffect(() => {
    let cancelled = false;
    const loadHomepage = () => {
      // Fetch each slice independently so above-the-fold hero text & hero media
      // never wait behind heavier product/variant/campaign queries.
      fetchHomepageContent()
        .then((contentData) => {
          if (cancelled) return;
          setHomeContent(contentData);
          writeHomeCache('homeContent', contentData);
        })
        .catch(() => undefined);

      fetchActiveMedia()
        .then((mediaData) => {
          if (cancelled) return;
          const resolved: Partial<Record<MediaSlot, { slot_key: MediaSlot; storage_path: string; alt_text: string }>> = {};
          for (const asset of Object.values(mediaData)) {
            const url = createMediaUrl(asset.storage_path);
            if (url) resolved[asset.slot_key] = { ...asset, storage_path: url };
          }
          preloadHeroImage(resolved.home_hero?.storage_path);
          setMedia(resolved);
          setMediaLoaded(true);
          writeHomeCache('media', resolved);
        })
        .catch(() => {
          if (!cancelled) setMediaLoaded(true);
        });

      fetchPublishedVerses()
        .then((versesData) => {
          if (cancelled) return;
          setVerses(versesData);
          writeHomeCache('verses', versesData);
        })
        .catch(() => undefined);

      fetchCategories()
        .then((cats) => {
          if (cancelled) return;
          setCategories(cats);
          writeHomeCache('categories', cats);
        })
        .catch(() => undefined);

      fetchProducts({ limit: 40 })
        .then((all) => {
          if (cancelled) return;
          setError(null);
          setProducts(all);
          writeHomeCache('products', all);
        })
        .catch((e: unknown) => {
          if (!cancelled) {
            setError(e instanceof Error ? e.message : 'Could not load products.');
          }
        });

      fetchPublishedDivineNames()
        .then((namesData) => {
          if (cancelled) return;
          setDivineNames(namesData);
          writeHomeCache('divineNames', namesData);
        })
        .catch(() => undefined);

      fetchActiveCampaigns()
        .then((campaignsData) => {
          if (cancelled) return;
          setCampaigns(campaignsData);
          writeHomeCache('campaigns', campaignsData);
        })
        .catch(() => undefined);
    };

    loadHomepage();
    const onRefresh = () => loadHomepage();
    window.addEventListener('shreeji:homepage-updated', onRefresh);
    const channel = supabase
      .channel('shreeji-home-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'homepage_content' }, onRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devotional_content' }, onRefresh)
      .subscribe();
    return () => {
      cancelled = true;
      window.removeEventListener('shreeji:homepage-updated', onRefresh);
      void supabase.removeChannel(channel);
    };
  }, []);

  const categoryTabs = useMemo(() => [{ id: 'all', label: 'All' }, ...categories.map((c) => ({ id: c.id, label: c.label }))], [categories]);
  const featuredProducts = useMemo(() => {
    if (!products) return null;
    if (tab === 'all') return products.slice(0, 12);
    return products.filter((p) => p.category_id === tab).slice(0, 10);
  }, [products, tab]);
  const vrindavanProducts = useMemo(() => products?.filter((p) => p.vrindavan_collection).slice(0, 4) ?? [], [products]);
  const liveCampaigns = useMemo(
    () => campaigns
      .filter((c) => isCampaignLive(c) && resolveCampaignProducts(c, products ?? []).length > 0)
      .sort((a, b) => a.sort_order - b.sort_order),
    [campaigns, products],
  );
  const content = homeContent ?? {
    hero: {}, collectionsSection: {}, editSection: {}, styleSection: {}, customizeSection: {},
    vrindavanSection: {}, vrindavanPage: {}, whySection: {}, newsletter: {},
    collectionCards: COLLECTION_CARDS.map((c) => ({ label: c.label, desc: c.desc })),
    styleCards: STYLE_CARDS.map((s) => ({ eyebrow: s.eyebrow, title: s.title, body: s.body, cta: s.cta })),
    whyCards: [
      { title: 'Premium Combed Cotton', body: 'Breathable, bio-washed fabrics crafted for everyday comfort and long-lasting drape.' },
      { title: 'Sacred Braj Artwork', body: 'Original devotional motifs inspired by Vrindavan, Radha Rani, and Shri Krishna.' },
      { title: 'Fast Pan-India Dispatch', body: 'Tracked shipping across India with careful packaging on every order.' },
      { title: 'Direct Human Support', body: 'Instant order help and sizing guidance on WhatsApp and email.' },
    ],
  };

  const trustItems = [
    {
      key: 'shipping',
      Icon: Truck,
      title: 'Pan-India delivery',
      body: 'Fast, tracked delivery across India.',
      to: '/shipping',
    },
    {
      key: 'returns',
      Icon: RotateCcw,
      title: 'Easy returns & exchange',
      body: 'Simple, transparent 7-day policy.',
      to: '/returns',
    },
    ...(settings.upi_enabled && settings.upi_vpa ? [{
      key: 'upi',
      Icon: Smartphone,
      title: 'UPI payment verification',
      body: 'Pay by UPI and share the 12-digit reference.',
      to: '/checkout',
    }] : []),
    ...(settings.whatsapp_enabled && settings.whatsapp_number ? [{
      key: 'whatsapp',
      Icon: MessageCircle,
      title: 'WhatsApp support',
      body: 'Confirm your order with our team.',
      to: '/contact',
    }] : []),
    ...(settings.cod_enabled ? [{
      key: 'cod',
      Icon: Banknote,
      title: 'Cash on delivery',
      body: 'Available when enabled for your order.',
      to: '/checkout',
    }] : []),
  ];

  async function handleNewsletterSubscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNewsletterError(null);
    setNewsletterBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc('subscribe_newsletter', {
        p_email: newsletterEmail.trim(),
        p_whatsapp_opt_in: newsletterWhatsapp,
      });
      if (rpcError) throw rpcError;
      setNewsletterDone(true);
      triggerOwnerNotificationDispatch();
    } catch {
      setNewsletterError('Could not subscribe right now. Please try again in a moment.');
    } finally {
      setNewsletterBusy(false);
    }
  }

  return (
    <div className="animate-fade-in">
      {when(show?.hero_section, <section className="relative overflow-hidden bg-indigo-800" aria-label="Welcome">
        <div className="absolute inset-0" aria-hidden="true">
          {(media.home_hero?.storage_path || mediaLoaded) && (
            <img
              src={media.home_hero?.storage_path ?? IMAGES.radhaKrishna}
              srcSet={imageSrcSet(media.home_hero?.storage_path ?? IMAGES.radhaKrishna, [480, 720, 1080, 1440])}
              sizes="100vw"
              alt=""
              width={1440}
              height={1800}
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover object-center opacity-40 animate-gentle-zoom"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-indigo-900/70 via-indigo-800/40 to-indigo-900/80" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(49,10,24,0.5)_100%)]" />
        </div>
        <span className="absolute left-[7%] top-24 hidden font-devanagari text-4xl text-gold-300/30 animate-soft-pulse lg:block" aria-hidden="true">ॐ</span>
        <span className="absolute right-[9%] top-32 hidden font-devanagari text-2xl text-pink-300/30 animate-soft-pulse lg:block" aria-hidden="true">✦</span>
        <span className="absolute bottom-24 left-[14%] hidden font-devanagari text-2xl text-pink-300/20 animate-soft-pulse lg:block" aria-hidden="true">✦</span>
        <span className="absolute bottom-28 right-[12%] hidden font-devanagari text-3xl text-gold-300/25 animate-soft-pulse lg:block" aria-hidden="true">ॐ</span>
        <div className="container-site relative flex min-h-[68vh] flex-col items-center justify-center py-12 text-center sm:min-h-[82vh] sm:py-16">
          {!contentReady ? (
            <div className="flex w-full max-w-xl flex-col items-center gap-4" aria-busy="true" aria-label="Loading storefront greeting">
              <div className="h-5 w-44 animate-pulse rounded-full bg-ivory-100/20" />
              <div className="h-12 w-72 animate-pulse rounded-lg bg-ivory-100/15 sm:h-14 sm:w-96" />
              <span className="divider-gold opacity-40" aria-hidden="true" />
              <div className="h-5 w-64 animate-pulse rounded bg-ivory-100/15" />
            </div>
          ) : (
            <>
              <p className="min-h-[1.75rem] font-devanagari text-base text-gold-300 animate-fade-up sm:text-xl">
                {content.hero.eyebrow ?? '॥ राधे राधे ॥'}
              </p>
              <h1 className="mt-3 max-w-3xl text-balance font-heading text-3xl font-bold leading-[1.15] text-ivory-100 animate-fade-up sm:mt-4 sm:text-5xl lg:text-6xl" style={{ animationDelay: '80ms' }}>
                {content.hero.title ?? (
                  <>
                    Wear Your <span className="bg-gradient-to-r from-gold-300 via-pink-300 to-gold-300 bg-clip-text text-transparent">Devotion</span>
                  </>
                )}
              </h1>
              <span className="divider-gold mt-6 animate-fade-up" style={{ animationDelay: '160ms' }} aria-hidden="true" />
              <p className="mt-6 max-w-xl text-balance text-base leading-relaxed text-ivory-200/90 animate-fade-up sm:text-lg" style={{ animationDelay: '240ms' }}>
                {content.hero.subtitle ?? 'Bhakti in every thread. Grace in every design.'}
              </p>
            </>
          )}
          <div className="mt-9 flex flex-col gap-3 animate-fade-up sm:flex-row" style={{ animationDelay: '320ms' }}>
            <Link to="/shop" className="btn-gold min-w-[200px]">Shop Collection <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
            {vrindavanProducts.length > 0 && (
              <Link to="/collections/vrindavan" className="btn-ghost-light min-w-[200px]">Explore Vrindavan</Link>
            )}
          </div>
          <Link to="/customize" className="group mt-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium tracking-wide text-gold-300 transition-colors hover:text-ivory-100 animate-fade-up" style={{ animationDelay: '400ms' }}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> or design your own <span className="transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">→</span>
          </Link>
          {verses ? (
            <>
              <p className="mt-10 font-devanagari text-sm text-gold-200/80 animate-fade-up sm:text-base" style={{ animationDelay: '480ms' }}>
                {verses.hero_verse?.sanskrit_text ?? 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन'}
              </p>
              <p className="mt-1 text-[0.62rem] uppercase tracking-widest2 text-ivory-200/60 animate-fade-up" style={{ animationDelay: '560ms' }}>
                {verses.hero_verse?.source_text ?? 'Bhagavad Gita 2.47'}
              </p>
            </>
          ) : (
            <div className="mt-10 flex flex-col items-center gap-2" aria-hidden="true">
              <div className="h-4 w-64 animate-pulse rounded bg-ivory-100/15" />
              <div className="h-3 w-28 animate-pulse rounded bg-ivory-100/10" />
            </div>
          )}
        </div>
      </section>)}

      {when(show?.collections_section, <section className="container-site py-16 sm:py-24" aria-labelledby="collections-heading">
        <Reveal>
        <SectionHeading eyebrow={content.collectionsSection.eyebrow ?? 'Start here'} title={content.collectionsSection.title ?? 'Find your kind of devotion'} description={content.collectionsSection.description ?? 'Four ways to begin. Each piece is designed with meaning first — and made to be worn every day.'} />
        </Reveal>
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {COLLECTION_CARDS.map((card, index) => {
            const adminCard = content.collectionCards[index];
            const label = adminCard?.label ?? card.label;
            const desc = adminCard?.desc ?? card.desc;
            const slotKey = card.slot;
            return (
            <Reveal key={card.to} delay={index * 90}>
            <Link to={card.to} className="group block">
              <div className="arch-frame aspect-[0.78] overflow-hidden p-1.5 transition-transform duration-500 group-hover:-translate-y-1">
                {(media[slotKey]?.storage_path || mediaLoaded) ? (
                  <img src={media[slotKey]?.storage_path ?? card.img} alt={media[slotKey]?.alt_text || `${label} collection`} loading="lazy" decoding="async" width={800} height={1026} className="h-full w-full rounded-t-[38%] object-cover" />
                ) : (
                  <div className="h-full w-full animate-pulse rounded-t-[38%] bg-ivory-300" aria-hidden="true" />
                )}
              </div>
              <div className="pt-4">
                <h3 className="font-heading text-2xl text-indigo-800">{label}</h3>
                <p className="mt-1 text-sm text-indigo-600">{desc}</p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-widest2 text-indigo-700 group-hover:text-pink-600">Explore <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
              </div>
            </Link>
            </Reveal>
            );
          })}
        </div>
      </section>)}

      {when(show?.edit_section, <section className="bg-ivory-100 py-16 sm:py-24" aria-labelledby="featured-heading">
        <div className="container-site">
          <Reveal>
          <SectionHeading eyebrow={content.editSection.eyebrow ?? 'The edit'} title={content.editSection.title ?? 'Wear what moves you'} description={content.editSection.description ?? 'Live pieces from the SHREEJI collection, updated from the catalogue.'} />
          </Reveal>
          <div className="mt-6 flex justify-center sm:mt-8">
            <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="Product categories">
              {categoryTabs.map((item) => (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={`min-h-[38px] whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-all sm:min-h-[42px] sm:px-5 sm:text-sm ${
                    tab === item.id
                      ? 'border-indigo-800 bg-indigo-800 text-ivory-100 shadow-sm'
                      : 'border-indigo-700/20 bg-cream-200/70 text-indigo-700 hover:border-gold-400 hover:bg-ivory-100 hover:text-indigo-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-10">
            {error && <ErrorState message={error} />}
            {!error && !featuredProducts && <CarouselSkeleton />}
            {!error && featuredProducts && featuredProducts.length > 0 && <ProductCarousel products={featuredProducts} onQuickView={setQuickView} />}
            {!error && featuredProducts && featuredProducts.length === 0 && <p className="py-8 text-center text-sm text-indigo-600">No products in this category yet.</p>}
          </div>
        </div>
      </section>)}

      {liveCampaigns.map((campaign) => {
        const picks = resolveCampaignProducts(campaign, products ?? []);
        const banner = campaignBannerUrl(campaign.banner_path);
        return (
          <section key={campaign.id} className="relative overflow-hidden bg-indigo-800" aria-labelledby={`campaign-${campaign.id}-heading`}>
            {banner && (
              <div className="absolute inset-0" aria-hidden="true">
                <img src={banner} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover opacity-30" />
                <div className="absolute inset-0 bg-gradient-to-b from-indigo-900/80 via-indigo-800/60 to-indigo-900/90" />
              </div>
            )}
            <div className="container-site relative py-16 sm:py-20">
              <Reveal>
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gold-400/25 pb-6">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {campaign.festival_name && (
                      <span className="inline-flex items-center gap-1.5 rounded-sm bg-gold-400 px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-wider text-indigo-900">
                        <Sparkles className="h-3 w-3" aria-hidden="true" /> {campaign.festival_name}
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-sm border border-gold-300/40 bg-indigo-900/60 px-2.5 py-1 text-[0.68rem] font-medium uppercase tracking-wider text-gold-200">
                      {campaignWindowLabel(campaign)}
                    </span>
                  </div>
                  <h2 id={`campaign-${campaign.id}-heading`} className="mt-3 font-heading text-3xl font-bold leading-tight text-ivory-100 sm:text-5xl">{campaign.title}</h2>
                  {campaign.subtitle && <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-ivory-200/90 sm:text-base">{campaign.subtitle}</p>}
                </div>
                {campaign.cta_label && campaign.cta_href && (
                  <Link to={campaign.cta_href} className="btn-gold shrink-0">{campaign.cta_label} <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
                )}
              </div>
              </Reveal>
              <Reveal delay={140}>
              <div className="mt-8">
                <ProductCarousel products={picks} onQuickView={setQuickView} />
              </div>
              </Reveal>
            </div>
          </section>
        );
      })}

      {when(show?.customize_section, <section className="relative overflow-hidden bg-cream-200 py-16 sm:py-24" aria-labelledby="customize-heading">
        <div className="container-site grid items-center gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <Reveal>
          <div>
            <p className="eyebrow text-gold-700">{content.customizeSection.eyebrow ?? 'Design Your Own SHREEJI'}</p>
            <h2 id="customize-heading" className="mt-3 max-w-2xl font-heading text-4xl font-medium leading-tight text-indigo-800 sm:text-5xl">{content.customizeSection.title ?? 'Your devotion. Your design. Your style.'}</h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-indigo-600 sm:text-base">{content.customizeSection.description ?? 'Choose a base piece, share your devotional motif or text idea, and our studio will craft a custom design just for you.'}</p>
            <Link to="/customize" className="btn-primary mt-7">Open Design Studio <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          </Reveal>
          <Reveal delay={140} className="h-full">
          <div className="border border-gold-400/50 bg-ivory-100 p-4 shadow-[0_12px_30px_rgba(100,21,47,0.08)]">
            <div className="flex aspect-[4/3] items-center justify-center bg-peacock p-8 text-center text-ivory-100">
              <div><p className="font-devanagari text-3xl text-gold-300">॥ श्री राधे ॥</p><p className="mt-3 font-heading text-2xl">{content.customizeSection.preview_line_1 ?? 'Preview your expression'}</p><p className="mt-2 text-xs text-ivory-200/75">{content.customizeSection.preview_line_2 ?? 'Custom Braj motifs & personalized placements crafted to order.'}</p></div>
            </div>
          </div>
          </Reveal>
        </div>
      </section>)}

      {when(show?.style_section, <section className="container-site py-16 sm:py-24" aria-labelledby="styles-heading">
        <Reveal>
        <SectionHeading eyebrow={content.styleSection?.eyebrow ?? 'Three ways to express it'} title={content.styleSection?.title ?? 'Your devotion has a point of view'} description={content.styleSection?.description ?? 'Different moods, one honest feeling — pick a style and start exploring.'} />
        </Reveal>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {STYLE_CARDS.map((style, index) => {
            const admin = content.styleCards[index];
            const card = admin ?? { eyebrow: style.eyebrow, title: style.title, body: style.body, cta: style.cta };
            return (
            <Reveal key={style.eyebrow} delay={index * 110}>
            <Link to={style.to} className="group block border border-gold-400/40 bg-cream-200 p-3 transition-transform duration-500 hover:-translate-y-1">
              <div className="relative aspect-[4/5] overflow-hidden bg-cream-300">
                {(media[style.slot]?.storage_path || mediaLoaded) ? (
                  <img src={media[style.slot]?.storage_path ?? style.image} alt={media[style.slot]?.alt_text || `${card.title} — artwork`} loading="lazy" decoding="async" width={800} height={1000} className="h-full w-full object-cover grayscale-[15%] transition-transform duration-700 group-hover:scale-[1.03]" />
                ) : (
                  <div className="h-full w-full animate-pulse bg-ivory-300" aria-hidden="true" />
                )}
                <span className="pointer-events-none absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-800/90 text-ivory-100 transition-colors group-hover:bg-pink-500"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /></span>
              </div>
              <div className="px-2 pb-3 pt-5">
                <p className="eyebrow text-gold-700">{card.eyebrow}</p>
                <h3 className="mt-2 font-heading text-3xl text-indigo-800">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-indigo-600">{card.body}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-widest2 text-indigo-700 group-hover:text-pink-600">{card.cta} <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
              </div>
            </Link>
            </Reveal>
            );
          })}
        </div>
      </section>)}

      {vrindavanProducts.length > 0 && when(show?.trending_vrindavan, <section className="relative overflow-hidden bg-peacock" aria-labelledby="vrindavan-heading">
        <div className="absolute inset-0 opacity-20" aria-hidden="true">{(media.vrindavan_banner?.storage_path || mediaLoaded) && <img src={media.vrindavan_banner?.storage_path ?? IMAGES.vrindavanArch} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}</div>
        <div className="absolute inset-0 bg-gradient-to-br from-peacock via-peacock/95 to-indigo-900/95" aria-hidden="true" />
        <div className="container-site relative py-16 sm:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:gap-14">
            <Reveal>
              <div className="max-w-xl">
                <p className="eyebrow text-gold-300">{content.vrindavanSection.eyebrow ?? 'The Vrindavan Collection'}</p>
                <h2 id="vrindavan-heading" className="mt-3 font-heading text-4xl font-medium leading-tight text-ivory-100 sm:text-5xl">{content.vrindavanSection.title ?? 'Experience the Divine Essence of Vrindavan.'}</h2>
                <span className="mt-5 block h-px w-16 bg-gold-400" aria-hidden="true" />
                <p className="mt-5 max-w-lg text-base leading-relaxed text-ivory-200/90">{content.vrindavanSection.description ?? 'Pieces inspired by the streets, temples, river and quiet colours of Braj. Sacred feeling, made for everyday life.'}</p>
                <p className="mt-6 font-devanagari text-lg text-gold-300">{verses?.vrindavan_verse?.sanskrit_text ?? 'वासुदेवः सर्वम्'}</p>
                <p className="mt-1 text-[0.62rem] uppercase tracking-widest2 text-ivory-200/60">{verses?.vrindavan_verse?.source_text ?? 'Bhagavad Gita 7.19'}</p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Link to="/collections/vrindavan" className="btn-gold">{content.vrindavanSection.cta ?? 'Shop Vrindavan Collection'} <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
                  <Link to="/shipping" className="btn-ghost-light">Before you order <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
                </div>
              </div>
            </Reveal>

            <Reveal delay={140}>
              <div className="border border-gold-300/35 bg-ivory-100/95 p-4 shadow-[0_18px_50px_rgba(6,30,36,0.25)] sm:p-6">
                <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="eyebrow text-gold-700">Shop the feeling</p>
                    <h3 className="mt-1 font-heading text-2xl text-indigo-900">Featured Vrindavan pieces</h3>
                  </div>
                  <Link to="/collections/vrindavan" className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold uppercase tracking-widest2 text-indigo-700 hover:text-pink-600">See all <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">{vrindavanProducts.map((product) => <DbProductCard key={product.id} product={product} onQuickView={setQuickView} />)}</div>
              </div>
            </Reveal>
          </div>

          <Reveal delay={220}>
            <div className="mt-10 grid gap-px overflow-hidden border border-ivory-200/15 bg-ivory-200/15 sm:grid-cols-2 lg:grid-cols-5" aria-label="Shopping information">
              {trustItems.map(({ key, Icon, title, body, to }) => (
                <Link key={key} to={to} className="group bg-peacock/90 px-4 py-4 transition-colors hover:bg-indigo-900 sm:px-5">
                  <Icon className="h-5 w-5 text-gold-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-ivory-100">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ivory-200/70 group-hover:text-ivory-200/90">{body}</p>
                </Link>
              ))}
            </div>
          </Reveal>
        </div>
      </section>)}

      {when(show?.story_section, <section className="container-site py-16 sm:py-24" aria-labelledby="meaning-heading">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Reveal>
          <div className="arch-frame mx-auto w-full max-w-md aspect-[0.8] p-2">{(media.story_image?.storage_path || mediaLoaded) ? <img src={media.story_image?.storage_path ?? IMAGES.radhaKrishna2} alt={media.story_image?.alt_text || 'Devotional artwork'} loading="lazy" decoding="async" width={800} height={1000} className="h-full w-full rounded-t-[38%] object-cover" /> : <div className="h-full w-full animate-pulse rounded-t-[38%] bg-ivory-300" aria-hidden="true" />}<span className="absolute" /></div>
          </Reveal>
          <Reveal delay={140}>
          <div><SectionHeading eyebrow="Story behind every design" title="Every print begins with a prayer" align="left" /><figure className="mt-6 border-l-2 border-gold-400 pl-6"><blockquote className="space-y-2"><p className="eyebrow text-indigo-500">Shloka · {verses?.story_verse?.source_text ?? 'Bhagavad Gita 2.22'}</p><p className="font-devanagari text-xl leading-relaxed text-indigo-800">{verses?.story_verse?.sanskrit_text ?? 'वासांसि जीर्णानि यथा विहाय नवानि गृह्णाति नरोऽपराणि ।'}</p><p className="font-heading text-lg italic leading-relaxed text-indigo-600">{verses?.story_verse?.translation ? `“${verses.story_verse.translation}”` : '“As a person sets aside worn-out garments and puts on new ones — so the soul takes up fresh bodies, leaving the old behind.”'}</p><figcaption className="mt-3 text-xs text-indigo-500">Source: {verses?.story_verse?.source_text ?? 'Bhagavad Gita, Chapter 2, Verse 22'}</figcaption></blockquote></figure><Link to="/shop" className="btn-outline mt-8">Discover the designs</Link></div>
          </Reveal>
        </div>
      </section>)}

      {when(show?.divine_names_section, <section className="container-site py-10 sm:py-14" aria-label="Divine names">
        <div className="border border-gold-400/40 bg-ivory-100 px-6 py-8 text-center sm:px-10">
            {divineNames.length > 0 ? (
              <div>
                <p className="eyebrow text-gold-700">Naam smaran</p>
                <ul className="mt-4 flex flex-wrap items-baseline justify-center gap-x-8 gap-y-3">
                  {divineNames.map((name) => (
                    <li key={name.id} className="text-center">
                      <span className="font-devanagari text-xl text-indigo-800 sm:text-2xl">{name.sanskrit_text}</span>
                      {name.translation && <span className="mt-1 block text-[0.62rem] uppercase tracking-widest2 text-indigo-500">{name.translation}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : !contentReady ? (
              <div className="mx-auto h-7 w-36 animate-pulse rounded bg-ivory-300" aria-hidden="true" />
            ) : (
              <p className="font-devanagari text-xl text-indigo-600 sm:text-2xl">॥ राधे राधे ॥</p>
            )}
          </div>
      </section>)}

      {when(show?.why_section, <section className="bg-cream-200 py-16 sm:py-24" aria-labelledby="why-heading">
        <div className="container-site"><Reveal><SectionHeading eyebrow={content.whySection.eyebrow ?? 'Why SHREEJI'} title={content.whySection.title ?? 'Honest by design'} description={content.whySection.description ?? 'Facts only. Every detail will be verified before it becomes a promise.'} /></Reveal><div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{content.whyCards.map(({ title, body }, index) => { const ICONS = [Feather, Sparkles, Check, Heart]; const Icon = ICONS[index % ICONS.length]; return <Reveal key={title} delay={index * 90}><div className="card h-full p-6 text-center sm:p-8"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-100 text-pink-600"><Icon className="h-5 w-5" aria-hidden="true" /></span><h3 className="mt-4 font-heading text-xl text-indigo-800">{title}</h3><p className="mt-2 text-sm leading-relaxed text-indigo-600">{body}</p></div></Reveal>; })}</div></div>
      </section>)}

      {when(show?.newsletter_section, <section className="container-site py-16 sm:py-24" aria-labelledby="newsletter-heading"><Reveal><div className="border border-gold-400/50 bg-ivory-100 px-6 py-12 text-center sm:px-12"><p className="eyebrow text-gold-700">{content.newsletter.eyebrow ?? 'Stay connected'}</p><h2 id="newsletter-heading" className="mt-3 font-heading text-4xl font-medium text-indigo-800">{content.newsletter.title ?? 'Devotion, delivered gently.'}</h2><p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-indigo-600">{content.newsletter.description ?? 'New designs and meaningful stories — never noise.'}</p>{newsletterDone ? (<div className="mx-auto mt-8 max-w-md" role="status"><p className="inline-flex items-center gap-2 border border-gold-400/50 bg-cream-200 px-5 py-4 text-sm font-medium text-indigo-800"><CheckCircle2 className="h-5 w-5 text-pink-600" aria-hidden="true" />You are on the list. Dhanyavaad — see you in your inbox.</p></div>) : (<form className="mx-auto mt-8 max-w-md" onSubmit={handleNewsletterSubscribe}><label htmlFor="newsletter-email" className="sr-only">Email address</label><div className="flex flex-col gap-2 sm:flex-row"><input id="newsletter-email" type="email" required value={newsletterEmail} onChange={(e) => setNewsletterEmail(e.target.value)} placeholder="Your email address" className="min-h-[48px] w-full border border-indigo-700/30 bg-cream-200 px-4 text-base text-indigo-800 placeholder:text-indigo-500/70 focus:border-gold-500 focus:outline-none" /><button type="submit" disabled={newsletterBusy} className="btn-primary shrink-0 disabled:cursor-not-allowed disabled:opacity-60">{newsletterBusy ? 'Joining…' : 'Subscribe'}</button></div><label className="mt-4 flex min-h-[44px] items-start gap-3 text-left text-xs leading-relaxed text-indigo-600"><input type="checkbox" checked={newsletterWhatsapp} onChange={(e) => setNewsletterWhatsapp(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-700" />Also send me occasional updates on WhatsApp.</label>{newsletterError && <p className="mt-2 border border-red-300 bg-red-50 px-4 py-3 text-left text-sm text-red-700" role="alert">{newsletterError}</p>}<p className="mt-1 text-left text-[0.68rem] text-indigo-500">{content.newsletter.consent_note ?? 'Your email stays private — unsubscribe anytime in one click.'}</p></form>)}</div></Reveal></section>)}
      {quickView && <QuickViewModal product={quickView} onClose={() => setQuickView(null)} />}
    </div>
  );
}
