/* Hand-drawn 24px line icons. Elements with data-icon get the matching SVG prepended. */
(function () {
  'use strict';
  const P = {
    home: 'M3.5 10.2 12 3.5l8.5 6.7V20a1 1 0 0 1-1 1H15v-6.5H9V21H4.5a1 1 0 0 1-1-1z',
    search: 'M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16 16l5 5',
    reels: 'M3 7.5A4.5 4.5 0 0 1 7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5zM3.4 8h17.2M9.6 3.2 12.3 8M14.8 3.2 17.5 8M10 11.2v6l5-3z',
    create: 'M3 7.5A4.5 4.5 0 0 1 7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5zM12 7.5v9M7.5 12h9',
    bookmark: 'M19.5 21 12 14.6 4.5 21V3.5h15z',
    menu: 'M3.5 5h17M3.5 12h17M3.5 19h17',
    back: 'M15.5 4 7.5 12l8 8',
    chevronLeft: 'M14.5 6 8.5 12l6 6',
    chevronRight: 'M9.5 6l6 6-6 6',
    close: 'M5 5l14 14M19 5 5 19',
    link: 'M10.5 13.5a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7l-1.4 1.4M13.5 10.5a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.4-1.4',
    grid: 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
    tagged: 'M10 18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-5l-2 3zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7.5 15.5c1-2 2.6-3 4.5-3s3.5 1 4.5 3',
    heart: 'M12 20.5S3 15.2 3 8.9A4.6 4.6 0 0 1 7.7 4.3c1.8 0 3.3 1 4.3 2.6 1-1.6 2.5-2.6 4.3-2.6A4.6 4.6 0 0 1 21 8.9c0 6.3-9 11.6-9 11.6z',
    sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
    trash: 'M4 6.5h16M9 6.5V4h6v2.5M6.5 6.5l1 14h9l1-14M10 10v7M14 10v7',
    swap: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
    plus: 'M12 5v14M5 12h14',
    up: 'M12 19V5M6 11l6-6 6 6',
    left: 'M19 12H5M11 6l-6 6 6 6',
    right: 'M5 12h14M13 6l6 6-6 6',
    download: 'M12 3.5v12M7 10.5l5 5 5-5M4.5 20.5h15',
    upload: 'M12 15.5v-12M7 8.5l5-5 5 5M4.5 20.5h15'
  };
  // Filled glyphs used as tile badges, drawn white on photos.
  const F = {
    carousel: '<path d="M8 3h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M4 7v12a2 2 0 0 0 2 2h12" fill="none" stroke="currentColor" stroke-width="2"/>',
    video: '<path d="M3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM18 9.5l3.5-2.3v9.6L18 14.5z"/>',
    reel: '<path fill-rule="evenodd" d="M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zM10 10v6.6l5.5-3.3z"/>'
  };
  function svg(name) {
    if (F[name]) return '<svg viewBox="0 0 24 24" aria-hidden="true" class="glyph" fill="currentColor">' + F[name] + '</svg>';
    if (!P[name]) return '';
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + P[name] + '"/></svg>';
  }
  function hydrate(root) {
    for (const el of (root || document).querySelectorAll('[data-icon]:not([data-icon-done])')) {
      el.insertAdjacentHTML('afterbegin', svg(el.dataset.icon));
      el.dataset.iconDone = '1';
    }
  }
  window.Icons = {svg, hydrate};
  document.addEventListener('DOMContentLoaded', () => hydrate());
})();
