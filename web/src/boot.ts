/* Loaded on its own, before the page: takes the loading screen away when the page says so, or after nine seconds whatever happens. */
const open = () => {
  const b = document.getElementById('boot');
  document.documentElement.classList.remove('boot');
  if (b && !b.className) {
    b.className = 'go';
    setTimeout(() => b.remove(), 800);
  }
};
window.__open = open;
setTimeout(open, 9000);
export {};
