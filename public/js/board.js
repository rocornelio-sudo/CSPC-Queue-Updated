/* "Now serving" board: used on Home (compact) and Live Queue (full). Polls /api/queue every 5 s. */
$(function () {
  var $board = $('#board'), $filter = $('#lq-filter'), $upd = $('#lq-updated');
  var full = $board.attr('data-full') === 'true', data = null;

  function row(s) {
    var $r = $('<div class="board__row">');
    $r.append($('<div class="board__svc">').append(
      $('<strong>').text(s.name), $('<span>').text(s.completed + ' served today')));
    var $n = $('<div class="board__num">');
    if (s.serving.length) $.each(s.serving, function (_, n) { $n.append($('<span>').text(n)); });
    else $n.append($('<span class="is-idle">').text('—'));
    var $q = $('<div class="board__queue">').append($('<b>').text(s.waiting.length), document.createTextNode('in line'));
    if (full) {
      if (s.waiting.length) {
        var $ul = $('<ul>');
        $.each(s.waiting, function (_, n) { $ul.append($('<li>').text(n)); });
        $q.append($ul);
      }
    } else if (s.waiting.length) {
      $q.append($('<small>').text('Next: ' + s.waiting.slice(0, 2).join(', ')));
    }
    return $r.append($n, $q);
  }

  function render() {
    if (!data) return;
    var sel = $filter.val();
    $board.empty().append($('<div class="board__row board__head">').append(
      $('<span>').text('Service'), $('<span>').text('Now serving'), $('<span>').text('Waiting')));
    $.each(data.services, function (_, s) {
      if (!sel || String(s.id) === sel) $board.append(row(s));
    });
  }

  function load() {
    if (document.hidden) return;
    $.getJSON('/api/queue').done(function (d) {
      data = d; render();
      $upd.text('Updated ' + new Date(d.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }));
    }).fail(function () { $upd.text('Connection problem. Retrying…'); });
  }

  $filter.on('change', render);
  $(document).on('visibilitychange', load);
  load();
  setInterval(load, 5000);
});
