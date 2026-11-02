import { CATALOG_PAGE_SIZE, fetchAffiliateCatalog, fetchAffiliateProductById, fetchCatalogFacets, resolveAffiliateRedirect } from './services/catalog';
import { mapApiUser } from './services/api';
import { useAuth } from './context/AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import React, { lazy, Suspense, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { PWAInstallButton } from './components/common/PWAInstallButton';

import { Product, CartItem, User, Order, SellerPlan, PriceAlert, ProductReview } from './types';
import { CATEGORIES } from './data/mockProducts';
import { CATEGORY_MENU, CategoryMenuGroup } from './data/categoryMenu';
import { resolveProductCategory } from './utils/productCategories';
import { getOrGenerateReviews } from './data/mockReviews';
import { formatCurrency } from './utils/formatters';
import { Flame, Store, Sparkles, Filter, CheckCircle2, SlidersHorizontal, RotateCcw } from 'lucide-react';

const CatalogProductDetail = lazy(() => import('./components/products/CatalogProductDetail').then((module) => ({ default: module.CatalogProductDetail })));
const SellerDashboard = lazy(() => import('./components/sellers/SellerDashboard').then((module) => ({ default: module.SellerDashboard })));
const MerchantRegistrationModal = lazy(() => import('./components/sellers/MerchantRegistrationModal').then((module) => ({ default: module.MerchantRegistrationModal })));
const MerchantApplicationsAdmin = lazy(() => import('./components/admin/MerchantApplicationsAdmin').then((module) => ({ default: module.MerchantApplicationsAdmin })));
const ProductDetailModal = lazy(() => import('./components/products/ProductDetailModal').then((module) => ({ default: module.ProductDetailModal })));
const AffiliateModal = lazy(() => import('./components/products/AffiliateModal').then((module) => ({ default: module.AffiliateModal })));
const CartDrawer = lazy(() => import('./components/cart/CartDrawer').then((module) => ({ default: module.CartDrawer })));
const CheckoutModal = lazy(() => import('./components/checkout/CheckoutModal').then((module) => ({ default: module.CheckoutModal })));
const AuthModal = lazy(() => import('./components/auth/AuthModal').then((module) => ({ default: module.AuthModal })));
const OrdersView = lazy(() => import('./components/orders/OrdersView').then((module) => ({ default: module.OrdersView })));
const WishlistView = lazy(() => import('./components/wishlist/WishlistView').then((module) => ({ default: module.WishlistView })));
const BarcodeScannerModal = lazy(() => import('./components/scanner/BarcodeScannerModal').then((module) => ({ default: module.BarcodeScannerModal })));
const AchadinhosSection = lazy(() => import('./components/achadinhos/AchadinhosSection').then((module) => ({ default: module.AchadinhosSection })));
const SellerSection = lazy(() => import('./components/sellers/SellerSection').then((module) => ({ default: module.SellerSection })));
const PrometheusChat = lazy(() => import('./components/chat/PrometheusChatPreview'));
const HeroBanner = lazy(() => import('./components/home/HeroBanner').then((module) => ({ default: module.HeroBanner })));
const FeaturedCategories = lazy(() => import('./components/home/FeaturedCategories').then((module) => ({ default: module.FeaturedCategories })));
const FlashDealsWidget = lazy(() => import('./components/home/FlashDealsWidget').then((module) => ({ default: module.FlashDealsWidget })));
const BrandStories = lazy(() => import('./components/home/BrandStories').then((module) => ({ default: module.BrandStories })));
const ProductCard = lazy(() => import('./components/products/ProductCard').then((module) => ({ default: module.ProductCard })));
const ProductVideoShowcase = lazy(() => import('./components/products/ProductVideoShowcase').then((module) => ({ default: module.ProductVideoShowcase })));
const PriceRangeSlider = lazy(() => import('./components/products/PriceRangeSlider').then((module) => ({ default: module.PriceRangeSlider })));

function launchConfetti(options: import('canvas-confetti').Options) {
  void import('canvas-confetti').then(({ default: confetti }) => confetti(options));
}

function LazyBoundary({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}

function DeferredRender({ children, minHeight = 280 }: { children: React.ReactNode; minHeight?: number }) {
  const [ready, setReady] = useState(false);
  const placeholderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const placeholder = placeholderRef.current;
    if (!placeholder || ready) return;
    if (!('IntersectionObserver' in window)) {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setReady(true);
        observer.disconnect();
      }
    }, { rootMargin: '300px 0px' });
    observer.observe(placeholder);
    return () => observer.disconnect();
  }, [ready]);

  return <div ref={placeholderRef} style={ready ? undefined : { minHeight }}>{ready ? children : null}</div>;
}


