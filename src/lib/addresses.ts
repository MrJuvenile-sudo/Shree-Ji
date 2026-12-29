import { supabase } from '@/lib/supabase';

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Jammu & Kashmir',
  'Ladakh',
  'Puducherry',
  'Chandigarh',
  'Andaman & Nicobar Islands',
  'Dadra & Nagar Haveli and Daman & Diu',
] as const;

export const ADDRESS_LABELS = ['Home', 'Work', 'Other'] as const;
export type AddressLabel = (typeof ADDRESS_LABELS)[number] | string;

export interface AddressFields {
  full_name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
}

export interface AddressInput extends AddressFields {
  label: AddressLabel;
  is_default: boolean;
}

export interface SavedAddress extends AddressInput {
  id: string;
  user_id: string;
  created_at: string;
}

export const EMPTY_ADDRESS_FIELDS: AddressFields = {
  full_name: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
};

export const EMPTY_ADDRESS_INPUT: AddressInput = {
  ...EMPTY_ADDRESS_FIELDS,
  label: 'Home',
  is_default: false,
};

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

export function validateAddressFields(form: AddressFields): Partial<Record<keyof AddressFields, string>> {
  const errors: Partial<Record<keyof AddressFields, string>> = {};
  if (form.full_name.trim().length < 2) errors.full_name = 'Please enter a full name.';
  if (!/^[6-9][0-9]{9}$/.test(normalizeIndianPhone(form.phone))) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (form.line1.trim().length < 3) errors.line1 = 'Enter house no., building, and street.';
  if (!form.city.trim()) errors.city = 'Enter your city or town.';
  if (!form.state.trim()) errors.state = 'Select your state.';
  if (!/^[1-9][0-9]{5}$/.test(form.pincode.trim())) errors.pincode = 'Enter a valid 6-digit pincode.';
  return errors;
}

const CHECKOUT_DRAFT_KEY = 'shreeji.checkoutDraft';

export function syncAddressToCheckoutDraft(address: Partial<AddressFields>): void {
  try {
    const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    const parsed = raw ? (JSON.parse(raw) as { form?: Record<string, unknown>; [k: string]: unknown }) : {};
    const prevForm = parsed?.form && typeof parsed.form === 'object' ? parsed.form : {};
    const next = {
      ...parsed,
      form: {
        ...prevForm,
        ...(address.full_name !== undefined ? { full_name: address.full_name } : {}),
        ...(address.phone !== undefined ? { phone: normalizeIndianPhone(address.phone) } : {}),
        ...(address.line1 !== undefined ? { line1: address.line1 } : {}),
        ...(address.line2 !== undefined ? { line2: address.line2 } : {}),
        ...(address.city !== undefined ? { city: address.city } : {}),
        ...(address.state !== undefined ? { state: address.state } : {}),
        ...(address.pincode !== undefined ? { pincode: address.pincode } : {}),
      },
    };
    localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export async function fetchUserAddresses(userId: string): Promise<SavedAddress[]> {
  const { data, error } = await supabase
    .from('addresses')
    .select('id, user_id, label, full_name, phone, line1, line2, city, state, pincode, is_default, created_at')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Could not load saved addresses.');
  }
  return (data ?? []) as SavedAddress[];
}

export async function saveUserAddress(
  userId: string,
  input: AddressInput,
  existingId?: string
): Promise<SavedAddress> {
  const cleaned: AddressInput = {
    label: input.label.trim() || 'Home',
    full_name: input.full_name.trim(),
    phone: normalizeIndianPhone(input.phone),
    line1: input.line1.trim(),
    line2: input.line2.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    pincode: input.pincode.trim(),
    is_default: Boolean(input.is_default),
  };

  let makeDefault = cleaned.is_default;
  if (!existingId && !makeDefault) {
    const existing = await fetchUserAddresses(userId);
    if (existing.length === 0) makeDefault = true;
  }

  if (makeDefault) {
    const { error: resetErr } = await supabase
      .from('addresses')
      .update({ is_default: false })
      .eq('user_id', userId);
    if (resetErr) {
      throw new Error(resetErr.message || 'Could not update default address.');
    }
  }

  const recordPayload = {
    ...cleaned,
    is_default: makeDefault,
  };

  if (existingId) {
    const { data, error } = await supabase
      .from('addresses')
      .update(recordPayload)
      .eq('id', existingId)
      .eq('user_id', userId)
      .select('id, user_id, label, full_name, phone, line1, line2, city, state, pincode, is_default, created_at')
      .single();
    if (error || !data) {
      throw new Error(error?.message || 'Could not update address.');
    }
    const saved = data as SavedAddress;
    if (saved.is_default) syncAddressToCheckoutDraft(saved);
    return saved;
  }

  const { data, error } = await supabase
    .from('addresses')
    .insert({ user_id: userId, ...recordPayload })
    .select('id, user_id, label, full_name, phone, line1, line2, city, state, pincode, is_default, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save new address.');
  }
  const saved = data as SavedAddress;
  if (saved.is_default) syncAddressToCheckoutDraft(saved);
  return saved;
}

export async function setDefaultUserAddress(userId: string, addressId: string): Promise<SavedAddress> {
  const { error: resetErr } = await supabase
    .from('addresses')
    .update({ is_default: false })
    .eq('user_id', userId);
  if (resetErr) {
    throw new Error(resetErr.message || 'Could not update default address.');
  }

  const { data, error } = await supabase
    .from('addresses')
    .update({ is_default: true })
    .eq('id', addressId)
    .eq('user_id', userId)
    .select('id, user_id, label, full_name, phone, line1, line2, city, state, pincode, is_default, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not set default address.');
  }
  const saved = data as SavedAddress;
  syncAddressToCheckoutDraft(saved);
  return saved;
}

export async function deleteUserAddress(userId: string, addressId: string): Promise<void> {
  const { error } = await supabase
    .from('addresses')
    .delete()
    .eq('id', addressId)
    .eq('user_id', userId);
  if (error) {
    throw new Error(error.message || 'Could not delete address.');
  }

  const remaining = await fetchUserAddresses(userId);
  if (remaining.length > 0 && !remaining.some((a) => a.is_default)) {
    await setDefaultUserAddress(userId, remaining[0].id);
  }
}
