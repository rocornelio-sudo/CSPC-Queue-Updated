
/* CSPC Ticket Page */
$(function () {
  var $root = $('#ticket-root');

  if (!$root.length) return;

  var token = $root.data('token');
  var number = $root.data('number');
  var dept = $root.data('service');

  var labels = {
    waiting: 'Waiting',
    serving: 'Now serving',
    completed: 'Completed',
    skipped: 'Skipped',
    cancelled: 'Closed'
  };

  var last = null;

  // Remember ticket on this device
  try {
    localStorage.setItem(
      'cspc-ticket',
      JSON.stringify({ token: token, number: number })
    );
  } catch (e) {}

  // PRINT TICKET
  $('#print-btn').on('click', function () {
    if (typeof window.print === 'function') {
      window.print();
    } else {
      alert('Printing is not supported by this browser.');
    }
  });

  // DOWNLOAD QR CODE
  $('#qr-download').on('click', async function () {
    var $button = $(this);
    var src = $button.data('src');
    var filename = ($button.data('name') || 'CSPC-Ticket') + '-QR.svg';

    if (!src) {
      alert('QR code download is unavailable.');
      return;
    }

    try {
      $button.prop('disabled', true);

      var response = await fetch(src);

      if (!response.ok) {
        throw new Error('Unable to download QR code.');
      }

      var blob = await response.blob();
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');

      link.href = url;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);

    } catch (error) {
      alert('Unable to download QR code. Please try again.');
      console.error(error);
    } finally {
      $button.prop('disabled', false);
    }
  });

  function bubble(t) {
    if (t.status === 'waiting') {
      return t.ahead === 0
        ? number + ' is next for ' + dept
        : t.ahead + ' ahead of ' + number + ' at ' + dept;
    }

    if (t.status === 'serving') {
      return number + ', please go to ' + dept;
    }

    return number + ' is ' + (labels[t.status] || t.status).toLowerCase();
  }

  // Refresh ticket status
  function load() {
    if (document.hidden) return;

    $.getJSON('/api/ticket/' + encodeURIComponent(token))
      .done(function (t) {
        $('#t-status')
          .attr('class', 'chip chip--' + t.status)
          .text(labels[t.status] || t.status);

        $('#t-wait').text(
          t.status === 'waiting' ? t.estLabel.toUpperCase() : '—'
        );

        $('#t-serving').text(
          t.nowServing.length ? t.nowServing.join(', ') : 'None yet'
        );

        $('#t-ahead').text(t.ahead === null ? '—' : t.ahead);
        $('#t-message').text(t.message);
        $('#t-bubble').text(bubble(t));

        if (last && last !== t.status && t.status === 'serving') {
          document.title = 'YOUR TURN: ' + number;

          if (navigator.vibrate) {
            navigator.vibrate([200, 100, 200]);
          }
        }

        last = t.status;

        $('#t-updated').text(
          'Last checked ' +
          new Date().toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
            second: '2-digit'
          })
        );
      })
      .fail(function (error) {
        console.error('Ticket refresh failed:', error);
      });
  }

  $(document).on('visibilitychange', load);

  load();
  setInterval(load, 5000);
});
