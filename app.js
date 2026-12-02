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

// Standard one-octave piano fingerings (stretched to two octaves when drawn), ascending, as right hand / left hand.
// The thumb only ever falls on a white key. C# and F# major use the Db and Gb
// fingerings (same keys). Melodic minor uses the ascending fingering, since
// the jazz form doesn't change on the way down.
const FINGERINGS = {
  'major': {
    'C':  ['12312345', '54321321'],
    'G':  ['12312345', '54321321'],
    'D':  ['12312345', '54321321'],
    'A':  ['12312345', '54321321'],
    'E':  ['12312345', '54321321'],
    'B':  ['12312345', '43214321'],
    'F#': ['23412312', '43213214'],
    'C#': ['23123412', '32143213'],
    'F':  ['12341234', '54321321'],
    'Bb': ['21231234', '32143213'],
    'Eb': ['31234123', '32143213'],
    'Ab': ['34123123', '32143213'],
  },
  'minor': {
    'C':  ['12312345', '54321321'],
    'G':  ['12312345', '54321321'],
    'D':  ['12312345', '54321321'],
    'A':  ['12312345', '54321321'],
    'E':  ['12312345', '54321321'],
    'B':  ['12312345', '43214321'],
    'F#': ['34123123', '43213214'],
    'C#': ['34123123', '32143213'],
    'F':  ['12341234', '54321321'],
    'Bb': ['21231234', '21321432'],
    'Eb': ['31234123', '21432132'],
    'Ab': ['34123123', '32132143'],
  },
  'melodic minor': {
    'C':  ['12312345', '54321321'],
    'G':  ['12312345', '54321321'],
    'D':  ['12312345', '54321321'],
    'A':  ['12312345', '54321321'],
    'E':  ['12312345', '54321321'],
    'B':  ['12312345', '43214321'],
    'F#': ['23123412', '43213214'],
    'C#': ['23123412', '32143213'],
    'F':  ['12341234', '54321321'],
    'Bb': ['21231234', '21321432'],
    'Eb': ['31234123', '21432132'],
    'Ab': ['34123123', '32132143'],
  },
};

const SCALE_STAFF_WIDTH = 600;   // unscaled size of one grand staff
const SCALE_STAFF_HEIGHT = 295;
const SCALE_STAFF_ZOOM = 0.72;

// Middle line of each staff, counted in letter steps (C0 = 0): B4 and D3.
const TREBLE_MIDDLE = 4 * 7 + 6;
const BASS_MIDDLE = 3 * 7 + 1;

// Starting octave that centres a two-octave scale on a staff, so it needs as
// few ledger lines as possible (three at most).
function centredOctave(letterIndex, staffMiddle) {
  return Math.round((staffMiddle - 7 - letterIndex) / 7);
}

// Stretch a one-octave fingering to two octaves. The first octave's pattern
// repeats; only the middle tonic changes. In the right hand, scales that start
// on the thumb cross back to it there; the others keep the finger the
// one-octave version ends on (e.g. Bb major: 4). In the left hand the middle
// tonic always takes the one-octave top finger.
function twoOctaveFingering(fingers, rightHand) {
  const middle = rightHand && fingers[0] === '1' ? '1' : fingers[7];
  return fingers.slice(0, 7) + middle + fingers.slice(1, 7) + fingers[7];
}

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

    const treble = new Stave(20, 30, SCALE_STAFF_WIDTH - 30);
    const bass = new Stave(20, 150, SCALE_STAFF_WIDTH - 30);
    treble.addClef('treble').addKeySignature(signatureKey);
    bass.addClef('bass').addKeySignature(signatureKey);
    treble.setContext(context).draw();
    bass.setContext(context).draw();
    new StaveConnector(treble, bass).setType('brace').setContext(context).draw();
    new StaveConnector(treble, bass).setType('singleLeft').setContext(context).draw();
    new StaveConnector(treble, bass).setType('singleRight').setContext(context).draw();

    // Two octaves (15 notes) per hand, each centred on its own staff.
    const tonicLetter = LETTERS.indexOf(tonic[0]);
    const makeNotes = (clef, staffMiddle) => {
      const start = centredOctave(tonicLetter, staffMiddle);
      return Array.from({ length: 15 }, (_, i) => {
        const n = scale[i % 7];
        const octave = start + Math.floor((tonicLetter + i) / 7);
        const note = new StaveNote({ clef, keys: [`${n.letter.toLowerCase()}/${octave}`], duration: '8' });
        if (n.acc !== sigAcc[n.letter]) {
          note.addModifier(new Accidental(n.acc || 'n'));
        }
        return note;
      });
    };
    const rhNotes = makeNotes('treble', TREBLE_MIDDLE);
    const lhNotes = makeNotes('bass', BASS_MIDDLE);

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

    // Fingerings in one straight row per hand: above everything in the right
    // hand, below everything in the left.
    const [rhFingers, lhFingers] = FINGERINGS[type.name][tonic];
    drawFingerRow(context, rhNotes, twoOctaveFingering(rhFingers, true), true);
    drawFingerRow(context, lhNotes, twoOctaveFingering(lhFingers, false), false);
  });
}

function drawFingerRow(context, notes, fingers, above) {
  const boxes = notes.map((note) => note.getBoundingBox());
  const y = above
    ? Math.min(...boxes.map((b) => b.getY())) - 6
    : Math.max(...boxes.map((b) => b.getY() + b.getH())) + 14;
  context.save();
  context.setFont('Arial', 12);
  notes.forEach((note, i) => {
    const x = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2;
    context.fillText(fingers[i], x - 3.5, y);
  });
  context.restore();
}

// Check every minute whether the date has rolled over.
setInterval(renderToday, 60000);
