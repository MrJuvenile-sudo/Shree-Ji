import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  Move,
  RotateCcw,
  RotateCw,
  Shirt,
  Sparkles,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { designImageError } from '@/lib/content';

export type GarmentSide = 'front' | 'back';

export interface DesignLayer {
  id: string;
  side: GarmentSide;
  type: 'image' | 'sticker' | 'text';
  label: string;
  /** Sticker glyph/key or custom text string or local data/object URL */
  content: string;
  stickerId?: string;
  color?: string;
  font?: 'heading' | 'devanagari' | 'sans';
  /** Normalized percentage inside print area (10..90) */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  /** Tracks index in originalFiles array when type === 'image' */
  fileIndex?: number;
}

export interface StickerPreset {
  id: string;
  label: string;
  glyph: string;
  defaultColor: string;
}

export const DEVOTIONAL_STICKERS: StickerPreset[] = [
  { id: 'radhe-text', label: 'श्री राधे', glyph: '॥ श्री राधे ॥', defaultColor: '#64152F' },
  { id: 'om', label: 'Om (ॐ)', glyph: 'ॐ', defaultColor: '#C6A15B' },
  { id: 'bansuri', label: 'Flute & Feather', glyph: '🪈🦚', defaultColor: '#0F766E' },
  { id: 'lotus', label: 'Sacred Lotus', glyph: '🪷', defaultColor: '#BE185D' },
  { id: 'radhe-krishna', label: 'Radha Krishna', glyph: 'राधे कृष्ण', defaultColor: '#64152F' },
  { id: 'chakra', label: 'Mandala Star', glyph: '☸', defaultColor: '#B45309' },
  { id: 'tilak', label: 'Jai Shri Krishna', glyph: 'जय श्री कृष्ण', defaultColor: '#64152F' },
  { id: 'vrindavan', label: 'Vrindavan', glyph: 'वृन्दावन', defaultColor: '#4338CA' },
];

export const GARMENT_SWATCHES: { name: string; hex: string; inkDefault: string }[] = [
  { name: 'Ivory', hex: '#FFF9F1', inkDefault: '#64152F' },
  { name: 'Pure White', hex: '#FFFFFF', inkDefault: '#310A18' },
  { name: 'Maroon', hex: '#64152F', inkDefault: '#FFF9F1' },
  { name: 'Saffron Gold', hex: '#D97706', inkDefault: '#FFF9F1' },
  { name: 'Krishna Indigo', hex: '#1E2952', inkDefault: '#FDE68A' },
  { name: 'Charcoal Black', hex: '#1F2937', inkDefault: '#FDE68A' },
];

