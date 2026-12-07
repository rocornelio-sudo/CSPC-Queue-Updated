/* Shared live queue board: one card per department, updated in place every few seconds.
   Used by the Home page, the Live Queue page and the big-screen Display.
   Usage: CSPCBoard.init($('#board'), { nextCount: 4, interval: 4000, $updated: $('#x'), onData: fn }) */
(function ($) {
  'use strict';

  var TEMPLATE =
    '<article class="qcard">' +
      '<header class="qcard__head">' +
        '<span class="letter-tile js-code"></span>' +
        '<h3 class="js-name"></h3>' +
        '<span class="status-pill js-level"></span>' +
      '</header>' +
      '<div class="qcard__now"><small>Now serving</small><strong class="js-now"></strong></div>' +
      '<dl class="qcard__stats">' +
        '<div><dt>Waiting</dt><dd class="js-waiting"></dd></div>' +
        '<div><dt>Est. wait</dt><dd class="js-wait"></dd></div>' +
      '</dl>' +
      '<div class="qcard__next"><small>Up next</small><div class="qcard__chips js-next"></div></div>' +
      '<a class="btn btn--primary btn--sm qcard__cta js-cta">Get a ticket</a>' +
    '</article>';

  function waitText(n) { return n <= 0 ? 'No wait' : '~' + n + (n === 1 ? ' min' : ' mins'); }

  function myTicketNumber() {
    try {
      var s = JSON.parse(localStorage.getItem('cspc-ticket') || 'null');
      return s && s.number ? String(s.number) : null;
    } catch (e) { return null; }
  }

  function ago(ts) {
    var sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (sec < 5) return 'just now';
    if (sec < 60) return sec + ' seconds ago';
    return Math.floor(sec / 60) + ' min ago';
  }

  function updateCard($root, s, nextCount, mine) {
    var $c = $root.children('[data-id="' + s.id + '"]');
    if (!$c.length) {
      $c = $(TEMPLATE).attr('data-id', s.id);
      $c.find('.js-code').text(s.code);
      $c.find('.js-name').text(s.name);
      $c.find('.js-cta').attr('href', '/ticket/new?service=' + s.id);
      $root.append($c);
    }

    var nowText = s.serving.length ? s.serving.join(', ') : '—';
    var prev = $c.data('now');
    $c.find('.js-now').text(nowText).toggleClass('is-empty', !s.serving.length);

    // Flash the card when a new number is called
    if (prev !== undefined && prev !== nowText && s.serving.length) {
      $c.addClass('is-called');
      setTimeout(function () { $c.removeClass('is-called'); }, 3000);
    }
    $c.data('now', nowText);

    $c.attr('data-level', s.level);
    $c.find('.js-level').attr('class', 'status-pill js-level status-pill--' + s.level).text(s.levelText);
    $c.find('.js-waiting').text(s.waiting.length);
    $c.find('.js-wait').text(waitText(s.estWait));

    var isMine = mine && (s.serving.indexOf(mine) > -1 || s.waiting.indexOf(mine) > -1);
    $c.toggleClass('qcard--mine', !!isMine);
    $c.find('.js-now').toggleClass('is-mine', !!mine && s.serving.indexOf(mine) > -1);

    var shown = s.waiting.slice(0, nextCount);
    // make sure the user's own ticket is visible even if it is further back
    if (mine && s.waiting.indexOf(mine) >= nextCount) shown = shown.concat(mine);
    var key = shown.join(',') + '|' + s.waiting.length + '|' + (mine || '');
    if ($c.data('nextKey') !== key) {
      var $n = $c.find('.js-next').empty();
      if (!shown.length) {
        $n.append($('<span class="qcard__empty">').text('No one is waiting'));
      } else {
        $.each(shown, function (_, n) {
          $n.append($('<span class="chip-ticket">').toggleClass('is-mine', n === mine).text(n));
        });
        var more = s.waiting.length - shown.length;
        if (more > 0) $n.append($('<span class="qcard__more">').text('+' + more + ' more'));
      }
      $c.data('nextKey', key);
    }
  }

  function init($root, opts) {
    opts = $.extend({ nextCount: 4, interval: 4000, $updated: null, onData: null }, opts || {});
    var busy = false, lastOk = 0, $badge = $('.live-badge');

    function render(d) {
      var mine = myTicketNumber();
      $.each(d.services, function (_, s) { updateCard($root, s, opts.nextCount, mine); });
      lastOk = Date.now();
      $badge.removeClass('is-offline');
      if (opts.onData) opts.onData(d);
      tick();
    }

    function tick() {
      if (!opts.$updated || !opts.$updated.length) return;
      if ($badge.hasClass('is-offline')) { opts.$updated.text('Connection lost. Retrying…'); return; }
      if (lastOk) opts.$updated.text('Updated ' + ago(lastOk));
    }

    function load() {
      if (busy) return;
      busy = true;
      $.getJSON('/api/queue').done(render)
        .fail(function () { $badge.addClass('is-offline'); tick(); })
        .always(function () { busy = false; });
    }

    var initial = $root.attr('data-initial');
    if (initial) { try { render(JSON.parse(initial)); } catch (e) { /* fall through to fetch */ } }
    load();
    setInterval(function () { if (!document.hidden) load(); }, opts.interval);
    setInterval(tick, 1000);
    $(document).on('visibilitychange', function () { if (!document.hidden) load(); });
    return { refresh: load };
  }

  window.CSPCBoard = { init: init };
}(jQuery));
