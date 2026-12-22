/**
 * Decided at build time. The GitHub Pages build has no backend and reads public
 * sources from the browser; every other build talks to the API and shows real
 * errors instead of silently switching data sources.
 */
export const BROWSER_MODE = import.meta.env.VITE_DATA_MODE === 'browser';
