/* Live Queue page: department cards, totals, and "My Ticket" for the ticket saved on this device */
$(function () {
  function myStatus(d) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('cspc-ticket') || 'null'); } catch (e) {}
    if (!saved || !saved.token) return;
    $.getJSON('/api/ticket/' + saved.token).done(function (t) {
      if (t.queueDate !== d.date) { try { localStorage.removeItem('cspc-ticket'); } catch (e) {} return; }
      $('#my-ticket').text(t.ticketNumber);
      $('#my-counter').text(t.serviceName);
      if (t.status === 'waiting') {
        $('#my-wait').text(t.estLabel); $('#my-ahead').text(t.ahead);
        $('#my-hint').text('You are in line. Your number is highlighted on the board.');
      } else {
        $('#my-wait').text(t.status === 'serving' ? 'Your turn!' : '—'); $('#my-ahead').text('—');
        $('#my-hint').text(t.message);
      }
    }).fail(function (xhr) {
      if (xhr.status === 404) { try { localStorage.removeItem('cspc-ticket'); } catch (e) {} }
    });
  }

  function onData(d) {
    $('#tot-waiting').text(d.totals.waiting);
    $('#tot-serving').text(d.totals.serving);
    $('#tot-done').text(d.totals.completed);
    myStatus(d);
  }

  var board = CSPCBoard.init($('#lq-board'), { nextCount: 5, interval: 4000, $updated: $('#lq-updated'), onData: onData });
  $('#lq-refresh').on('click', function () { board.refresh(); });
});
