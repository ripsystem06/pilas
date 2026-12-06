(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var byId = function (id) {
    return document.getElementById(id);
  };

  var menuButton = byId('menu-toggle');
  var menu = byId('menu-principal');
  var menuLinks = Array.from(document.querySelectorAll('.site-nav a'));

  function setMenu(open) {
    if (!menuButton || !menu) return;
    menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuButton.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    menu.setAttribute('data-open', open ? 'true' : 'false');
  }

  if (menuButton && menu) {
    menuButton.addEventListener('click', function () {
      setMenu(menuButton.getAttribute('aria-expanded') !== 'true');
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (menuButton.getAttribute('aria-expanded') !== 'true') return;
      setMenu(false);
      menuButton.focus();
    });
  }

  menuLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      menuLinks.forEach(function (other) {
        other.classList.remove('is-active');
        other.removeAttribute('aria-current');
      });
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'true');
      setMenu(false);
    });
  });

  var experienceSelect = byId('experiencia');
  var dateInput = byId('fecha');
  var peopleInput = byId('personas');
  var peopleHint = byId('personas-ayuda');
  var form = byId('form-reserva');
  var simulator = byId('reserva-formulario');
  var submitButton = byId('reserva-submit');
  var fallback = byId('reserva-aviso');
  var result = byId('resultado');
  var selectionNote = byId('reserva-eleccion');

  var fields = {
    experiencia: experienceSelect,
    fecha: dateInput,
    personas: peopleInput,
  };

  var messages = {
    experiencia: 'Elige una experiencia para continuar.',
    fecha: 'Elige una fecha válida, de hoy en adelante.',
    personas: 'Indica un número de personas entre 1 y 8.',
  };

  var errorNodes = {
    experiencia: byId('error-experiencia'),
    fecha: byId('error-fecha'),
    personas: byId('error-personas'),
  };

  var summary = {
    experiencia: byId('resumen-experiencia'),
    fecha: byId('resumen-fecha'),
    personas: byId('resumen-personas'),
  };

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function isoToday() {
    var now = new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  function parseDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  function formatDate(value) {
    return pad(value.getDate()) + '/' + pad(value.getMonth() + 1) + '/' + value.getFullYear();
  }

  function clearError(name) {
    var field = fields[name];
    var error = errorNodes[name];
    if (field) field.removeAttribute('aria-invalid');
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
  }

  function showError(name) {
    var field = fields[name];
    var error = errorNodes[name];
    if (field) field.setAttribute('aria-invalid', 'true');
    if (error) {
      error.textContent = messages[name];
      error.hidden = false;
    }
  }

  function clearErrors() {
    Object.keys(fields).forEach(clearError);
  }

  function clearResult() {
    if (result) result.hidden = true;
    Object.keys(summary).forEach(function (name) {
      if (summary[name]) summary[name].textContent = '—';
    });
  }

  function openSimulator() {
    if (simulator && simulator.open !== true) simulator.open = true;
  }

  function enableBookingForm() {
    [experienceSelect, dateInput, peopleInput, submitButton].forEach(function (control) {
      if (control) control.removeAttribute('disabled');
    });
    form.hidden = false;
    if (fallback) fallback.hidden = true;
    if (selectionNote) selectionNote.hidden = false;
  }

  function optionFor(value) {
    if (!experienceSelect) return null;
    var options = Array.from(experienceSelect.options);
    for (var index = 0; index < options.length; index += 1) {
      if (options[index].value === value) return options[index];
    }
    return null;
  }

  var capacities = { pesca: 8, ballenas: 8, bahia: 6 };

  function capacityFor() {
    if (!experienceSelect) return 8;
    return capacities[experienceSelect.value] || 8;
  }

  function syncCapacity() {
    var capacity = capacityFor();
    if (peopleInput) peopleInput.setAttribute('max', String(capacity));
    if (peopleHint) {
      peopleHint.textContent = experienceSelect && experienceSelect.value
        ? 'Entre 1 y ' + capacity + ' para esta experiencia.'
        : 'Entre 1 y 8; el cupo depende de la experiencia.';
    }
  }

  Array.from(document.querySelectorAll('[data-experiencia]')).forEach(function (link) {
    link.addEventListener('click', function () {
      var value = link.getAttribute('data-experiencia');
      var option = optionFor(value);
      if (!option) return;
      experienceSelect.value = value;
      clearError('experiencia');
      syncCapacity();
      if (selectionNote) {
        selectionNote.textContent = 'Experiencia elegida: ' + option.textContent + '.';
      }
      openSimulator();
      if (typeof experienceSelect.focus === 'function') {
        experienceSelect.focus({ preventScroll: true });
      }
    });
  });

  if (dateInput) dateInput.setAttribute('min', isoToday());

  if (experienceSelect) {
    experienceSelect.addEventListener('change', function () {
      syncCapacity();
      clearError('experiencia');
      clearError('personas');
      var chosen = optionFor(experienceSelect.value);
      if (selectionNote) {
        selectionNote.textContent = chosen && chosen.value
          ? 'Experiencia elegida: ' + chosen.textContent + '.'
          : 'Puedes cambiar la experiencia en el formulario.';
      }
    });
  }

  syncCapacity();

  if (!form) return;

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    clearErrors();

    var selected = optionFor(experienceSelect ? experienceSelect.value : '');
    var hasSelection = Boolean(selected && selected.value !== '');
    var dateValue = parseDate(dateInput ? dateInput.value : '');
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var dateIsValid = Boolean(dateValue && dateValue >= today);
    var party = String(peopleInput ? peopleInput.value : '').trim();
    var partyNumber = /^\d+$/.test(party) ? Number(party) : NaN;
    var capacity = capacityFor();
    var partyIsValid = partyNumber >= 1 && partyNumber <= capacity;
    messages.personas = 'Indica un número de personas entre 1 y ' + capacity + '.';

    var invalid = [];
    if (!hasSelection) {
      showError('experiencia');
      invalid.push(experienceSelect);
    }
    if (!dateIsValid) {
      showError('fecha');
      invalid.push(dateInput);
    }
    if (!partyIsValid) {
      showError('personas');
      invalid.push(peopleInput);
    }

    if (invalid.length > 0) {
      clearResult();
      var first = invalid.filter(Boolean)[0];
      if (first && typeof first.focus === 'function') first.focus();
      return;
    }

    clearResult();
    if (summary.experiencia) summary.experiencia.textContent = selected.textContent;
    if (summary.fecha) summary.fecha.textContent = formatDate(dateValue);
    if (summary.personas) summary.personas.textContent = String(partyNumber);
    if (result) {
      result.hidden = false;
      if (typeof result.focus === 'function') result.focus();
    }
  });

  enableBookingForm();
})();
