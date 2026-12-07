/* Get-a-ticket form: department pills + expandable service rows + live preview */
$(function () {
  var $form = $('#ticket-form'), snapshot = null;
  var $pills = $form.find('input[name=service_id]'), $rows = $form.find('.dept-row');

  function selected() { return String($pills.filter(':checked').val() || ''); }

  function preview() {
    if (!snapshot) return;
    var svc = null;
    $.each(snapshot.services, function (_, s) { if (String(s.id) === selected()) svc = s; });
    if (!svc) return;
    $('#pv-code').text(svc.nextNumber);
    $('#pv-wait').text(svc.estWait <= 0 ? 'NO WAIT' : svc.estWait + (svc.estWait === 1 ? ' MIN' : ' MINS'));
  }

  function choose(id) {
    id = String(id);
    $pills.each(function () { this.checked = String(this.value) === id; });
    $rows.each(function () {
      var open = String($(this).data('dept')) === id;
      $(this).toggleClass('is-open', open).find('.dept-row__head').attr('aria-expanded', open);
      // only the chosen department's services are submitted
      $(this).find('input[name=type_id]').prop('disabled', !open);
      if (!open) $(this).find('input[name=type_id]').prop('checked', false);
    });
    $('#type_id-err').text('');
    preview();
  }

  if (!selected() && $pills.length) $pills.first().prop('checked', true);
  choose(selected());

  $pills.on('change', function () { choose(this.value); });
  $rows.on('click', '.dept-row__head', function () { choose($(this).closest('.dept-row').data('dept')); });

  function load() {
    $.getJSON('/api/queue').done(function (d) { snapshot = d; preview(); });
  }
  load(); setInterval(function () { if (!document.hidden) load(); }, 10000);

  // Client-side validation (the server validates again)
  var rules = {
    student_name: { re: /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F.'\u2019 -]{1,79}$/, msg: 'Enter your full name (2–80 letters; spaces, periods, hyphens, and apostrophes are allowed).' },
    student_id: { re: /^[A-Za-z0-9][A-Za-z0-9-]{3,19}$/, msg: 'Enter a valid student ID (4–20 letters, numbers, or hyphens).' }
  };
  function check($el) {
    var r = rules[$el.attr('name')], ok = r.re.test($.trim($el.val()));
    $el.closest('.field').toggleClass('has-error', !ok).find('.field__error').text(ok ? '' : r.msg);
    return ok;
  }
  $('#student_id').on('input', function () { this.value = this.value.toUpperCase(); });
  $form.find('#student_name, #student_id').on('blur', function () { check($(this)); });
  $form.on('submit', function (e) {
    var ok = check($('#student_name')) & check($('#student_id'));
    if (!$form.find('input[name=type_id]:checked:not(:disabled)').length) {
      $('#type_id-err').text('Select the specific service you need.'); ok = 0;
    }
    if (!ok) {
      e.preventDefault(); e.stopImmediatePropagation();
      $form.data('submitting', false);
      $form.find('.has-error input').first().trigger('focus');
    }
  });
});
