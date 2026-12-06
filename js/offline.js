/* Registers the offline shell worker where the browser allows it. */
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* the app still works without it */ });
  });
}
