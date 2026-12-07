/* My Status page: shows the ticket saved on this device, if it is still today's */
$(function () {
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem('cspc-ticket') || 'null'); } catch (e) {}
  if (!saved || !saved.token) return;
  var labels = { waiting: 'Waiting', serving: 'Now serving', completed: 'Completed', skipped: 'Skipped', cancelled: 'Closed' };
  $.getJSON('/api/ticket/' + saved.token).done(function (t) {
    $('#sv-number').text(t.ticketNumber);
    $('#sv-status').attr('class', 'chip chip--' + t.status).text(labels[t.status]);
    $('#sv-text').text(t.serviceName + ' · ' + t.message);
    $('#sv-link').attr('href', '/ticket/' + t.token);
    $('#saved-ticket').prop('hidden', false);
  }).fail(function (xhr) {
    if (xhr.status === 404) { try { localStorage.removeItem('cspc-ticket'); } catch (e) {} }
  });
});
