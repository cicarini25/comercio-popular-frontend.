import React, { useState, useEffect } from 'react';
import {
  Flame,
  Clock,
  ExternalLink,
  Sparkles,
  Filter,
  Check,
  Share2,
  TrendingDown,
  Percent,
  Layers
} from 'lucide-react';
import { Product } from '../../types';
import { ProductCard } from '../products/ProductCard';
import { ProductVideoShowcase } from '../products/ProductVideoShowcase';
import { PlatformLogo, PlatformId } from '../common/PlatformLogo';

interface AchadinhosSectionProps {
  products: Product[];
  onAddToCart: (product: Product) => void;
  onViewDetails: (product: Product) => void;
  onAffiliateClick: (product: Product) => void;
  isDedicatedPage?: boolean;
  wishlistIds?: string[];
  onToggleFavorite?: (product: Product) => void;
}

export const AchadinhosSection: React.FC<AchadinhosSectionProps> = ({
  products,
  onAddToCart,
  onViewDetails,
  onAffiliateClick,
  isDedicatedPage = false,
  wishlistIds = [],
  onToggleFavorite
}) => {
  // Deal of the Day Countdown Timer
  const [timeLeft, setTimeLeft] = useState({ hours: 7, minutes: 24, seconds: 18 });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 23, minutes: 59, seconds: 59 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Filters for Achadinhos
  const [priceFilter, setPriceFilter] = useState<'all' | 'under30' | 'under50' | 'under100'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [visibleCount, setVisibleCount] = useState(100);

  useEffect(() => {
    setVisibleCount(100);
  }, [priceFilter, platformFilter, minDiscount]);
  // Filtered achadinhos
  const achadinhos = products.filter((p) => {
    if (!p.isAchadinho) return false;
    if (priceFilter === 'under30' && p.price > 30) return false;
    if (priceFilter === 'under50' && p.price > 50) return false;
    if (priceFilter === 'under100' && p.price > 100) return false;
    if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
    if (minDiscount > 0 && (p.discountPercentage || 0) < minDiscount) return false;
    return true;
  });
  const visibleAchadinhos = achadinhos.slice(0, visibleCount);

  return (
    <section id="achadinhos-section" className="py-8">
      <div className="max-w-7xl mx-auto px-4">
        {/* Section Header with Countdown Timer */}
        <div className="bg-gradient-to-r from-coral-900 via-coral-800 to-coral-950 text-white rounded-3xl p-6 sm:p-8 mb-8 shadow-xl relative overflow-hidden">
          {/* Subtle decorative glow */}
          <div className="absolute top-0 right-0 w-80 h-80 bg-coral-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <div className="inline-flex max-w-full items-start gap-2 bg-coral-700/80 text-coral-100 text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wider mb-2">
                <Flame size={14} className="mt-0.5 shrink-0 text-coral-300" />
                <span>Achadinhos do Dia • Curadoria de Redes Sociais</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight font-display">
                Achadinhos em destaque
              </h2>
              <p className="text-sm text-coral-200 mt-1 max-w-xl">
                Produtos selecionados com links de afiliado. Escolha uma oferta e finalize a compra na loja responsável.
              </p>
            </div>

            <p className="max-w-xs text-sm text-coral-100">Preços, frete e disponibilidade devem ser confirmados na loja de destino.</p>
          </div>
        </div>

        {/* Filter Toolbar for Achadinhos */}
        <div className="bg-white p-4 rounded-2xl border border-neutral-200 mb-6 shadow-xs flex flex-wrap items-center justify-between gap-3">
          {/* Price Range Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider mr-1 flex items-center gap-1">
              <TrendingDown size={14} className="text-coral-600" /> Preço:
            </span>
            {[
              { id: 'all', label: 'Todos os preços' },
              { id: 'under30', label: 'Até R$ 30' },
              { id: 'under50', label: 'Até R$ 50' },
              { id: 'under100', label: 'Até R$ 100' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setPriceFilter(tab.id as any)}
                className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  priceFilter === tab.id
                    ? 'bg-coral-600 text-white shadow-2xs'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Platform Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider mr-1 flex items-center gap-1">
              <Layers size={14} /> Plataforma:
            </span>
            {[
              { id: 'all', label: 'Todas' },
              { id: 'shopee', label: 'Shopee' },
              { id: 'mercadolivre', label: 'Mercado Livre' },
              { id: 'amazon', label: 'Amazon' },
              { id: 'aliexpress', label: 'AliExpress' },
              { id: 'shein', label: 'Shein' },
              { id: 'magalu', label: 'Magalu' }
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPlatformFilter(p.id as any)}
                aria-label={p.label}
                title={p.label}
                className={`text-xs font-medium min-h-10 min-w-11 px-2 py-1.5 rounded-xl transition-all cursor-pointer flex items-center justify-center ${
                  platformFilter === p.id
                    ? 'bg-teal-700 text-white font-bold'
                    : 'bg-neutral-50 text-neutral-600 hover:bg-neutral-100 border border-neutral-200'
                }`}
              >
                {p.id === 'all' ? 'Todas' : <PlatformLogo platform={p.id as PlatformId} className="shadow-none" />}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {achadinhos.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-3xl border border-neutral-200">
            <Flame size={36} className="mx-auto text-neutral-400 mb-2" />
            <h3 className="font-bold text-neutral-800 text-base">Nenhum achadinho encontrado para estes filtros</h3>
            <p className="text-xs text-neutral-500 mt-1">
              Tente selecionar &quot;Todos os preços&quot; para visualizar todas as promoções de afiliados.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {visibleAchadinhos.map((product, index) => (
              <React.Fragment key={product.id}>
                <ProductCard
                  product={product}
                  isFavorite={wishlistIds.includes(product.id)}
                  onToggleFavorite={onToggleFavorite}
                  onAddToCart={onAddToCart}
                  onViewDetails={onViewDetails}
                  onDirectAffiliateClick={onAffiliateClick}
                />
                {isDedicatedPage && index === Math.min(3, visibleAchadinhos.length - 1) && (
                  <ProductVideoShowcase products={visibleAchadinhos} onViewDetails={onViewDetails} />
                )}
              </React.Fragment>
            ))}
            {visibleAchadinhos.length < achadinhos.length && (
              <div className="col-span-full flex justify-center pt-2">
                <button type="button" onClick={() => setVisibleCount((current) => current + 100)} className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-800">
                  Mostrar mais achadinhos ({visibleAchadinhos.length} de {achadinhos.length})
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};


