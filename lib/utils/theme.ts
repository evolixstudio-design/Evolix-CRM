export function toggleTheme(): void {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* The current page still changes when storage is unavailable. */ }
  window.dispatchEvent(new Event('evolix:theme'));
}