const TEXT_COLORS = ['#64152F', '#310A18', '#C6A15B', '#FFFFFF', '#1E2952', '#0F766E'];

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export async function renderDesignPreviewPng(
  garmentHex: string,
  side: GarmentSide,
  layers: DesignLayer[]
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 760;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Backdrop
  ctx.fillStyle = '#F8F4EC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // T-shirt / Hoodie silhouette
  ctx.save();
  ctx.fillStyle = garmentHex || '#FFF9F1';
  ctx.strokeStyle = 'rgba(49,10,24,0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(220, 95);
  if (side === 'front') {
    ctx.quadraticCurveTo(320, 145, 420, 95);
  } else {
    ctx.quadraticCurveTo(320, 112, 420, 95);
  }
  ctx.lineTo(545, 165);
  ctx.lineTo(605, 290);
  ctx.lineTo(510, 325);
  ctx.lineTo(485, 255);
  ctx.lineTo(485, 675);
  ctx.lineTo(155, 675);
  ctx.lineTo(155, 255);
  ctx.lineTo(130, 325);
  ctx.lineTo(35, 290);
  ctx.lineTo(95, 165);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Print area box (x: 195..445, y: 185..545)
  const px = 195;
  const py = 185;
  const pw = 250;
  const ph = 360;

  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(198,161,91,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();

  const sideLayers = layers.filter((l) => l.side === side);
  for (const layer of sideLayers) {
    const cx = px + (layer.x / 100) * pw;
    const cy = py + (layer.y / 100) * ph;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.scale(layer.scale, layer.scale);

    if (layer.type === 'image') {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = layer.content;
        });
        const maxDim = 135;
        const ratio = Math.min(maxDim / Math.max(1, img.width), maxDim / Math.max(1, img.height));
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      } catch {
        // skip unloaded external image cleanly
      }
    } else {
      ctx.fillStyle = layer.color || '#64152F';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font =
        layer.font === 'heading'
          ? 'bold 28px Georgia, serif'
          : 'bold 26px system-ui, sans-serif';
      ctx.fillText(layer.content, 0, 0);
    }
    ctx.restore();
  }
  ctx.restore();

  // Approximate watermark note
  ctx.fillStyle = 'rgba(49,10,24,0.6)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`SHREEJI Approximate Preview (${side.toUpperCase()})`, 320, 720);

  return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export function GarmentDesignStudio({
  productName,
  availableColours,
  selectedColour,
  onSelectColour,
  activeSide,
  onChangeSide,
  layers,
  onChangeLayers,
  onUploadArtworkFile,
}: {
  productName: string;
  availableColours: string[];
  selectedColour: string;
  onSelectColour: (colour: string) => void;
  activeSide: GarmentSide;
  onChangeSide: (side: GarmentSide) => void;
  layers: DesignLayer[];
  onChangeLayers: (next: DesignLayer[] | ((prev: DesignLayer[]) => DesignLayer[])) => void;
  onUploadArtworkFile: (file: File) => number;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [textColor, setTextColor] = useState('#64152F');
  const [textFont, setTextFont] = useState<'heading' | 'devanagari' | 'sans'>('heading');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const printAreaRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const sideLayers = layers.filter((l) => l.side === activeSide);
  const selectedLayer = layers.find((l) => l.id === selectedId) ?? null;

  const activeSwatch =
    GARMENT_SWATCHES.find((s) => s.name.toLowerCase() === selectedColour.toLowerCase()) ??
    GARMENT_SWATCHES[0];

  useEffect(() => {
    if (selectedLayer && selectedLayer.side !== activeSide) {
      setSelectedId(null);
    }
  }, [activeSide, selectedLayer]);

  const addSticker = (preset: StickerPreset) => {
    const id = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: DesignLayer = {
      id,
      side: activeSide,
      type: 'sticker',
      label: preset.label,
      stickerId: preset.id,
      content: preset.glyph,
      color: activeSwatch.hex === '#64152F' || activeSwatch.hex === '#1F2937' ? '#FDE68A' : preset.defaultColor,
      font: 'devanagari',
      x: 50,
      y: 42,
      scale: 1,
      rotation: 0,
    };
    onChangeLayers((prev) => [...prev, next]);
    setSelectedId(id);
  };

  const addTextLayer = () => {
    const clean = textInput.trim();
    if (!clean) return;
    const id = `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: DesignLayer = {
      id,
      side: activeSide,
      type: 'text',
      label: 'Custom Text',
      content: clean.slice(0, 60),
      color: textColor,
      font: textFont,
      x: 50,
      y: 55,
      scale: 1,
      rotation: 0,
    };
    onChangeLayers((prev) => [...prev, next]);
    setSelectedId(id);
    setTextInput('');
  };

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    const err = designImageError(file);
    if (err) {
      setUploadError(err);
      return;
    }
    setUploadError(null);
    const fileIndex = onUploadArtworkFile(file);
    const previewUrl = URL.createObjectURL(file);
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChangeLayers((prev) => [
      ...prev,
      {
        id,
        side: activeSide,
        type: 'image',
        label: file.name,
        content: previewUrl,
        x: 50,
        y: 46,
        scale: 1,
        rotation: 0,
        fileIndex,
      },
    ]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Partial<DesignLayer>) => {
    if (!selectedId) return;
    onChangeLayers((prev) => prev.map((l) => (l.id === selectedId ? { ...l, ...patch } : l)));
  };

  const removeLayer = (id: string) => {
    onChangeLayers((prev) => prev.filter((l) => l.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, layer: DesignLayer) => {
    e.stopPropagation();
    setSelectedId(layer.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id: layer.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.x,
      origY: layer.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const box = printAreaRef.current;
    if (!drag || !box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
    const nx = clamp(Math.round((drag.origX + dxPct) * 10) / 10, 8, 92);
    const ny = clamp(Math.round((drag.origY + dyPct) * 10) / 10, 8, 92);
    onChangeLayers((prev) => prev.map((l) => (l.id === drag.id ? { ...l, x: nx, y: ny } : l)));
  };

  const handlePointerEnd = () => {
    dragStateRef.current = null;
  };

  const colourChoices = availableColours.length > 0 ? availableColours : GARMENT_SWATCHES.map((s) => s.name);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
      {/* Left: Interactive Garment Print Area Canvas */}
      <div className="rounded-2xl border border-[#C6A15B]/40 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-[#C6A15B]">Live Garment Preview</p>
            <p className="text-sm font-semibold text-[#310A18]">
              {productName || 'Custom Garment'} · {selectedColour}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="group" aria-label="Garment side">
            {(['front', 'back'] as GarmentSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onChangeSide(side)}
                className={`min-h-[34px] rounded-md px-3 text-xs font-bold capitalize transition-colors ${
                  activeSide === side ? 'bg-[#64152F] text-white shadow-sm' : 'text-slate-600 hover:text-[#64152F]'
                }`}
              >
                {side} ({layers.filter((l) => l.side === side).length})
              </button>
            ))}
          </div>
        </div>

        {/* Garment Visual + Dashed Interactive Print Area */}
        <div
          className="relative mx-auto aspect-[4/4.6] max-w-[390px] overflow-hidden rounded-xl border border-slate-200 bg-[#F8F4EC] select-none"
          onClick={() => setSelectedId(null)}
        >
          {/* SVG Garment Silhouette tinted by selectedColour */}
          <svg viewBox="0 0 400 460" className="h-full w-full" aria-hidden="true">
            <path
              d={
                activeSide === 'front'
                  ? 'M140 50 Q200 84 260 50 L345 96 L385 178 L322 200 L306 155 L306 420 L94 420 L94 155 L78 200 L15 178 L55 96 Z'
                  : 'M140 50 Q200 62 260 50 L345 96 L385 178 L322 200 L306 155 L306 420 L94 420 L94 155 L78 200 L15 178 L55 96 Z'
              }
              fill={activeSwatch.hex}
              stroke="rgba(49,10,24,0.22)"
              strokeWidth="2.5"
            />
          </svg>

          {/* Printable Box */}
          <div
            ref={printAreaRef}
            aria-label={`Printable ${activeSide} area`}
            className="absolute left-[29%] right-[29%] top-[25%] bottom-[21%] overflow-hidden rounded border-2 border-dashed border-[#C6A15B]/75 bg-black/[0.02]"
          >
            <span className="pointer-events-none absolute left-1.5 top-1 text-[0.55rem] font-bold uppercase tracking-wider text-[#64152F]/60">
              {activeSide} Print Area
            </span>

            {sideLayers.length === 0 && (
              <div className="pointer-events-none flex h-full flex-col items-center justify-center px-2 text-center text-[0.7rem] text-slate-500">
                <Move className="mb-1 h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
                Upload an image, add a devotional sticker or text, then drag/pinch here.
              </div>
            )}

            {sideLayers.map((layer) => {
              const active = layer.id === selectedId;
              return (
                <div
                  key={layer.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${layer.label} layer`}
                  onPointerDown={(e) => handlePointerDown(e, layer)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerEnd}
                  onPointerCancel={handlePointerEnd}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(layer.id);
                  }}
                  style={{
                    left: `${layer.x}%`,
                    top: `${layer.y}%`,
                    transform: `translate(-50%, -50%) scale(${layer.scale}) rotate(${layer.rotation}deg)`,
                    touchAction: 'none',
                  }}
                  className={`absolute cursor-grab active:cursor-grabbing rounded px-1.5 py-0.5 transition-shadow ${
                    active ? 'ring-2 ring-[#64152F] ring-offset-1 bg-white/30 shadow-md' : 'hover:ring-1 hover:ring-[#C6A15B]'
                  }`}
                >
                  {layer.type === 'image' ? (
                    <img
                      src={layer.content}
                      alt={layer.label}
                      draggable={false}
                      className="max-h-24 max-w-[115px] object-contain pointer-events-none"
                    />
                  ) : (
                    <span
                      style={{ color: layer.color || '#64152F' }}
                      className={`whitespace-nowrap font-bold leading-none pointer-events-none ${
                        layer.font === 'heading'
                          ? 'font-heading text-lg'
                          : layer.font === 'devanagari'
                            ? 'font-devanagari text-lg'
                            : 'text-base'
                      }`}
                    >
                      {layer.content}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Approximate Preview Disclaimer */}
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[0.72rem] text-slate-700">
          <strong>Note:</strong> Live preview is approximate. Exact print dimensions, margins and shade calibration are reviewed and shared for approval before production.
        </p>

        {/* Active Layer Transform Controls (Touch & Keyboard Accessible) */}
        {selectedLayer && (
          <div className="mt-3 rounded-xl border border-[#64152F]/25 bg-[#FFF9F1] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-[#310A18]">Adjust: {selectedLayer.label}</p>
              <button
                type="button"
                onClick={() => removeLayer(selectedLayer.id)}
                className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-1 text-[0.7rem] font-semibold text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" /> Remove
              </button>
            </div>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="flex items-center justify-between text-[0.7rem] font-semibold text-slate-600">
                  <span>Size ({Math.round(selectedLayer.scale * 100)}%)</span>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => updateSelected({ scale: clamp(Number((selectedLayer.scale - 0.15).toFixed(2)), 0.35, 2.4) })}
                      aria-label="Shrink layer"
                      className="rounded border border-slate-300 bg-white p-0.5"
                    >
                      <ZoomOut className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected({ scale: clamp(Number((selectedLayer.scale + 0.15).toFixed(2)), 0.35, 2.4) })}
                      aria-label="Enlarge layer"
                      className="rounded border border-slate-300 bg-white p-0.5"
                    >
                      <ZoomIn className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                </span>
                <input
                  type="range"
                  min={0.35}
                  max={2.4}
                  step={0.05}
                  value={selectedLayer.scale}
                  onChange={(e) => updateSelected({ scale: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#64152F]"
                />
              </label>

              <label className="block">
                <span className="flex items-center justify-between text-[0.7rem] font-semibold text-slate-600">
                  <span>Rotate ({selectedLayer.rotation}°)</span>
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => updateSelected({ rotation: clamp(selectedLayer.rotation - 15, -180, 180) })}
                      aria-label="Rotate left 15 degrees"
                      className="rounded border border-slate-300 bg-white p-0.5"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected({ rotation: clamp(selectedLayer.rotation + 15, -180, 180) })}
                      aria-label="Rotate right 15 degrees"
                      className="rounded border border-slate-300 bg-white p-0.5"
                    >
                      <RotateCw className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                </span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={selectedLayer.rotation}
                  onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#64152F]"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Right: Colour, Upload Artwork, Devotional Stickers & Custom Text */}
      <div className="space-y-4">
        {/* Garment Colour Swatches */}
        <div className="rounded-xl border border-[#C6A15B]/30 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Shirt className="h-3.5 w-3.5 text-[#64152F]" aria-hidden="true" /> Garment Colour
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {colourChoices.map((c) => {
              const sw = GARMENT_SWATCHES.find((s) => s.name.toLowerCase() === c.toLowerCase());
              const active = selectedColour.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSelectColour(c)}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#64152F] bg-[#64152F] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#C6A15B]'
                  }`}
                >
                  {sw && (
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: sw.hex }}
                      aria-hidden="true"
                    />
                  )}
                  {c}
                </button>
              );
            })}
          </div>
        </div>

        {/* Upload Image / Reference */}
        <div className="rounded-xl border border-[#C6A15B]/30 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <ImagePlus className="h-3.5 w-3.5 text-[#64152F]" aria-hidden="true" /> Upload Your Artwork / Reference
          </p>
          <p className="mt-1 text-[0.7rem] text-slate-500">
            JPG, PNG or WebP (up to 5 MB). Place directly on the {activeSide} print area.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              handleFilePick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#64152F]/40 bg-[#FFF9F1] px-4 text-xs font-bold text-[#64152F] hover:border-[#64152F]"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" /> Add Image to {activeSide.toUpperCase()}
          </button>
          {uploadError && <p className="mt-1.5 text-xs font-medium text-rose-600">{uploadError}</p>}
        </div>

        {/* Devotional Stickers */}
        <div className="rounded-xl border border-[#C6A15B]/30 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-[#C6A15B]" aria-hidden="true" /> Devotional Stickers &amp; Motifs
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DEVOTIONAL_STICKERS.map((stk) => (
              <button
                key={stk.id}
                type="button"
                onClick={() => addSticker(stk)}
                className="flex min-h-[44px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-center hover:border-[#C6A15B] hover:bg-[#FFF9F1]"
              >
                <span className="text-sm font-bold" style={{ color: stk.defaultColor }}>
                  {stk.glyph}
                </span>
                <span className="mt-0.5 text-[0.62rem] font-medium text-slate-500">{stk.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Add Custom Text */}
        <div className="rounded-xl border border-[#C6A15B]/30 bg-white p-4 shadow-sm space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Type className="h-3.5 w-3.5 text-[#64152F]" aria-hidden="true" /> Add Text
          </p>
          <div className="flex gap-2">
            <input
              value={textInput}
              maxLength={60}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="e.g. Radhe Radhe or name"
              className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={addTextLayer}
              disabled={!textInput.trim()}
              className="min-h-[40px] rounded-lg bg-[#64152F] px-4 text-xs font-bold text-white disabled:opacity-50"
            >
              Add
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setTextColor(c)}
                  aria-label={`Text colour ${c}`}
                  className={`h-5 w-5 rounded-full border ${
                    textColor === c ? 'ring-2 ring-[#64152F] ring-offset-1' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <select
              value={textFont}
              onChange={(e) => setTextFont(e.target.value as 'heading' | 'devanagari' | 'sans')}
              aria-label="Text style"
              className="h-8 rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-700"
            >
              <option value="heading">Classic Serif</option>
              <option value="devanagari">Devanagari</option>
              <option value="sans">Modern Sans</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
