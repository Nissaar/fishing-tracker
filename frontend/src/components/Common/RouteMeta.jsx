import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_URL = 'https://www.nulapess.app';

const ROUTE_META = {
  '/': {
    title: 'Nulapess (Fishing Tracker Pro) — Mauritius Fishing Tides, Weather & Catch Log',
    description:
      'Free Mauritius fishing tracker with live Port Louis tide forecasts, marine weather, solunar activity ratings, catch logs, fishing events, and angler leaderboards.',
    indexable: true,
  },
  '/about': {
    title: 'About Nulapess (Fishing Tracker Pro) — Mauritius Fishing Community',
    description:
      'Learn about Nulapess, the free fishing tracker, tide forecast, and catch logging app built for anglers in Mauritius.',
    indexable: true,
  },
  '/data-sources': {
    title: 'Data Sources — Nulapess Mauritius Fishing Conditions',
    description:
      'Explore the marine weather, tide, astronomical, and solunar data sources powering Nulapess fishing forecasts for Mauritius.',
    indexable: true,
  },
  '/contact': {
    title: 'Contact Nulapess — Mauritius Fishing Tracker',
    description: 'Get in touch with the Nulapess team for feedback, questions, or Mauritius fishing event submissions.',
    indexable: true,
  },
  '/privacy': {
    title: 'Privacy Policy — Nulapess',
    description: 'How Nulapess handles account details, fishing logs, and privacy.',
    indexable: true,
  },
};

function setMetaTag(name, content) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export default function RouteMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[pathname];
    if (meta) {
      document.title = meta.title;
      setMetaTag('description', meta.description);
      setMetaTag('robots', 'index, follow');
      setCanonical(`${SITE_URL}${pathname === '/' ? '/' : pathname}`);
    } else {
      document.title = 'Nulapess — Fishing Tracker Pro';
      setMetaTag('robots', 'noindex, nofollow');
      setCanonical(`${SITE_URL}/`);
    }
  }, [pathname]);

  return null;
}
