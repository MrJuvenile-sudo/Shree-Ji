import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Home,
  MapPin,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { supabase } from '@/lib/supabase';
import { evaluateShippingAndPincode } from '@/lib/cart';
import { useBusinessSettings } from '@/lib/settings';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  ADDRESS_LABELS,
  EMPTY_ADDRESS_INPUT,
  INDIAN_STATES,
  deleteUserAddress,
  fetchUserAddresses,
  normalizeIndianPhone,
  saveUserAddress,
  setDefaultUserAddress,
  validateAddressFields,
  type AddressFields,
  type AddressInput,
  type SavedAddress,
} from '@/lib/addresses';

function loadCheckoutDraftFallback(): Partial<AddressFields> | null {
  try {
    const raw = localStorage.getItem('shreeji.checkoutDraft');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { form?: Partial<AddressFields> };
    if (parsed?.form?.line1 && parsed?.form?.city) return parsed.form;
    return null;
  } catch {
    return null;
  }
}

export default function AddressBookPage() {
  const { user, loading: authLoading } = useAuth();
  const { settings } = useBusinessSettings();
  const navigate = useNavigate();

  useSeo({
    title: 'Your Addresses — SHREEJI',
    description: 'Add, edit, set default, and manage your SHREEJI delivery addresses.',
    canonicalPath: '/account/addresses',
    noindex: true,
  });

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AddressInput>(EMPTY_ADDRESS_INPUT);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof AddressFields, string>>>({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedAddress | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [legacyFallback, setLegacyFallback] = useState<Partial<AddressFields> | null>(null);

  const userId = user?.id ?? null;

  const loadAddresses = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchUserAddresses(userId);
      setAddresses(list);

      if (list.length === 0) {
        const draft = loadCheckoutDraftFallback();
        if (draft?.line1 && draft?.city) {
          setLegacyFallback(draft);
        } else {
          const { data: orderAddr } = await supabase
            .from('orders')
            .select('full_name, phone, line1, line2, city, state, pincode')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (orderAddr && orderAddr.line1 && orderAddr.city) {
            setLegacyFallback(orderAddr as Partial<AddressFields>);
          } else {
            setLegacyFallback(null);
          }
        }
      } else {
        setLegacyFallback(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your saved addresses.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void loadAddresses();
  }, [userId, loadAddresses]);

  const openAddForm = (prefill?: Partial<AddressFields>) => {
    const metaName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
    const metaPhone = typeof user?.user_metadata?.phone === 'string' ? user.user_metadata.phone.trim() : '';
    setEditingId(null);
    setFormErrors({});
    setError(null);
    setNotice(null);
    setForm({
      label: 'Home',
      full_name: prefill?.full_name?.trim() || metaName || '',
      phone: normalizeIndianPhone(prefill?.phone || metaPhone || ''),
      line1: prefill?.line1?.trim() || '',
      line2: prefill?.line2?.trim() || '',
      city: prefill?.city?.trim() || '',
      state: prefill?.state?.trim() || '',
      pincode: prefill?.pincode?.trim() || '',
      is_default: addresses.length === 0,
    });
    setEditorOpen(true);
  };

  const openEditForm = (addr: SavedAddress) => {
    setEditingId(addr.id);
    setFormErrors({});
    setError(null);
    setNotice(null);
    setForm({
      label: addr.label || 'Home',
      full_name: addr.full_name,
      phone: normalizeIndianPhone(addr.phone),
      line1: addr.line1,
      line2: addr.line2 || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      is_default: addr.is_default,
    });
    setEditorOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setEditorOpen(false);
    setEditingId(null);
    setFormErrors({});
  };

  const handleFieldChange =
    (key: keyof AddressFields) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      let value = e.target.value;
      if (key === 'phone') value = value.replace(/[^0-9]/g, '').slice(0, 10);
      if (key === 'pincode') value = value.replace(/[^0-9]/g, '').slice(0, 6);
      setForm((prev) => ({ ...prev, [key]: value }));
      setFormErrors((prev) => ({ ...prev, [key]: undefined }));
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;

    const errs = validateAddressFields(form);
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveUserAddress(user.id, form, editingId ?? undefined);
      await loadAddresses();
      setEditorOpen(false);
      setEditingId(null);
      setNotice(editingId ? 'Delivery address updated successfully.' : 'New delivery address saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this address. Please retry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (addr: SavedAddress) => {
    if (!user || busyId) return;
    setBusyId(addr.id);
    setError(null);
    setNotice(null);
    try {
      await setDefaultUserAddress(user.id, addr.id);
      await loadAddresses();
      setNotice(`Default delivery address changed to ${addr.full_name} (${addr.pincode}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change default address.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!user || !deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteUserAddress(user.id, deleteTarget.id);
      setDeleteTarget(null);
      await loadAddresses();
      setNotice('Delivery address removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete address.');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="container-site max-w-5xl py-16" aria-busy="true">
        <div className="h-48 animate-pulse rounded-xl bg-ivory-300" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[70vh] bg-slate-50/70 py-14 animate-fade-in">
        <div className="container-site max-w-md">
          <div className="rounded-xl border border-gold-400/35 bg-white p-8 text-center shadow-sm">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cream-200 text-[#64152F]">
              <MapPin className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-heading text-2xl font-bold text-indigo-900">Your Addresses</h1>
            <p className="mt-2 text-sm text-indigo-600">
              Sign in to view, edit, or update your saved delivery addresses.
            </p>
            <button
              type="button"
              onClick={() => navigate('/account?next=/account/addresses')}
              className="btn-primary mt-6 w-full rounded-lg"
            >
              Sign In to Manage Addresses
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pincodeClean = form.pincode.trim();
  const pincodeCheck =
    /^[1-9][0-9]{5}$/.test(pincodeClean)
      ? evaluateShippingAndPincode(
          0,
          true,
          pincodeClean,
          {
            shippingFee: settings.shipping_fee,
            freeShippingThreshold: settings.free_shipping_threshold,
          },
          settings.pincode_rules
        )
      : null;

  return (
    <div className="min-h-[80vh] bg-slate-50/70 pb-16 animate-fade-in">
      {/* Header Banner */}
      <div className="border-b border-gold-400/25 bg-white">
        <div className="container-site max-w-5xl py-5 sm:py-7">
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-xs text-indigo-500">
            <Link to="/account" className="font-medium hover:text-[#64152F]">
              Your Account
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-semibold text-indigo-900">Your Addresses</span>
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link
                to="/account"
                aria-label="Back to My Account"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-indigo-800 hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div>
                <h1 className="font-heading text-2xl font-bold text-indigo-900 sm:text-3xl">Your Addresses</h1>
                <p className="mt-0.5 text-xs text-indigo-500 sm:text-sm">
                  Add, edit, or set your default delivery address for faster checkout.
                </p>
              </div>
            </div>
            {!editorOpen && (
              <button
                type="button"
                onClick={() => openAddForm()}
                className="btn-primary min-h-[42px] gap-1.5 rounded-lg px-4 text-xs sm:text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" /> Add New Address
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="container-site max-w-5xl space-y-6 py-7 sm:py-9">
        {notice && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        {/* Legacy / Draft Address Quick Import Banner when address book is empty */}
        {!loading && !editorOpen && addresses.length === 0 && legacyFallback && (
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-gold-400/50 bg-[#FFF9F1] p-5 shadow-sm sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64152F]">
                Recent Delivery Address Found
              </p>
              <p className="text-sm font-semibold text-indigo-900">
                {legacyFallback.full_name || 'Saved Contact'}
                {legacyFallback.phone ? ` · +91 ${normalizeIndianPhone(legacyFallback.phone)}` : ''}
              </p>
              <p className="text-xs text-indigo-700">
                {legacyFallback.line1}
                {legacyFallback.line2 ? `, ${legacyFallback.line2}` : ''}, {legacyFallback.city}
                {legacyFallback.state ? `, ${legacyFallback.state}` : ''} – {legacyFallback.pincode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddForm(legacyFallback)}
              className="btn-gold shrink-0 rounded-lg px-4 py-2.5 text-xs font-semibold"
            >
              Edit &amp; Save This Address
            </button>
          </div>
        )}

        {/* Add / Edit Form (Amazon/Flipkart Style) */}
        {editorOpen && (
          <section
            aria-labelledby="address-form-title"
            className="rounded-xl border border-gold-400/40 bg-white p-5 shadow-sm sm:p-7"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 id="address-form-title" className="font-heading text-xl font-bold text-indigo-900">
                  {editingId ? 'Edit Delivery Address' : 'Add a New Delivery Address'}
                </h2>
                <p className="mt-0.5 text-xs text-indigo-500">
                  Changes sync automatically with your account and checkout.
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              {/* Address Type Chips (Flipkart/Amazon style) */}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-700">Address Type</p>
                <div className="flex flex-wrap gap-2">
                  {ADDRESS_LABELS.map((lbl) => {
                    const active = form.label === lbl;
                    const Icon = lbl === 'Work' ? Briefcase : lbl === 'Home' ? Home : MapPin;
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, label: lbl }))}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#64152F] bg-[#64152F] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-[#64152F]/50'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="addr-full-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Full Name (First and Last name)
                  </label>
                  <input
                    id="addr-full-name"
                    type="text"
                    autoComplete="name"
                    value={form.full_name}
                    onChange={handleFieldChange('full_name')}
                    placeholder="Receiver's full name"
                    aria-invalid={!!formErrors.full_name}
                    className={`min-h-[44px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      formErrors.full_name
                        ? 'border-rose-400 focus:ring-rose-200'
                        : 'border-slate-300 focus:border-[#64152F] focus:ring-[#64152F]/10'
                    }`}
                  />
                  {formErrors.full_name && <p className="mt-1 text-xs text-rose-600">{formErrors.full_name}</p>}
                </div>

                <div>
                  <label htmlFor="addr-phone" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mobile Number (10 digits)
                  </label>
                  <div className="flex overflow-hidden rounded-lg border border-slate-300 focus-within:border-[#64152F] focus-within:ring-2 focus-within:ring-[#64152F]/10">
                    <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                      +91
                    </span>
                    <input
                      id="addr-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={10}
                      value={form.phone}
                      onChange={handleFieldChange('phone')}
                      placeholder="10-digit mobile number"
                      aria-invalid={!!formErrors.phone}
                      className="min-h-[44px] w-full bg-white px-3 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>
                  {formErrors.phone && <p className="mt-1 text-xs text-rose-600">{formErrors.phone}</p>}
                </div>

                <div>
                  <label htmlFor="addr-pincode" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Pincode
                  </label>
                  <input
                    id="addr-pincode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={6}
                    value={form.pincode}
                    onChange={handleFieldChange('pincode')}
                    placeholder="6 digits [0-9] PIN code"
                    aria-invalid={!!formErrors.pincode}
                    className={`min-h-[44px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      formErrors.pincode
                        ? 'border-rose-400 focus:ring-rose-200'
                        : 'border-slate-300 focus:border-[#64152F] focus:ring-[#64152F]/10'
                    }`}
                  />
                  {formErrors.pincode && <p className="mt-1 text-xs text-rose-600">{formErrors.pincode}</p>}
                  {pincodeCheck && !formErrors.pincode && (
                    <p className={`mt-1 text-[0.7rem] font-medium ${pincodeCheck.serviceable ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {pincodeCheck.serviceable
                        ? pincodeCheck.codAllowedForPin
                          ? 'Delivery & COD available at this pincode'
                          : 'Prepaid / UPI delivery available (COD restricted for this pincode)'
                        : pincodeCheck.serviceabilityReason || 'Delivery unavailable for this pincode'}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="addr-city" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Town / City
                  </label>
                  <input
                    id="addr-city"
                    type="text"
                    autoComplete="address-level2"
                    value={form.city}
                    onChange={handleFieldChange('city')}
                    placeholder="City or town"
                    aria-invalid={!!formErrors.city}
                    className={`min-h-[44px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      formErrors.city
                        ? 'border-rose-400 focus:ring-rose-200'
                        : 'border-slate-300 focus:border-[#64152F] focus:ring-[#64152F]/10'
                    }`}
                  />
                  {formErrors.city && <p className="mt-1 text-xs text-rose-600">{formErrors.city}</p>}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="addr-line1" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Flat, House no., Building, Company, Apartment / Street
                  </label>
                  <input
                    id="addr-line1"
                    type="text"
                    autoComplete="address-line1"
                    value={form.line1}
                    onChange={handleFieldChange('line1')}
                    placeholder="House number, floor, building, street"
                    aria-invalid={!!formErrors.line1}
                    className={`min-h-[44px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      formErrors.line1
                        ? 'border-rose-400 focus:ring-rose-200'
                        : 'border-slate-300 focus:border-[#64152F] focus:ring-[#64152F]/10'
                    }`}
                  />
                  {formErrors.line1 && <p className="mt-1 text-xs text-rose-600">{formErrors.line1}</p>}
                </div>

                <div>
                  <label htmlFor="addr-line2" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Area, Street, Sector, Village, Landmark <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="addr-line2"
                    type="text"
                    autoComplete="address-line2"
                    value={form.line2}
                    onChange={handleFieldChange('line2')}
                    placeholder="Near temple, market, landmark"
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#64152F] focus:outline-none focus:ring-2 focus:ring-[#64152F]/10"
                  />
                </div>

                <div>
                  <label htmlFor="addr-state" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    State
                  </label>
                  <select
                    id="addr-state"
                    value={form.state}
                    onChange={handleFieldChange('state')}
                    aria-invalid={!!formErrors.state}
                    className={`min-h-[44px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      formErrors.state
                        ? 'border-rose-400 focus:ring-rose-200'
                        : 'border-slate-300 focus:border-[#64152F] focus:ring-[#64152F]/10'
                    }`}
                  >
                    <option value="">Choose a state</option>
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {formErrors.state && <p className="mt-1 text-xs text-rose-600">{formErrors.state}</p>}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_default: e.target.checked }))}
                  className="h-4 w-4 accent-[#64152F]"
                />
                <span>Make this my default delivery address</span>
              </label>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-gold min-h-[44px] rounded-lg px-6 text-sm font-bold disabled:opacity-50"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {saving ? 'Saving…' : editingId ? 'Update Address' : 'Save Address'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="btn-outline min-h-[44px] rounded-lg px-5 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Saved Addresses Grid */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-52 animate-pulse rounded-xl bg-white p-5 shadow-sm" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Amazon-style "+ Add Address" Card */}
            {!editorOpen && (
              <button
                type="button"
                onClick={() => openAddForm()}
                className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-gold-400/55 bg-white/80 p-6 text-center transition-all hover:border-[#64152F] hover:bg-[#FFF9F1]"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cream-200 text-[#64152F]">
                  <Plus className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="mt-3 font-heading text-lg font-bold text-indigo-900">Add a new address</span>
                <span className="mt-1 text-xs text-indigo-500">Save home or work delivery details</span>
              </button>
            )}

            {addresses.map((addr) => {
              const isBusy = busyId === addr.id;
              return (
                <article
                  key={addr.id}
                  className={`flex min-h-[210px] flex-col justify-between rounded-xl border bg-white p-5 shadow-sm transition-shadow hover:shadow-md ${
                    addr.is_default ? 'border-[#64152F]/55 ring-1 ring-[#64152F]/20' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-700">
                        {addr.label || 'Home'}
                      </span>
                      {addr.is_default && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#64152F] px-2.5 py-0.5 text-[0.65rem] font-semibold text-[#FFF9F1]">
                          <Star className="h-3 w-3 fill-[#C6A15B] text-[#C6A15B]" aria-hidden="true" />
                          Default
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-1 text-sm text-slate-700">
                      <p className="font-heading text-base font-bold text-slate-900">{addr.full_name}</p>
                      <p className="leading-snug">{addr.line1}</p>
                      {addr.line2 && <p className="leading-snug text-slate-600">{addr.line2}</p>}
                      <p className="leading-snug">
                        {addr.city}, {addr.state} — <span className="font-semibold">{addr.pincode}</span>
                      </p>
                      <p className="pt-1 text-xs font-medium text-slate-600">
                        Phone: +91 {normalizeIndianPhone(addr.phone)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditForm(addr)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-semibold text-indigo-800 hover:border-[#64152F]/40 hover:bg-[#FFF9F1] disabled:opacity-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(addr)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                    </button>
                    {!addr.is_default && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSetDefault(addr)}
                        className="ml-auto font-semibold text-[#64152F] hover:underline disabled:opacity-50"
                      >
                        {isBusy ? 'Updating…' : 'Set as Default'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Saved Address?"
        description={
          deleteTarget
            ? `Remove delivery address for ${deleteTarget.full_name} (${deleteTarget.line1}, ${deleteTarget.pincode})? Existing orders will not be affected.`
            : undefined
        }
        confirmLabel="Remove Address"
        cancelLabel="Keep Address"
        tone="danger"
        busy={deleteBusy}
        onConfirm={() => confirmDelete()}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}