const normalizeProductSearch = (value: string) => value
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\bair\s*fryers?\b/g, 'airfryer')
  .replace(/\bfritadeiras?\s+(?:eletricas?\s+)?sem\s+oleo\b/g, 'airfryer')
  .replace(/\b(laptops?|chromebooks?)\b/g, 'notebook')
  .replace(/\b(televisao|televisoes|televisores?|smart tv)\b/g, 'tv')
  .replace(/\brefrigeradores?\b/g, 'geladeira')
  .replace(/\bsmartphones?\b/g, 'celular')
  .trim();

const productSearchScore = (product: Product, query: string): number => {
  const q = normalizeProductSearch(query);
  if (!q) return 0;
  const title = normalizeProductSearch(product.title);
  const text = normalizeProductSearch([product.title, product.description, product.category, product.ean || '', product.upc || ''].join(' '));
  const singular = (word: string) => word.length > 4 ? word.replace(/s$/, '') : word;
  const words = q.split(' ').filter(word => !['de', 'do', 'da', 'dos', 'das', 'com', 'para', 'e'].includes(word));
  if (!words.length) return -1;
  const matchesWord = (field: string, word: string) => field.split(' ').some(candidate => singular(candidate).startsWith(singular(word)));
  if (!words.every(word => matchesWord(text, word))) return -1;
  let score = words.every(word => matchesWord(title, word)) ? 100 : 10;
  if (title.includes(q)) score += 50;
  if (title.startsWith(q)) score += 30;
  const firstWordIndex = title.indexOf(words[0]);
  if (firstWordIndex > 0 && /\b(pecas?|acessorios?|capas?|filtros?|suportes?|reposicao|forros?|papel|silicone|formas?|bandejas?|cestos?|cabos?|adaptadores?|carregadores?)\b/.test(title.slice(0, firstWordIndex))) score -= 80;
  return score;
};

