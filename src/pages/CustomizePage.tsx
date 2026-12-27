import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronRight, ImagePlus, Palette, Ruler, Send, Shirt, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { IMAGES } from '@/data/images';
import { supabase } from '@/lib/supabase';
import { fetchProducts, productImageUrl, type Product } from '@/lib/products';
import { designImageError, uploadDesignImage } from '@/lib/content';

const PLACEMENTS = [
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Back' },
  { value: 'front_and_back', label: 'Front and back' },
];

const STEPS = [
  {
    Icon: Shirt,
    title: 'Choose your base',
    body: 'Pick the piece you want to personalise — a tee, an oversized fit or another SHREEJI base.',
  },
  {
    Icon: Palette,
    title: 'Add your design',
    body: 'Select from owner-approved devotional artwork or add your own text in devotional style.',
  },
  {
    Icon: Ruler,
    title: 'Confirm fit and size',
    body: 'Review size, fit and placement before it goes to print. Details verified at launch.',
  },
];

export default function CustomizePage() {
  const [bases, setBases] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [productId, setProductId] = useState<string>('');
  const [size, setSize] = useState<string>('');
  const [placement, setPlacement] = useState<string>('front');
  const [message, setMessage] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 40 })
      .then((all) => {
        if (!cancelled) setBases(all);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load base pieces.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const baseProducts = bases?.slice(0, 6) ?? null;

  const pickImage = (file: File | undefined) => {
    if (!file) return;
    const problem = designImageError(file);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageFile(file);
    setImageUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    setImageFile(null);
    setImageUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  async function handleDesignRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bases || bases.length === 0) return;
    setFormError(null);
    setSubmitting(true);
    try {
      let imagePath: string | null = null;
      if (imageFile) {
        imagePath = await uploadDesignImage(imageFile);
      }
      const { error: rpcError } = await supabase.rpc('submit_design_request', {
        p_product_id: productId,
        p_size: size.trim(),
        p_placement: placement,
        p_message: message.trim() || null,
        p_email: email.trim() || null,
        p_phone: phone.trim() || null,
        p_image_path: imagePath,
      });
      if (rpcError) throw rpcError;
      clearImage();
      setSubmitted(true);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : '';
      setFormError(
        msg.includes('Too many requests')
          ? 'Too many requests from your network. Please wait a little while and send again.'
          : 'Could not send your design request. Please check the details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="animate-fade-in">
      {/* Page header */}
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <nav aria-label="Breadcrumb" className="mb-4">
            <ol className="flex items-center gap-1 text-xs text-ivory-200/70">
              <li>
                <Link to="/" className="hover:text-gold-300">Home</Link>
              </li>
              <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
              <li className="text-ivory-100">Design Your Own</li>
            </ol>
          </nav>
          <p className="eyebrow text-gold-300">Design Your Own SHREEJI</p>
          <h1 className="mt-3 font-heading text-4xl font-medium leading-tight text-ivory-100 sm:text-5xl">
            Your Devotion. Your Design. Your Style.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ivory-200/85 sm:text-base">
            The full customiser is being built with owner-approved artwork and verified print
            settings. Until it opens, you can send a design request and the SHREEJI team will
            work with you personally.
          </p>
        </div>
      </div>

      {/* How it will work */}
      <section className="container-site py-14 sm:py-20" aria-labelledby="how-heading">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow text-gold-600">Coming together</p>
          <h2 id="how-heading" className="mt-3 font-heading text-3xl text-indigo-800 sm:text-4xl">
            How it will work
          </h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-3 sm:gap-6">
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

      {/* Base pieces */}
      <section className="bg-ivory-100 py-14 sm:py-20" aria-labelledby="bases-heading">
        <div className="container-site">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow text-gold-600">Pick a starting point</p>
            <h2 id="bases-heading" className="mt-3 font-heading text-3xl text-indigo-800 sm:text-4xl">
              Base pieces you can personalise
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-indigo-600">
              These are live catalogue pieces. When the customiser opens, you will start from one of
              these.
            </p>
          </div>
          <div className="mt-10">
            {error && (
              <p className="py-8 text-center text-sm text-indigo-600" role="alert">{error}</p>
            )}
            {!error && !baseProducts && (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-3" aria-busy="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="animate-pulse bg-cream-300 aspect-[4/5]" />
                ))}
              </div>
            )}
            {!error && baseProducts && baseProducts.length > 0 && (
              <ul className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
                {baseProducts.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/products/${p.slug}`}
                      className="group block border border-gold-400/40 bg-cream-200 p-3 transition-transform duration-500 hover:-translate-y-1"
                    >
                      <div className="aspect-[4/5] overflow-hidden bg-cream-300">
                        <img
                          src={productImageUrl(p.image_url)}
                          alt={`${p.name} — placeholder image`}
                          width={320}
                          height={400}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="px-1 pt-4">
                        <h3 className="font-heading text-lg leading-snug text-indigo-800">{p.name}</h3>
                        <p className="mt-1 text-sm text-indigo-600">₹{p.price.toLocaleString('en-IN')}</p>
                        <span className="mt-2 inline-flex items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-widest2 text-indigo-700 group-hover:text-pink-600">
                          View piece <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {!error && baseProducts && baseProducts.length === 0 && (
              <p className="py-8 text-center text-sm text-indigo-600">
                No base pieces are listed yet — check back soon.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Design request */}
      <section className="container-site py-14 sm:py-20" aria-labelledby="request-heading">
        <div className="mx-auto max-w-2xl border border-gold-400/50 bg-cream-200 p-6 sm:p-10">
          {submitted ? (
            <div className="py-8 text-center" role="status">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-pink-100 text-pink-600">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </span>
              <h2 className="mt-5 font-heading text-2xl text-indigo-800">Request received</h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-indigo-600">
                Dhanyavaad. Your design request is with the SHREEJI team. We will reach out on the
                contact details you shared to confirm the piece, size and placement.
              </p>
              <Link to="/shop" className="btn-primary mt-7">
                Shop the Collection <Sparkles className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-100 text-pink-600">
                  <Wand2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 id="request-heading" className="mt-4 font-heading text-2xl text-indigo-800 sm:text-3xl">Send a design request</h2>
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-indigo-600">
                  Pick a base piece and tell us what you imagine. The visual editor is still being
                  prepared, so our team will shape your idea with you personally — no payment is
                  taken through this form.
                </p>
              </div>
              <form className="mt-8 space-y-5" onSubmit={handleDesignRequest}>
                <div>
                  <label htmlFor="dr-product" className="block text-sm font-medium text-indigo-800">Base piece</label>
                  <select
                    id="dr-product"
                    required
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-2 min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-4 text-base text-indigo-800 focus:border-gold-500 focus:outline-none"
                  >
                    <option value="" disabled>Choose a piece…</option>
                    {(bases ?? []).map((p) => (
                      <option key={p.id} value={p.id}>{p.name} — ₹{p.price.toLocaleString('en-IN')}</option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="dr-size" className="block text-sm font-medium text-indigo-800">Size</label>
                    <input
                      id="dr-size"
                      type="text"
                      required
                      maxLength={20}
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      placeholder="e.g. M, L, Oversized XL"
                      className="mt-2 min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-4 text-base text-indigo-800 placeholder:text-indigo-500/70 focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="dr-placement" className="block text-sm font-medium text-indigo-800">Design placement</label>
                    <select
                      id="dr-placement"
                      value={placement}
                      onChange={(e) => setPlacement(e.target.value)}
                      className="mt-2 min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-4 text-base text-indigo-800 focus:border-gold-500 focus:outline-none"
                    >
                      {PLACEMENTS.map((p) => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="dr-message" className="block text-sm font-medium text-indigo-800">
                    Your design idea <span className="font-normal text-indigo-500">(optional, {message.length}/500)</span>
                  </label>
                  <textarea
                    id="dr-message"
                    rows={4}
                    maxLength={500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe the artwork, text or feeling you want on the piece."
                    className="mt-2 w-full border border-indigo-700/30 bg-ivory-100 px-4 py-3 text-base text-indigo-800 placeholder:text-indigo-500/70 focus:border-gold-500 focus:outline-none"
                  />
                </div>
                <div>
                  <span className="block text-sm font-medium text-indigo-800">
                    Reference image <span className="font-normal text-indigo-500">(optional)</span>
                  </span>
                  <p className="mt-1 text-xs text-indigo-500">JPG, PNG or WebP, up to 5 MB. Show us a design, deity artwork or text you have in mind.</p>
                  <input
                    ref={fileInputRef}
                    id="dr-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => pickImage(e.target.files?.[0])}
                  />
                  {imageUrl && imageFile ? (
                    <div className="mt-3 flex items-center gap-4 border border-gold-400/50 bg-ivory-100 p-3">
                      <img src={imageUrl} alt="Your chosen design reference" className="h-20 w-20 shrink-0 object-cover" />
                      <span className="min-w-0 flex-1 truncate text-sm text-indigo-700">{imageFile.name}</span>
                      <button
                        type="button"
                        onClick={clearImage}
                        aria-label="Remove chosen image"
                        className="flex h-10 w-10 shrink-0 items-center justify-center text-rust-600 transition-colors hover:bg-rust-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-3 flex min-h-[110px] w-full flex-col items-center justify-center gap-2 border border-dashed border-indigo-700/30 bg-ivory-100 px-4 py-6 text-indigo-600 transition-colors hover:border-gold-500 hover:text-indigo-800"
                    >
                      <ImagePlus className="h-6 w-6" aria-hidden="true" />
                      <span className="text-sm font-medium">Upload a design image</span>
                    </button>
                  )}
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="dr-email" className="block text-sm font-medium text-indigo-800">Email</label>
                    <input
                      id="dr-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-2 min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-4 text-base text-indigo-800 focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="dr-phone" className="block text-sm font-medium text-indigo-800">
                      Phone <span className="font-normal text-indigo-500">(optional)</span>
                    </label>
                    <input
                      id="dr-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="mt-2 min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-4 text-base text-indigo-800 focus:border-gold-500 focus:outline-none"
                    />
                  </div>
                </div>
                {formError && (
                  <p className="border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{formError}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting || !bases || bases.length === 0}
                  className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Sending…' : <>Send design request <Send className="h-4 w-4" aria-hidden="true" /></>}
                </button>
                <p className="text-center text-xs italic text-indigo-500">
                  Custom pricing: to be added. Your request is reviewed by the team before anything is printed.
                </p>
              </form>
            </>
          )}
        </div>
      </section>

      {/* Visual anchor */}
      <section className="relative overflow-hidden bg-peacock py-16 sm:py-24" aria-hidden="true">
        <img src={IMAGES.vrindavanArch} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
        <div className="container-site relative text-center">
          <p className="font-devanagari text-2xl text-gold-300">॥ राधे राधे ॥</p>
          <p className="mt-3 font-heading text-3xl text-ivory-100 sm:text-4xl">Made for you, with bhakti.</p>
        </div>
      </section>
    </div>
  );
}
