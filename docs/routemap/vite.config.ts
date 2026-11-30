import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { DESTINATION_ID, MAP_NODES, NODES_BY_ID } from './src/data/nodes';
import { findRoutesToPerne, formatDistance } from './src/utils/pathfinding';

const BASE = '/contactus/routemap/';

const HEAD: Omit<HtmlTagDescriptor, 'injectTo'>[] = [
  // The contact page is the page for search engines. This one is its map.
  { tag: 'meta', attrs: { name: 'robots', content: 'noindex' } },
  { tag: 'link', attrs: { rel: 'icon', type: 'image/png', href: '/favicon.png' } },
  {
    // Inside the contact page's iframe the visit is already counted by that page
    tag: 'script',
    children:
      'if(window.self===window.top){var s=document.createElement("script");s.src="/js/analytics.js";s.async=true;document.head.appendChild(s)}',
  },
];

const FALLBACK_STYLE = `
#fallback { position: fixed; inset: 0; overflow: auto; padding: 16px; background: #fff; color: #15201a; font: 16px/1.5 system-ui, sans-serif; }
#fallback h1 { margin: 0 0 12px; font-size: 22px; line-height: 1.3; }
#fallback h2 { font-size: 18px; }
#fallback img { display: block; width: 100%; max-width: 900px; height: auto; }
#fallback a { color: #1b5e3f; }
#fallback li { margin-bottom: 8px; }
html.js:not(.map-failed) #fallback, #root:not(:empty) ~ #fallback { display: none; }
html.map-unstyled #root { display: none; }
html.map-unstyled #root ~ #fallback { display: block; }`;

/**
 * Shows the fallback when the map's files fail to load, the map crashes, or nothing has
 * appeared after 10 seconds. The image is in <noscript>, so it is downloaded only then.
 * If the map appears later, CSS hides the fallback again.
 */
const FALLBACK_SCRIPT = `
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  function fail() {
    if (!document.getElementById("fallback")) return document.addEventListener("DOMContentLoaded", fail, { once: true });
    if (document.getElementById("root").hasChildNodes() && !root.classList.contains("map-unstyled")) return;
    root.classList.add("map-failed");
    var image = document.querySelector("#fallback noscript");
    if (image) image.outerHTML = image.textContent;
  }
  window.addEventListener("error", function (e) {
    var url = e.target && (e.target.src || e.target.href);
    if (url && String(url).indexOf("${BASE}assets/") < 0) return;
    if (url && e.target.tagName === "LINK") root.classList.add("map-unstyled");
    setTimeout(fail);
  }, true);
  setTimeout(fail, 10000);
})();`;

function fallbackHtml(): string {
  const places = MAP_NODES.filter((node) => node.id !== DESTINATION_ID).map((node) => {
    const routes = findRoutesToPerne(node.id).map((route) => {
      const via = route.nodeIds.slice(1, -1).map((id) => NODES_BY_ID[id].name);
      return `${formatDistance(route.totalDistanceKm)}${via.length ? ` via ${via.join(', ')}` : ''}`;
    });
    return `<li><strong>${node.name}:</strong> ${routes.join('; or ')}</li>`;
  });
  const perne = NODES_BY_ID[DESTINATION_ID];
  const maps = `https://www.google.com/maps/search/?api=1&amp;query=${perne.lat},${perne.lng}`;
  return `
    <div id="fallback">
      <h1>Route map to ${perne.name}</h1>
      <noscript><a href="${BASE}route-map.webp" target="_blank" rel="noopener"><img src="${BASE}route-map.webp" width="2400" height="1935" alt="Route map to ${perne.name}. The distances and routes are listed below. Opens full size."></a></noscript>
      <p><a href="${maps}" target="_blank" rel="noopener">Open ${perne.shortName} in Google Maps</a></p>
      <h2>Routes and distances to Perne</h2>
      <ul>
        ${places.join('\n        ')}
      </ul>
    </div>`;
}

function sitePage(): Plugin {
  return {
    name: 'site-page',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => ({
        html: html
          // Early in <head>, before the map's files can fail, but after <meta charset>
          .replace('</title>', () => `</title>\n    <style>${FALLBACK_STYLE}\n    </style>\n    <script>${FALLBACK_SCRIPT}\n    </script>`)
          .replace('<div id="root"></div>', () => `<div id="root"></div>${fallbackHtml()}`),
        tags: HEAD.map((tag) => ({ ...tag, injectTo: 'head' as const })),
      }),
    },
  };
}

export default defineConfig({
  plugins: [react(), sitePage()],
  base: BASE,
  build: { outDir: '../../contactus/routemap', emptyOutDir: true },
});
