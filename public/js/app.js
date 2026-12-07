$(function () {
  $(document).on('submit', 'form[data-confirm]', function () { return confirm($(this).data('confirm')); });

  // Staff queue: refresh the fragment, but never while someone is typing in it.
  var $box = $('#qbox');
  if ($box.length) {
    var load = function (force) {
      if (!force && $box.find('input:focus').length) return;
      $.get($box.data('url'), { q: $('#qsearch').val() }, function (h) { $box.html(h); });
    };
    load(true); setInterval(load, 5000);
    var t; $('#qsearch').on('input', function () { clearTimeout(t); t = setTimeout(function () { load(true); }, 250); });
  }

  // Student ticket page: refresh the live section; reload fully when status changes.
  if (window.TICKET_POLL) {
    setInterval(function () {
      $.get(location.href, function (html) {
        var $n = $('<div>').append($.parseHTML(html)).find('#ticket-live');
        if (!$n.length) return;
        if ($n.data('status') !== $('#ticket-live').data('status')) location.reload();
        else $('#ticket-live').html($n.html());
      });
    }, 5000);
  }

  // Live display board.
  if (window.QUEUE_BOARD) {
    var $b = $('#board'), svc = $b.data('service'), last = {}, first = true, req = 0, muted = false;
    var tick = function () {
      var d = new Date();
      $('#clock-time').text(d.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      $('#clock-date').text(d.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full' }));
    };
    tick(); setInterval(tick, 1000);
    var speak = function (s) {
      if (muted || !('speechSynthesis' in window)) return;
      try { var u = new SpeechSynthesisUtterance('Ticket ' + s.serving.replace('-', ' ') + ', please proceed to ' + s.name); u.lang = 'en-PH'; speechSynthesis.speak(u); } catch (e) {}
    };
    var poll = function () {
      var id = ++req;
      $.getJSON('/api/queue', { service: svc || '' }, function (data) {
        if (id !== req) return; // ignore stale responses
        $b.empty();
        if (!data.services.length) $b.append($('<p class="empty">').text('No services are available right now.'));
        data.services.forEach(function (s) {
          var changed = !first && s.key && last[s.id] !== s.key;
          var $w = $('<section class="win">').toggleClass('flash', !!changed);
          $w.append($('<h2>').text(s.name), $('<p class="lbl">').text('Now serving'),
            $('<p class="now">').toggleClass('idle', !s.serving).text(s.serving || 'No ticket being served'),
            $('<p class="wait">').text(s.waiting ? s.waiting + (s.waiting === 1 ? ' student waiting' : ' students waiting') : 'No students waiting. Take a ticket to be served right away.'));
          if (s.recent.length) $w.append($('<p class="recent">').text('Recently called: ' + s.recent.join(', ')));
          $b.append($w);
          if (changed) speak(s);
          last[s.id] = s.key;
        });
        first = false;
      });
    };
    poll(); setInterval(poll, 3000);
    $('#mute').on('click', function () {
      muted = !muted; $(this).attr('aria-pressed', muted).find('span:last').text(muted ? 'Voice off' : 'Voice on');
      $(this).find('.material-symbols-outlined').text(muted ? 'volume_off' : 'volume_up');
      if (muted && 'speechSynthesis' in window) speechSynthesis.cancel();
    });
    $('#full').on('click', function () {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    });
  }
});
