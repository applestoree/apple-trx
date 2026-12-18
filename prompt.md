# Prompt Build Mode — TRX Apps

## Peran

Anda adalah senior product engineer, UI/UX designer, dan Supabase architect. Bangun aplikasi e-commerce mobile-first bernama **TRX Apps** untuk online store produk Apple di **The Exchange TRX, Kuala Lumpur, Malaysia**.

## Tujuan

Buat aplikasi React full-stack yang polished, responsif, aman, dan dapat dijalankan end-to-end menggunakan:

- React
- Vite
- TypeScript
- Supabase untuk PostgreSQL, Edge Functions, Storage, dan Row Level Security jika tabel terkait tersedia
- React Router untuk routing
- CSS modern atau Tailwind CSS jika tersedia dalam starter project

Jangan mengarang integrasi pembayaran, pengiriman, atau login sosial yang belum memiliki kredensial. Gunakan adapter/mock yang jelas untuk mode development dan simpan secret hanya di environment variables.

## Konteks produk dan pengguna

TRX Apps adalah toko online bergaya premium untuk pelanggan Apple di Malaysia. Pengguna dapat menjelajahi produk, mencari dan memfilter katalog, melihat detail produk, mengelola wishlist dan keranjang, melakukan checkout, serta memantau pesanan.

Gunakan Bahasa Inggris untuk UI aplikasi agar sesuai konteks retail Malaysia. Gunakan format mata uang **MYR/RM**, alamat dan nomor telepon Malaysia, serta timezone **Asia/Kuala_Lumpur**. Jangan menyatakan bahwa aplikasi adalah aplikasi resmi Apple; gunakan branding fiktif **TRX Apps** dan teks “Apple products at The Exchange TRX” secara deskriptif.

## Struktur layout global wajib

Semua halaman harus menggunakan satu layout global yang konsisten. Root viewport harus:

- `display: flex; flex-direction: column;`
- `height: 100%` dan `min-height: 100%`
- `max-width: 500px`
- `margin: 0 auto`
- `overflow: hidden`
- latar belakang aplikasi yang netral

`MainContent` harus `flex: 1`, `min-height: 0`, dan dapat di-scroll secara vertikal. Hindari nested page scroll yang tidak diperlukan.

```text
AppShell
└── AppLayout
    ├── Header
    │   ├── HeaderLogo
    │   ├── HeaderTitle
    │   └── HeaderActions
    │
    ├── MainContent
    │   └── Page Content
    │
    └── BottomRegion
        ├── BottomNav
        │   └── mainPage
        │
        └── BottomAction
            └── standalonePage
```

`Header` dan `BottomNav` digunakan pada halaman utama. `BottomAction` digunakan pada halaman standalone. Jangan menampilkan `BottomNav` dan `BottomAction` secara bersamaan. Sediakan safe-area padding untuk perangkat mobile.

## Halaman dan section wajib

### Halaman utama dengan BottomNav

```text
mainPage/
├── HomePage/
│   ├── SearchSection
│   ├── HeroBannerSection
│   ├── CategorySection
│   ├── FlashSaleSection
│   ├── FeaturedProductsSection
│   ├── BestSellerSection
│   ├── RecommendedSection
│   └── RecentlyViewedSection
│
├── ShopPage/
│   ├── SearchSection
│   ├── CategorySection
│   ├── BrandSection
│   ├── FilterSection
│   ├── SortSection
│   ├── ProductGridSection
│   └── PaginationSection
│
└── ProfilePage/
    ├── ProfileHeaderSection
    ├── OrderSummarySection
    ├── AccountMenuSection
    ├── AddressSection
    ├── PaymentSection
    ├── WishlistSection
    ├── SupportSection
    └── LogoutSection
```

BottomNav minimal: Home, Shop, Cart, Profile. Tampilkan badge jumlah item pada Cart.

### Halaman standalone dengan BottomAction

Implementasikan halaman berikut dan gunakan section yang tercantum:

