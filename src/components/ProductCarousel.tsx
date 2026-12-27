import { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Product } from '@/lib/products';
import { DbProductCard } from '@/components/CatalogUI';

interface ProductCarouselProps {
  products: Product[];
  onQuickView?: (product: Product) => void;
}

export default function ProductCarousel({ products, onQuickView }: ProductCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateArrows, { passive: true });
    window.addEventListener('resize', updateArrows);
    return () => {
      el.removeEventListener('scroll', updateArrows);
      window.removeEventListener('resize', updateArrows);
    };
  }, [updateArrows]);

  const scrollBy = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  if (products.length === 0) return null;

  return (
    <div className="relative">
      <div
        ref={trackRef}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth sm:gap-6"
        role="list"
        aria-label="Product carousel"
      >
        {products.map((p) => (
          <div
            key={p.id}
            role="listitem"
            className="w-[72%] shrink-0 snap-start sm:w-[46%] lg:w-[31%] xl:w-[23.5%]"
          >
            <DbProductCard product={p} onQuickView={onQuickView} />
          </div>
        ))}
      </div>

      {/* Desktop arrows */}
      <div className="pointer-events-none absolute -top-16 right-0 hidden gap-2 lg:flex">
        <button
          onClick={() => scrollBy(-1)}
          disabled={!canLeft}
          aria-label="Previous products"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center border border-indigo-700/30 text-indigo-700 transition-colors hover:border-gold-400 hover:text-gold-600 disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          onClick={() => scrollBy(1)}
          disabled={!canRight}
          aria-label="Next products"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center border border-indigo-700/30 text-indigo-700 transition-colors hover:border-gold-400 hover:text-gold-600 disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
