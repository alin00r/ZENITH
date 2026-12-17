import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { Product } from '@core/models/catalog.model';
import { productImage } from '@shared/utils/product-image';

export const SITE_URL = 'https://www.zenithperfume.com';
export const BRAND = 'Zenith Perfume';
export const BRAND_AR = 'زينيث للعطور';
const DEFAULT_IMAGE = '/assets/hero.webp';

export interface SeoData {
  title?: string;
  description?: string;
  /** Path for the canonical URL; defaults to the current path without query or hash. */
  path?: string;
  image?: string;
  noindex?: boolean;
  type?: 'website' | 'product';
  jsonLd?: object | null;
}

export const DEFAULT_SEO: Required<Pick<SeoData, 'title' | 'description'>> = {
  title: `${BRAND} | ${BRAND_AR} – عطرك بصمتك`,
  description:
    'زينيث للعطور Zenith Perfume: عطور ومسك فاخرة بثبات عالي، مستوحاة من أشهر الروائح العالمية، بتوصيل لكل محافظات مصر. اختار بصمتك.',
};

/**
 * Keeps <title>, description, canonical, Open Graph and JSON-LD in step with the route.
 * Routes declare `data: { seo: SeoData }`; pages with loaded data (product) call `set` again.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private title = inject(Title);
  private meta = inject(Meta);
  private doc = inject(DOCUMENT);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  init() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let r = this.route.snapshot;
      let seo: SeoData | 'manual' | undefined;
      while (r) {
        seo = (r.data['seo'] as SeoData | 'manual' | undefined) ?? seo;
        r = r.firstChild!;
      }
      // 'manual' pages (product) set their own tags once their data has loaded.
      if (seo !== 'manual') this.set(seo ?? {});
    });
  }

  set(data: SeoData) {
    const title = data.title ? `${data.title} | ${BRAND}` : DEFAULT_SEO.title;
    const description = data.description || DEFAULT_SEO.description;
    const path = data.path ?? this.router.url.split(/[?#]/)[0];
    const url = SITE_URL + (path === '/' ? '/' : path.replace(/\/$/, ''));
    const image = absolute(data.image || DEFAULT_IMAGE);

    this.title.setTitle(title);
    this.tag('name', 'description', description);
    this.tag(
      'name',
      'robots',
      data.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    );
    this.tag('property', 'og:site_name', BRAND);
    this.tag('property', 'og:type', data.type || 'website');
    this.tag('property', 'og:title', title);
    this.tag('property', 'og:description', description);
    this.tag('property', 'og:url', url);
    this.tag('property', 'og:image', image);
    this.tag('property', 'og:locale', 'ar_EG');
    this.tag('name', 'twitter:card', 'summary_large_image');
    this.tag('name', 'twitter:title', title);
    this.tag('name', 'twitter:description', description);
    this.tag('name', 'twitter:image', image);
    this.canonical(data.noindex ? null : url);
    this.jsonLd(data.jsonLd ?? null);
  }

  product(p: Product) {
    const path = `/product/${p.slug}`;
    const image = absolute(productImage(p));
    const prices = p.variants.filter((v) => v.active).map((v) => v.price);
    const low = prices.length ? Math.min(...prices) : p.from_price;
    const inStock = p.variants.some((v) => v.active && v.available_stock > 0);
    const inspired = p.inspired_by_ar || p.inspired_by_en;
    const body = p.description_ar || p.description_en || '';
    const description = clip(
      `${p.name_ar} ${p.name_en} من زينيث للعطور` +
        (inspired && !body.includes(inspired) ? ` – مستوحى من ${inspired}` : '') +
        `. ${body}`,
    );
    this.set({
      title: `${p.name_en} – ${p.name_ar}`,
      description,
      path,
      image,
      type: 'product',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: `${p.name_en} | ${p.name_ar}`,
        description: p.description_ar || p.description_en || description,
        image: [image],
        sku: p.variants[0]?.sku || p.slug,
        url: SITE_URL + path,
        brand: { '@type': 'Brand', name: BRAND },
        ...(low != null && {
          offers: {
            '@type': 'AggregateOffer',
            priceCurrency: 'EGP',
            lowPrice: (low / 100).toFixed(2),
            highPrice: ((prices.length ? Math.max(...prices) : low) / 100).toFixed(2),
            offerCount: Math.max(prices.length, 1),
            availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            url: SITE_URL + path,
          },
        }),
      },
    });
  }

  private tag(attr: 'name' | 'property', key: string, content: string) {
    this.meta.updateTag({ [attr]: key, content }, `${attr}="${key}"`);
  }

  private canonical(url: string | null) {
    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!url) return link?.remove();
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = url;
  }

  private jsonLd(data: object | null) {
    const id = 'seo-page-jsonld';
    this.doc.getElementById(id)?.remove();
    if (!data) return;
    const script = this.doc.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(data);
    this.doc.head.appendChild(script);
  }
}

function absolute(src: string) {
  return /^https?:\/\//.test(src) ? src : SITE_URL + (src.startsWith('/') ? src : `/${src}`);
}

function clip(text: string, max = 160) {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}
