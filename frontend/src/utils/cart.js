const CART_KEY = 'agrichain_store_cart';

const readCart = () => {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeCart = (items) => {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event('cart-updated'));
};

export const getCartItems = () => readCart();

export const getCartCount = () =>
  readCart().reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

export const addToCart = (product, quantity = 1) => {
  const items = readCart();
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const productId = product.productId || product.id;
  const existing = items.find((item) => item.productId === productId);

  if (existing) {
    existing.quantity = Math.min(
      Number(existing.stock) || qty + existing.quantity,
      (Number(existing.quantity) || 0) + qty
    );
  } else {
    items.push({
      productId,
      id: product.id,
      name: product.name,
      price: Number(product.price) || 0,
      unit: product.unit || 'unit',
      quantity: Math.min(qty, Number(product.stock) || qty),
      stock: Number(product.stock) || 0,
      image: product.images?.[0]?.data || product.images?.[0]?.url || '',
      sellerName: product.seller?.organization || product.seller?.name || 'Seller',
    });
  }

  writeCart(items);
  return items;
};

export const updateCartQuantity = (productId, quantity) => {
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const items = readCart().map((item) =>
    item.productId === productId
      ? { ...item, quantity: Math.min(qty, Number(item.stock) || qty) }
      : item
  );
  writeCart(items);
  return items;
};

export const removeFromCart = (productId) => {
  const items = readCart().filter((item) => item.productId !== productId);
  writeCart(items);
  return items;
};

export const clearCart = () => {
  writeCart([]);
};
