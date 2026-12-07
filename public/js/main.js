
/* Shared behaviour for all pages (jQuery) */
$(function () {
  // Mobile navigation
  $('.nav-toggle').on('click', function () {
    var open = $('#site-nav').toggleClass('is-open').hasClass('is-open');
    $(this).attr('aria-expanded', open);
  });

  // Confirm before destructive actions
  $('form[data-confirm]').on('submit', function (e) {
    if (!window.confirm($(this).data('confirm'))) {
      e.preventDefault();
    }
  });

  // Prevent double submissions
  $('form').on('submit', function (e) {
    var $f = $(this);

    if (e.isDefaultPrevented()) return;

    if ($f.data('submitting')) {
      e.preventDefault();
      return;
    }

    $f.data('submitting', true);

    setTimeout(function () {
      $f.find('button[type=submit]').prop('disabled', true);
    }, 0);
  });

 
  // Theme toggle: Light <-> Dark (icon only)
  var themes = ['light', 'dark'];

  function currentTheme() {
    var theme = document.documentElement.getAttribute('data-theme');
    return theme === 'dark' ? 'dark' : 'light';
  }

  function updateThemeIcon(theme) {
    $('.theme-toggle').each(function () {
      var $button = $(this);
      var $icon = $button.find('.theme-toggle__icon');

      // Show the icon for the NEXT theme the user can switch to.
      if (theme === 'dark') {
        // Sun icon: click to switch to Light
        $icon.html(
          '<circle cx="12" cy="12" r="4"></circle>' +
          '<path d="M12 2v2"></path>' +
          '<path d="M12 20v2"></path>' +
          '<path d="m4.93 4.93 1.42 1.42"></path>' +
          '<path d="m17.65 17.65 1.42 1.42"></path>' +
          '<path d="M2 12h2"></path>' +
          '<path d="M20 12h2"></path>' +
          '<path d="m4.93 19.07 1.42-1.42"></path>' +
          '<path d="m17.65 6.35-1.42 1.42"></path>'
        );

        $button.attr('aria-label', 'Switch to light theme');
        $button.attr('title', 'Switch to Light');
      } else {
        // Moon icon: click to switch to Dark
        $icon.html(
          '<path d="M20.9 13A9 9 0 0 1 11 3.1' +
          ' 9 9 0 1 0 20.9 13z"></path>'
        );

        $button.attr('aria-label', 'Switch to dark theme');
        $button.attr('title', 'Switch to Dark');
      }
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);

    try {
      localStorage.setItem('cspc-theme', theme);
    } catch (e) {
      // Theme still works if storage is unavailable.
    }

    updateThemeIcon(theme);
  }

  // Initialize the correct icon on page load.
  updateThemeIcon(currentTheme());

  // Toggle between Light and Dark only.
  $('.theme-toggle')
    .off('click.theme')
    .on('click.theme', function () {
      applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    });

  // Ticket page: print ticket
  $('#print-btn').on('click', function () {
    window.print();
  });

  // Ticket page: download QR ticket as PNG
  $('#qr-download').on('click', function () {
    var src = $(this).data('src');
    var name = $(this).data('name');

    fetch(src, { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Unable to retrieve QR code.');
        }

        return response.text();
      })
      .then(function (svg) {
        var img = new Image();

        img.onload = function () {
          try {
            var canvas = document.createElement('canvas');
            canvas.width = 720;
            canvas.height = 1040;

            var ctx = canvas.getContext('2d');

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            canvas.toBlob(function (blob) {
              if (!blob) {
                window.open(src, '_blank');
                return;
              }

              var url = URL.createObjectURL(blob);
              var link = document.createElement('a');

              link.href = url;
              link.download = name + '.png';

              document.body.appendChild(link);
              link.click();
              link.remove();

              setTimeout(function () {
                URL.revokeObjectURL(url);
              }, 2000);
            }, 'image/png');
          } catch (e) {
            window.open(src, '_blank');
          }
        };

        img.onerror = function () {
          window.open(src, '_blank');
        };

        img.src = 'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(svg);
      })
      .catch(function () {
        window.open(src, '_blank');
      });
  });
});
