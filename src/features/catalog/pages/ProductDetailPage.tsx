import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Heart, MapPin, Minus, Plus, Share2, ShieldCheck, ShoppingBag, Store, Truck } from "lucide-react";
import { useCatalog, useProduct } from "../hooks/useCatalog";
import { StateView } from "../../../components/StateView";
import { ProductGrid } from "../../../components/ProductGrid";
import { SquareImg } from "../../../components/SquareImg";
import { useAppState } from "../../../app/state";
import { BottomAction } from "../../../app/BottomAction";
import type { ProductVariant } from "../types";

const money = (value: number) => new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);

export default function ProductDetailPage() {
  const { item_group_id = "" } = useParams();
  const navigate = useNavigate();
  const query = useProduct(item_group_id);
  const related = useCatalog({ category: query.product?.product_type, page: 1, limit: 5, sort: "newest" });
  const { addToCart, clearCart, addRecentlyViewed, toggleWishlist, wishlist } = useAppState();
  const [selected, setSelected] = useState<ProductVariant | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [descExpanded, setDescExpanded] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const product = query.product;

  useEffect(() => {
    setSelected(null);
    setActiveImage(0);
    setQuantity(1);
    setDescExpanded(false);
    setShareNote("");
  }, [item_group_id]);

  useEffect(() => {
    if (product) addRecentlyViewed(product.item_group_id);
  }, [product, addRecentlyViewed]);

  const variant = useMemo(() => {
    if (!product) return null;
    if (selected && product.variants.some((item) => item.id === selected.id)) return selected;
    return product.variants[0] ?? null;
  }, [product, selected]);

  const colors = useMemo(() => {
    if (!product) return [];
    const seen = new Set<string>();
    const list: Array<{ color: string; image: string | null }> = [];
    for (const item of product.variants) {
      if (item.color && !seen.has(item.color)) {
        seen.add(item.color);
        list.push({ color: item.color, image: item.image_link });
      }
    }
    return list;
  }, [product]);

  const sizes = useMemo(() => {
    if (!product) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of product.variants) {
      if (item.size && !seen.has(item.size)) {
        seen.add(item.size);
        list.push(item.size);
      }
    }
    return list;
  }, [product]);

  const gallery = useMemo(() => {
    if (!variant || !product) return [];
    const raw = [variant.image_link, ...variant.additional_image_link];
    const fallback = product.variants.find((item) => item.image_link)?.image_link;
    if (!raw.some(Boolean) && fallback) raw.unshift(fallback);
    const unique: string[] = [];
    for (const src of raw) {
      if (src && !unique.includes(src)) unique.push(src);
    }
    return unique;
  }, [variant, product]);

  useEffect(() => {
    setActiveImage(0);
    setQuantity(1);
  }, [variant?.id]);

  if (query.loading || query.error || !product || !variant) {
    return <>
      <StateView loading={query.loading} error={query.error || (!product && !query.loading ? "Product not found." : undefined)} retry={query.reload}/>
      <BottomAction><button className="btn secondary wide" onClick={() => navigate("/shop")}>Explore products</button></BottomAction>
    </>;
  }

  const stock = variant.quantity_to_sell_on_facebook;
  const canAdd = stock !== null && stock > 0;
  const maxQty = canAdd ? stock : 1;
  const price = variant.price;
  const salePrice = variant.sale_price;
  const activePrice = salePrice ?? price ?? 0;
  const hasDiscount = salePrice !== null && price !== null && salePrice < price;
  const discountPct = hasDiscount && price > 0 ? Math.round(((price - salePrice) / price) * 100) : 0;
  const isSaved = wishlist.includes(product.item_group_id);
  const relatedProducts = related.products.filter((item) => item.item_group_id !== product.item_group_id).slice(0, 4);
  const currentImage = gallery[activeImage] ?? gallery[0] ?? null;
  const descriptionText = product.description?.trim() || "Explore the details and choose your preferred configuration.";
  const isLongDesc = descriptionText.length > 180;
  const shownDesc = isLongDesc && !descExpanded ? descriptionText.slice(0, 180).trimEnd() + "…" : descriptionText;

  const specs = [
    { label: "Brand", value: product.brand },
    { label: "Category", value: product.product_type },
    variant.color ? { label: "Color", value: variant.color } : null,
    variant.size ? { label: "Size / Capacity", value: variant.size } : null,
    product.availability ? { label: "Availability", value: product.availability.replaceAll("_", " ") } : null,
    { label: "SKU", value: variant.id },
  ].filter((item): item is { label: string; value: string } => item !== null && Boolean(item.value));

  function selectColor(color: string) {
    if (!product || !variant) return;
    const exact = product.variants.find((item) => item.color === color && item.size === variant.size);
    const first = product.variants.find((item) => item.color === color);
    if (exact || first) setSelected(exact ?? first ?? null);
  }

  function selectSize(size: string) {
    if (!product || !variant) return;
    const exact = product.variants.find((item) => item.color === variant.color && item.size === size);
    const first = product.variants.find((item) => item.size === size);
    if (exact || first) setSelected(exact ?? first ?? null);
  }

  async function handleShare() {
    if (!product) return;
    const shareUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.title, url: shareUrl });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setShareNote("Link copied");
        window.setTimeout(() => setShareNote(""), 2000);
      }
    } catch {
      // Ignore user-cancelled share dialog.
    }
  }

  return <div className="pdp">
    <section className="pdp-gallery" aria-label="Product gallery">
      <div className="pdp-stage">
        <SquareImg className="pdp-stage-img" src={currentImage} alt={product.title}/>
        {gallery.length > 1 && <>
          <button
            type="button"
            className="pdp-nav prev"
            aria-label="Previous image"
            onClick={() => setActiveImage((prev) => (prev - 1 + gallery.length) % gallery.length)}
          >
            <ChevronLeft size={18}/>
          </button>
          <button
            type="button"
            className="pdp-nav next"
            aria-label="Next image"
            onClick={() => setActiveImage((prev) => (prev + 1) % gallery.length)}
          >
            <ChevronRight size={18}/>
          </button>
          <span className="pdp-counter" aria-live="polite">{activeImage + 1} / {gallery.length}</span>
        </>}
      </div>
      {gallery.length > 1 && <div className="pdp-thumbs" role="tablist" aria-label="Image thumbnails">
        {gallery.map((src, index) => <button
          key={src}
          type="button"
          role="tab"
          aria-selected={index === activeImage}
          aria-label={`View image ${index + 1}`}
          className={"pdp-thumb " + (index === activeImage ? "active" : "")}
          onClick={() => setActiveImage(index)}
        >
          <SquareImg className="pdp-thumb-img" src={src} alt=""/>
        </button>)}
      </div>}
    </section>

    <section className="pdp-card pdp-summary">
      <div className="pdp-price-bar">
        <div className="pdp-price-group">
          <strong className="pdp-price">{money(activePrice)}</strong>
          {hasDiscount && price !== null && <div className="pdp-discount-row">
            {discountPct > 0 && <span className="pdp-discount-badge">-{discountPct}%</span>}
            <s>{money(price)}</s>
          </div>}
        </div>
        <div className="pdp-summary-actions">
          <button type="button" className="pdp-icon-btn" onClick={() => void handleShare()} aria-label="Share product">
            <Share2 size={18}/>
          </button>
          <button
            type="button"
            className={"pdp-icon-btn " + (isSaved ? "saved" : "")}
            onClick={() => toggleWishlist(product.item_group_id)}
            aria-label={isSaved ? "Remove from wishlist" : "Save to wishlist"}
          >
            <Heart size={18}/>
          </button>
        </div>
      </div>
      {shareNote && <small className="pdp-share-note" role="status">{shareNote}</small>}
      <h1 className="pdp-title">{product.title}</h1>
      <div className="pdp-meta-strip">
        <span className="pdp-pill">{product.brand}</span>
        <span className="pdp-pill">{product.product_type}</span>
        <span className={"pdp-stock-pill " + (canAdd ? "in-stock" : "pending")}>
          {stock === null ? "Availability pending" : stock < 1 ? "Out of stock" : `${stock} available`}
        </span>
      </div>
    </section>

    <section className="pdp-card pdp-variants">
      {colors.length > 0 && <div className="pdp-axis">
        <div className="pdp-axis-head">
          <span>Color</span>
          <b>{variant.color || "Select"}</b>
        </div>
        <div className="pdp-chip-grid">
          {colors.map((item) => <button
            key={item.color}
            type="button"
            className={"pdp-chip " + (variant.color === item.color ? "selected" : "")}
            onClick={() => selectColor(item.color)}
          >
            {item.image && <SquareImg className="pdp-chip-img" src={item.image} alt=""/>}
            <span>{item.color}</span>
          </button>)}
        </div>
      </div>}

      {sizes.length > 0 && <div className="pdp-axis">
        <div className="pdp-axis-head">
          <span>Size / Capacity</span>
          <b>{variant.size || "Select"}</b>
        </div>
        <div className="pdp-chip-grid">
          {sizes.map((size) => {
            const comboExists = colors.length > 0 && variant.color
              ? product.variants.some((item) => item.color === variant.color && item.size === size)
              : product.variants.some((item) => item.size === size);
            return <button
              key={size}
              type="button"
              disabled={!comboExists}
              className={"pdp-chip " + (variant.size === size ? "selected" : "")}
              onClick={() => selectSize(size)}
            >
              <span>{size}</span>
            </button>;
          })}
        </div>
      </div>}

      {colors.length === 0 && sizes.length === 0 && product.variants.length > 1 && <div className="pdp-axis">
        <div className="pdp-axis-head">
          <span>Configuration</span>
          <b>{variant.id}</b>
        </div>
        <div className="pdp-chip-grid">
          {product.variants.map((item) => <button
            key={item.id}
            type="button"
            className={"pdp-chip " + (variant.id === item.id ? "selected" : "")}
            onClick={() => setSelected(item)}
          >
            <span>{item.id}</span>
          </button>)}
        </div>
      </div>}

      <div className="pdp-qty-row">
        <div>
          <span>Quantity</span>
          <small>{canAdd ? `${stock} units ready` : "Stock must be confirmed"}</small>
        </div>
        <div className="qty">
          <button type="button" disabled={!canAdd || quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
            <Minus size={14}/>
          </button>
          <span>{quantity}</span>
          <button type="button" disabled={!canAdd || quantity >= maxQty} onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} aria-label="Increase quantity">
            <Plus size={14}/>
          </button>
        </div>
      </div>
    </section>

    <section className="pdp-card pdp-fulfilment">
      <div className="pdp-store-row">
        <div className="pdp-store-badge"><Store size={18}/></div>
        <div className="pdp-store-info">
          <b>TRX Apps · The Exchange TRX</b>
          <small>Level 1.40 · Kuala Lumpur</small>
        </div>
        <Link className="btn secondary pdp-visit-btn" to="/shop">Visit shop</Link>
      </div>
      <div className="pdp-info-list">
        <div className="pdp-info-item">
          <MapPin size={16}/>
          <div><b>In-store pickup</b><small>Collect at The Exchange TRX once confirmed by the store.</small></div>
        </div>
        <div className="pdp-info-item">
          <Truck size={16}/>
          <div><b>Delivery arrangement</b><small>The store confirms delivery options and any applicable fees.</small></div>
        </div>
        <div className="pdp-info-item">
          <ShieldCheck size={16}/>
          <div><b>Server-verified stock</b><small>Inventory and final MYR prices are revalidated at checkout.</small></div>
        </div>
      </div>
    </section>

    <section className="pdp-card pdp-details">
      <h2>Product specifications</h2>
      <dl className="pdp-specs">
        {specs.map((spec) => <div key={spec.label} className="pdp-spec-row">
          <dt>{spec.label}</dt>
          <dd>{spec.value}</dd>
        </div>)}
      </dl>
      <div className="pdp-description-block">
        <h3>Description</h3>
        <p>{shownDesc}</p>
        {isLongDesc && <button type="button" className="pdp-read-more" onClick={() => setDescExpanded((open) => !open)}>
          {descExpanded ? "Show less" : "Read more"}
        </button>}
      </div>
    </section>

    <section className="pdp-card pdp-reviews">
      <div className="pdp-section-head">
        <h2>Customer reviews</h2>
        <span>0 reviews</span>
      </div>
      <p>Verified customer reviews are not available for this product yet.</p>
    </section>

    {relatedProducts.length > 0 && <section className="pdp-related">
      <div className="section-title">
        <div><small>YOU MAY ALSO LIKE</small><h2>Related products</h2></div>
        <Link to="/shop">View all</Link>
      </div>
      <ProductGrid products={relatedProducts}/>
    </section>}

    <BottomAction>
      <button
        type="button"
        className="btn secondary"
        disabled={!canAdd}
        onClick={() => {
          addToCart(variant, product.item_group_id, product.title, quantity);
          navigate("/cart");
        }}
      >
        <ShoppingBag size={16}/>
        <span>{canAdd ? "Add to bag" : "Unavailable"}</span>
      </button>
      <button
        type="button"
        className="btn primary"
        disabled={!canAdd}
        onClick={() => {
          clearCart();
          addToCart(variant, product.item_group_id, product.title, quantity);
          navigate("/checkout");
        }}
      >
        {canAdd ? "Buy now" : "Availability pending"}
      </button>
    </BottomAction>
  </div>;
}
