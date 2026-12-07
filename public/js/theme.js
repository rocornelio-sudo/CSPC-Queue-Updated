
/* Apply the saved theme before the first page paint. */
(function () {
  document.documentElement.className += ' js';

  try {
    var theme = localStorage.getItem('cspc-theme');

    if (theme !== 'light' && theme !== 'dark') {
      theme = 'light';
      localStorage.setItem('cspc-theme', theme);
    }

    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