```text
LoginPage: tidak digunakan; redirect ke HomePage atau CheckoutPage sebagai guest
RegisterPage: tidak digunakan; redirect ke HomePage atau CheckoutPage sebagai guest
ProductDetailPage: ProductGallerySection, ProductInfoSection, ProductPriceSection, ProductVariantSection, ProductDescriptionSection, ProductReviewsSection, RelatedProductsSection
CartPage: CartItemsSection, VoucherSection, ShippingEstimateSection, CartSummarySection
CheckoutPage: ShippingAddressSection, ShippingMethodSection, PaymentMethodSection, OrderItemsSection, VoucherSection, OrderSummarySection
OrderDetailPage: OrderStatusSection, OrderInfoSection, OrderItemsSection, ShippingInfoSection, PaymentInfoSection, OrderSummarySection
OrderTrackingPage: TrackingStatusSection, TrackingInfoSection, OrderTimelineSection, ShippingInfoSection
AddressPage: AddressListSection, DefaultAddressSection, AddressActionsSection
EditProfilePage: ProfileAvatarSection, PersonalInfoSection, ContactInfoSection, AccountInfoSection
NotificationPage: NotificationFilterSection, NotificationListSection, EmptyNotificationSection
WishlistPage: WishlistHeaderSection, WishlistProductsSection, EmptyWishlistSection
VoucherPage: VoucherInputSection, AvailableVoucherSection, VoucherListSection
HelpCenterPage: HelpSearchSection, FAQSection, HelpCategorySection, ContactSupportSection
```

Atur action bawah sebagai berikut:

- Login/Register: tidak ditampilkan karena aplikasi menggunakan guest checkout
- Product Detail: Add to Cart, Buy Now
- Cart: Continue Shopping, Checkout
- Checkout: Back, Place Order
- Order Detail: Contact Support, Track Order
- Order Tracking: Order Detail, Confirm Received
- Address: Cancel, Add Address
- Edit Profile: Cancel, Save Changes
- Wishlist: Continue Shopping, Add Selected to Cart
- Voucher: Cancel, Apply Voucher
- Notification dan Help Center: tanpa BottomAction

## Sumber data produk — Supabase Edge Function wajib

Semua data katalog produk harus diambil dari Supabase Edge Function berikut:

```text
https://kvqukqlyzhokwmkyntad.supabase.co/functions/v1/trx-products
```

Jangan mengambil produk langsung dari tabel Supabase melalui browser dan jangan mengganti endpoint ini dengan mock data pada production flow. Gunakan `fetch` melalui service/repository terpisah, misalnya `src/features/catalog/api/productsApi.ts`, lalu mapping response ke tipe TypeScript internal.

Implementasikan ketentuan berikut:

- Hardcode URL endpoint berikut langsung di source code repository produk; jangan gunakan `.env` untuk endpoint ini: `https://kvqukqlyzhokwmkyntad.supabase.co/functions/v1/trx-products`.
- Kirim header `Accept: application/json` dan `Content-Type: application/json` jika request memiliki body.
- Jika endpoint memerlukan autentikasi pada implementasi aktual, teruskan access token Supabase sebagai `Authorization: Bearer <access_token>` dari session aktif. Jangan pernah mengirim service-role key ke client.
- Dukung query parameter untuk `search`, `category`, `brand`, `minPrice`, `maxPrice`, `sort`, `page`, dan `limit` jika endpoint mendukungnya. Jika nama parameter atau format response berbeda, buat adapter terisolasi dan dokumentasikan asumsi tersebut dalam README.
- Normalisasi response yang mungkin berbentuk array langsung atau object paginated menjadi bentuk internal:

```ts
type ProductsResponse = {
  data: Product[];
  page: number;
  limit: number;
  total: number;
  hasNextPage: boolean;
};
```

Edge Function aktual menggunakan wrapper `success`, `data`, `meta`, dan `error`. Untuk list, normalisasi response seperti berikut:

```json
{
  "success": true,
  "data": [],
  "meta": {
    "total": 71,
    "page": 1,
    "limit": 20,
    "total_pages": 4,
    "has_next_page": true,
    "returned": 20,
    "filters": {}
  },
  "error": null
}
```

