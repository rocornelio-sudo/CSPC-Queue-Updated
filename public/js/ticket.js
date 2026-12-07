/* Ticket page: remembers the ticket on this device and refreshes its status every 5 seconds */
$(function () {
  var $root = $('#ticket-root'), token = $root.data('token'), number = $root.data('number'), dept = $root.data('service');
  var labels = { waiting: 'Waiting', serving: 'Now serving', completed: 'Completed', skipped: 'Skipped', cancelled: 'Closed' };
  var last = null;
  try { localStorage.setItem('cspc-ticket', JSON.stringify({ token: token, number: number })); } catch (e) {}

  function bubble(t) {
    if (t.status === 'waiting') return t.ahead === 0 ? number + ' is next for ' + dept : t.ahead + ' ahead of ' + number + ' at ' + dept;
    if (t.status === 'serving') return number + ', please go to ' + dept;
    return number + ' is ' + labels[t.status].toLowerCase();
  }

  function load() {
    if (document.hidden) return;
    $.getJSON('/api/ticket/' + token).done(function (t) {
      $('#t-status').attr('class', 'chip chip--' + t.status).text(labels[t.status] || t.status);
      $('#t-wait').text(t.status === 'waiting' ? t.estLabel.toUpperCase() : '—');
      $('#t-serving').text(t.nowServing.length ? t.nowServing.join(', ') : 'None yet');
      $('#t-ahead').text(t.ahead === null ? '—' : t.ahead);
      $('#t-message').text(t.message);
      $('#t-bubble').text(bubble(t));
      if (last && last !== t.status && t.status === 'serving') {
        document.title = 'YOUR TURN: ' + number;
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      }
      last = t.status;
      $('#t-updated').text('Last checked ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }));
    });
  }
  $(document).on('visibilitychange', load);
  load();
  setInterval(load, 5000);
});
