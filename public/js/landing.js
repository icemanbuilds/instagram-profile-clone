/* Landing: the address box hands the URL to the preview page, which runs the capture. */
(function () {
  'use strict';
  const form = document.getElementById('try');
  const input = document.getElementById('tryUrl');
  const error = document.getElementById('tryError');
  form.addEventListener('submit', e => {
    e.preventDefault();
    try {
      const url = Api.normaliseUrl(input.value);
      location.href = 'profile.html?url=' + encodeURIComponent(url);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      input.focus();
    }
  });
  input.addEventListener('input', () => { error.hidden = true; });
  // Say up front if captures will not work, so nobody waits for nothing.
  Api.health(5000).then(h => {
    if (!h.ok) document.getElementById('tryStatus').textContent = h.error + ' Captures are paused; the sample profile and your own photos still work.';
  });
  addEventListener('scroll', () => document.querySelector('.bar').classList.toggle('scrolled', scrollY > 4), {passive: true});
})();