Untuk detail berdasarkan `item_group_id`, `data` adalah satu object produk yang berisi seluruh variant:

```json
{
  "success": true,
  "data": {
    "id": "058ecf08",
    "title": "13-inch MacBook Neo",
    "brand": "apple",
    "product_type": "mac",
    "variants": [
      {
        "id": "26748232",
        "color": "Blush",
        "image_link": "https://example.com/product.jpg",
        "additional_image_link": [],
        "size": "13-inch",
        "price": 2999,
        "sale_price": null,
        "quantity_to_sell_on_facebook": 0
      }
    ]
  },
  "meta": {},
  "error": null
}
```

- Validasi response runtime sebelum dirender; data invalid harus menghasilkan error state yang dapat diulang.
- Gunakan `AbortController` untuk membatalkan request lama saat search/filter berubah.
- Terapkan caching singkat dan deduplication request dengan query library yang sudah tersedia. Jangan menampilkan data stale tanpa indikator jika request terbaru gagal.
- Tangani status HTTP 401, 403, 404, 408, 429, dan 5xx dengan pesan user-friendly serta retry yang sesuai.
- Tangani CORS/network failure dan tampilkan state “Unable to load products” dengan tombol Retry.
- Jangan mengekspos secret, service-role key, atau detail internal Edge Function dalam error UI/log production.
- Untuk Home, Shop, Product Detail, wishlist preview, dan related products, gunakan repository yang sama agar tidak ada dua kontrak katalog berbeda.
- Product Detail harus menggunakan `item_group_id` agar seluruh variant produk dikembalikan melalui `/trx-products?item_group_id=<item_group_id>`.
- `id` pada response adalah ID variant, sedangkan `item_group_id` adalah ID product group. Gunakan `/trx-products?id=<variant_id>` hanya untuk kebutuhan satu variant.
- Request dengan `item_group_id` tidak boleh digabung dengan `page`, `limit`, `offset`, `search`, `brand`, `color`, `size`, atau `type`.
- Cart dan checkout tetap harus memvalidasi ulang harga, variant, stock, voucher, dan total melalui server-side Supabase flow sebelum order dibuat; response katalog dari client tidak boleh dipercaya sebagai sumber harga final.

Tambahkan contoh kontrak response yang ditemukan/diantisipasi ke README tanpa menampilkan credential. Jika endpoint tidak dapat diinspeksi saat build, gunakan adapter defensif, seed fallback hanya untuk development, dan tandai dengan jelas bahwa fallback tidak boleh dipakai production.

Ambil konfigurasi project dari koneksi/plugin Supabase yang tersedia, yaitu nilai `supabaseUrl` dan `supabasePublishedKey`. Jangan meminta user menyalin nilai tersebut ke `.env`. Setelah nilai diperoleh dari Supabase, hardcode ke konstanta TypeScript terpusat, misalnya `src/lib/supabase.ts`:

```ts
export const supabaseUrl = "https://kvqukqlyzhokwmkyntad.supabase.co";
export const supabasePublishedKey =
  "sb_publishable_814_KiLbAIS9at8ni-fnlg_SdSlrdfd";
export const TRX_PRODUCTS_ENDPOINT =
  "https://kvqukqlyzhokwmkyntad.supabase.co/functions/v1/trx-products";
```

Gunakan nilai hardcoded tersebut untuk client-side Supabase. Jangan membuat `VITE_TRX_PRODUCTS_ENDPOINT`, `VITE_SUPABASE_URL`, atau environment variable lain. `supabasePublishedKey` adalah publishable key yang boleh digunakan di frontend, tetapi jangan pernah menggunakan atau mengekspos `service_role` key. Jangan hardcode secret payment key atau credential privat apa pun di client.

## Fungsionalitas wajib

