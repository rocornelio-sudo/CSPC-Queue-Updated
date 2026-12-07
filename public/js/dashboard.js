/* Staff dashboard: running timer and live refresh of summary, service queues, and activity feed */
$(function () {
  var $card = $('#serve-card'), called = Number($card.data('called')) || 0, renderedId = Number($card.data('current')) || 0;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    if (!called) return;
    var s = Math.max(0, Math.floor((Date.now() - called) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    $('#serve-timer').text((h ? pad(h) + ':' : '') + pad(m) + ':' + pad(sec));
  }
  tick(); setInterval(tick, 1000);

  function render(d) {
    $('#sum-total').text(d.summary.totalWaiting);
    $('#sum-avg').text(d.summary.avgWait === null ? '—' : d.summary.avgWait + ' mins');
    $('#sum-staff').text(d.summary.online);

    var $sq = $('#sq-rows').empty();
    $.each(d.services, function (_, s) {
      $sq.append($('<div class="sq-row">').append(
        $('<strong>').text(s.name), $('<span>').text(s.waiting), $('<span>').text(s.completed),
        $('<span class="dot">').addClass('dot--' + s.level).attr('title', s.levelText),
        $('<a>').attr('href', '/staff/queue?service=' + s.id).text('Details')));
    });

    var $feed = $('#feed').empty();
    if (!d.feed.length) $feed.append($('<li class="muted">').text('No activity yet today.'));
    $.each(d.feed, function (_, f) {
      $feed.append($('<li>').append(
        $('<strong>').text(f.title + (f.by ? ' by ' + f.by : '')),
        $('<span>').text(f.service + ' at ' + f.time)));
    });

    // someone else (or another tab) changed what this staff member is serving: reload the card
    var id = d.current ? d.current.id : 0;
    if (id !== renderedId) window.location.reload();
  }

  function load() {
    if (document.hidden) return;
    $.getJSON('/staff/api/dashboard').done(render).fail(function (xhr) {
      if (xhr.status === 401 || xhr.status === 403 || xhr.status === 0) return;
    });
  }
  $(document).on('visibilitychange', load);
  setInterval(load, 8000);
});
