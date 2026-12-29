import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  Palette,
  Ruler,
  Send,
  Shirt,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { IMAGES } from '@/data/images';
import { supabase } from '@/lib/supabase';
import { fetchProducts, productImageUrl, type Product } from '@/lib/products';
import { uploadDesignImage, uploadDesignPreviewBlob } from '@/lib/content';
import { useBusinessSettings } from '@/lib/settings';
import { buildCustomDesignRequestMessage, buildWhatsAppChatUrl, triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import { buildBreadcrumbSchema, buildWebPageSchema, useSeo } from '@/lib/seo';
import {
  GARMENT_SWATCHES,
  GarmentDesignStudio,
  renderDesignPreviewPng,
  type DesignLayer,
  type GarmentSide,
} from '@/components/GarmentDesignStudio';

const PLACEMENTS = [
  { value: 'front', label: 'Front print' },
  { value: 'back', label: 'Back print' },
  { value: 'front_and_back', label: 'Front and back' },
];

const STEPS = [
  {
    Icon: Shirt,
    title: 'Choose product, colour & size',
    body: 'Pick your SHREEJI base silhouette, garment colour swatch, fit size and front/back print area.',
  },
  {
    Icon: Palette,
    title: 'Design live inside the print area',
    body: 'Upload your own artwork, pick devotional stickers, add custom text, and drag, resize or rotate by touch or mouse.',
  },
  {
    Icon: Ruler,
    title: 'Quote, 50% UPI advance & craft',
    body: 'Our studio quotes your custom piece. Pay 50% advance via UPI to start and 50% balance before dispatch (no COD).',
  },
];

export default function CustomizePage() {
  useSeo({
    title: 'Design Your Own Custom Devotional T-Shirt — SHREEJI',
    description:
      'Create bespoke Radha Krishna & Vrindavan devotional tees and hoodies. Pick fabric, upload artwork, place text or stickers live, and request a custom studio quote.',
    keywords: 'custom devotional t-shirt India, design your own bhakti hoodie, SHREEJI custom apparel',
    canonicalPath: '/customize',
    jsonLd: [
      buildBreadcrumbSchema(window.location.origin, [
        { name: 'Home', path: '/' },
        { name: 'Design Your Own', path: '/customize' },
      ]),
      buildWebPageSchema({
        origin: window.location.origin,
        canonicalPath: '/customize',
        title: 'Design Your Own — SHREEJI',
        description:
          'Custom studio for devotional tees and hoodies with live interactive placement.',
      }),
    ],
  });
  const { settings } = useBusinessSettings();
  const [bases, setBases] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [productId, setProductId] = useState<string>('');
  const [selectedColour, setSelectedColour] = useState<string>('Ivory');
  const [size, setSize] = useState<string>('M');
  const [placement, setPlacement] = useState<string>('front');
  const [activeSide, setActiveSide] = useState<GarmentSide>('front');
  const [layers, setLayers] = useState<DesignLayer[]>([]);
  const [originalFiles, setOriginalFiles] = useState<File[]>([]);
  const [uploadRightsConfirmed, setUploadRightsConfirmed] = useState(false);

  const [message, setMessage] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ placement: string; colour: string; size: string; productName: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 40 })
      .then((all) => {
        if (cancelled) return;
        setBases(all);
        if (all.length > 0 && !productId) {
          setProductId(all[0].id);
          const firstCol = all[0].colours?.[0] || all[0].colour || 'Ivory';
          if (firstCol) setSelectedColour(firstCol);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load base pieces.');
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const selectedProduct = bases?.find((p) => p.id === productId) ?? null;
  const availableColours = selectedProduct?.colours?.filter(Boolean) ?? [];
  const availableSizes = (selectedProduct?.product_variants ?? []).map((v) => v.size);

  const registerUploadedFile = (file: File): number => {
    let idx = 0;
    setOriginalFiles((prev) => {
      idx = prev.length;
      return [...prev, file];
    });
    return idx;
  };

  async function handleDesignRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bases || bases.length === 0 || !productId) return;

    const hasImageUploads = layers.some((l) => l.type === 'image') || originalFiles.length > 0;
    if (hasImageUploads && !uploadRightsConfirmed) {
      setFormError('Please confirm that you hold the rights/permission to print the uploaded artwork.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      // 1. Upload original files touched in active layers
      const usedFileIndexes = new Set(
        layers.filter((l) => l.type === 'image' && typeof l.fileIndex === 'number').map((l) => l.fileIndex as number)
      );
      const uploadedOriginals: string[] = [];
      for (const idx of usedFileIndexes) {
        const file = originalFiles[idx];
        if (file) {
          uploadedOriginals.push(await uploadDesignImage(file));
        }
      }

      // 2. Render composite PNG preview & upload
      let previewPath: string | null = null;
      const swatch =
        GARMENT_SWATCHES.find((s) => s.name.toLowerCase() === selectedColour.toLowerCase()) ??
        GARMENT_SWATCHES[0];
      const previewBlob = await renderDesignPreviewPng(swatch.hex, activeSide, layers);
      if (previewBlob) {
        previewPath = await uploadDesignPreviewBlob(previewBlob);
      }

      // 3. Serialize layer metadata cleanly (strip transient blob: URLs)
      const cleanLayers = layers.map((l) => ({
        side: l.side,
        type: l.type,
        label: l.label,
        content: l.type === 'image' ? l.label : l.content,
        stickerId: l.stickerId ?? null,
        color: l.color ?? null,
        font: l.font ?? null,
        x: l.x,
        y: l.y,
        scale: l.scale,
        rotation: l.rotation,
      }));

      const { error: rpcError } = await supabase.rpc('submit_design_request', {
        p_product_id: productId,
        p_size: size.trim(),
        p_placement: placement,
        p_message: message.trim() || null,
        p_email: email.trim() || null,
        p_phone: phone.trim() || null,
        p_image_path: uploadedOriginals[0] ?? previewPath ?? null,
        p_colour: selectedColour,
        p_preview_path: previewPath,
        p_original_file_paths: uploadedOriginals,
        p_design_layers: cleanLayers,
        p_upload_rights_confirmed: uploadRightsConfirmed,
      });
      if (rpcError) throw rpcError;
      triggerOwnerNotificationDispatch();

      setSubmitted({
        placement,
        colour: selectedColour,
        size: size.trim(),
        productName: selectedProduct?.name ?? 'Custom Piece',
      });
      setLayers([]);
      setOriginalFiles([]);
      setMessage('');
      setUploadRightsConfirmed(false);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : '';
      setFormError(
        msg.includes('Too many requests')
          ? 'Too many requests from your network. Please wait a little while and send again.'
          : msg || 'Could not send your design request. Please check the details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const baseProducts = bases?.slice(0, 6) ?? null;

  const waDesignUrl =
    submitted && settings.whatsapp_number
      ? buildWhatsAppChatUrl(
          settings.whatsapp_number,
          buildCustomDesignRequestMessage(
            {
              productName: submitted.productName,
              colour: submitted.colour,
              size: submitted.size,
              placement: submitted.placement,
              phone: phone.trim(),
              email: email.trim(),
            },
            settings
          )
        )
      : '';

  return (
    <div className="animate-fade-in">
      {/* Page header */}
      <div className="bg-indigo-800">
        <div className="container-site py-10 sm:py-14">
          <nav aria-label="Breadcrumb" className="mb-3">
            <ol className="flex items-center gap-1 text-xs text-ivory-200/70">
              <li><Link to="/" className="hover:text-gold-300">Home</Link></li>
              <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
              <li className="text-ivory-100">Design Your Own</li>
            </ol>
          </nav>
          <p className="eyebrow text-gold-300">Design Your Own SHREEJI</p>
          <h1 className="mt-2 font-heading text-3xl font-medium leading-tight text-ivory-100 sm:text-5xl">
            Your Devotion. Your Design. Your Style.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ivory-200/90 sm:text-base">
            Pick a garment base, colour and size, compose your front or back print with artwork, stickers and text, and send it to our studio for an exact custom quote.
          </p>
        </div>
      </div>

      {/* Interactive Garment Design Studio */}
      <section className="container-site py-10 sm:py-14" aria-labelledby="studio-heading">
        {submitted ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-[#C6A15B]/45 bg-[#FFF9F1] p-8 text-center shadow-sm" role="status">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-heading text-2xl font-bold text-[#310A18]">Custom Design Request Saved</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
              Your garment preview, uploaded artwork, layer positions and notes for{' '}
              <strong>{submitted.productName}</strong> ({submitted.colour}, Size {submitted.size}) are now with the SHREEJI design team.
            </p>
            <p className="mx-auto mt-3 max-w-md rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-slate-700">
              Our studio reviews every request and shares a custom quote: <strong>50% UPI advance</strong> to begin production, <strong>50% balance before dispatch</strong>. Cash on Delivery is not available on custom pieces.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {waDesignUrl && (
                <a
                  href={waDesignUrl}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Share on WhatsApp (Press Send)
                </a>
              )}
              <button
                type="button"
                onClick={() => setSubmitted(null)}
                className="btn-outline rounded-lg"
              >
                Design Another Piece
              </button>
              <Link to="/shop" className="btn-primary rounded-lg">
                Browse Ready Shop <Sparkles className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleDesignRequest} className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gold-400/25 pb-4">
              <div>
                <h2 id="studio-heading" className="flex items-center gap-2 font-heading text-2xl text-[#310A18] sm:text-3xl">
                  <Wand2 className="h-6 w-6 text-[#64152F]" aria-hidden="true" /> Interactive Design Studio
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Drag, resize and rotate layers inside the dashed print box. Works smoothly with finger touch or mouse.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
                <label className="text-xs font-semibold text-slate-700">
                  Base Piece *
                  <select
                    required
                    value={productId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setProductId(nextId);
                      const prod = bases?.find((b) => b.id === nextId);
                      if (prod?.colours?.[0]) setSelectedColour(prod.colours[0]);
                    }}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 sm:w-52"
                  >
                    <option value="" disabled>Choose a piece…</option>
                    {(bases ?? []).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Size *
                  {availableSizes.length > 0 ? (
                    <select
                      required
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 sm:w-28"
                    >
                      {availableSizes.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      maxLength={20}
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      placeholder="M, L, XL"
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 sm:w-28"
                    />
                  )}
                </label>
                <label className="col-span-2 text-xs font-semibold text-slate-700 sm:col-span-1">
                  Print Placement
                  <select
                    value={placement}
                    onChange={(e) => {
                      setPlacement(e.target.value);
                      if (e.target.value === 'back') setActiveSide('back');
                      else if (e.target.value === 'front') setActiveSide('front');
                    }}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 sm:w-40"
                  >
                    {PLACEMENTS.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <GarmentDesignStudio
              productName={selectedProduct?.name ?? 'Custom Piece'}
              availableColours={availableColours}
              selectedColour={selectedColour}
              onSelectColour={setSelectedColour}
              activeSide={activeSide}
              onChangeSide={(side) => {
                setActiveSide(side);
                if (layers.some((l) => l.side !== side)) setPlacement('front_and_back');
              }}
              layers={layers}
              onChangeLayers={setLayers}
              onUploadArtworkFile={registerUploadedFile}
            />

            {/* Notes, Upload Rights, Quote Payment Terms & Contact */}
            <div className="rounded-2xl border border-[#C6A15B]/40 bg-[#FFF9F1] p-5 shadow-sm sm:p-7 space-y-5">
              <div>
                <label htmlFor="dr-message" className="block text-xs font-bold uppercase tracking-wider text-[#64152F]">
                  Design Idea Notes <span className="font-normal text-slate-500">({message.length}/1000)</span>
                </label>
                <textarea
                  id="dr-message"
                  rows={3}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe print sizing, sleeve accents, deity imagery details, or any special tailoring instructions…"
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#64152F] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Email *
                  <input
                    id="dr-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  WhatsApp / Mobile Number *
                  <input
                    id="dr-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile for quote"
                    className="mt-1 min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900"
                  />
                </label>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#C6A15B]/35 bg-white p-4 text-xs text-slate-700">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadRightsConfirmed}
                    onChange={(e) => setUploadRightsConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#64152F]"
                  />
                  <span>
                    I confirm I own or have legal permission to print any images/artwork I uploaded for this custom request.
                  </span>
                </label>
                <p className="border-t border-slate-100 pt-2 text-[0.72rem] text-slate-600">
                  <strong>Custom Quote &amp; Payment Terms:</strong> After reviewing your saved preview and original files, SHREEJI will send a quote link. Custom pieces require a <strong>50% UPI advance</strong> before printing and the remaining <strong>50% balance before dispatch</strong>. <strong>Cash on Delivery (COD) is not available</strong> for custom designs.
                </p>
              </div>

              {formError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700" role="alert">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !bases || bases.length === 0}
                className="btn-primary w-full rounded-xl py-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Saving Preview & Sending Request…' : <>Submit Design Request for Quote <Send className="h-4 w-4" aria-hidden="true" /></>}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* How it works */}
      <section className="container-site pb-14 sm:pb-20" aria-labelledby="how-heading">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow text-gold-600">How Custom Requests Work</p>
          <h2 id="how-heading" className="mt-2 font-heading text-3xl text-indigo-800 sm:text-4xl">
            From your idea to finished garment
          </h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-3 sm:gap-6">
          {STEPS.map(({ Icon, title, body }) => (
            <div key={title} className="card p-6 text-center sm:p-8">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-100 text-pink-600">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-heading text-xl text-indigo-800">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-indigo-600">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Base pieces preview */}
      {!error && baseProducts && baseProducts.length > 0 && (
        <section className="bg-ivory-100 py-14 sm:py-16" aria-labelledby="bases-heading">
          <div className="container-site">
            <h2 id="bases-heading" className="font-heading text-2xl text-indigo-800 sm:text-3xl text-center">
              Base Garments Available for Customisation
            </h2>
            <ul className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
              {baseProducts.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setProductId(p.id);
                      if (p.colours?.[0]) setSelectedColour(p.colours[0]);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="group w-full border border-gold-400/40 bg-cream-200 p-3 text-left transition-transform duration-300 hover:-translate-y-1"
                  >
                    <div className="aspect-[4/5] overflow-hidden bg-cream-300">
                      <img
                        src={productImageUrl(p.image_url)}
                        alt={p.name}
                        width={320}
                        height={400}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="px-1 pt-3">
                      <p className="font-heading text-lg text-indigo-800">{p.name}</p>
                      <p className="mt-0.5 text-xs text-indigo-600">Select as Base · ₹{p.price.toLocaleString('en-IN')}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {error && <p className="container-site pb-12 text-center text-sm text-rose-600" role="alert">{error}</p>}

      <section className="relative overflow-hidden bg-peacock py-16 sm:py-20" aria-hidden="true">
        <img src={IMAGES.vrindavanArch} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
        <div className="container-site relative text-center">
          <p className="font-devanagari text-2xl text-gold-300">॥ राधे राधे ॥</p>
          <p className="mt-3 font-heading text-3xl text-ivory-100 sm:text-4xl">Made for you, with bhakti.</p>
        </div>
      </section>
    </div>
  );
}