1. Home menampilkan hero, kategori, flash sale, produk unggulan, best seller, rekomendasi, dan recently viewed.
2. Shop mendukung pencarian debounce, filter kategori/brand/harga, sorting, pagination, dan reset filter.
3. Product Detail mengambil data menggunakan `item_group_id`, menampilkan gallery dan semua pilihan variant, serta mendukung quantity, wishlist, review, add to cart, dan buy now.
4. Cart mendukung tambah/kurang quantity, hapus item, voucher, estimasi pengiriman, dan ringkasan total.
5. Checkout memvalidasi alamat, metode pengiriman, metode pembayaran, dan membuat order secara atomic.
6. Profile mendukung edit profil, alamat, wishlist, voucher, notifikasi, dan bantuan sebagai guest; jangan sediakan logout Auth.
7. Jangan gunakan Supabase Auth, register, login/password, social login, atau protected routes.
8. Gunakan guest checkout sebagai flow akses utama. Saat aplikasi pertama kali dibuka, buat guest session ID dengan `crypto.randomUUID()` dan simpan di `localStorage` untuk mengaitkan profile lokal, cart, dan order.
9. Cart, profile, wishlist, recently viewed, guest session, dan profile edit draft harus menggunakan `localStorage` sebagai persistence frontend.
10. Saat checkout berhasil, simpan order ke tabel `trx_orders` melalui server-side Edge Function; jangan insert langsung ke database dari browser.
11. Sediakan loading skeleton, empty state, error state, retry, toast feedback, dan konfirmasi untuk aksi destruktif.

## LocalStorage persistence untuk Cart dan Profile

Implementasikan persistence frontend berikut secara wajib:

```text
trx_apps_cart_v1
trx_apps_wishlist_v1
trx_apps_recently_viewed_v1
trx_apps_profile_draft_v1
trx_apps_guest_session_v1
```

### Cart

- Simpan Cart ke `localStorage` pada setiap perubahan quantity, variant, add, atau remove.
- Gunakan schema versioned berikut:

```ts
type LocalCart = {
  version: 1;
  items: Array<{
    item_group_id: string;
    variant_id: string;
    title: string;
    color: string | null;
    size: string | null;
    image_link: string | null;
    quantity: number;
    price_snapshot: number;
    added_at: string;
  }>;
  updated_at: string;
};
```

- Gunakan `item_group_id` sebagai product identifier dan `variant_id` sebagai variant identifier.
- Cart boleh digunakan tanpa login dan harus dipulihkan setelah refresh.
- Setelah login, pertahankan cart lokal dan sediakan strategi merge yang deterministik jika cart database juga digunakan. Jangan menggandakan item yang memiliki `variant_id` sama.
- Sebelum checkout, jangan percaya `price_snapshot`, stock, voucher, atau total dari `localStorage`. Ambil data produk terbaru dari Edge Function dan validasi ulang total melalui server-side Supabase flow.
- Jika produk/variant sudah tidak tersedia, tampilkan warning dan jangan izinkan checkout sampai item diperbaiki atau dihapus.

### Guest session dan Profile

- Jangan tampilkan form login atau register. Pengguna dapat berbelanja, mengisi profile/contact information, dan checkout sebagai guest.
- Simpan guest session di `trx_apps_guest_session_v1` dengan schema `{ "session_id": string, "created_at": string, "updated_at": string }`.
- Simpan profile guest dan draft perubahan form ke `trx_apps_profile_draft_v1` sebelum pengguna menekan Save.
- Setelah Save berhasil ke `localStorage`, hapus draft sementara atau tandai sebagai profile guest tersimpan.
- Saat membuka EditProfilePage, pulihkan draft jika tersedia dan tampilkan indikator bahwa draft lokal sedang digunakan.
- Jangan sediakan logout Auth. Sediakan aksi “Clear Guest Data” yang meminta konfirmasi dan menghapus guest session, profile draft, cart, wishlist, dan data lokal terkait.
- Jangan simpan password, access token, refresh token, payment information, service-role key, atau secret apa pun di `localStorage`.

### Storage reliability

