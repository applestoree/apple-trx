import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createGuestSession, readStorage, STORAGE_KEYS, writeStorage } from "../lib/storage";
import type { ProductVariant } from "../features/catalog/types";

export type CartItem = {
  item_group_id: string; variant_id: string; title: string; color: string | null;
  size: string | null; image_link: string | null; quantity: number;
  available_quantity: number; price_snapshot: number; added_at: string;
};
export type LocalCart = { version: 1; items: CartItem[]; updated_at: string };
export type GuestProfile = {
  name: string; email: string; phone: string;
  addresses: Array<{ id: string; label: string; recipient: string; phone: string; address: string; city: string; postcode: string; isDefault: boolean }>;
};
type State = {
  cart: LocalCart; wishlist: string[]; recentlyViewed: string[]; profile: GuestProfile;
  guestSession: ReturnType<typeof createGuestSession>;
  addToCart: (variant: ProductVariant, groupId: string, title: string, quantity?: number) => void;
  updateQuantity: (id: string, quantity: number) => void; removeFromCart: (id: string) => void;
  clearCart: () => void; toggleWishlist: (id: string) => void; addRecentlyViewed: (id: string) => void;
  updateProfile: (profile: GuestProfile) => void; clearGuestData: () => void;
};
const emptyCart = (): LocalCart => ({ version: 1, items: [], updated_at: new Date().toISOString() });
const defaultProfile: GuestProfile = { name: "", email: "", phone: "", addresses: [] };
const Context = createContext<State | null>(null);
function usePersisted<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readStorage(key, fallback));
  const update = (next: T | ((previous: T) => T)) => setValue((previous) => {
    const resolved = typeof next === "function" ? (next as (value: T) => T)(previous) : next;
    writeStorage(key, resolved);
    return resolved;
  });
  return [value, update] as const;
}
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = usePersisted<LocalCart>(STORAGE_KEYS.cart, emptyCart());
  const [wishlist, setWishlist] = usePersisted<string[]>(STORAGE_KEYS.wishlist, []);
  const [recentlyViewed, setRecentlyViewed] = usePersisted<string[]>(STORAGE_KEYS.recentlyViewed, []);
  const [profile, setProfile] = usePersisted<GuestProfile>(STORAGE_KEYS.profile, defaultProfile);
  const [guestSession, setGuestSession] = usePersisted(STORAGE_KEYS.guestSession, createGuestSession());
  const value = useMemo<State>(() => ({
    cart, wishlist, recentlyViewed, profile, guestSession,
    addToCart: (variant, groupId, title, quantity = 1) => setCart((old) => {
      const available = variant.quantity_to_sell_on_facebook;
      if (available === null || available < 1) return old;
      const step = Math.max(1, Math.floor(quantity));
      const found = old.items.find((item) => item.variant_id === variant.id);
      const items = found
        ? old.items.map((item) => item.variant_id === variant.id
          ? { ...item, available_quantity: available, quantity: Math.min(available, item.quantity + step) }
          : item)
        : [...old.items, {
          item_group_id: groupId, variant_id: variant.id, title, color: variant.color,
          size: variant.size, image_link: variant.image_link, quantity: Math.min(available, step),
          available_quantity: available,
          price_snapshot: variant.sale_price ?? variant.price ?? 0, added_at: new Date().toISOString(),
        }];
      return { version: 1, items, updated_at: new Date().toISOString() };
    }),
    updateQuantity: (id, quantity) => setCart((old) => ({
      ...old, items: old.items.map((item) => item.variant_id === id
        ? { ...item, quantity: item.available_quantity > 0 ? Math.max(1, Math.min(item.available_quantity, quantity)) : 1 }
        : item),
      updated_at: new Date().toISOString(),
    })),
    removeFromCart: (id) => setCart((old) => ({
      ...old, items: old.items.filter((item) => item.variant_id !== id), updated_at: new Date().toISOString(),
    })),
    clearCart: () => setCart(emptyCart()),
    toggleWishlist: (id) => setWishlist((old) => old.includes(id) ? old.filter((value) => value !== id) : [...old, id]),
    addRecentlyViewed: (id) => setRecentlyViewed((old) => old[0] === id ? old : [id, ...old.filter((value) => value !== id)].slice(0, 20)),
    updateProfile: setProfile,
    clearGuestData: () => {
      setCart(emptyCart()); setWishlist([]); setRecentlyViewed([]);
      setProfile(defaultProfile); setGuestSession(createGuestSession());
    },
  }), [cart, wishlist, recentlyViewed, profile, guestSession, setCart, setWishlist, setRecentlyViewed, setProfile, setGuestSession]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAppState() {
  const value = useContext(Context);
  if (!value) throw new Error("useAppState must be used inside AppStateProvider.");
  return value;
}
