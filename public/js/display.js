/* Big-screen display: live cards, clock, full-screen button */
$(function () {
  CSPCBoard.init($('#tv-board'), { nextCount: 6, interval: 3000, $updated: $('#tv-updated') });

  function clock() {
    $('#tv-clock').text(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  }
  clock(); setInterval(clock, 1000);

  var el = document.documentElement;
  if (!el.requestFullscreen) $('#tv-full').hide();
  $('#tv-full').on('click', function () { el.requestFullscreen(); });
  $(document).on('fullscreenchange', function () { $('#tv-full').toggle(!document.fullscreenElement && !!el.requestFullscreen); });
});
