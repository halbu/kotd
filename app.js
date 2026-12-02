// List of musical keys. Each can be major or minor, giving 24 possible keys.
const musicalKeys = [
    'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#',
    'F', 'Bb', 'Eb', 'Ab'//, 'Db', 'Gb'
];

// Local calendar date as YYYY-MM-DD, so the key changes at the user's midnight.
function localDateString(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Function to get deterministic key for a date
function getKeyForDate(date) {
    const dateString = localDateString(date);

    // Create hash from date string
    let hash = 0;
    for (let i = 0; i < dateString.length; i++) {
        const char = dateString.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }

    // Use hash to select key and mode deterministically
    const choice = Math.abs(hash) % (musicalKeys.length * 2);
    const key = musicalKeys[choice % musicalKeys.length];
    return choice < musicalKeys.length ? key : key + 'm';
}

// Function to update display
function updateDisplay(today) {
    const key = getKeyForDate(today);
    const keyEl = document.getElementById('key-display');
    keyEl.textContent = key;

    document.getElementById('date-info').textContent =
        `Today is ${today.toLocaleDateString()}`;
}

let renderedDate = null;

// Draw the key, scale and chord progression for today. Only redraws when the
// date has changed since the last render.
function renderToday() {
  const today = new Date();
  const dateString = localDateString(today);
  if (dateString === renderedDate) { return; }
  renderedDate = dateString;

  updateDisplay(today);
  renderScales();
  addChordProg();
}

// The three scales shown for the day's tonic. Each is the major scale with
// some degrees (0-based) lowered a semitone. Melodic minor is the jazz form:
// the same notes ascending and descending.
const SCALE_TYPES = [
  { name: 'major',         lower: [],        signature: '' },
  { name: 'minor',         lower: [2, 5, 6], signature: 'm' },
  { name: 'melodic minor', lower: [2],       signature: 'm' },
];

const SCALE_STAFF_WIDTH = 380;   // unscaled size of one grand staff
const SCALE_STAFF_HEIGHT = 185;
const SCALE_STAFF_ZOOM = 0.8;

// Split 'Eb4' into { letter: 'E', acc: 'b', octave: '4' }.
function parseScaleNote(note) {
  const m = note.match(/^([A-G])([#b]*)(\d)$/);
  return { letter: m[1], acc: m[2], octave: m[3] };
}

function lowerNote(n) {
  return { ...n, acc: n.acc.endsWith('#') ? n.acc.slice(0, -1) : n.acc + 'b' };
}

// Draw the major, natural minor and melodic minor scales on the day's tonic,
// each on its own grand staff (both hands) with its own key signature.
function renderScales() {
  const { Renderer, Stave, StaveConnector, StaveNote, Voice, Formatter, Accidental, Beam, Fraction } = Vex.Flow;
  const tonic = document.getElementById('key-display').textContent.replace(/m$/, '');
  const [majorScale] = generateScale(tonic);
  const major = majorScale.map(parseScaleNote);

  const out = document.getElementById('output');
  out.innerHTML = '';

  SCALE_TYPES.forEach((type) => {
    const scale = major.map((n, i) => (type.lower.includes(i % 7) ? lowerNote(n) : n));
    const signatureKey = tonic + type.signature;

    // What the key signature already says for each letter, so only notes that
    // differ from it get an accidental (including naturals).
    const sigAcc = {};
    major.slice(0, 7).forEach((n, i) => {
      const sigNote = type.signature && [2, 5, 6].includes(i) ? lowerNote(n) : n;
      sigAcc[sigNote.letter] = sigNote.acc;
    });

    const block = document.createElement('div');
    block.className = 'scale-block';
    block.innerHTML = `<div class="scale-name">${tonic} ${type.name}</div>`;
    const staffEl = document.createElement('div');
    block.appendChild(staffEl);
    out.appendChild(block);

    // Drawn at full size, then scaled down to save room on the page.
    const renderer = new Renderer(staffEl, Renderer.Backends.SVG);
    renderer.resize(SCALE_STAFF_WIDTH * SCALE_STAFF_ZOOM, SCALE_STAFF_HEIGHT * SCALE_STAFF_ZOOM);
    const context = renderer.getContext();
    context.scale(SCALE_STAFF_ZOOM, SCALE_STAFF_ZOOM);

    const treble = new Stave(20, 0, SCALE_STAFF_WIDTH - 30);
    const bass = new Stave(20, 85, SCALE_STAFF_WIDTH - 30);
    treble.addClef('treble').addKeySignature(signatureKey);
    bass.addClef('bass').addKeySignature(signatureKey);
    treble.setContext(context).draw();
    bass.setContext(context).draw();
    new StaveConnector(treble, bass).setType('brace').setContext(context).draw();
    new StaveConnector(treble, bass).setType('singleLeft').setContext(context).draw();
    new StaveConnector(treble, bass).setType('singleRight').setContext(context).draw();

    // The left hand plays an octave or two lower, keeping it on the bass staff
    // with at most one ledger line.
    const lhShift = 'CD'.includes(tonic[0]) ? 1 : 2;
    const makeNotes = (clef, shift) => scale.map((n) => {
      const key = `${n.letter.toLowerCase()}/${Number(n.octave) - shift}`;
      const note = new StaveNote({ clef, keys: [key], duration: '8' });
      if (n.acc !== sigAcc[n.letter]) {
        note.addModifier(new Accidental(n.acc || 'n'));
      }
      return note;
    });
    const rhNotes = makeNotes('treble', 0);
    const lhNotes = makeNotes('bass', lhShift);

    const beams = [rhNotes, lhNotes].flatMap((notes) =>
      Beam.generateBeams(notes, { groups: [new Fraction(4, 8)] }));
    const rh = new Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(rhNotes);
    const lh = new Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(lhNotes);
    const formatter = new Formatter();
    formatter.joinVoices([rh]);
    formatter.joinVoices([lh]);
    formatter.formatToStave([rh, lh], treble);
    rh.draw(context, treble);
    lh.draw(context, bass);
    beams.forEach((beam) => beam.setContext(context).draw());
  });
}

// Check every minute whether the date has rolled over.
setInterval(renderToday, 60000);
