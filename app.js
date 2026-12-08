/* ============================================================
   Pregnancy Weekbook — application logic
   Plain script, no dependencies, no network calls.
   All data lives in localStorage on this device only.
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'pregnancy-weekbook-v1';

  /* ---------- checklists ----------
     Organizing items only — no visit schedules or medical tasks.
     Ids are stable ('t1-0'...) so checkmarks survive edits. */
  var CHECKLISTS = [
    { id: 't1', title: 'First Trimester', span: 'Weeks 1–13', items: [
      'Choose a care provider and book a first visit',
      'Write down the date of your last period',
      'Start a folder (paper or digital) for records and letters',
      'Note insurance details and key phone numbers in one place',
      'Start a running list of questions for your care team',
      'Line up one person you can call for help or a ride',
      'Stock easy snacks and a water bottle you actually like'
    ]},
    { id: 't2', title: 'Second Trimester', span: 'Weeks 14–27', items: [
      'Ask your care team about the mid-pregnancy ultrasound',
      'Start a list of names you love',
      'Look into childbirth or newborn classes near you',
      'Sketch a simple budget for baby basics',
      'Decide where the baby will sleep',
      'Write your support contacts on one page',
      'Plan any leave paperwork and key dates'
    ]},
    { id: 't3', title: 'Third Trimester', span: 'Weeks 28–40', items: [
      'Pack a hospital bag — yours and the baby\u2019s',
      'Confirm the route and the backup ride to your birth place',
      'Install the car seat and have it checked',
      'Write down your birth preferences',
      'Put a few easy meals in the freezer',
      'Confirm who will help in the first days at home',
      'Put important numbers somewhere easy to find',
      'Wash a first set of baby clothes and blankets'
    ]}
  ];

  var LIST_DEFS = {
    appointments: {
      container: 'list-appointments',
      emptyText: 'No appointments yet. Add the next visit so it is easy to find.',
      fields: [
        /* All four fields are auto-growing textareas: single-line
           inputs silently clipped long values mid-word ("Mid-
           pregnancy ultrasound (sam…") — the caregiver round-1
           lesson. Nothing in a row may truncate invisibly. */
        { key: 'when', label: 'Date and time', type: 'textarea', rows: 1, placeholder: 'e.g. Tuesday, Jan 6 at 10:30 a.m.', full: false },
        { key: 'what', label: 'Appointment', type: 'textarea', rows: 1, placeholder: 'e.g. Checkup with Dr. Lee', full: false },
        { key: 'where', label: 'Where', type: 'textarea', rows: 1, placeholder: 'e.g. Valley Clinic, Suite 204', full: false },
        { key: 'notes', label: 'Notes', type: 'textarea', placeholder: 'e.g. Bring the questions list. Ask about the birth plan visit.', full: true }
      ]
    }
  };

  function emptyData() {
    return {
      settings: { dueDate: '', knownWeek: '', knownWeekSet: '' },
      checks: {},
      customChecks: { t1: [], t2: [], t3: [] },
      notes: { questions: '', personal: '' },
      appointments: []
    };
  }

  /* ---------- data hygiene ---------- */
  function normalize(parsed) {
    var base = emptyData();
    if (!parsed || typeof parsed !== 'object') return base;
    if (parsed.settings && typeof parsed.settings === 'object') {
      ['dueDate', 'knownWeekSet'].forEach(function (k) {
        if (typeof parsed.settings[k] === 'string') base.settings[k] = parsed.settings[k];
      });
      var kw = parsed.settings.knownWeek;
      if (typeof kw === 'number' && isFinite(kw)) base.settings.knownWeek = String(Math.round(kw));
      else if (typeof kw === 'string') base.settings.knownWeek = kw;
    }
    if (parsed.checks && typeof parsed.checks === 'object') {
      Object.keys(parsed.checks).forEach(function (k) {
        if (/^[a-z0-9-]+$/.test(k)) base.checks[k] = !!parsed.checks[k];
      });
    }
    ['t1', 't2', 't3'].forEach(function (g) {
      var arr = parsed.customChecks && parsed.customChecks[g];
      if (Array.isArray(arr)) {
        base.customChecks[g] = arr.filter(function (it) {
          return it && typeof it.id === 'string' && typeof it.text === 'string';
        }).map(function (it) { return { id: it.id, text: it.text }; });
      }
    });
    if (parsed.notes && typeof parsed.notes === 'object') {
      ['questions', 'personal'].forEach(function (k) {
        if (typeof parsed.notes[k] === 'string') base.notes[k] = parsed.notes[k];
      });
    }
    if (Array.isArray(parsed.appointments)) {
      base.appointments = parsed.appointments.map(function (row) {
        var clean = {};
        LIST_DEFS.appointments.fields.forEach(function (f) {
          clean[f.key] = row && typeof row[f.key] === 'string' ? row[f.key] : '';
        });
        return clean;
      });
    }
    return base;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyData();
      return normalize(JSON.parse(raw));
    } catch (e) { return emptyData(); }
  }

  var data = load();
  var savedTimer = null;

  function save() {
    var warn = document.getElementById('save-warning');
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      if (warn) warn.hidden = true;
      var note = document.getElementById('saved-note');
      note.classList.add('show');
      clearTimeout(savedTimer);
      savedTimer = setTimeout(function () { note.classList.remove('show'); }, 1800);
    } catch (e) {
      if (warn) warn.hidden = false;
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function autoGrow(el) {
    el.style.height = 'auto';
    /* +10 epsilon: scrollHeight excludes the border, and measuring
       flush left the last line sitting half-cut at the field edge. */
    el.style.height = Math.min(el.scrollHeight + 10, 320) + 'px';
  }

  /* ---------- dates and the current week ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function todayStart() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }

  /* Calendar-day arithmetic. Day counts are computed from the
     year/month/day components via Date.UTC, which has no daylight
     saving — a span crossing a DST change still returns exact
     calendar days. (Raw millisecond differences on local Dates do
     not: a spring-forward day has only 23 local hours, so ms-based
     floor/round math drifts by a day around the boundary.) */
  function dayNumber(d) { return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; }
  function calDays(from, to) { return dayNumber(to) - dayNumber(from); }
  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  /* Returns { week, daysToGo, approx } or null when neither a due
     date nor a known week has been entered.

     Completed-weeks convention (the one trackers and midwives use),
     applied CONSISTENTLY in both entry modes: at 20w0d–20w6d you are
     "20 weeks pregnant" — week 20 — and a due date exactly 140 days
     away means exactly 140 days to go. A known week N is treated as
     exactly N weeks 0 days on the day it was entered, so on that day
     days to go = (40 - N) * 7, and the implied due date advances from
     there — both modes run through the same statusFromDue() below.
     The known-week countdown is labelled approximate in the UI: the
     user may be partway through the week they entered. */
  function currentStatus() {
    var due = parseDay(data.settings.dueDate);
    if (due) return statusFromDue(due, false);
    var kw = parseInt(data.settings.knownWeek, 10);
    var set = parseDay(data.settings.knownWeekSet);
    if (kw >= 1 && kw <= 42 && set) {
      return statusFromDue(addDays(set, (40 - kw) * 7), true);
    }
    return null;
  }
  function statusFromDue(due, approx) {
    var daysToGo = calDays(todayStart(), due);
    var week = Math.floor((280 - daysToGo) / 7);
    return { week: Math.max(1, Math.min(42, week)), daysToGo: daysToGo, approx: !!approx };
  }

  function trimesterOf(week) {
    if (week <= 13) return 'First trimester';
    if (week <= 27) return 'Second trimester';
    return 'Third trimester';
  }

  /* ---------- week detail rendering (shared: home + browse) ---------- */
  function weekDetailHTML(week, isYours) {
    var w = WEEKS[Math.min(40, Math.max(1, week))];
    var shown = Math.min(40, Math.max(1, week));
    var out = '<div class="week-detail">';
    out += '<span class="size-chip">Size: about ' + esc(w.size.toLowerCase()) + '</span>';
    if (isYours) out += '<span class="your-week-tag">Your week</span>';
    out += '<h3>Baby this week</h3><p>' + esc(w.baby) + '</p>';
    out += '<h3>For you</h3><p>' + esc(w.mom) + '</p>';
    out += '<div class="reflect"><b>This week\u2019s reflection</b>' + esc(w.reflect) + '</div>';
    out += '</div>';
    return out;
  }

  /* ---------- home view ---------- */
  var viewWeek = null; // browse state; defaults to current week once known

  function renderHome() {
    var box = document.getElementById('home-view');
    var st = currentStatus();
    if (!st) {
      box.innerHTML = '<div class="home-empty"><p>Add your due date above (or the week you are in) and this page will greet you with your current week, every time you open the app.</p></div>';
      return;
    }
    /* Progress is measured in DAYS, the same unit as the "days to
       go" figure beside it: (280 - daysToGo) / 280. At 20w0d (140
       days to go) that is exactly 50% — the old week-based formula
       read 48% next to "140 days to go" and contradicted itself. */
    var pct = Math.max(0, Math.min(100, Math.round((280 - st.daysToGo) / 280 * 100)));
    var out = '<div class="big-week"><div class="wk-num"><small>You are in</small>Week ' + st.week + '</div>' +
      '<p class="wk-sub">' + esc(trimesterOf(st.week)) +
      (st.daysToGo >= 0 ? ' &middot; ' + (st.approx ? 'about ' : '') + st.daysToGo + (st.daysToGo === 1 ? ' day' : ' days') + ' to go' : ' &middot; due date passed — any day now') +
      '</p></div>';
    out += '<div class="progress"><div style="width:' + pct + '%"></div></div>' +
      '<p class="progress-cap">' + pct + '% of the way through 40 weeks</p>';
    if (st.approx) {
      out += '<p class="progress-cap">Approximate — counted from the start of the week you entered. A due date gives an exact day count.</p>';
    }
    out += weekDetailHTML(Math.min(40, st.week), false);
    box.innerHTML = out;
  }

  /* ---------- browse view ---------- */
  var selWeek = document.getElementById('sel-week');
  (function buildPicker() {
    var opts = '';
    for (var i = 1; i <= 40; i++) opts += '<option value="' + i + '">Week ' + i + '</option>';
    selWeek.innerHTML = opts;
  })();

  function renderBrowse() {
    var st = currentStatus();
    if (viewWeek == null) viewWeek = st ? Math.min(40, st.week) : 1;
    viewWeek = Math.max(1, Math.min(40, viewWeek));
    selWeek.value = String(viewWeek);
    document.getElementById('btn-prev-week').disabled = viewWeek <= 1;
    document.getElementById('btn-next-week').disabled = viewWeek >= 40;
    document.getElementById('week-view').innerHTML =
      '<p class="progress-cap" style="text-align:left;margin:8px 0 0">' + esc(trimesterOf(viewWeek)) + '</p>' +
      weekDetailHTML(viewWeek, !!(st && st.week === viewWeek));
  }

  selWeek.addEventListener('change', function () { viewWeek = parseInt(selWeek.value, 10); renderBrowse(); });
  document.getElementById('btn-prev-week').addEventListener('click', function () { viewWeek--; renderBrowse(); });
  document.getElementById('btn-next-week').addEventListener('click', function () { viewWeek++; renderBrowse(); });

  /* ---------- settings inputs ---------- */
  var inDue = document.getElementById('in-duedate');
  var inKnown = document.getElementById('in-knownweek');
  function syncSettingsInputs() {
    inDue.value = data.settings.dueDate || '';
    inKnown.value = data.settings.knownWeek || '';
  }
  inDue.addEventListener('change', function () {
    data.settings.dueDate = inDue.value || '';
    save(); viewWeek = null; renderHome(); renderBrowse();
  });
  inKnown.addEventListener('change', function () {
    var v = parseInt(inKnown.value, 10);
    if (v >= 1 && v <= 42) {
      data.settings.knownWeek = String(v);
      data.settings.knownWeekSet = dayKey(new Date());
    } else {
      data.settings.knownWeek = '';
      data.settings.knownWeekSet = '';
      inKnown.value = '';
    }
    save(); viewWeek = null; renderHome(); renderBrowse();
  });

  /* ---------- scalar notes ---------- */
  function bindScalars() {
    document.querySelectorAll('[data-bind]').forEach(function (input) {
      var parts = input.getAttribute('data-bind').split('.');
      input.value = data[parts[0]][parts[1]] || '';
      if (input.dataset.bound) return;
      input.dataset.bound = '1';
      input.addEventListener('input', function () {
        var p = input.getAttribute('data-bind').split('.');
        data[p[0]][p[1]] = input.value;
        save();
        if (input.classList.contains('autogrow')) autoGrow(input);
      });
      if (input.classList.contains('autogrow')) setTimeout(function () { autoGrow(input); }, 0);
    });
  }

  /* ---------- checklists ---------- */
  var customSeq = 0;
  function renderChecklists() {
    var box = document.getElementById('checklists');
    box.innerHTML = '';
    CHECKLISTS.forEach(function (group) {
      var wrap = document.createElement('div');
      wrap.className = 'check-group';
      var items = group.items.map(function (text, i) { return { id: group.id + '-' + i, text: text, custom: false }; })
        .concat((data.customChecks[group.id] || []).map(function (it) { return { id: it.id, text: it.text, custom: true }; }));
      var doneCount = items.filter(function (it) { return !!data.checks[it.id]; }).length;
      var head = document.createElement('h3');
      head.innerHTML = esc(group.title) + ' <span class="count">' + esc(group.span) + ' &middot; ' + doneCount + ' of ' + items.length + ' done</span>';
      wrap.appendChild(head);
      items.forEach(function (it) {
        var label = document.createElement('label');
        label.className = 'check-item' + (data.checks[it.id] ? ' done' : '');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!data.checks[it.id];
        cb.addEventListener('change', function () {
          data.checks[it.id] = cb.checked;
          save(); renderChecklists();
        });
        var span = document.createElement('span');
        span.textContent = it.text;
        label.appendChild(cb);
        label.appendChild(span);
        if (it.custom) {
          var rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'btn-mini-remove';
          rm.textContent = 'Remove';
          rm.addEventListener('click', function (e) {
            e.preventDefault();
            data.customChecks[group.id] = data.customChecks[group.id].filter(function (x) { return x.id !== it.id; });
            delete data.checks[it.id];
            save(); renderChecklists();
          });
          label.appendChild(rm);
        }
        wrap.appendChild(label);
      });
      var addRow = document.createElement('div');
      addRow.className = 'check-add';
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = 'Add your own item…';
      inp.setAttribute('aria-label', 'Add your own item to ' + group.title);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Add';
      function addItem() {
        var text = inp.value.trim();
        if (!text) return;
        var id = 'c' + Date.now().toString(36) + (customSeq++);
        data.customChecks[group.id].push({ id: id, text: text });
        save(); renderChecklists();
      }
      btn.addEventListener('click', addItem);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addItem(); } });
      addRow.appendChild(inp);
      addRow.appendChild(btn);
      wrap.appendChild(addRow);
      box.appendChild(wrap);
    });
  }

  /* ---------- appointments (dynamic list, same pattern as caregiver app) ---------- */
  function blankRow(name) {
    var row = {};
    LIST_DEFS[name].fields.forEach(function (f) { row[f.key] = ''; });
    return row;
  }
  function renderList(name) {
    var def = LIST_DEFS[name];
    var container = document.getElementById(def.container);
    container.innerHTML = '';
    var rows = data[name];
    if (!rows.length) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = '<svg aria-hidden="true"><use href="#i-plus"/></svg><p>' + esc(def.emptyText) + '</p>';
      container.appendChild(empty);
      return;
    }
    rows.forEach(function (row, idx) {
      var wrap = document.createElement('div');
      wrap.className = 'row-item';
      var grid = document.createElement('div');
      grid.className = 'grid';
      def.fields.forEach(function (f) {
        var label = document.createElement('label');
        label.className = 'field' + (f.full ? ' full' : '');
        var span = document.createElement('span');
        span.textContent = f.label;
        var input;
        if (f.type === 'textarea') { input = document.createElement('textarea'); input.className = 'autogrow'; input.rows = f.rows || 2; }
        else { input = document.createElement('input'); input.type = f.type; }
        input.value = row[f.key] || '';
        input.placeholder = f.placeholder || '';
        input.setAttribute('aria-label', f.label);
        input.addEventListener('input', function () {
          row[f.key] = input.value;
          save();
          if (f.type === 'textarea') autoGrow(input);
        });
        label.appendChild(span);
        label.appendChild(input);
        grid.appendChild(label);
        if (f.type === 'textarea') setTimeout(function () { autoGrow(input); }, 0);
      });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn-remove';
      remove.textContent = 'Remove';
      remove.addEventListener('click', function () {
        wrap.classList.add('leaving');
        setTimeout(function () { data[name].splice(idx, 1); renderList(name); save(); }, 200);
      });
      wrap.appendChild(grid);
      wrap.appendChild(remove);
      container.appendChild(wrap);
    });
  }
  document.querySelectorAll('[data-add]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var name = btn.getAttribute('data-add');
      data[name].push(blankRow(name));
      renderList(name);
      save();
      var last = document.getElementById(LIST_DEFS[name].container).querySelector('.row-item:last-child input, .row-item:last-child textarea');
      if (last) last.focus();
    });
  });

  /* ---------- nonempty guard ----------
     Same lesson as the caregiver app: a record counts as NONEMPTY if
     anything at all has been entered — a due date, one checked box,
     one appointment, one line of notes. Loading the sample over a
     nonempty record always asks first. */
  function recordHasContent(d) {
    if (d.settings && (d.settings.dueDate || d.settings.knownWeek)) return true;
    if (d.notes && ((d.notes.questions || '').trim() || (d.notes.personal || '').trim())) return true;
    if (Object.keys(d.checks || {}).some(function (k) { return d.checks[k]; })) return true;
    var cg = d.customChecks || {};
    if (['t1', 't2', 't3'].some(function (g) { return (cg[g] || []).length > 0; })) return true;
    var rows = d.appointments || [];
    for (var i = 0; i < rows.length; i++) {
      var keys = Object.keys(rows[i]);
      for (var j = 0; j < keys.length; j++) {
        if (typeof rows[i][keys[j]] === 'string' && rows[i][keys[j]].trim() !== '') return true;
      }
    }
    return false;
  }

  function renderAll() {
    syncSettingsInputs();
    bindScalars();
    renderHome();
    renderBrowse();
    renderChecklists();
    renderList('appointments');
    buildPrintSheet();
  }

  /* ---------- sample / clear ---------- */
  function sampleData() {
    var due = new Date(); due.setDate(due.getDate() + 140); // lands in week 20
    var d = emptyData();
    d.settings.dueDate = dayKey(due);
    d.checks = { 't1-0': true, 't1-1': true, 't1-3': true, 't2-1': true };
    d.notes.questions = 'Can we go over the birth preferences at the next visit?\nWhat should I pack for the hospital?';
    d.notes.personal = 'Felt the first clear kick on the couch last night — like a little goldfish turning over. (Sample note)';
    d.appointments = [
      { when: 'Tuesday at 10:30 a.m.', what: 'Mid-pregnancy ultrasound (sample)', where: 'Valley Clinic, Imaging, 2nd floor', notes: 'Bring the questions list.' },
      { when: 'Next Friday at 9:00 a.m.', what: 'Checkup with Dr. Lee (sample)', where: 'Valley Clinic, Suite 204', notes: '' }
    ];
    return d;
  }

  document.getElementById('btn-sample').addEventListener('click', function () {
    if (recordHasContent(data) && !window.confirm('Load the sample? It will replace everything currently in the app, including your due date, checklists, appointments, and notes.')) return;
    data = normalize(sampleData());
    viewWeek = null;
    renderAll();
    save();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('btn-clear').addEventListener('click', function () {
    if (!window.confirm('Clear everything? This removes all saved information from this device and cannot be undone.')) return;
    data = emptyData();
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    viewWeek = null;
    renderAll();
    save();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ---------- backup / restore ----------
     Envelope format: { app, version, exported, data }.
     Restore is VALIDATE-FIRST (Albert's cross-app QA rule): the file
     must parse, belong to THIS product, carry a supported format
     version, and hold a complete, correctly typed record BEFORE the
     replace confirmation is even offered. Every rejection leaves the
     current record completely untouched. */
  var BACKUP_PRODUCT = 'pregnancy-weekbook';
  var BACKUP_VERSION = 1;
  var PRODUCT_NAMES = { 'pregnancy-weekbook': 'Pregnancy Weekbook', 'caregiver-handoff': 'Caregiver Handoff' };

  document.getElementById('btn-backup').addEventListener('click', function () {
    var payload = { app: BACKUP_PRODUCT, version: BACKUP_VERSION, exported: new Date().toISOString(), data: data };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'pregnancy-weekbook-backup-' + dayKey(new Date()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  });

  function isPlainObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  /* The record is complete only if every data group is present and
     every value is correctly typed: scalar fields are strings, the
     checks map holds booleans, lists are arrays of fully typed rows. */
  function validateRecordShape(d) {
    if (!isPlainObj(d)) return false;
    if (!isPlainObj(d.settings)) return false;
    if (['dueDate', 'knownWeek', 'knownWeekSet'].some(function (k) { return typeof d.settings[k] !== 'string'; })) return false;
    if (!isPlainObj(d.checks)) return false;
    if (Object.keys(d.checks).some(function (k) { return typeof d.checks[k] !== 'boolean'; })) return false;
    if (!isPlainObj(d.customChecks)) return false;
    var groupsOk = ['t1', 't2', 't3'].every(function (g) {
      var arr = d.customChecks[g];
      return Array.isArray(arr) && arr.every(function (it) {
        return isPlainObj(it) && typeof it.id === 'string' && typeof it.text === 'string';
      });
    });
    if (!groupsOk) return false;
    if (!isPlainObj(d.notes)) return false;
    if (typeof d.notes.questions !== 'string' || typeof d.notes.personal !== 'string') return false;
    if (!Array.isArray(d.appointments)) return false;
    return d.appointments.every(function (row) {
      return isPlainObj(row) && ['when', 'what', 'where', 'notes'].every(function (k) { return typeof row[k] === 'string'; });
    });
  }

  /* Returns { ok: true, data, exported } or { ok: false, message }.
     Checks run in order: envelope, product, version, date, record. */
  function validateBackup(parsed) {
    function fail(message) { return { ok: false, message: message }; }
    if (!isPlainObj(parsed) || typeof parsed.app !== 'string' || !parsed.app) {
      return fail('That file does not look like a Pregnancy Weekbook backup. Nothing was changed.');
    }
    if (parsed.app !== BACKUP_PRODUCT) {
      var whose = PRODUCT_NAMES[parsed.app];
      return fail(whose
        ? 'That backup belongs to ' + whose + ', a different app, so it cannot be restored here. Nothing was changed.'
        : 'That backup belongs to a different app, so it cannot be restored here. Nothing was changed.');
    }
    if (typeof parsed.version !== 'number' || !isFinite(parsed.version)) {
      return fail('That backup is missing its format version, so it cannot be checked safely. Nothing was changed.');
    }
    if (parsed.version !== BACKUP_VERSION) {
      return fail(parsed.version > BACKUP_VERSION
        ? 'That backup was made with backup format ' + parsed.version + ', which is newer than this app understands (format ' + BACKUP_VERSION + '). Update the app and try again. Nothing was changed.'
        : 'That backup uses backup format ' + parsed.version + ', which this app does not support (format ' + BACKUP_VERSION + '). Nothing was changed.');
    }
    if (typeof parsed.exported !== 'string' || isNaN(new Date(parsed.exported).getTime())) {
      return fail('That backup is missing its export date, so it cannot be checked safely. Nothing was changed.');
    }
    if (!isPlainObj(parsed.data) || !validateRecordShape(parsed.data)) {
      return fail('That backup is incomplete or damaged — part of the record is missing or in the wrong form. Nothing was changed.');
    }
    return { ok: true, data: parsed.data, exported: parsed.exported };
  }

  var fileInput = document.getElementById('file-restore');
  document.getElementById('btn-restore').addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (e) {
        window.alert('That file could not be read as a backup — it may be damaged or in the wrong format. Nothing was changed.');
        return;
      }
      var verdict = validateBackup(parsed);
      if (!verdict.ok) {
        window.alert(verdict.message);
        return;
      }
      /* Validation passed — only now may replacement be offered. */
      var when = new Date(verdict.exported).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      if (!window.confirm('Restore the backup from ' + when + '? This replaces EVERYTHING currently in the app — the record you have now will be gone.')) return;
      data = normalize(verdict.data);
      viewWeek = null;
      renderAll();
      save();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }).catch(function () {
      window.alert('That file could not be read. Nothing was changed.');
    });
  });

  /* ---------- print summary ---------- */
  var PS_MARK =
    '<svg class="ps-mark" viewBox="0 0 48 48" aria-hidden="true">' +
    '<path d="M24 34.8C19.8 30.7 13.9 25.8 13.9 20.2c0-3.6 2.8-6 5.9-6 2 0 3.8 1.1 4.2 2.9.4-1.8 2.2-2.9 4.2-2.9 3.1 0 5.9 2.4 5.9 6 0 5.6-5.9 10.5-10.1 14.6z" fill="#a8435c"/>' +
    '<path d="M15.4 39.4Q24 43.6 32.6 39.4" fill="none" stroke="#d9a45b" stroke-width="2.4" stroke-linecap="round"/>' +
    '<circle cx="24" cy="8.6" r="2.6" fill="#d9a45b"/></svg>';

  function kv(label, value) {
    if (!value) return '';
    return '<div class="kv"><b>' + esc(label) + '</b><span>' + esc(value) + '</span></div>';
  }
  function table(headers, rows) {
    if (!rows.length) return '';
    var out = '<table><thead><tr>';
    headers.forEach(function (h) { out += '<th>' + esc(h) + '</th>'; });
    out += '</tr></thead><tbody>';
    rows.forEach(function (cells) {
      out += '<tr>';
      cells.forEach(function (c) { out += '<td>' + esc(c || '') + '</td>'; });
      out += '</tr>';
    });
    return out + '</tbody></table>';
  }
  function psSec(title, inner, cls) {
    return '<section class="ps-sec' + (cls ? ' ' + cls : '') + '"><h2>' + esc(title) + '</h2>' + inner + '</section>';
  }

  function sheetHTML() {
    var st = currentStatus();
    var updated = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    var due = parseDay(data.settings.dueDate);
    var out = '<div class="ps-head"><div class="ps-brand">' + PS_MARK + '<div><h1>Pregnancy Weekbook</h1>' +
      '<p class="ps-meta">My pregnancy summary &middot; Printed ' + esc(updated) + '</p></div></div>' +
      '<div class="for">' + (due ? 'Due date<b>' + esc(due.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })) + '</b>' : '') + '</div></div>' +
      '<div class="ps-goldrule"></div>';

    if (st) {
      var w = WEEKS[Math.min(40, st.week)];
      var inner = '<p class="bigline">Week ' + st.week + ' of 40 &middot; ' + esc(trimesterOf(st.week)) +
        (st.daysToGo >= 0 ? ' &middot; ' + (st.approx ? 'about ' : '') + st.daysToGo + ' days to go' + (st.approx ? ' (approximate)' : '') : '') + '</p>';
      inner += kv('Baby\u2019s size', 'About ' + w.size.toLowerCase());
      inner += kv('Baby', w.baby);
      inner += kv('For you', w.mom);
      out += psSec('Where I Am', inner);
    } else {
      out += psSec('Where I Am', '<p class="empty">No due date or current week recorded yet.</p>');
    }

    var appts = data.appointments.length
      ? table(['When', 'Appointment', 'Where', 'Notes'], data.appointments.map(function (x) { return [x.when, x.what, x.where, x.notes]; }))
      : '<p class="empty">No appointments recorded.</p>';
    out += psSec('Appointments', appts, 'flow');

    var prog = CHECKLISTS.map(function (group) {
      var total = group.items.length + (data.customChecks[group.id] || []).length;
      var done = group.items.filter(function (_, i) { return data.checks[group.id + '-' + i]; }).length +
        (data.customChecks[group.id] || []).filter(function (it) { return data.checks[it.id]; }).length;
      return kv(group.title, done + ' of ' + total + ' done');
    }).join('');
    out += psSec('Checklist Progress', prog);

    if ((data.notes.questions || '').trim()) {
      out += psSec('Questions for My Care Team', '<p>' + esc(data.notes.questions) + '</p>');
    }
    out += '<div class="ps-foot"><span class="ps-foot-brand">' + PS_MARK + 'Pregnancy Weekbook</span>' +
      '<span>Printed ' + esc(updated) + ' &middot; An organizer — not medical advice.</span></div>';
    return out;
  }

  function buildPrintSheet() {
    document.getElementById('print-sheet').innerHTML = sheetHTML();
  }
  document.getElementById('btn-print').addEventListener('click', function () {
    buildPrintSheet();
    window.print();
  });
  window.addEventListener('beforeprint', buildPrintSheet);

  /* ---------- init ---------- */
  renderAll();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline support unavailable; app still runs */ });
    });
  }
})();