const PENDING_AFFILIATE_KEY = 'cp_pending_affiliate_product';
export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('Todas as Categorias');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const [catalogOffset, setCatalogOffset] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<string[]>(CATEGORIES);
  const [categoryGroups, setCategoryGroups] = useState<CategoryMenuGroup[]>(CATEGORY_MENU);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [catalogMinPrice, setCatalogMinPrice] = useState(0);
  const [catalogMaxPrice, setCatalogMaxPrice] = useState(300);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadMoreControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchCatalogFacets(controller.signal).then((facets) => {
      if (controller.signal.aborted) return;
      setCategoryOptions(['Todas as Categorias', ...facets.categories]);
      setCategoryGroups(facets.groups);
      setCategoryCounts(facets.categoryCounts);
      const min = Math.floor(facets.priceBounds.min);
      const max = Math.ceil(facets.priceBounds.max);
      if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
        setCatalogMinPrice(min);
        setCatalogMaxPrice(max > min ? max : min + 1);
      }
    }).catch(() => {
      // A vitrine continua utilizável com a lista local se os filtros remotos falharem.
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    loadMoreControllerRef.current?.abort();
    loadMoreControllerRef.current = null;
    setLoadingMore(false);
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError('');
    setProducts([]);
    setCatalogOffset(0);
    setCatalogHasMore(false);
    const loadFirstPage = async () => {
      try {
        const page = await fetchAffiliateCatalog(0, controller.signal, {
          category: selectedCategory,
          query: debouncedSearchQuery,
        });
        if (controller.signal.aborted) return;
        setProducts(page.products);
        setCatalogTotal(page.total);
        setCatalogOffset(CATALOG_PAGE_SIZE);
        setCatalogHasMore(page.hasMore);
      } catch (error) {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : 'Não foi possível carregar a vitrine.');
        }
      } finally {
        if (!controller.signal.aborted) setCatalogLoading(false);
      }
    };
    void loadFirstPage();
    return () => controller.abort();
  }, [catalogRetry, selectedCategory, debouncedSearchQuery]);


  const { user: sessionUser, loading, logout } = useAuth();
  const user: User | null = sessionUser ? mapApiUser(sessionUser) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const tabPaths: Record<string, string> = { home: '/', achadinhos: '/achadinhos', vendedores: '/lojas', pedidos: '/pedidos', favoritos: '/favoritos' };
  const routeTabs: Record<string, string> = { '/': 'home', '/achadinhos': 'achadinhos', '/lojas': 'vendedores', '/vender': 'vendedores', '/pedidos': 'pedidos', '/favoritos': 'favoritos' };
  const activeTab = routeTabs[location.pathname] || 'home';
  const setActiveTab = (tab: string) => navigate(tabPaths[tab] || '/');

  // Cart state
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('cp_cart');
    return saved ? JSON.parse(saved) : [];
  });

  // Orders state
  const [orders, setOrders] = useState<Order[]>(() => {
    const saved = localStorage.getItem('cp_orders');
    return saved ? JSON.parse(saved) : [];
  });

  // Price Alerts state
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => {
    const saved = localStorage.getItem('cp_price_alerts');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return [];
      }
    }
    return [];
  });

  // Wishlist state (persisted in LocalStorage)
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('cp_wishlist');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return [];
      }
    }
    return [];
  });

  // Navigation & Filters


  const [priceRange, setPriceRange] = useState<[number, number]>([0, 300]);

  useEffect(() => {
    setPriceRange([catalogMinPrice, catalogMaxPrice]);
  }, [catalogMinPrice, catalogMaxPrice]);

  // Modals
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [affiliateProduct, setAffiliateProduct] = useState<Product | null>(null);
  const isAuthOpen = !loading && (['/login', '/cadastro'].includes(location.pathname) || (!user && ['/conta', '/vendedor', '/admin/comerciantes'].includes(location.pathname)));
  const setIsAuthOpen = (open: boolean) => navigate(open ? '/login' : '/');
  const isCartOpen = location.pathname === '/sacola';
  const setIsCartOpen = (open: boolean) => navigate(open ? '/sacola' : '/');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [merchantPlan, setMerchantPlan] = useState<SellerPlan | null>(null);
  const isSellerDashboardOpen = location.pathname === '/vendedor';
  const isAdminReviewOpen = location.pathname === '/admin/comerciantes';
  const setIsSellerDashboardOpen = (open: boolean) => navigate(open ? '/vendedor' : '/lojas');
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);

  useEffect(() => {
    if (!user || loading || affiliateProduct) return;
    const pendingValue = sessionStorage.getItem(PENDING_AFFILIATE_KEY);
    if (!pendingValue) return;
    let storedProduct: Product | null = null;
    try {
      const parsed = JSON.parse(pendingValue) as Product;
      if (parsed && typeof parsed.id === 'string' && typeof parsed.title === 'string' && typeof parsed.affiliateUrl === 'string') {
        storedProduct = parsed;
      }
    } catch {
      sessionStorage.removeItem(PENDING_AFFILIATE_KEY);
      return;
    }
    const pendingProduct = products.find((product) => product.id === storedProduct?.id) || storedProduct;
    if (pendingProduct) {
      sessionStorage.removeItem(PENDING_AFFILIATE_KEY);
      setAffiliateProduct(pendingProduct);
    }
  }, [user, loading, products, affiliateProduct]);

  // Direct product URL deep-linking support (?produto=... or #produto=...)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const prodParam =
      searchParams.get('produto') ||
      searchParams.get('p') ||
      window.location.hash.replace('#produto=', '').replace('#produto-', '').replace('#p=', '');

    if (!prodParam) return;
    const match = products.find((product) => product.id === prodParam);
    if (match) {
      setSelectedProduct(match);
      return;
    }
    if (catalogLoading) return;

    const controller = new AbortController();
    void fetchAffiliateProductById(prodParam, controller.signal)
      .then((product) => {
        if (!controller.signal.aborted && product) setSelectedProduct(product);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [products, catalogLoading]);

  // Keep URL search parameters updated when modal is opened or closed
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (selectedProduct) {
        url.searchParams.set('produto', selectedProduct.id);
        window.history.replaceState(window.history.state, '', url.toString());
      } else if (!catalogLoading && products.length > 0 && url.searchParams.has('produto')) {
        url.searchParams.delete('produto');
        window.history.replaceState(window.history.state, '', url.toString());
      }
    } catch {
      // safe fallback if in restricted iframe
    }
  }, [selectedProduct]);

  useEffect(() => {
    localStorage.setItem('cp_cart', JSON.stringify(cartItems));
  }, [cartItems]);

  useEffect(() => {
    localStorage.setItem('cp_orders', JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem('cp_price_alerts', JSON.stringify(priceAlerts));
  }, [priceAlerts]);

  useEffect(() => {
    localStorage.setItem('cp_wishlist', JSON.stringify(wishlistIds));
  }, [wishlistIds]);

  // Keep priceAlerts synchronized with actual product catalog prices
  useEffect(() => {
    setPriceAlerts((prev) => {
      let changed = false;
      const updated = prev.map((alert) => {
        const prod = products.find((p) => p.id === alert.productId);
        if (prod) {
          const isTriggered = prod.price <= alert.targetPrice;
          if (
            alert.currentPrice !== prod.price ||
            alert.isTriggered !== isTriggered ||
            alert.productTitle !== prod.title
          ) {
            changed = true;
            return {
              ...alert,
              currentPrice: prod.price,
              productTitle: prod.title,
              productImage: prod.images[0] || alert.productImage,
              isTriggered
            };
          }
        }
        return alert;
      });
      return changed ? updated : prev;
    });
  }, [products]);

  // Price Alert Actions
  const handleSavePriceAlert = (productId: string, targetPrice: number) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;

    const isTriggered = prod.price <= targetPrice;

    setPriceAlerts((prev) => {
      const existingIndex = prev.findIndex((a) => a.productId === productId);
      const newAlert: PriceAlert = {
        id: existingIndex >= 0 ? prev[existingIndex].id : `alert-${Date.now()}`,
        productId,
        productTitle: prod.title,
        productImage: prod.images[0] || '',
        targetPrice,
        currentPrice: prod.price,
        initialPrice: existingIndex >= 0 ? prev[existingIndex].initialPrice : prod.price,
        createdAt: new Date().toISOString(),
        isTriggered
      };

      if (existingIndex >= 0) {
        const copy = [...prev];
        copy[existingIndex] = newAlert;
        return copy;
      }
      return [newAlert, ...prev];
    });

    if (isTriggered) {
      launchConfetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.2 }
      });
    }
  };

  const handleRemovePriceAlert = (productId: string) => {
    setPriceAlerts((prev) => prev.filter((a) => a.productId !== productId));
  };

  // Customer Review & 1-5 Star Evaluation Action
  const handleAddReview = (
    productId: string,
    review: { rating: number; comment: string; authorName: string }
  ) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === productId) {
          const currentReviews =
            p.reviews && p.reviews.length > 0
              ? p.reviews
              : getOrGenerateReviews(p.id, p.title, p.rating);

          const newReview: ProductReview = {
            id: `rev-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            productId,
            authorName: review.authorName || 'Cliente Verificado',
            rating: review.rating,
            comment: review.comment,
            date: new Date().toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric'
            }),
            verifiedPurchase: true,
            likes: 0
          };

          const updatedReviews = [newReview, ...currentReviews];
          const prevTotal = p.rating * p.reviewCount;
          const newReviewCount = p.reviewCount + 1;
          const newRating = Number(((prevTotal + review.rating) / newReviewCount).toFixed(1));

          const updatedProduct: Product = {
            ...p,
            rating: newRating,
            reviewCount: newReviewCount,
            reviews: updatedReviews
          };

          if (selectedProduct && selectedProduct.id === productId) {
            setSelectedProduct(updatedProduct);
          }

          return updatedProduct;
        }
        return p;
      })
    );
  };

  // Wishlist Actions
  const handleToggleFavorite = (product: Product) => {
    setWishlistIds((prev) => {
      const isAlreadyFavorite = prev.includes(product.id);
      if (isAlreadyFavorite) {
        return prev.filter((id) => id !== product.id);
      } else {
        try {
          launchConfetti({
            particleCount: 30,
            spread: 45,
            origin: { y: 0.8 },
            colors: ['#f43f5e', '#fb7185', '#fda4af', '#0d9488']
          });
        } catch {
          // safe fallback
        }
        return [...prev, product.id];
      }
    });
  };

  const handleClearWishlist = () => {
    setWishlistIds([]);
  };

  const handleAddAllWishlistToCart = (items: Product[]) => {
    items.forEach((item) => {
      handleAddToCart(item, 1);
    });
    setIsCartOpen(true);
  };

  // Cart actions
  const handleAddToCart = (product: Product, quantity = 1) => {
    if (product.platform !== "parceiro") { setAffiliateProduct(product); return; }
    setCartItems((prev) => {
      const sellerId = product.seller?.id;
      const currentSellerIds = new Set(prev.map((item) => item.product.seller?.id).filter(Boolean));
      if (sellerId && currentSellerIds.size > 0 && !currentSellerIds.has(sellerId)) {
        alert('Finalize ou remova os itens atuais antes de comprar de outro vendedor. Cada pedido usa um vendedor por vez.');
        return prev;
      }
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [...prev, { product, quantity }];
    });
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (productId: string, quantity: number) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleAffiliateClick = (product: Product) => {
    if (!product.affiliateUrl || loading) return;
    if (!user) {
      sessionStorage.setItem(PENDING_AFFILIATE_KEY, JSON.stringify(product));
      setAffiliateProduct(null);
      setSelectedProduct(null);
      navigate('/cadastro');
      return;
    }
    setAffiliateProduct(product);
  };

  const handleBuyNow = (product: Product) => {
    if (product.platform !== "parceiro") { handleAffiliateClick(product); return; }
    handleAddToCart(product, 1);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  // Checkout & Payment completion
  const handlePaymentComplete = (newOrder: Order) => {
    setOrders((prev) => [newOrder, ...prev]);
    setCartItems([]);
  };

  // Seller plan subscription
  const handleSubscribePlan = (plan: SellerPlan) => {
    setMerchantPlan(plan);
  };

  const handleAddNewProduct = (newProd: Product) => {
    setProducts((prev) => [newProd, ...prev]);
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const hasSearch = searchQuery.trim().length > 0;
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (query.trim()) {
      setSelectedCategory('Todas as Categorias');
      if (!searchQuery.trim() || selectedCategory !== 'Todas as Categorias') {
        setPriceRange([catalogMinPrice, catalogMaxPrice]);
      }
      if (activeTab !== 'home') setActiveTab('home');
    }
  };
  const handleSearchSubmit = () => {
    handleSearchChange(searchQuery.trim());
    if (searchQuery.trim()) requestAnimationFrame(() =>
      document.getElementById('catalog-search-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    );
  };

  const filteredProducts = useMemo(() => products.filter((product) =>
    product.price >= priceRange[0] &&
    product.price <= priceRange[1]
  ), [products, priceRange]);
  const visibleFilteredProducts = filteredProducts;

  const loadMoreProducts = useCallback(async () => {
    if (!catalogHasMore || catalogLoading || loadMoreControllerRef.current) return;
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    setLoadingMore(true);
    try {
      const page = await fetchAffiliateCatalog(catalogOffset, controller.signal, {
        category: selectedCategory,
        query: debouncedSearchQuery,
      });
      if (controller.signal.aborted) return;
      setProducts((current) => {
        const existingIds = new Set(current.map((product) => product.id));
        return [...current, ...page.products.filter((product) => !existingIds.has(product.id))];
      });
      setCatalogTotal(page.total);
      setCatalogOffset((current) => current + CATALOG_PAGE_SIZE);
      setCatalogHasMore(page.hasMore);
      setCatalogError('');
    } catch (error) {
      if (!controller.signal.aborted) {
        setCatalogError(error instanceof Error ? error.message : 'Não foi possível carregar mais produtos.');
      }
    } finally {
      if (loadMoreControllerRef.current === controller) {
        loadMoreControllerRef.current = null;
        setLoadingMore(false);
      }
    }
  }, [catalogHasMore, catalogLoading, catalogOffset, selectedCategory, debouncedSearchQuery]);

  useEffect(() => {
    if (!catalogHasMore || !loadMoreRef.current || !['home', 'achadinhos'].includes(activeTab)) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreProducts();
    }, { rootMargin: '500px 0px' });
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [catalogHasMore, loadMoreProducts, activeTab]);
  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 selection:bg-teal-100 selection:text-teal-900">
      {/* Mobile PWA Install Announcement Banner */}
      <PWAInstallButton variant="banner" />

      {/* Primary Header */}
      <Navbar
        user={user}
        cartItems={cartItems}
        favoritesCount={wishlistIds.length}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab as any);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenSellerDashboard={() => setIsSellerDashboardOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        onSearchSubmit={handleSearchSubmit}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          setSelectedCategory(cat);
          setSearchQuery('');
          setPriceRange([catalogMinPrice, catalogMaxPrice]);
          setActiveTab('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onLogout={() => { logout(); navigate('/'); }}
        priceAlerts={priceAlerts}
        onOpenProductDetail={(prodId) => {
          const p = products.find((prod) => prod.id === prodId);
          if (p) setSelectedProduct(p);
        }}
        onRemovePriceAlert={handleRemovePriceAlert}
        onOpenBarcodeScanner={() => setIsBarcodeScannerOpen(true)}
        favorites={products.filter((p) => wishlistIds.includes(p.id))}
        ordersCount={orders.length}
        categoryCounts={categoryCounts}
        categoryOptions={categoryOptions}
        categoryGroups={categoryGroups}
      />

      {/* Main Content Area */}
      <main className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* TAB 1: HOME */}
        {activeTab === 'home' && (
          <div className="space-y-8">
            {hasSearch || selectedCategory !== 'Todas as Categorias' ? (
              <section id="catalog-search-results" className="max-w-7xl mx-auto w-full px-4 py-8 space-y-5 scroll-mt-56" aria-live="polite">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 font-display">
                      {hasSearch ? `Resultados para “${searchQuery.trim()}”` : selectedCategory}
                    </h1>
                    <p className="text-sm text-neutral-500">
                      {filteredProducts.length} carregados de {catalogTotal.toLocaleString('pt-BR')} produtos
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setSearchQuery(''); setSelectedCategory('Todas as Categorias'); }}
                    className="self-start sm:self-auto px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                  >
                    Ver todas as ofertas
                  </button>
                </div>
                {catalogLoading && <p role="status" className="p-4 text-teal-800">Carregando produtos da vitrine…</p>}
                {catalogError && <div role="alert" className="p-4 bg-amber-50 rounded-xl">
                  <p>{catalogError}</p><button className="underline font-bold" onClick={() => selectedCategory === 'Todas as Categorias' ? setCatalogRetry(n => n + 1) : setCatalogRetry(n => n + 1)}>Tentar novamente</button>
                </div>}
                {filteredProducts.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                    {visibleFilteredProducts.map((p, index) => (
                      <React.Fragment key={p.id}>
                        <LazyBoundary><ProductCard
                          product={p}
                          isFavorite={wishlistIds.includes(p.id)}
                          onToggleFavorite={handleToggleFavorite}
                          onAddToCart={handleAddToCart}
                          onViewDetails={setSelectedProduct}
                          onDirectAffiliateClick={handleAffiliateClick}
                        /></LazyBoundary>
                        {index === Math.min(3, visibleFilteredProducts.length - 1) && (
                          <LazyBoundary><ProductVideoShowcase products={visibleFilteredProducts} onViewDetails={setSelectedProduct} /></LazyBoundary>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                ) : !catalogLoading && !catalogError ? (
                  <div className="py-12 px-4 text-center bg-white rounded-2xl border border-neutral-200 shadow-xs space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                      <SlidersHorizontal size={28} />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-neutral-800">{hasSearch ? `Nenhum produto encontrado para “${searchQuery.trim()}”` : `Ainda não há produtos em ${selectedCategory}`}</h2>
                      <p className="text-sm text-neutral-500 mt-1">{hasSearch ? 'Tente outro nome, marca ou modelo do produto.' : 'Escolha outra categoria para ver ofertas disponíveis.'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('Todas as Categorias')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                    >
                      Ver todas as ofertas
                    </button>
                  </div>
                ) : null}

              </section>
            ) : (
              <>
            {/* Hero Banner */}
            <LazyBoundary><HeroBanner
              onExploreAchadinhos={() => {
                setActiveTab('achadinhos');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onExploreVendedores={() => {
                setActiveTab('vendedores');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSelectTag={(tag) => {
                handleSearchChange(tag);
              }}
            /></LazyBoundary>

            <DeferredRender minHeight={260}><LazyBoundary><FeaturedCategories
              onSelectCategory={(category) => {
                setSelectedCategory(category);
                setSearchQuery('');
                setPriceRange([catalogMinPrice, catalogMaxPrice]);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              categoryCounts={categoryCounts}
              onExploreAchadinhos={() => { setActiveTab('achadinhos'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              onExploreSellers={() => { setActiveTab('vendedores'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            /></LazyBoundary></DeferredRender>

            <DeferredRender minHeight={280}><LazyBoundary><FlashDealsWidget
              products={products}
              onViewDetails={setSelectedProduct}
              onAffiliateClick={handleAffiliateClick}
              onAddToCart={handleAddToCart}
            /></LazyBoundary></DeferredRender>

            <DeferredRender minHeight={220}><LazyBoundary><BrandStories
              onSelectCategory={(category) => {
                setSelectedCategory(category);
                setSearchQuery('');
                setPriceRange([catalogMinPrice, catalogMaxPrice]);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            /></LazyBoundary></DeferredRender>

            {/* Fixed Section: "Achadinhos do Dia" */}
            <DeferredRender minHeight={520}>
              <LazyBoundary><AchadinhosSection
                products={products}
                onAddToCart={handleAddToCart}
                onViewDetails={setSelectedProduct}
                onAffiliateClick={handleAffiliateClick}
                wishlistIds={wishlistIds}
                onToggleFavorite={handleToggleFavorite}
              /></LazyBoundary>
            </DeferredRender>

            {/* Marketplace Próprio / Comerciantes Parceiros Section */}
            <DeferredRender minHeight={520}>
              <LazyBoundary><SellerSection
                products={products}
                user={user}
                onSubscribePlan={handleSubscribePlan}
                onOpenDashboard={() => setIsSellerDashboardOpen(true)}
                onAddToCart={handleAddToCart}
                onViewDetails={setSelectedProduct}
                wishlistIds={wishlistIds}
                onToggleFavorite={handleToggleFavorite}
              /></LazyBoundary>
            </DeferredRender>

            {/* General Products Catalog Grid */}
            <section className="py-8 max-w-7xl mx-auto px-4 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 pb-3">
                <div>
                  <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 font-display">
                    Catálogo Completo • {selectedCategory}
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Carregados {filteredProducts.length} de {catalogTotal.toLocaleString('pt-BR')} produtos
                    {(priceRange[0] > catalogMinPrice || priceRange[1] < catalogMaxPrice) && (
                      <span className="text-teal-700 font-semibold ml-1">
                        entre {formatCurrency(priceRange[0])} e {formatCurrency(priceRange[1])}
                      </span>
                    )}
                  </p>
                </div>

                {/* Category Pills Slider */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
                  {categoryOptions.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`text-xs px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-teal-700 text-white font-bold'
                          : 'bg-white hover:bg-neutral-100 text-neutral-600 border border-neutral-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price Range Slider Filter */}
              <LazyBoundary><PriceRangeSlider
                min={catalogMinPrice}
                max={catalogMaxPrice}
                value={priceRange}
                onChange={setPriceRange}
                onReset={() => setPriceRange([catalogMinPrice, catalogMaxPrice])}
                matchingCount={filteredProducts.length}
              /></LazyBoundary>

              <div className="space-y-4">
              {catalogLoading && <p role="status" className="p-4 text-teal-800">Carregando produtos da vitrine…</p>}
              {catalogError && <div role="alert" className="p-4 bg-amber-50 rounded-xl">
                <p>{catalogError}</p><button className="underline font-bold" onClick={() => selectedCategory === 'Todas as Categorias' ? setCatalogRetry(n => n + 1) : setSelectedCategory(selectedCategory)}>Tentar novamente</button>
              </div>}
              {/* Grid or Empty State */}
              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                  {visibleFilteredProducts.map((p, index) => (
                    <React.Fragment key={p.id}>
                      <LazyBoundary><ProductCard
                        product={p}
                        isFavorite={wishlistIds.includes(p.id)}
                        onToggleFavorite={handleToggleFavorite}
                        onAddToCart={handleAddToCart}
                        onViewDetails={setSelectedProduct}
                        onDirectAffiliateClick={handleAffiliateClick}
                      /></LazyBoundary>
                      {index === Math.min(3, visibleFilteredProducts.length - 1) && (
                        <LazyBoundary><ProductVideoShowcase products={visibleFilteredProducts} onViewDetails={setSelectedProduct} /></LazyBoundary>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              ) : !catalogLoading && !catalogError ? (
                <div className="py-12 px-4 text-center bg-white rounded-2xl border border-neutral-200 shadow-xs space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                    <SlidersHorizontal size={28} />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-neutral-800">
                      Nenhum produto encontrado nesta faixa de preço
                    </h4>
                    <p className="text-xs text-neutral-500 max-w-md mx-auto mt-1">
                      Não há itens entre {formatCurrency(priceRange[0])} e {formatCurrency(priceRange[1])} para {selectedCategory}. Experimente ajustar os valores no controle deslizante.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPriceRange([catalogMinPrice, catalogMaxPrice])}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <RotateCcw size={14} />
                    <span>Resetar faixa de preço ({formatCurrency(catalogMinPrice)} a {formatCurrency(catalogMaxPrice)})</span>
                  </button>
                </div>
              ) : null}
              </div>
            </section>
              </>
            )}
          </div>
        )}

        {/* TAB 2: DEDICATED ACHADINHOS PAGE (/achadinhos) */}
        {activeTab === 'achadinhos' && (
          <div className="py-2">
            <LazyBoundary><AchadinhosSection
              products={products}
              onAddToCart={handleAddToCart}
              onViewDetails={setSelectedProduct}
              onAffiliateClick={handleAffiliateClick}
              isDedicatedPage={true}
              wishlistIds={wishlistIds}
              onToggleFavorite={handleToggleFavorite}
            /></LazyBoundary>
          </div>
        )}

        {/* TAB 3: DEDICATED SELLERS PAGE */}
        {activeTab === 'vendedores' && (
          <div className="py-2">
            <LazyBoundary><SellerSection
              isDedicatedPage={true}
              products={products}
              user={user}
              onSubscribePlan={handleSubscribePlan}
              onOpenDashboard={() => setIsSellerDashboardOpen(true)}
              onAddToCart={handleAddToCart}
              onViewDetails={setSelectedProduct}
              wishlistIds={wishlistIds}
              onToggleFavorite={handleToggleFavorite}
            /></LazyBoundary>
          </div>
        )}

        {/* TAB 4: MY ORDERS & TRACKING */}
        {activeTab === 'pedidos' && (
          <LazyBoundary><OrdersView
            orders={orders}
            onExploreProducts={() => setActiveTab('home')}
          /></LazyBoundary>
        )}

        {/* TAB 5: WISHLIST / MEUS FAVORITOS */}
        {activeTab === 'favoritos' && (
          <LazyBoundary><WishlistView
            favorites={products.filter((p) => wishlistIds.includes(p.id))}
            onToggleFavorite={handleToggleFavorite}
            onClearFavorites={handleClearWishlist}
            onAddToCart={handleAddToCart}
            onAddAllToCart={handleAddAllWishlistToCart}
            onViewDetails={setSelectedProduct}
            onDirectAffiliateClick={handleAffiliateClick}
            onExploreProducts={() => {
              setActiveTab('achadinhos');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          /></LazyBoundary>
        )}
      </main>

      {['home', 'achadinhos'].includes(activeTab) && (
        <div ref={loadMoreRef} className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-center px-4 pb-6" aria-live="polite">
          {loadingMore ? (
            <p role="status" className="text-sm font-semibold text-teal-800">Carregando mais produtos…</p>
          ) : catalogHasMore ? (
            <button type="button" onClick={() => void loadMoreProducts()} className="rounded-xl border border-teal-200 bg-white px-5 py-2.5 text-sm font-bold text-teal-800 shadow-sm transition hover:bg-teal-50">
              Role para carregar mais ou clique aqui
            </button>
          ) : null}
        </div>
      )}

      {/* Primary Footer */}
      <Footer
        onSelectTab={(tab) => {
          setActiveTab(tab as any);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenSellerSection={() => {
          setActiveTab('vendedores');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Floating PROMETHEUS */}
      <LazyBoundary>
        <PrometheusChat
          products={products}
          user={user}
          onSelectProduct={setSelectedProduct}
          mockMode={false}
        />
      </LazyBoundary>

      {/* Product Detail Modal */}
      {selectedProduct?.catalogSource === 'api' && (
        <LazyBoundary><CatalogProductDetail
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onAffiliateClick={(product) => {
            setSelectedProduct(null);
            handleAffiliateClick(product);
          }}
        /></LazyBoundary>
      )}
      {selectedProduct && selectedProduct.catalogSource !== 'api' && (
        <LazyBoundary><ProductDetailModal
          product={
            products.find((p) => p.id === selectedProduct.id) || selectedProduct
          }
          onClose={() => setSelectedProduct(null)}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
          onAffiliateRedirect={(prod) => {
            setSelectedProduct(null);
            handleAffiliateClick(prod);
          }}
          priceAlerts={priceAlerts}
          onSavePriceAlert={handleSavePriceAlert}
          onRemovePriceAlert={handleRemovePriceAlert}
          onAddReview={handleAddReview}
          currentUserName={user?.name}
          isFavorite={wishlistIds.includes(selectedProduct.id)}
          onToggleFavorite={handleToggleFavorite}
        /></LazyBoundary>
      )}

      {/* Affiliate Transparency Redirect Modal */}
      {affiliateProduct && (
        <LazyBoundary><AffiliateModal
          product={affiliateProduct}
          onClose={() => setAffiliateProduct(null)}
          onOpenStore={resolveAffiliateRedirect}
        /></LazyBoundary>
      )}

      {/* Cart Drawer */}
      {isCartOpen && <LazyBoundary><CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveFromCart}
        onCheckout={() => setIsCheckoutOpen(true)}
      /></LazyBoundary>}

      {/* Integrated Checkout Modal (Mercado Pago / Pix / Cartão / Boleto) */}
      {isCheckoutOpen && (
        <LazyBoundary><CheckoutModal
          isOpen={isCheckoutOpen}
          onClose={() => setIsCheckoutOpen(false)}
          items={cartItems}
          user={user}
          onPaymentComplete={handlePaymentComplete}
          onRequireAuth={() => setIsAuthOpen(true)}
        /></LazyBoundary>
      )}

      {merchantPlan !== null && <LazyBoundary><MerchantRegistrationModal
        isOpen={merchantPlan !== null}
        plan={merchantPlan}
        user={user}
        onClose={() => setMerchantPlan(null)}
      /></LazyBoundary>}

      {isAdminReviewOpen && Boolean(user) && <LazyBoundary><MerchantApplicationsAdmin
        isOpen={isAdminReviewOpen && Boolean(user)}
        onClose={() => navigate('/')}
      /></LazyBoundary>}

      {/* Two-layer Auth Modal (KYC Facial Biometrics + SMS) */}
      {isAuthOpen && (
        <LazyBoundary><AuthModal
          isOpen={isAuthOpen}
          onClose={() => {
            sessionStorage.removeItem(PENDING_AFFILIATE_KEY);
            setSelectedProduct(null);
            setIsAuthOpen(false);
          }}
          initialMode={location.pathname === '/cadastro' ? 'signup' : 'login'}
          message={sessionStorage.getItem(PENDING_AFFILIATE_KEY)
            ? 'Entre ou crie sua conta para liberar esta oferta e continuar para a loja parceira.'
            : undefined}
          onSuccess={() => {
            if (!['/conta', '/vendedor', '/admin/comerciantes'].includes(location.pathname)) navigate('/');
          }}
        /></LazyBoundary>
      )}

      {/* Barcode Scanner Modal (EAN/UPC Camera Reader) */}
      {isBarcodeScannerOpen && (
        <LazyBoundary><BarcodeScannerModal
          isOpen={isBarcodeScannerOpen}
          onClose={() => setIsBarcodeScannerOpen(false)}
          products={products}
          onProductFound={(product) => {
            setSelectedProduct(product);
          }}
          onManualSearch={(code) => {
            handleSearchChange(code);
            setActiveTab('home');
          }}
        /></LazyBoundary>
      )}

      {/* Partner Seller Dashboard */}
      {isSellerDashboardOpen && user && (
        <LazyBoundary><SellerDashboard
          isOpen={isSellerDashboardOpen}
          onClose={() => setIsSellerDashboardOpen(false)}
          user={user}
          products={products}
          onAddNewProduct={handleAddNewProduct}
          onDeleteProduct={handleDeleteProduct}
        /></LazyBoundary>
      )}
    </div>
  );
}