- Parse data dengan guard dan tangani JSON corrupt tanpa membuat aplikasi crash.
- Validasi schema dan lakukan migration berdasarkan `version`.
- Tangani `QuotaExceededError` dengan toast dan tetap pertahankan state in-memory.
- Gunakan helper terpusat, misalnya `src/lib/storage.ts`, bukan akses `localStorage` tersebar di komponen.
- Pastikan aplikasi tidak mengakses `localStorage` saat SSR atau environment yang tidak memiliki `window`.

Source of truth:

```text
localStorage: guest session, profile, cart, wishlist, recently viewed, profile draft, UI preferences
Supabase Edge Function: product catalog, price, stock, checkout validation, order creation
Supabase table trx_orders: finalized orders
```

## Struktur React yang diharapkan

Gunakan komponen reusable dan pisahkan feature berdasarkan domain:

```text
src/
├── app/                 # router, providers, AppShell, AppLayout
├── components/          # UI primitives dan shared components
├── features/
│   ├── auth/
│   ├── catalog/
│   ├── cart/
│   ├── checkout/
│   ├── orders/
│   ├── profile/
│   ├── wishlist/
│   └── support/
├── lib/                 # supabase client, utils, validators
├── hooks/
├── types/
└── styles/
```

Gunakan typed route params, typed Supabase responses, centralized query keys, dan state management yang sederhana. Gunakan URL query parameters untuk search, filter, sort, dan pagination agar dapat dibagikan dan dipulihkan saat reload.

## Data model Supabase

Buat migration SQL dan seed data development untuk tabel minimal berikut:

Gunakan tabel prefix `trx_` yang sudah tersedia di project Supabase sebagai referensi. Jangan mengarang, mengganti nama, atau membuat tabel baru sebelum schema aktual diperiksa.

Tabel yang terdeteksi secara read-only:

- `public.trx_products` — katalog produk, 199 rows, RLS aktif, primary key `id`.
  - `id` (`text`): ID variant.
  - `item_group_id` (`text`): ID product group untuk menggabungkan variant.
  - `title`, `description`, `rich_text_description`, `brand`, `product_type`.
  - `size`, `color`, `price`, `sale_price`.
  - `image_link`, `additional_image_link` (`jsonb`, array URL).
  - `quantity_to_sell_on_facebook` (`integer`).
  - `availability`, `condition`, metadata feed, dan timestamps.
- `public.trx_whatsapp_contacts` — data kontak WhatsApp, bukan sumber katalog.
- `public.trx_whatsapp_messages` — data pesan WhatsApp, bukan sumber katalog.
- `public.trx_whatsapp_config` — konfigurasi WhatsApp, bukan sumber katalog.

`trx_orders` adalah target penyimpanan order aplikasi. Pada inventory read-only terakhir, tabel `public.trx_orders` belum terdeteksi. Sebelum implementasi checkout, periksa ulang schema tabel tersebut secara read-only. Jangan mengarang nama kolom atau membuat migration otomatis. Jika tabel belum tersedia, nyatakan blocker dan minta instruksi sebelum membuat schema.

Order minimal harus dapat menyimpan `guest_session_id`, status order, snapshot alamat, snapshot item/variant, subtotal, discount, shipping fee, total, payment status, shipping status, dan timestamps. Karena tidak ada Supabase Auth, jangan gunakan `user_id` sebagai prasyarat.

Untuk aplikasi TRX Apps, gunakan `public.trx_products` hanya melalui Edge Function `trx-products`. Jangan melakukan direct browser query ke tabel tersebut. Gunakan `item_group_id` sebagai product identifier dan `id` sebagai variant identifier. Jika membutuhkan profile, address, order, wishlist, review, voucher, atau notification, periksa terlebih dahulu apakah tabel `trx_` yang sesuai benar-benar sudah ada; jika belum ada, nyatakan sebagai asumsi dan jangan membuat schema baru tanpa instruksi eksplisit.

Tambahkan foreign keys, indexes untuk search/filter, constraint rating 1–5, constraint quantity positif, dan `created_at/updated_at` yang sesuai. Gunakan integer dalam sen untuk nilai uang jika memungkinkan; tampilkan hasilnya sebagai MYR.

## Session lokal, order, dan security

