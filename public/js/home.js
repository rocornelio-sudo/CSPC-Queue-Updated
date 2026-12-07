/* Home page: live department cards plus the hero's waiting-time pills and "Currently serving" */
$(function () {
  function hero(d) {
    var serving = [];
    $.each(d.services, function (_, s) {
      $('.pill-wait[data-svc="' + s.id + '"] b').text(s.estWait <= 0 ? 'No wait' : s.estWait + ' mins');
      $.each(s.serving, function (_, n) { serving.push(n); });
    });
    $('#home-serving').text(serving.length ? serving.join(', ') : 'none yet');
  }
  CSPCBoard.init($('#home-board'), { nextCount: 3, interval: 4000, $updated: $('#home-updated'), onData: hero });
});
