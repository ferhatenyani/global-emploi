/* Pre-paint color-mode hydration. Kept as a static asset so the layout can
 * load it via <script async src>, which React 19 treats as a hoistable
 * Resource — sidesteps the "Encountered a script tag while rendering React
 * component" warning that inline <script> nodes trigger on every locale
 * switch. Storage key must stay in sync with MODE_STORAGE_KEY in
 * apps/web/app/[locale]/_components/theme-provider.tsx. */
(function () {
  try {
    var m = localStorage.getItem('jm:color-mode');
    var dark =
      m === 'dark' ||
      ((m === null || m === 'system') &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (m === 'light') dark = false;
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