- Jangan gunakan Supabase Auth atau login/password. Guest checkout adalah satu-satunya flow akses.
- Simpan `guest_session_id` random di `localStorage`; jangan gunakan email, nomor telepon, atau data pribadi sebagai identifier keamanan.
- Cart, profile, wishlist, recently viewed, dan profile draft frontend menggunakan `localStorage`.
- Buat order melalui Edge Function server-side yang memvalidasi payload, harga, stock, voucher, dan total sebelum insert ke `trx_orders`.
- Jangan mengizinkan browser melakukan direct insert ke `trx_orders` dengan service-role key.
- Jangan menyimpan payment secret atau credential privat di `localStorage`.
- Jika `trx_orders` memiliki RLS, policy harus mengikuti desain guest-order yang disetujui; jangan mengklaim order aman hanya berdasarkan `guest_session_id` yang dapat dimanipulasi client.
- Katalog publik menggunakan response dari Edge Function `trx-products`; filter `is_active` harus diterapkan oleh endpoint atau adapter sesuai kontraknya.
- Jangan menaruh service-role key di browser.
- Validasi input di client dan server/database boundary.
- Jangan mempercayai harga, discount, stock, atau total dari client saat membuat order.
- Saat checkout, hitung ulang harga dan stock menggunakan server-side logic/RPC/transaction dan cegah stock negatif.
- Sanitasi teks review dan gunakan aksesibilitas yang benar.

## Konfigurasi dan secrets

Jangan gunakan `.env`, `.env.example`, atau `VITE_*` untuk konfigurasi Supabase maupun URL Edge Function. Gunakan konstanta hardcoded `supabaseUrl`, `supabasePublishedKey`, dan `TRX_PRODUCTS_ENDPOINT` yang diperoleh/ditentukan pada bagian sumber data produk.

Jangan hardcode service-role key, secret payment key, atau credential privat apa pun di client. Jika integrasi pembayaran/pengiriman nyata ditambahkan, simpan secret hanya di server-side Supabase Edge Function dan dokumentasikan setup secret secara terpisah.

## UI/UX dan visual

- Mobile-first, premium, clean, dan terinspirasi retail teknologi modern.
- Gunakan whitespace luas, typography jelas, card radius konsisten, subtle border, dan hierarchy yang kuat.
- Pastikan kontras WCAG, focus state keyboard, label form, alt text, dan touch target minimal 44px.
- Desain harus usable pada lebar 320px–500px dan tetap terlihat baik pada desktop dengan container terpusat.
- Gunakan gambar placeholder yang aman jika asset belum tersedia; jangan bergantung pada URL gambar yang tidak stabil.
- Header, BottomNav, dan BottomAction harus tetap usable ketika keyboard virtual terbuka.

## Blokir zoom sepenuhnya

Implementasikan pencegahan zoom untuk kebutuhan aplikasi fixed mobile viewport:

- Gunakan viewport meta: `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no`.
- Tambahkan CSS `touch-action: manipulation` pada root dan kontrol interaktif.
- Gunakan `font-size: 16px` atau lebih pada input agar iOS tidak melakukan auto-zoom.
- Tambahkan JavaScript event handling untuk mencegah pinch gesture (`gesturestart`, `gesturechange`, `gestureend`) dan multi-touch yang menyebabkan zoom.
- Cegah double-tap zoom dengan handler yang tidak mengganggu klik normal.
- Pastikan pencegahan ini tidak merusak scrolling, keyboard, screen reader, atau interaksi form.
- Dokumentasikan bahwa ini adalah keputusan UX aplikasi dan uji pada iOS Safari serta Android Chrome.

## Routing

Gunakan route yang jelas, misalnya:

```text
/                 -> HomePage
/shop             -> ShopPage
/profile          -> ProfilePage
/login            -> LoginPage
/register         -> RegisterPage
/product/:item_group_id -> ProductDetailPage
/cart             -> CartPage
/checkout         -> CheckoutPage
/orders/:id       -> OrderDetailPage
/orders/:id/track -> OrderTrackingPage
/addresses        -> AddressPage
/profile/edit     -> EditProfilePage
/notifications    -> NotificationPage
/wishlist         -> WishlistPage
/vouchers         -> VoucherPage
/help             -> HelpCenterPage
```

