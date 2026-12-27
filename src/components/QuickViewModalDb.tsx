import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ShoppingBag, Minus, Plus } from 'lucide-react';
import { effectivePrice, isOnSale, productImageUrl, stockState, type Product } from '@/lib/products';
import { useStore } from '@/lib/store-context';

interface QuickViewModalProps {
  product: Product;
  onClose: () => void;
}

export default function QuickViewModal({ product, onClose }: QuickViewModalProps) {
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const navigate = useNavigate();
  const { addToCart } = useStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  useEffect(() => {
    const firstAvailable = (product.product_variants ?? []).find((v) => v.stock > 0);
    if (firstAvailable) setSize(firstAvailable.size);
  }, [product]);

  const state = stockState(product);
  const onSale = isOnSale(product);
  const variants = product.product_variants ?? [];
  const isBag = variants.length === 1 && variants[0].size === 'One Size';
  const selectedVariant = variants.find((v) => v.size === size);
  const canBuy = !!selectedVariant && selectedVariant.stock > 0;

  const handleAdd = () => {
    if (selectedVariant) addToCart(product, selectedVariant.id, qty);
  };
  const handleBuyNow = () => {
    if (selectedVariant && addToCart(product, selectedVariant.id, qty)) {
      onClose();
      navigate('/checkout');
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-indigo-900/60 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Quick view: ${product.name}`}
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto bg-ivory-100 shadow-2xl"
      >
        <button
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center bg-ivory-100/80 text-indigo-700 backdrop-blur transition-colors hover:text-indigo-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="grid gap-0 sm:grid-cols-2">
          <div className="relative aspect-[4/5] bg-ivory-300 sm:aspect-auto sm:min-h-[460px]">
            <img
              src={productImageUrl(product.image_url)}
              alt={`${product.name} — ${product.colour}${product.is_demo ? ', placeholder image' : ''}`}
              className="absolute inset-0 h-full w-full object-cover"
              decoding="async"
              width={800}
              height={1000}
            />
            {product.is_demo && (
              <span className="absolute left-3 top-3 bg-gold-400 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-widest2 text-indigo-900">
                Demo
              </span>
            )}
          </div>

          <div className="p-6 sm:p-8">
            <p className="eyebrow text-gold-600">{product.theme_line}</p>
            <h2 className="mt-2 font-heading text-3xl text-indigo-800">{product.name}</h2>
            <p className="mt-3 text-lg">
              {onSale ? (
                <>
                  <span className="font-medium text-rust-600">₹{effectivePrice(product).toLocaleString('en-IN')}</span>{' '}
                  <span className="text-indigo-400 line-through">₹{product.price.toLocaleString('en-IN')}</span>{' '}
                  <span className="text-xs font-medium uppercase tracking-widest2 text-green-700">Sale</span>
                </>
              ) : (
                <>
                  <span className="font-medium text-indigo-800">₹{product.price.toLocaleString('en-IN')}</span>{' '}
                  <span className="text-indigo-400 line-through">₹{product.mrp.toLocaleString('en-IN')}</span>{' '}
                  <span className="text-xs text-indigo-400">MRP incl. of taxes</span>
                </>
              )}
            </p>
            <p className="mt-1 text-sm text-indigo-500">
              Colour: {product.colour} ·{' '}
              {product.audience === 'unisex' ? 'Unisex fit' : `${product.audience === 'men' ? "Men's" : "Women's"} fit`}
            </p>

            {!isBag && variants.length > 0 && (
              <fieldset className="mt-5">
                <legend className="eyebrow mb-2 text-indigo-500">Size</legend>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => v.stock > 0 && setSize(v.size)}
                      disabled={v.stock === 0}
                      aria-pressed={size === v.size}
                      className={`min-h-[44px] min-w-[52px] border px-3 text-sm transition-colors ${
                        size === v.size
                          ? 'border-indigo-700 bg-indigo-700 text-ivory-100'
                          : v.stock === 0
                            ? 'cursor-not-allowed border-indigo-700/15 text-indigo-300 line-through'
                            : 'border-indigo-700/30 text-indigo-700 hover:border-gold-400'
                      }`}
                    >
                      {v.size}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="mt-5 flex items-center gap-4">
              <div className="flex items-center border border-indigo-700/30">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="flex h-11 w-11 items-center justify-center text-indigo-700 hover:text-gold-600"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-8 text-center text-sm text-indigo-800" aria-live="polite">
                  {qty}
                </span>
                <button
                  onClick={() =>
                    setQty((q) => Math.min(selectedVariant ? Math.max(1, selectedVariant.stock) : 9, q + 1))
                  }
                  aria-label="Increase quantity"
                  className="flex h-11 w-11 items-center justify-center text-indigo-700 hover:text-gold-600"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {state !== 'out_of_stock' && state !== 'in_stock' && (
                <p className="text-sm text-rust-400">Only a few left</p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              {state === 'out_of_stock' ? (
                <p className="w-full bg-ivory-300 px-4 py-3 text-center text-sm text-indigo-600">
                  Out of stock — back-in-stock alerts will be available soon.
                </p>
              ) : (
                <>
                  <button onClick={handleAdd} disabled={!canBuy} className="btn-primary flex-1 disabled:opacity-50">
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Add to Cart
                  </button>
                  <button onClick={handleBuyNow} disabled={!canBuy} className="btn-gold flex-1 disabled:opacity-50">
                    Buy Now
                  </button>
                </>
              )}
            </div>

            {product.is_demo && (
              <p className="mt-5 border-t border-gold-400/30 pt-4 text-xs leading-relaxed text-indigo-400">
                This is a DEMO product with a placeholder image. Real photos, fabrics and details
                will be added before launch.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
