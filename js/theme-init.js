// Apply a saved theme before the first paint (see js/ui/theme.js).
// Loaded as a classic, blocking script from <head>: it lives in its own file
// instead of inline so the Content Security Policy can forbid inline scripts.
try {
  const theme = localStorage.getItem('network-toolkit.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch (e) { /* storage disabled: follow the system theme */ }