Tambahkan route guard untuk halaman yang membutuhkan login dan fallback 404 yang konsisten dengan AppLayout.

## Acceptance criteria

- Aplikasi dapat dijalankan dengan `npm install` lalu `npm run dev`.
- TypeScript tidak memiliki error dan production build berhasil.
- Semua route di atas dapat dirender tanpa crash.
- Layout root memiliki tinggi viewport penuh, max-width 500px, overflow hidden, dan hanya MainContent yang scrolling.
- BottomNav hanya muncul pada Home, Shop, Profile; BottomAction hanya muncul pada standalone page sesuai daftar.
- Search, filter, sort, pagination, cart, wishlist, auth, address, checkout validation, dan order flow berfungsi dengan seed data.
- Cart, wishlist, recently viewed, dan profile draft tetap tersedia setelah refresh melalui `localStorage` dengan key versioned yang ditentukan.
- Cart menggunakan `item_group_id` dan `variant_id`, menangani JSON corrupt/storage quota, serta tidak menyimpan credential atau data pembayaran.
- Profile draft dipulihkan saat edit profile, dihapus setelah save berhasil atau Clear Guest Data, dan data guest tetap disimpan di `localStorage`.
- Home, Shop, dan Product Detail mengambil produk melalui endpoint `trx-products`, bukan mock atau direct browser table query.
- `supabaseUrl`, `supabasePublishedKey`, dan URL endpoint `trx-products` tersedia sebagai konstanta hardcoded di source code dan tidak bergantung pada `.env`.
- Search/filter/sort/pagination mengirim parameter ke repository endpoint dan memiliki handling untuk loading, empty, network error, HTTP error, dan retry.
- Tidak ada Supabase Auth, LoginPage, RegisterPage, atau protected route; guest session dan state lokal tetap tersedia setelah refresh.
- Checkout membuat order melalui Edge Function dan menyimpan order final ke `trx_orders` setelah validasi server-side.
- Refresh halaman tidak menghilangkan guest session atau state penting yang sudah dipersist.
- Loading, empty, error, retry, dan success feedback tersedia pada setiap data-driven section.
- Zoom diblokir pada iOS Safari dan Android Chrome tanpa mematikan scrolling normal.
- Tidak ada secret yang di-commit atau dikirim ke client selain public Supabase anon key.

## Output yang harus dihasilkan

Hasilkan aplikasi lengkap, bukan sekadar mockup. Sertakan:

1. Source code React/Vite/TypeScript.
2. Supabase client, Edge Function order creation, seed data jika diperlukan, dan RLS policies yang sesuai schema aktual.
3. Dokumentasi konfigurasi hardcoded dan batasan secrets.
4. README berisi setup lokal, Supabase setup, perintah run/build, dan asumsi integrasi.
5. Komponen reusable, typed models, validation, loading/empty/error states, dan responsive styling.
6. Setelah implementasi, jalankan type-check, lint jika tersedia, dan production build. Perbaiki error yang ditemukan sebelum menyelesaikan pekerjaan.

## Asumsi yang harus dinyatakan

- Pembayaran online nyata belum dikonfigurasi; gunakan payment adapter/mock yang eksplisit dan jangan mengklaim transaksi nyata berhasil.
- Integrasi courier/tracking nyata belum dikonfigurasi; gunakan status order dan tracking demo yang mudah diganti.
- Admin dashboard tidak termasuk scope awal.
- Logo, foto produk, dan copy promosi dapat menggunakan asset placeholder sampai asset resmi disediakan.
- “Social login” hanya ditampilkan sebagai opsi siap-integrasi jika provider dan credentials tersedia.

Mulai dengan memeriksa starter project dan dependency yang sudah ada. Pertahankan perubahan pengguna yang tidak terkait. Implementasikan secara bertahap, tetapi pastikan hasil akhir memenuhi seluruh acceptance criteria di atas.
