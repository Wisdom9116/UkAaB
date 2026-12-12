/**
 * MAESTRO — Classic Piano & Chords
 * ---------------------------------
 * A self-contained piano app with:
 * - Multi-instrument Web Audio synthesis (no external samples)
 * - Full chord explorer with loop & arpeggio
 * - Progression builder
 * - Solo / Split / Duet keyboard modes
 * - Popular songs with chord progressions
 *
 * Everything runs locally in the browser.
 */

(() => {
  'use strict';

  // ============================================================
  // 1. MUSIC DATA
  // ============================================================

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  // Enharmonic display names for roots
  const ROOT_DISPLAY = {
    'C': 'C', 'C#': 'C# / Db', 'D': 'D', 'D#': 'D# / Eb', 'E': 'E', 'F': 'F',
    'F#': 'F# / Gb', 'G': 'G', 'G#': 'G# / Ab', 'A': 'A', 'A#': 'A# / Bb', 'B': 'B'
  };

  // Chord formulas: intervals in semitones from root
  const CHORD_FORMULAS = {
    'maj':      { name: 'Major',              intervals: [0, 4, 7] },
    'min':      { name: 'Minor',              intervals: [0, 3, 7] },
    'dim':      { name: 'Diminished',         intervals: [0, 3, 6] },
    'aug':      { name: 'Augmented',          intervals: [0, 4, 8] },
    'sus2':     { name: 'Sus2',               intervals: [0, 2, 7] },
    'sus4':     { name: 'Sus4',               intervals: [0, 5, 7] },
    'maj7':     { name: 'Major 7th',          intervals: [0, 4, 7, 11] },
    'min7':     { name: 'Minor 7th',          intervals: [0, 3, 7, 10] },
    '7':        { name: 'Dominant 7th',       intervals: [0, 4, 7, 10] },
    'dim7':     { name: 'Diminished 7th',     intervals: [0, 3, 6, 9] },
    'm7b5':     { name: 'Half-Diminished',    intervals: [0, 3, 6, 10] },
    'minMaj7':  { name: 'Minor-Major 7th',    intervals: [0, 3, 7, 11] },
    'aug7':     { name: 'Augmented 7th',      intervals: [0, 4, 8, 10] },
    '7sus4':    { name: '7sus4',              intervals: [0, 5, 7, 10] },
    'maj9':     { name: 'Major 9th',          intervals: [0, 4, 7, 11, 14] },
    'min9':     { name: 'Minor 9th',          intervals: [0, 3, 7, 10, 14] },
    '9':        { name: 'Dominant 9th',       intervals: [0, 4, 7, 10, 14] },
    'add9':     { name: 'Add9',               intervals: [0, 4, 7, 14] },
    '6':        { name: 'Major 6th',          intervals: [0, 4, 7, 9] },
    'min6':     { name: 'Minor 6th',          intervals: [0, 3, 7, 9] },
    '6/9':      { name: '6/9',                intervals: [0, 4, 7, 9, 14] },
    '11':       { name: 'Dominant 11th',      intervals: [0, 4, 7, 10, 14, 17] },
    '13':       { name: 'Dominant 13th',      intervals: [0, 4, 7, 10, 14, 21] },
    '5':        { name: 'Power',              intervals: [0, 7] },
    'maj7#11':  { name: 'Major 7th #11',      intervals: [0, 4, 7, 11, 18] },
    '7b9':      { name: 'Dominant 7th b9',    intervals: [0, 4, 7, 10, 13] },
    '7#9':      { name: 'Dominant 7th #9',    intervals: [0, 4, 7, 10, 15] }
  };

  // Short display names for chord types (used in chips)
  const CHORD_SHORT = {
    'maj': '', 'min': 'm', 'dim': 'dim', 'aug': 'aug', 'sus2': 'sus2', 'sus4': 'sus4',
    'maj7': 'maj7', 'min7': 'm7', '7': '7', 'dim7': 'dim7', 'm7b5': 'm7b5',
    'minMaj7': 'mMaj7', 'aug7': 'aug7', '7sus4': '7sus4',
    'maj9': 'maj9', 'min9': 'm9', '9': '9', 'add9': 'add9',
    '6': '6', 'min6': 'm6', '6/9': '6/9', '11': '11', '13': '13',
    '5': '5', 'maj7#11': 'maj7#11', '7b9': '7b9', '7#9': '7#9'
  };

  // Instrument display names
  const INSTRUMENT_NAMES = {
    'grand-piano': 'Grand Piano',
    'upright-piano': 'Upright Piano',
    'electric-piano': 'Electric Piano',
    'harpsichord': 'Harpsichord',
    'organ': 'Church Organ',
    'strings': 'Strings Ensemble',
    'acoustic-guitar': 'Acoustic Guitar'
  };

  // ============================================================
  // 2. SONG LIBRARY
  // ============================================================
  const SONGS = [
    {
      id: 'let-it-be',
      title: 'Let It Be',
      artist: 'The Beatles',
      genre: 'ballad',
      key: 'C major',
      bpm: 72,
      mood: 'Hopeful',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'A', type: 'min' }, { root: 'F', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'F', type: 'maj' }, { root: 'C', type: 'maj' }
      ]
    },
    {
      id: 'someone-like-you',
      title: 'Someone Like You',
      artist: 'Adele',
      genre: 'ballad',
      key: 'A major',
      bpm: 68,
      mood: 'Tender',
      progression: [
        { root: 'A', type: 'maj' }, { root: 'A', type: 'maj' },
        { root: 'E', type: 'maj' }, { root: 'E', type: 'maj' },
        { root: 'F#', type: 'min' }, { root: 'F#', type: 'min' },
        { root: 'D', type: 'maj' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'hallelujah',
      title: 'Hallelujah',
      artist: 'Leonard Cohen',
      genre: 'folk',
      key: 'C major',
      bpm: 56,
      mood: 'Reverent',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'A', type: 'min' },
        { root: 'C', type: 'maj' }, { root: 'A', type: 'min' },
        { root: 'F', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' }
      ]
    },
    {
      id: 'perfect',
      title: 'Perfect',
      artist: 'Ed Sheeran',
      genre: 'pop',
      key: 'G major',
      bpm: 63,
      mood: 'Romantic',
      progression: [
        { root: 'G', type: 'maj' }, { root: 'E', type: 'min' },
        { root: 'C', type: 'maj' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'all-of-me',
      title: 'All of Me',
      artist: 'John Legend',
      genre: 'soul',
      key: 'F minor',
      bpm: 63,
      mood: 'Devoted',
      progression: [
        { root: 'F', type: 'min' }, { root: 'D#', type: 'maj' },
        { root: 'A#', type: 'maj' }, { root: 'D#', type: 'maj' }
      ]
    },
    {
      id: 'cant-help-falling-in-love',
      title: "Can't Help Falling in Love",
      artist: 'Elvis Presley',
      genre: 'ballad',
      key: 'C major',
      bpm: 68,
      mood: 'Timeless',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'E', type: 'min' },
        { root: 'A', type: 'min' }, { root: 'A', type: 'min' },
        { root: 'F', type: 'maj' }, { root: 'C', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'G', type: 'maj' }
      ]
    },
    {
      id: 'imagine',
      title: 'Imagine',
      artist: 'John Lennon',
      genre: 'pop',
      key: 'C major',
      bpm: 76,
      mood: 'Dreamy',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'C', type: 'maj7' },
        { root: 'F', type: 'maj' }, { root: 'F', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'C', type: 'maj7' },
        { root: 'F', type: 'maj' }, { root: 'F', type: 'maj' }
      ]
    },
    {
      id: 'no-woman-no-cry',
      title: 'No Woman, No Cry',
      artist: 'Bob Marley',
      genre: 'reggae',
      key: 'C major',
      bpm: 78,
      mood: 'Warm',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'A', type: 'min' }, { root: 'F', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'F', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' }
      ]
    },
    {
      id: 'stand-by-me',
      title: 'Stand By Me',
      artist: 'Ben E. King',
      genre: 'soul',
      key: 'A major',
      bpm: 118,
      mood: 'Steady',
      progression: [
        { root: 'A', type: 'maj' }, { root: 'A', type: 'maj' },
        { root: 'F#', type: 'min' }, { root: 'F#', type: 'min' },
        { root: 'D', type: 'maj' }, { root: 'E', type: 'maj' },
        { root: 'A', type: 'maj' }, { root: 'A', type: 'maj' }
      ]
    },
    {
      id: 'thinking-out-loud',
      title: 'Thinking Out Loud',
      artist: 'Ed Sheeran',
      genre: 'pop',
      key: 'D major',
      bpm: 79,
      mood: 'Romantic',
      progression: [
        { root: 'D', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'A', type: 'maj' }
      ]
    },
    {
      id: 'a-thousand-years',
      title: 'A Thousand Years',
      artist: 'Christina Perri',
      genre: 'ballad',
      key: 'Bb major',
      bpm: 53,
      mood: 'Tender',
      progression: [
        { root: 'A#', type: 'maj' }, { root: 'A#', type: 'maj' },
        { root: 'F', type: 'maj' }, { root: 'F', type: 'maj' },
        { root: 'G', type: 'min' }, { root: 'G', type: 'min' },
        { root: 'D#', type: 'maj' }, { root: 'D#', type: 'maj' }
      ]
    },
    {
      id: 'someone-you-loved',
      title: 'Someone You Loved',
      artist: 'Lewis Capaldi',
      genre: 'ballad',
      key: 'Db major',
      bpm: 110,
      mood: 'Emotional',
      progression: [
        { root: 'C#', type: 'maj' }, { root: 'G#', type: 'maj' },
        { root: 'A#', type: 'min' }, { root: 'F#', type: 'maj' }
      ]
    },
    {
      id: 'let-her-go',
      title: 'Let Her Go',
      artist: 'Passenger',
      genre: 'folk',
      key: 'G major',
      bpm: 75,
      mood: 'Bittersweet',
      progression: [
        { root: 'E', type: 'min' }, { root: 'C', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'E', type: 'min' }, { root: 'C', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'shallow',
      title: 'Shallow',
      artist: 'Lady Gaga & Bradley Cooper',
      genre: 'pop',
      key: 'G major',
      bpm: 96,
      mood: 'Powerful',
      progression: [
        { root: 'E', type: 'min' }, { root: 'D', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'C', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'E', type: 'min' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'wonderful-tonight',
      title: 'Wonderful Tonight',
      artist: 'Eric Clapton',
      genre: 'rock',
      key: 'G major',
      bpm: 95,
      mood: 'Gentle',
      progression: [
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'amazing-grace',
      title: 'Amazing Grace',
      artist: 'Traditional',
      genre: 'gospel',
      key: 'G major',
      bpm: 70,
      mood: 'Reverent',
      progression: [
        { root: 'G', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'E', type: 'min' },
        { root: 'D', type: 'maj' }, { root: 'D', type: 'maj' }
      ]
    },
    {
      id: 'blessed-assurance',
      title: 'Blessed Assurance',
      artist: 'Fanny Crosby (Hymn)',
      genre: 'gospel',
      key: 'D major',
      bpm: 84,
      mood: 'Joyful',
      progression: [
        { root: 'D', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'A', type: 'maj' }, { root: 'A', type: 'maj' },
        { root: 'D', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'D', type: 'maj' }, { root: 'A', type: 'maj' }
      ]
    },
    {
      id: 'pachelbel-canon',
      title: "Canon in D (Pop Progression)",
      artist: 'Pachelbel / Pop Adaptation',
      genre: 'classic',
      key: 'D major',
      bpm: 72,
      mood: 'Elegant',
      progression: [
        { root: 'D', type: 'maj' }, { root: 'A', type: 'maj' },
        { root: 'B', type: 'min' }, { root: 'F#', type: 'min' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'A', type: 'maj' }
      ]
    },
    {
      id: 'happy-birthday',
      title: 'Happy Birthday',
      artist: 'Traditional',
      genre: 'classic',
      key: 'C major',
      bpm: 100,
      mood: 'Celebratory',
      progression: [
        { root: 'C', type: 'maj' }, { root: 'C', type: 'maj' },
        { root: 'G', type: 'maj' }, { root: 'G', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'C', type: 'maj' },
        { root: 'F', type: 'maj' }, { root: 'C', type: 'maj' }
      ]
    },
    {
      id: 'hey-jude',
      title: 'Hey Jude (Verse)',
      artist: 'The Beatles',
      genre: 'rock',
      key: 'F major',
      bpm: 74,
      mood: 'Anthemic',
      progression: [
        { root: 'F', type: 'maj' }, { root: 'C', type: 'maj' },
        { root: 'C', type: '7' },   { root: 'F', type: 'maj' },
        { root: 'A#', type: 'maj' },{ root: 'F', type: 'maj' },
        { root: 'C', type: '7' },   { root: 'F', type: 'maj' }
      ]
    },
    {
      id: 'knockin-on-heavens-door',
      title: "Knockin' on Heaven's Door",
      artist: 'Bob Dylan',
      genre: 'folk',
      key: 'G major',
      bpm: 68,
      mood: 'Soulful',
      progression: [
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'A', type: 'min' }, { root: 'A', type: 'min' },
        { root: 'G', type: 'maj' }, { root: 'D', type: 'maj' },
        { root: 'C', type: 'maj' }, { root: 'C', type: 'maj' }
      ]
    },
    {
      id: 'just-the-two-of-us',
      title: 'Just the Two of Us',
      artist: 'Grover Washington Jr. / Bill Withers',
      genre: 'soul',
      key: 'F minor',
      bpm: 96,
      mood: 'Smooth',
      progression: [
        { root: 'F', type: 'min7' }, { root: 'E', type: 'min7' },
        { root: 'D#', type: 'min7' }, { root: 'C#', type: 'maj7' },
        { root: 'C', type: 'min7' }, { root: 'B', type: '7' },
        { root: 'A#', type: 'maj7' }, { root: 'C', type: '7' }
      ]
    },
    {
      id: 'autumn-leaves',
      title: 'Autumn Leaves',
      artist: 'Jazz Standard',
      genre: 'classic',
      key: 'E minor',
      bpm: 100,
      mood: 'Reflective',
      progression: [
        { root: 'A', type: 'min7' }, { root: 'D', type: '7' },
        { root: 'G', type: 'maj7' }, { root: 'C', type: 'maj7' },
        { root: 'F#', type: 'm7b5' }, { root: 'B', type: '7' },
        { root: 'E', type: 'min' }, { root: 'E', type: 'min' }
      ]
    }
  ];

  // ============================================================
  // 3. MUSIC THEORY UTILITIES
  // ============================================================

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function noteIndex(noteName) {
    // Accepts sharps like "C#" and also flats like "Bb"
    const sharp = NOTE_NAMES.indexOf(noteName);
    if (sharp !== -1) return sharp;
    const flat = FLAT_NAMES.indexOf(noteName);
    if (flat !== -1) return flat;
    // Try some common enharmonics
    const enharmonics = {
      'Db': 1, 'Eb': 3, 'Gb': 6, 'Ab': 8, 'Bb': 10,
      'E#': 5, 'B#': 0, 'Fb': 4, 'Cb': 11
    };
    return enharmonics[noteName] !== undefined ? enharmonics[noteName] : 0;
  }

  function noteNameToMidi(noteName, octave) {
    return (octave + 1) * 12 + noteIndex(noteName);
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function midiToNoteName(midi) {
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return name + octave;
  }

  function midiToNoteParts(midi) {
    const index = ((midi % 12) + 12) % 12;
    return {
      name: NOTE_NAMES[index],
      octave: Math.floor(midi / 12) - 1,
      index: index,
      midi: midi
    };
  }

  function isBlackMidi(midi) {
    const pc = ((midi % 12) + 12) % 12;
    return [1, 3, 6, 8, 10].includes(pc);
  }

  function noteDisplayName(name) {
    // Show sharp name with flat hint for accidentals
    const idx = noteIndex(name);
    const sharp = NOTE_NAMES[idx];
    const flat = FLAT_NAMES[idx];
    if (sharp === flat) return sharp;
    return sharp; // prefer sharps in UI
  }

  function formatChordName(root, type) {
    const rootLabel = noteDisplayName(root);
    const formula = CHORD_FORMULAS[type];
    if (!formula) return rootLabel;
    const short = CHORD_SHORT[type];
    if (type === 'maj') return rootLabel + ' Major';
    if (type === 'min') return rootLabel + ' Minor';
    if (type === 'dim') return rootLabel + ' Diminished';
    if (type === 'aug') return rootLabel + ' Augmented';
    if (type === 'sus2') return rootLabel + ' Sus2';
    if (type === 'sus4') return rootLabel + ' Sus4';
    if (type === 'maj7') return rootLabel + ' Major 7th';
    if (type === 'min7') return rootLabel + ' Minor 7th';
    if (type === '7') return rootLabel + ' Dominant 7th';
    if (type === 'dim7') return rootLabel + ' Diminished 7th';
    if (type === 'm7b5') return rootLabel + ' Half-Diminished';
    if (type === 'minMaj7') return rootLabel + ' Minor-Major 7th';
    if (type === 'aug7') return rootLabel + ' Augmented 7th';
    if (type === '7sus4') return rootLabel + ' 7sus4';
    if (type === 'maj9') return rootLabel + ' Major 9th';
    if (type === 'min9') return rootLabel + ' Minor 9th';
    if (type === '9') return rootLabel + ' Dominant 9th';
    if (type === 'add9') return rootLabel + ' Add9';
    if (type === '6') return rootLabel + ' Major 6th';
    if (type === 'min6') return rootLabel + ' Minor 6th';
    if (type === '6/9') return rootLabel + ' 6/9';
    if (type === '11') return rootLabel + ' Dominant 11th';
    if (type === '13') return rootLabel + ' Dominant 13th';
    if (type === '5') return rootLabel + ' Power (5)';
    if (type === 'maj7#11') return rootLabel + ' Major 7th #11';
    if (type === '7b9') return rootLabel + ' Dominant 7th b9';
    if (type === '7#9') return rootLabel + ' Dominant 7th #9';
    return rootLabel + (short ? ' ' + short : '');
  }

  function formatChordSymbol(root, type) {
    const rootLabel = noteDisplayName(root);
    const short = CHORD_SHORT[type];
    return rootLabel + (short || '');
  }

  function getChord(root, type, octave) {
    const formula = CHORD_FORMULAS[type] || CHORD_FORMULAS['maj'];
    const rootMidi = noteNameToMidi(root, octave);
    const notes = formula.intervals.map((interval, i) => {
      const midi = rootMidi + interval;
      return {
        midi: midi,
        name: midiToNoteName(midi),
        noteName: NOTE_NAMES[((midi % 12) + 12) % 12],
        freq: midiToFreq(midi),
        isRoot: i === 0,
        interval: interval
      };
    });
    return {
      root: root,
      type: type,
      octave: octave,
      name: formatChordName(root, type),
      symbol: formatChordSymbol(root, type),
      notes: notes,
      midiNotes: notes.map(n => n.midi)
    };
  }

  function getChordNotesForDisplay(root, type) {
    const formula = CHORD_FORMULAS[type] || CHORD_FORMULAS['maj'];
    const rootIdx = noteIndex(root);
    return formula.intervals.map(interval => {
      const idx = ((rootIdx + interval) % 12 + 12) % 12;
      return NOTE_NAMES[idx];
    });
  }

  // ============================================================
  // 4. AUDIO ENGINE
  // ============================================================

  const AudioEngine = {
    ctx: null,
    master: null,
    dryGain: null,
    wetGain: null,
    convolver: null,
    compressor: null,
    filter: null,
    ready: false,
    reverbEnabled: true,
    masterVolume: 0.78,
    sustainOn: false,
    // Active voices: Map<voiceId, voiceObj>
    activeVoices: new Map(),
    // Notes being held by sustain pedal (not physically held but sustained)
    sustainedVoices: new Map(),
    // Track physically held keys by a key string
    heldKeys: new Set(),
    voiceSeq: 0,

    ensure() {
      if (this.ready) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return false;
        this.ctx = new Ctx();

        // Master chain: voices -> instrument bus -> compressor -> master gain -> destination
        // Also send to reverb
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -18;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 4;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.25;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.masterVolume;

        this.dryGain = this.ctx.createGain();
        this.dryGain.gain.value = 0.85;

        this.wetGain = this.ctx.createGain();
        this.wetGain.gain.value = 0.35;

        this.convolver = this.ctx.createConvolver();
        this.convolver.buffer = this.createImpulseResponse(2.8, 2.4);

        // Wiring
        // dry
        this.compressor.connect(this.dryGain);
        this.dryGain.connect(this.master);
        // wet
        this.compressor.connect(this.convolver);
        this.convolver.connect(this.wetGain);
        this.wetGain.connect(this.master);
        // out
        this.master.connect(this.ctx.destination);

        this.ready = true;
        this.applyReverb();
        return true;
      } catch (e) {
        console.warn('Audio init failed:', e);
        return false;
      }
    },

    createImpulseResponse(duration, decay) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * duration);
      const impulse = this.ctx.createBuffer(2, length, rate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          const t = i / length;
          // Early reflections + exponential tail
          const envelope = Math.pow(1 - t, decay);
          // A little stereo decorrelation
          data[i] = (Math.random() * 2 - 1) * envelope;
        }
      }
      return impulse;
    },

    setMasterVolume(value01) {
      this.masterVolume = clamp(value01, 0, 1);
      if (this.master) {
        this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
      }
    },

    setReverb(enabled) {
      this.reverbEnabled = !!enabled;
      this.applyReverb();
    },

    applyReverb() {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      if (this.reverbEnabled) {
        this.wetGain.gain.setTargetAtTime(0.35, t, 0.05);
        this.dryGain.gain.setTargetAtTime(0.85, t, 0.05);
      } else {
        this.wetGain.gain.setTargetAtTime(0.0, t, 0.05);
        this.dryGain.gain.setTargetAtTime(1.0, t, 0.05);
      }
    },

    setSustain(on) {
      this.sustainOn = !!on;
      if (!this.sustainOn) {
        // Release all sustained notes that are no longer physically held
        for (const [id, voice] of this.sustainedVoices) {
          this.releaseVoice(voice, 0.15);
          this.activeVoices.delete(id);
        }
        this.sustainedVoices.clear();
      }
    },

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') {
        return this.ctx.resume();
      }
      return Promise.resolve();
    },

    // ---- Instrument definitions ----
    getInstrumentPreset(name) {
      const presets = {
        'grand-piano': {
          type: 'piano',
          gain: 0.72,
          harmonics: [1, 0.55, 0.32, 0.14, 0.08, 0.04, 0.02],
          attack: 0.008,
          decay: 1.6,
          sustain: 0.08,
          release: 0.55,
          brightness: 1.0,
          detuneCents: 1.2,
          hammerNoise: 0.08,
          lowpass: 6200
        },
        'upright-piano': {
          type: 'piano',
          gain: 0.68,
          harmonics: [1, 0.48, 0.24, 0.10, 0.05, 0.02],
          attack: 0.010,
          decay: 1.1,
          sustain: 0.06,
          release: 0.4,
          brightness: 0.82,
          detuneCents: 2.2,
          hammerNoise: 0.10,
          lowpass: 4200
        },
        'electric-piano': {
          type: 'epiano',
          gain: 0.62,
          attack: 0.008,
          decay: 2.2,
          sustain: 0.18,
          release: 0.9,
          modRatio: 2,
          modIndex: 3.5,
          modDecay: 0.6,
          tineRatio: 7,
          tineMix: 0.08
        },
        'harpsichord': {
          type: 'harpsichord',
          gain: 0.52,
          attack: 0.004,
          decay: 1.4,
          sustain: 0.0,
          release: 0.25,
          brightness: 1.4,
          lowpass: 7000
        },
        'organ': {
          type: 'organ',
          gain: 0.42,
          drawbars: [1.0, 0.8, 0.9, 0.0, 0.6, 0.0, 0.35, 0.0, 0.22],
          attack: 0.03,
          decay: 0.1,
          sustain: 0.95,
          release: 0.12,
          vibratoRate: 5.5,
          vibratoDepth: 6,
          percussion: 0.12
        },
        'strings': {
          type: 'strings',
          gain: 0.34,
          attack: 0.35,
          decay: 0.6,
          sustain: 0.82,
          release: 0.9,
          vibratoRate: 5.2,
          vibratoDepth: 10,
          detune: 8,
          lowpass: 3800
        },
        'acoustic-guitar': {
          type: 'guitar',
          gain: 0.72,
          attack: 0.005,
          decay: 2.0,
          sustain: 0.0,
          release: 0.35,
          brightness: 1.1,
          bodyResonance: 0.25
        }
      };
      return presets[name] || presets['grand-piano'];
    },

    playNote(midi, instrumentName, velocity = 0.8, holdId = null) {
      if (!this.ensure()) return null;
      this.resume();

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const preset = this.getInstrumentPreset(instrumentName);
      const freq = midiToFreq(midi);
      const vel = clamp(velocity, 0.05, 1);

      // If same holdId is already playing (or parked by sustain), stop it first (retrigger)
      if (holdId) {
        const existingActive = this.activeVoices.get(holdId);
        if (existingActive) {
          this.killVoice(existingActive, 0.02);
          this.activeVoices.delete(holdId);
        }
        const existingSustained = this.sustainedVoices.get(holdId);
        if (existingSustained) {
          this.killVoice(existingSustained, 0.02);
          this.sustainedVoices.delete(holdId);
        }
      }

      const voice = {
        id: holdId || ('v' + (++this.voiceSeq)),
        midi: midi,
        instrument: instrumentName,
        nodes: [],
        gainNode: null,
        startedAt: now,
        released: false,
        preset: preset
      };

      // Voice output gain
      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(0.0001, now);
      vGain.connect(this.compressor);
      voice.gainNode = vGain;

      try {
        switch (preset.type) {
          case 'piano':
            this.buildPianoVoice(voice, freq, vel, preset, now);
            break;
          case 'epiano':
            this.buildEPianoVoice(voice, freq, vel, preset, now);
            break;
          case 'harpsichord':
            this.buildHarpsichordVoice(voice, freq, vel, preset, now);
            break;
          case 'organ':
            this.buildOrganVoice(voice, freq, vel, preset, now);
            break;
          case 'strings':
            this.buildStringsVoice(voice, freq, vel, preset, now);
            break;
          case 'guitar':
            this.buildGuitarVoice(voice, freq, vel, preset, now);
            break;
          default:
            this.buildPianoVoice(voice, freq, vel, preset, now);
        }
      } catch (e) {
        console.warn('Voice build failed:', e);
        try { vGain.disconnect(); } catch (_) {}
        return null;
      }

      this.activeVoices.set(voice.id, voice);

      // Safety cleanup after long time
      const maxLife = (preset.type === 'organ' || preset.type === 'strings') ? 30 : 10;
      voice.cleanupTimer = setTimeout(() => {
        if (this.activeVoices.get(voice.id) === voice) {
          this.killVoice(voice, 0.05);
          this.activeVoices.delete(voice.id);
          this.sustainedVoices.delete(voice.id);
        }
      }, maxLife * 1000);

      return voice;
    },

    buildPianoVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const harmonics = preset.harmonics;
      const brightness = preset.brightness * (0.7 + vel * 0.6);

      // Overall envelope
      const peak = preset.gain * vel;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * preset.sustain), now + preset.attack + preset.decay);

      // Tone filter (brightness)
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const cutoff = preset.lowpass * (0.6 + vel * 0.7);
      filter.frequency.setValueAtTime(cutoff, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(800, cutoff * 0.35), now + preset.decay * 0.8);
      filter.Q.value = 0.5;
      filter.connect(out);
      voice.filterNode = filter;

      // Harmonics
      harmonics.forEach((amp, i) => {
        if (amp < 0.001) return;
        const partial = i + 1;
        // Slight inharmonicity for upper partials (piano realism)
        const inharmonicity = 1 + (partial * partial - 1) * 0.00012 * preset.detuneCents;
        const partialFreq = freq * partial * inharmonicity;
        if (partialFreq > 18000) return;

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(partialFreq, now);

        // Subtle detune for warmth
        if (partial > 1) {
          osc.detune.setValueAtTime((Math.random() - 0.5) * preset.detuneCents * partial * 0.4, now);
        }

        const g = ctx.createGain();
        // Higher partials decay faster
        const partialAmp = amp * (1 / (1 + (partial - 1) * 0.18)) * brightness;
        const partialDecay = preset.decay * (1 / (1 + (partial - 1) * 0.35));
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(Math.max(0.0001, partialAmp), now + preset.attack);
        g.gain.exponentialRampToValueAtTime(0.0001, now + preset.attack + Math.max(0.15, partialDecay));

        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + preset.attack + partialDecay + 0.1);
        voice.nodes.push(osc, g);
      });

      // Hammer noise (attack thump)
      if (preset.hammerNoise > 0) {
        const noiseDur = 0.03;
        const bufferSize = Math.floor(ctx.sampleRate * noiseDur);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 3);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;

        const noiseFilter = ctx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = Math.min(5000, freq * 4);
        noiseFilter.Q.value = 0.7;

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(preset.hammerNoise * vel * preset.gain, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(out);
        noise.start(now);
        noise.stop(now + noiseDur + 0.01);
        voice.nodes.push(noise, noiseFilter, noiseGain);
      }
    },

    buildEPianoVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const peak = preset.gain * vel;

      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * preset.sustain), now + preset.attack + preset.decay);

      // FM carrier
      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, now);

      // Modulator (main FM)
      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * preset.modRatio, now);

      const modGain = ctx.createGain();
      const modIndex = preset.modIndex * (0.5 + vel * 0.8);
      modGain.gain.setValueAtTime(freq * modIndex, now);
      modGain.gain.exponentialRampToValueAtTime(freq * 0.15, now + preset.modDecay);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      // Tine (high partial for bell attack)
      const tine = ctx.createOscillator();
      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * preset.tineRatio, now);

      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(peak * preset.tineMix * vel, now);
      tineGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      // Slight chorusing with a second carrier
      const carrier2 = ctx.createOscillator();
      carrier2.type = 'sine';
      carrier2.frequency.setValueAtTime(freq, now);
      carrier2.detune.setValueAtTime(6, now);

      const carrier2Gain = ctx.createGain();
      carrier2Gain.gain.value = 0.35;

      const mainGain = ctx.createGain();
      mainGain.gain.value = 1.0;

      carrier.connect(mainGain);
      carrier2.connect(carrier2Gain);
      carrier2Gain.connect(mainGain);
      tine.connect(tineGain);
      tineGain.connect(out);
      mainGain.connect(out);

      carrier.start(now);
      carrier2.start(now);
      mod.start(now);
      tine.start(now);

      const stopAt = now + preset.attack + preset.decay + 0.2;
      carrier.stop(stopAt);
      carrier2.stop(stopAt);
      mod.stop(stopAt);
      tine.stop(now + 0.5);

      voice.nodes.push(carrier, carrier2, mod, tine, modGain, tineGain, carrier2Gain, mainGain);
    },

    buildHarpsichordVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const peak = preset.gain * vel;

      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.15), now + preset.attack + 0.25);
      out.gain.exponentialRampToValueAtTime(0.0001, now + preset.attack + preset.decay);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(preset.lowpass * (0.7 + vel * 0.5), now);
      filter.frequency.exponentialRampToValueAtTime(1200, now + 0.8);
      filter.Q.value = 1.2;
      filter.connect(out);
      voice.filterNode = filter;

      // Main tone: sawtooth + square mix for the buzz
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, now);

      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(freq, now);
      osc2.detune.setValueAtTime(3, now);

      const g1 = ctx.createGain();
      g1.gain.value = 0.7;
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;

      // Octave partial for brightness
      const osc3 = ctx.createOscillator();
      osc3.type = 'sawtooth';
      osc3.frequency.setValueAtTime(freq * 2, now);
      const g3 = ctx.createGain();
      g3.gain.value = 0.12;

      // Pluck noise
      const noiseDur = 0.02;
      const bufferSize = Math.floor(ctx.sampleRate * noiseDur);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.value = 2000;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.12 * vel, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

      osc1.connect(g1); g1.connect(filter);
      osc2.connect(g2); g2.connect(filter);
      osc3.connect(g3); g3.connect(filter);
      noise.connect(noiseFilter); noiseFilter.connect(noiseGain); noiseGain.connect(out);

      const stopAt = now + preset.attack + preset.decay + 0.1;
      osc1.start(now); osc2.start(now); osc3.start(now); noise.start(now);
      osc1.stop(stopAt); osc2.stop(stopAt); osc3.stop(stopAt); noise.stop(now + noiseDur + 0.01);

      voice.nodes.push(osc1, osc2, osc3, noise, g1, g2, g3, noiseFilter, noiseGain, filter);
    },

    buildOrganVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const peak = preset.gain * (0.7 + vel * 0.3);

      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.setValueAtTime(peak * preset.sustain, now + preset.attack + preset.decay);

      // Gentle vibrato via LFO on a gain node? Or pitch. Let's do pitch vibrato.
      const vibrato = ctx.createOscillator();
      vibrato.type = 'sine';
      vibrato.frequency.setValueAtTime(preset.vibratoRate, now);
      const vibratoGain = ctx.createGain();
      vibratoGain.gain.setValueAtTime(preset.vibratoDepth, now);
      vibrato.connect(vibratoGain);

      // Drawbar harmonics (multipliers)
      const multipliers = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8];
      const drawbars = preset.drawbars;

      const toneMix = ctx.createGain();
      toneMix.gain.value = 1;
      toneMix.connect(out);

      multipliers.forEach((mult, i) => {
        const level = drawbars[i] || 0;
        if (level <= 0) return;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);
        // Connect vibrato to frequency
        vibratoGain.connect(osc.frequency);

        const g = ctx.createGain();
        g.gain.value = level * 0.18;
        osc.connect(g);
        g.connect(toneMix);
        osc.start(now);
        voice.nodes.push(osc, g);
      });

      // Percussion click
      if (preset.percussion > 0) {
        const clickOsc = ctx.createOscillator();
        clickOsc.type = 'sine';
        clickOsc.frequency.setValueAtTime(freq * 4, now);
        const clickGain = ctx.createGain();
        clickGain.gain.setValueAtTime(peak * preset.percussion, now);
        clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        clickOsc.connect(clickGain);
        clickGain.connect(out);
        clickOsc.start(now);
        clickOsc.stop(now + 0.1);
        voice.nodes.push(clickOsc, clickGain);
      }

      // Leslie-ish subtle tremolo on output
      const trem = ctx.createOscillator();
      trem.type = 'sine';
      trem.frequency.setValueAtTime(3.2, now);
      const tremGain = ctx.createGain();
      tremGain.gain.value = 0.06;
      const tremBase = ctx.createGain();
      tremBase.gain.value = 0.94;
      trem.connect(tremGain);
      tremGain.connect(tremBase.gain);
      // Insert tremolo: reroute toneMix -> tremBase -> out
      toneMix.disconnect();
      toneMix.connect(tremBase);
      tremBase.connect(out);
      trem.start(now);

      vibrato.start(now);
      voice.nodes.push(vibrato, vibratoGain, trem, tremGain, tremBase, toneMix);
      // Organ sustains until released; nodes stopped on release
    },

    buildStringsVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const peak = preset.gain * (0.7 + vel * 0.35);

      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.linearRampToValueAtTime(peak * preset.sustain, now + preset.attack + preset.decay);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(preset.lowpass * (0.7 + vel * 0.4), now);
      filter.Q.value = 0.4;
      filter.connect(out);
      voice.filterNode = filter;

      // Vibrato
      const vibrato = ctx.createOscillator();
      vibrato.type = 'sine';
      vibrato.frequency.setValueAtTime(preset.vibratoRate, now);
      const vibratoGain = ctx.createGain();
      vibratoGain.gain.setValueAtTime(preset.vibratoDepth * 0.5, now);
      // delayed vibrato onset
      vibratoGain.gain.setValueAtTime(0, now);
      vibratoGain.gain.linearRampToValueAtTime(preset.vibratoDepth, now + 0.8);
      vibrato.connect(vibratoGain);
      vibrato.start(now);

      // Multiple detuned saw oscillators for ensemble
      const detunes = [-preset.detune, -preset.detune * 0.4, 0, preset.detune * 0.4, preset.detune];
      const mix = ctx.createGain();
      mix.gain.value = 0.35;
      mix.connect(filter);

      detunes.forEach((det, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(det, now);
        vibratoGain.connect(osc.frequency);

        // Pan-ish spread via slight gain differences (simple stereo feel through filter)
        const g = ctx.createGain();
        g.gain.value = idx === 2 ? 0.9 : 0.55;
        osc.connect(g);
        g.connect(mix);
        osc.start(now);
        voice.nodes.push(osc, g);
      });

      // Add a sub sine for body
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, now);
      const subGain = ctx.createGain();
      subGain.gain.value = 0.25;
      sub.connect(subGain);
      subGain.connect(mix);
      sub.start(now);

      voice.nodes.push(vibrato, vibratoGain, mix, sub, subGain, filter);
    },

    buildGuitarVoice(voice, freq, vel, preset, now) {
      const ctx = this.ctx;
      const out = voice.gainNode;
      const peak = preset.gain * vel;

      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(0.0001, now);
      out.gain.linearRampToValueAtTime(peak, now + preset.attack);
      out.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.18), now + 0.4);
      out.gain.exponentialRampToValueAtTime(0.0001, now + preset.attack + preset.decay);

      // Pluck noise burst
      const noiseDur = 0.025;
      const bufferSize = Math.floor(ctx.sampleRate * noiseDur);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = Math.min(6000, freq * 6);
      noiseFilter.Q.value = 0.8;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.35 * vel, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(out);
      noise.start(now);
      noise.stop(now + noiseDur + 0.01);
      voice.nodes.push(noise, noiseFilter, noiseGain);

      // String body: resonant filtered oscillators
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4500 * (0.6 + vel * 0.6), now);
      filter.frequency.exponentialRampToValueAtTime(600, now + 1.2);
      filter.Q.value = 0.7;
      filter.connect(out);
      voice.filterNode = filter;

      // Harmonics with pluck-like decay
      const harmonicAmps = [1.0, 0.45, 0.22, 0.12, 0.07, 0.03];
      harmonicAmps.forEach((amp, i) => {
        const partial = i + 1;
        const partialFreq = freq * partial;
        if (partialFreq > 12000) return;

        const osc = ctx.createOscillator();
        // Mix triangle and saw for guitar character
        osc.type = i < 2 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(partialFreq, now);
        // Tiny detune for realism
        osc.detune.setValueAtTime((Math.random() - 0.5) * 4, now);

        const g = ctx.createGain();
        const decay = preset.decay / (1 + (partial - 1) * 0.45);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp * 0.55, now + preset.attack);
        g.gain.exponentialRampToValueAtTime(0.0001, now + preset.attack + decay);

        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + preset.attack + decay + 0.05);
        voice.nodes.push(osc, g);
      });

      // Body resonance (low thump)
      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(Math.max(80, freq * 0.5), now);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(preset.bodyResonance * vel * peak, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      body.connect(bodyGain);
      bodyGain.connect(out);
      body.start(now);
      body.stop(now + 0.3);
      voice.nodes.push(body, bodyGain);
    },

    // ---- Release / stop ----
    releaseNote(holdId, options = {}) {
      if (!holdId) return;
      const voice = this.activeVoices.get(holdId);
      if (!voice) return;

      // If sustain pedal is down and this isn't a forced release, park the voice
      if (this.sustainOn && !options.force && !options.fromSustain) {
        this.sustainedVoices.set(holdId, voice);
        this.activeVoices.delete(holdId);
        return;
      }

      this.sustainedVoices.delete(holdId);
      this.activeVoices.delete(holdId);

      const preset = voice.preset || { release: 0.3, type: 'piano' };
      const fade = options.fade !== undefined ? options.fade : preset.release;
      this.releaseVoice(voice, fade);
    },

    releaseVoice(voice, fadeTime) {
      if (!voice || voice.released) return;
      voice.released = true;
      if (voice.cleanupTimer) {
        clearTimeout(voice.cleanupTimer);
        voice.cleanupTimer = null;
      }

      if (!this.ctx) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const fade = Math.max(0.02, fadeTime || 0.3);

      try {
        const g = voice.gainNode;
        if (g) {
          g.gain.cancelScheduledValues(now);
          const current = Math.max(0.0001, g.gain.value);
          g.gain.setValueAtTime(current, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + fade);
        }

        // Stop oscillators after fade
        const stopAt = now + fade + 0.05;
        voice.nodes.forEach(node => {
          if (node && typeof node.stop === 'function') {
            try { node.stop(stopAt); } catch (_) { /* already stopped */ }
          }
        });

        // Disconnect after stop
        setTimeout(() => {
          this.disconnectVoice(voice);
        }, (fade + 0.15) * 1000);
      } catch (e) {
        this.disconnectVoice(voice);
      }
    },

    killVoice(voice, fadeTime) {
      if (!voice) return;
      this.releaseVoice(voice, fadeTime || 0.02);
    },

    disconnectVoice(voice) {
      if (!voice || voice.disconnected) return;
      voice.disconnected = true;
      const nodes = voice.nodes || [];
      nodes.forEach(node => {
        try { if (node.disconnect) node.disconnect(); } catch (_) {}
      });
      try { if (voice.gainNode) voice.gainNode.disconnect(); } catch (_) {}
      try { if (voice.filterNode) voice.filterNode.disconnect(); } catch (_) {}
      voice.nodes = [];
    },

    stopAll(fade) {
      const f = fade !== undefined ? fade : 0.08;
      for (const [id, voice] of this.activeVoices) {
        this.releaseVoice(voice, f);
      }
      this.activeVoices.clear();
      for (const [id, voice] of this.sustainedVoices) {
        this.releaseVoice(voice, f);
      }
      this.sustainedVoices.clear();
      this.heldKeys.clear();
    },

    // Stop all voices that belong to a given "source" prefix (used by arpeggio/loop)
    stopByPrefix(prefix, fade) {
      const f = fade !== undefined ? fade : 0.08;
      for (const [id, voice] of this.activeVoices) {
        if (String(id).startsWith(prefix)) {
          this.releaseVoice(voice, f);
          this.activeVoices.delete(id);
        }
      }
      for (const [id, voice] of this.sustainedVoices) {
        if (String(id).startsWith(prefix)) {
          this.releaseVoice(voice, f);
          this.sustainedVoices.delete(id);
        }
      }
    }
  };

  // ============================================================
  // 5. STATE & DOM
  // ============================================================

  const state = {
    instrument: 'grand-piano',
    volume: 0.78,
    reverb: true,
    sustain: false,

    mode: 'single', // 'single' | 'split' | 'duet'
    splitPoint: 60, // MIDI note (C4)
    splitLeftInstrument: 'strings',
    splitRightInstrument: 'grand-piano',
    duetLowerInstrument: 'grand-piano',
    duetUpperInstrument: 'electric-piano',

    // Single keyboard range
    baseOctave: 3, // keyboard starts at C of this octave
    octaves: 3,    // number of octaves to show

    showLabels: false,
    showBindings: false,

    // Chord explorer
    chordRoot: 'C',
    chordType: 'maj',

    // Playback
    chordLooping: false,
    chordArpeggiating: false,
    arpPattern: 'up',
    bpm: 120,
    arpRate: 0.25, // quarter note in beats

    // Progression
    progression: [], // [{root, type}]
    progLooping: false,
    progArpeggiating: false,
    progIndex: 0,

    // Song
    activeSongId: null,
    songLooping: false,
    songArpeggiating: false,
    songIndex: 0,

    // Internal timers
    chordLoopTimer: null,
    chordArpTimer: null,
    progTimer: null,
    songTimer: null,

    // Pointer tracking for glissando/mouse hold
    pointerDown: false,
    activePointerNotes: new Map(), // pointerId -> {midi, holdId, element}

    // Currently highlighted chord notes on keyboard (MIDI numbers)
    highlightedMidis: new Set(),
    highlightedRootMidi: null
  };

  // DOM refs
  const $ = (id) => document.getElementById(id);

  const dom = {
    instrumentSelect: $('instrumentSelect'),
    masterVolume: $('masterVolume'),
    volumeValue: $('volumeValue'),
    reverbToggle: $('reverbToggle'),
    sustainToggle: $('sustainToggle'),

    // Mode
    modeButtons: Array.from(document.querySelectorAll('.segmented-btn[data-mode]')),
    splitControls: $('splitControls'),
    duetControls: $('duetControls'),
    splitPoint: $('splitPoint'),
    splitLeftInstrument: $('splitLeftInstrument'),
    splitRightInstrument: $('splitRightInstrument'),
    duetLowerInstrument: $('duetLowerInstrument'),
    duetUpperInstrument: $('duetUpperInstrument'),

    nowPlayingValue: $('nowPlayingValue'),

    // Chord explorer
    chordRoot: $('chordRoot'),
    chordType: $('chordType'),
    chordName: $('chordName'),
    chordNotes: $('chordNotes'),
    chordPlayOnce: $('chordPlayOnce'),
    chordPlayBtn: $('chordPlayBtn'),
    chordLoopBtn: $('chordLoopBtn'),
    chordArpBtn: $('chordArpBtn'),
    arpPattern: $('arpPattern'),
    bpmRange: $('bpmRange'),
    bpmValue: $('bpmValue'),
    arpRate: $('arpRate'),
    chordNotePills: $('chordNotePills'),

    // Progression
    addToProgression: $('addToProgression'),
    progressionSlots: $('progressionSlots'),
    progressionEmpty: $('progressionEmpty'),
    progPlayBtn: $('progPlayBtn'),
    progLoopBtn: $('progLoopBtn'),
    progArpBtn: $('progArpBtn'),
    progClearBtn: $('progClearBtn'),

    // Keyboard
    showNoteLabels: $('showNoteLabels'),
    showKeyBindings: $('showKeyBindings'),
    octaveDown: $('octaveDown'),
    octaveUp: $('octaveUp'),
    octaveValue: $('octaveValue'),
    pianoDisplay: $('pianoDisplay'),
    displayChord: $('displayChord'),
    displayNotes: $('displayNotes'),
    displayMode: $('displayMode'),
    keyboardArea: $('keyboardArea'),
    singleKeyboardWrap: $('singleKeyboardWrap'),
    keyboard: $('keyboard'),
    duetWrap: $('duetWrap'),
    keyboardUpper: $('keyboardUpper'),
    keyboardLower: $('keyboardLower'),
    duetUpperLabel: $('duetUpperLabel'),
    duetLowerLabel: $('duetLowerLabel'),

    // Songs
    songSearch: $('songSearch'),
    songGenre: $('songGenre'),
    songsCount: $('songsCount'),
    songList: $('songList'),

    // Song stage
    songStageTitle: $('songStageTitle'),
    songStageMeta: $('songStageMeta'),
    songStageChords: $('songStageChords'),
    songPlayBtn: $('songPlayBtn'),
    songLoopBtn: $('songLoopBtn'),
    songArpBtn: $('songArpBtn'),
    songStopBtn: $('songStopBtn')
  };

  // ============================================================
  // 6. KEYBOARD RENDERING
  // ============================================================

  // Computer keyboard mapping (for single keyboard mode)
  // Maps KeyboardEvent.code/key to semitone offset from the base C
  const KEY_BINDINGS = [
    // Lower octave (C..B)
    { code: 'KeyA',  offset: 0,  label: 'A',  white: true },
    { code: 'KeyW',  offset: 1,  label: 'W',  white: false },
    { code: 'KeyS',  offset: 2,  label: 'S',  white: true },
    { code: 'KeyE',  offset: 3,  label: 'E',  white: false },
    { code: 'KeyD',  offset: 4,  label: 'D',  white: true },
    { code: 'KeyF',  offset: 5,  label: 'F',  white: true },
    { code: 'KeyT',  offset: 6,  label: 'T',  white: false },
    { code: 'KeyG',  offset: 7,  label: 'G',  white: true },
    { code: 'KeyY',  offset: 8,  label: 'Y',  white: false },
    { code: 'KeyH',  offset: 9,  label: 'H',  white: true },
    { code: 'KeyU',  offset: 10, label: 'U',  white: false },
    { code: 'KeyJ',  offset: 11, label: 'J',  white: true },
    // Upper octave (C..E)
    { code: 'KeyK',  offset: 12, label: 'K',  white: true },
    { code: 'KeyO',  offset: 13, label: 'O',  white: false },
    { code: 'KeyL',  offset: 14, label: 'L',  white: true },
    { code: 'KeyP',  offset: 15, label: 'P',  white: false },
    { code: 'Semicolon', offset: 16, label: ';', white: true },
    { code: 'Quote', offset: 17, label: "'", white: true }
  ];

  function getBindingForMidi(midi, baseMidi) {
    const offset = midi - baseMidi;
    const binding = KEY_BINDINGS.find(b => b.offset === offset);
    return binding ? binding.label : '';
  }

  function buildKeyboard(container, startMidi, endMidi, options = {}) {
    container.innerHTML = '';
    container.classList.toggle('show-labels', !!state.showLabels);
    container.classList.toggle('show-bindings', !!state.showBindings);

    const whiteKeys = [];
    const blackKeys = [];

    for (let midi = startMidi; midi <= endMidi; midi++) {
      const pc = ((midi % 12) + 12) % 12;
      const black = [1, 3, 6, 8, 10].includes(pc);
      const noteName = NOTE_NAMES[pc];
      const octave = Math.floor(midi / 12) - 1;
      const fullName = noteName + octave;

      if (black) {
        blackKeys.push({ midi, pc, noteName, octave, fullName });
      } else {
        whiteKeys.push({ midi, pc, noteName, octave, fullName });
      }
    }

    // Render white keys first
    whiteKeys.forEach((k) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key-white';
      btn.dataset.midi = String(k.midi);
      btn.dataset.note = k.fullName;
      btn.setAttribute('aria-label', k.fullName);
      btn.setAttribute('aria-pressed', 'false');

      const label = document.createElement('span');
      label.className = 'key-label';
      // Show C notes with octave, others just note name (when labels on)
      label.textContent = k.noteName === 'C' ? k.fullName : k.noteName;
      btn.appendChild(label);

      // Binding hint (only for single keyboard)
      if (options.showBindings) {
        const baseMidi = noteNameToMidi('C', state.baseOctave);
        const binding = getBindingForMidi(k.midi, baseMidi);
        if (binding) {
          const hint = document.createElement('span');
          hint.className = 'key-binding';
          hint.textContent = binding;
          btn.appendChild(hint);
        }
      }

      // Split point marker
      if (options.splitPoint && k.midi === options.splitPoint) {
        btn.classList.add('split-point');
      }

      container.appendChild(btn);
    });

    // Position black keys absolutely relative to the white key layout
    // We need to compute positions after white keys are in DOM. We'll do it with percentages.
    const whiteCount = whiteKeys.length;
    // Map midi -> white key index
    const whiteIndexByMidi = new Map();
    whiteKeys.forEach((k, i) => whiteIndexByMidi.set(k.midi, i));

    blackKeys.forEach((k) => {
      // Find the white key immediately before this black key
      let prevWhiteIndex = -1;
      for (let m = k.midi - 1; m >= startMidi; m--) {
        if (whiteIndexByMidi.has(m)) {
          prevWhiteIndex = whiteIndexByMidi.get(m);
          break;
        }
      }
      if (prevWhiteIndex < 0) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'key-black';
      btn.dataset.midi = String(k.midi);
      btn.dataset.note = k.fullName;
      btn.setAttribute('aria-label', k.fullName);
      btn.setAttribute('aria-pressed', 'false');

      const label = document.createElement('span');
      label.className = 'key-label';
      label.textContent = k.noteName;
      btn.appendChild(label);

      if (options.showBindings) {
        const baseMidi = noteNameToMidi('C', state.baseOctave);
        const binding = getBindingForMidi(k.midi, baseMidi);
        if (binding) {
          const hint = document.createElement('span');
          hint.className = 'key-binding';
          hint.textContent = binding;
          btn.appendChild(hint);
        }
      }

      // Position: center the black key on the boundary between prevWhiteIndex and prevWhiteIndex+1
      const whiteWidthPct = 100 / whiteCount;
      const blackWidthPct = whiteWidthPct * 0.62;
      const leftPct = (prevWhiteIndex + 1) * whiteWidthPct - (blackWidthPct / 2);

      btn.style.width = blackWidthPct + '%';
      btn.style.left = leftPct + '%';

      // Store reference for split marker
      container.appendChild(btn);
    });

    // Split marker label
    if (options.splitPoint) {
      const splitMidi = options.splitPoint;
      // Find position of the split point
      let splitWhiteIndex = whiteIndexByMidi.get(splitMidi);
      if (splitWhiteIndex === undefined) {
        // If split point is a black key, find next white key
        for (let m = splitMidi; m <= endMidi; m++) {
          if (whiteIndexByMidi.has(m)) { splitWhiteIndex = whiteIndexByMidi.get(m); break; }
        }
      }
      if (splitWhiteIndex !== undefined) {
        const whiteWidthPct = 100 / whiteCount;
        const marker = document.createElement('div');
        marker.className = 'split-marker';
        marker.style.left = (splitWhiteIndex * whiteWidthPct) + '%';
        marker.textContent = 'split';
        container.appendChild(marker);
      }
    }

    // Apply current highlights
    applyHighlightsToContainer(container);
  }

  function getSingleKeyboardRange() {
    const start = noteNameToMidi('C', state.baseOctave);
    const end = noteNameToMidi('B', state.baseOctave + state.octaves - 1);
    return { start, end };
  }

  function renderSingleKeyboard() {
    const { start, end } = getSingleKeyboardRange();
    const options = {
      showBindings: state.showBindings,
      splitPoint: state.mode === 'split' ? state.splitPoint : null
    };
    buildKeyboard(dom.keyboard, start, end, options);

    // Update octave label
    const startName = midiToNoteName(start);
    const endName = midiToNoteName(end);
    dom.octaveValue.textContent = startName + ' – ' + endName;

    // Update keyboard heading/display
    dom.displayMode.textContent = state.mode === 'split' ? 'Split' : 'Solo';
  }

  function renderDuetKeyboards() {
    // Upper: C4 to B5 (2 octaves)
    buildKeyboard(dom.keyboardUpper, noteNameToMidi('C', 4), noteNameToMidi('B', 5), { showBindings: false });
    // Lower: C3 to B4 (2 octaves)
    buildKeyboard(dom.keyboardLower, noteNameToMidi('C', 3), noteNameToMidi('B', 4), { showBindings: false });

    dom.duetUpperLabel.textContent = INSTRUMENT_NAMES[state.duetUpperInstrument] || state.duetUpperInstrument;
    dom.duetLowerLabel.textContent = INSTRUMENT_NAMES[state.duetLowerInstrument] || state.duetLowerInstrument;
    dom.displayMode.textContent = 'Duet';
  }

  function renderAllKeyboards() {
    if (state.mode === 'duet') {
      renderDuetKeyboards();
    } else {
      renderSingleKeyboard();
    }
  }

  function clearHighlights() {
    state.highlightedMidis = new Set();
    state.highlightedRootMidi = null;
    document.querySelectorAll('.key-white.is-highlighted, .key-black.is-highlighted, .key-white.is-root, .key-black.is-root')
      .forEach(el => {
        el.classList.remove('is-highlighted', 'is-root');
      });
  }

  function applyHighlightsToContainer(container) {
    if (!container) return;
    const keys = container.querySelectorAll('[data-midi]');
    keys.forEach(key => {
      const midi = parseInt(key.dataset.midi, 10);
      const pc = ((midi % 12) + 12) % 12;
      const isHighlighted = state.highlightedMidis.has(pc);
      const isRoot = state.highlightedRootMidi === pc;
      key.classList.toggle('is-highlighted', isHighlighted);
      key.classList.toggle('is-root', isRoot);
    });
  }

  function highlightChord(root, type) {
    const formula = CHORD_FORMULAS[type] || CHORD_FORMULAS['maj'];
    const rootPc = noteIndex(root);
    const pcs = new Set(formula.intervals.map(iv => ((rootPc + iv) % 12 + 12) % 12));
    state.highlightedMidis = pcs;
    state.highlightedRootMidi = rootPc;

    // Apply to all keyboards
    applyHighlightsToContainer(dom.keyboard);
    applyHighlightsToContainer(dom.keyboardUpper);
    applyHighlightsToContainer(dom.keyboardLower);

    // Also update note pills
    renderChordNotePills(root, type);
  }

  function renderChordNotePills(root, type) {
    const notes = getChordNotesForDisplay(root, type);
    const rootPc = noteIndex(root);
    dom.chordNotePills.innerHTML = '';
    notes.forEach((name, i) => {
      const pill = document.createElement('span');
      pill.className = 'note-pill' + (i === 0 ? ' is-root' : '');
      pill.textContent = name;
      pill.dataset.noteName = name;
      dom.chordNotePills.appendChild(pill);
    });
  }

  function flashNotePill(noteName) {
    const pills = dom.chordNotePills.querySelectorAll('.note-pill');
    pills.forEach(p => {
      if (p.dataset.noteName === noteName) {
        p.classList.add('is-active');
        setTimeout(() => p.classList.remove('is-active'), 220);
      }
    });
  }

  function setKeyPressedVisual(midi, pressed) {
    // Apply to all keyboards (a midi might appear on multiple in theory? no, but safe)
    document.querySelectorAll('[data-midi="' + midi + '"]').forEach(el => {
      el.classList.toggle('is-pressed', pressed);
      el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    });
  }

  function clearAllPressedVisuals() {
    document.querySelectorAll('.is-pressed').forEach(el => {
      el.classList.remove('is-pressed');
      el.setAttribute('aria-pressed', 'false');
    });
  }

  // ============================================================
  // 7. NOTE PLAYING (POINTER + KEYBOARD)
  // ============================================================

  function getInstrumentForMidi(midi, containerId) {
    if (state.mode === 'duet') {
      if (containerId === 'keyboardUpper') return state.duetUpperInstrument;
      if (containerId === 'keyboardLower') return state.duetLowerInstrument;
      return state.instrument;
    }
    if (state.mode === 'split') {
      return midi < state.splitPoint ? state.splitLeftInstrument : state.splitRightInstrument;
    }
    return state.instrument;
  }

  function pointerIdToHoldId(pointerId, midi, containerId) {
    return 'ptr:' + pointerId + ':' + containerId;
  }

  function noteOn(midi, velocity, holdId, instrumentName) {
    AudioEngine.ensure();
    const inst = instrumentName || state.instrument;
    const voice = AudioEngine.playNote(midi, inst, velocity, holdId);
    setKeyPressedVisual(midi, true);

    // Update display
    const noteName = midiToNoteName(midi);
    dom.displayNotes.textContent = noteName;
    // flash pill if it's in the current chord
    const pc = ((midi % 12) + 12) % 12;
    const notePcName = NOTE_NAMES[pc];
    flashNotePill(notePcName);

    // Update "now playing"
    dom.nowPlayingValue.textContent = noteName;

    return voice;
  }

  function noteOff(holdId, midi, options) {
    AudioEngine.releaseNote(holdId, options);
    if (midi !== undefined && midi !== null) {
      // Only unpress visually if no other active pointer/key/voice is holding this same midi
      let stillHeld = false;
      for (const [, info] of state.activePointerNotes) {
        if (info.midi === midi && info.holdId !== holdId) {
          stillHeld = true;
          break;
        }
      }
      // Also check computer-held keys
      if (!stillHeld) {
        for (const [, held] of computerKeysDown) {
          if (held.midi === midi && held.holdId !== holdId) {
            stillHeld = true;
            break;
          }
        }
      }
      // Also check other active audio voices (e.g. arp/loop notes)
      if (!stillHeld) {
        for (const [id, voice] of AudioEngine.activeVoices) {
          if (id !== holdId && voice.midi === midi && !voice.released) {
            stillHeld = true;
            break;
          }
        }
      }
      if (!stillHeld) setKeyPressedVisual(midi, false);
    }
  }

  function getKeyElementFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const key = el.closest('[data-midi]');
    return key;
  }

  function handlePointerDown(e) {
    const key = e.target.closest('[data-midi]');
    if (!key) return;

    // For mouse, prevent default to avoid text selection/drag.
    // For touch, avoid preventing default so horizontal scroll still works on small screens.
    if (e.pointerType === 'mouse') {
      e.preventDefault();
    }

    AudioEngine.ensure();
    const midi = parseInt(key.dataset.midi, 10);
    const container = key.closest('.keyboard');
    const containerId = container ? container.id : 'keyboard';
    const instrument = getInstrumentForMidi(midi, containerId);
    const holdId = pointerIdToHoldId(e.pointerId, midi, containerId);

    // Capture pointer for glissando (mouse only).
    if (e.pointerType === 'mouse') {
      try { key.setPointerCapture(e.pointerId); } catch (_) {}
    }

    // Stop any existing note for this pointer
    const existing = state.activePointerNotes.get(e.pointerId);
    if (existing) {
      noteOff(existing.holdId, existing.midi);
    }

    noteOn(midi, 0.82, holdId, instrument);
    state.activePointerNotes.set(e.pointerId, { midi, holdId, containerId, instrument, pointerType: e.pointerType });
    state.pointerDown = true;

    // Arranger: chord detection / sync start from lower keyboard zone
    arrangerNoteOn(midi, containerId);
  }

  function handlePointerMove(e) {
    if (!state.activePointerNotes.has(e.pointerId)) return;
    const existing = state.activePointerNotes.get(e.pointerId);
    if (!existing) return;

    // Glissando is great for mouse; on touch it fights with scrolling.
    if (existing.pointerType && existing.pointerType !== 'mouse') {
      return;
    }

    const key = getKeyElementFromPoint(e.clientX, e.clientY);
    if (!key) return;

    const midi = parseInt(key.dataset.midi, 10);
    const container = key.closest('.keyboard');
    const containerId = container ? container.id : 'keyboard';

    // If moved to a different key (or different keyboard container), switch
    if (existing.midi === midi && existing.containerId === containerId) return;

    // Release old
    noteOff(existing.holdId, existing.midi);
    arrangerNoteOff(existing.midi);

    // Play new
    const instrument = getInstrumentForMidi(midi, containerId);
    const holdId = pointerIdToHoldId(e.pointerId, midi, containerId);
    noteOn(midi, 0.78, holdId, instrument);
    state.activePointerNotes.set(e.pointerId, { midi, holdId, containerId, instrument, pointerType: existing.pointerType });
    arrangerNoteOn(midi, containerId);
  }

  function handlePointerUp(e) {
    const existing = state.activePointerNotes.get(e.pointerId);
    if (existing) {
      noteOff(existing.holdId, existing.midi);
      arrangerNoteOff(existing.midi);
      state.activePointerNotes.delete(e.pointerId);
    }
    if (state.activePointerNotes.size === 0) state.pointerDown = false;
  }

  function handlePointerCancel(e) {
    handlePointerUp(e);
  }

  // ---- Computer keyboard ----
  const computerKeysDown = new Map(); // code -> {midi, holdId}

  function isTypingContext(target) {
    if (!target) return false;
    const tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (target.isContentEditable) return true;
    return false;
  }

  function handleKeyDown(e) {
    if (isTypingContext(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const code = e.code;
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const isButtonLike = tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select' || tag === 'textarea';

    // Sustain pedal (space) - but don't hijack when a button/link has focus
    if (code === 'Space') {
      if (isButtonLike) return;
      e.preventDefault();
      if (!state.sustain) {
        setSustain(true);
      }
      return;
    }

    // Octave shift
    if (code === 'KeyZ') {
      e.preventDefault();
      shiftOctave(-1);
      return;
    }
    if (code === 'KeyX') {
      e.preventDefault();
      shiftOctave(1);
      return;
    }

    // Note keys
    const binding = KEY_BINDINGS.find(b => b.code === code);
    if (!binding) return;
    e.preventDefault();

    if (computerKeysDown.has(code)) return; // ignore repeat

    const baseMidi = noteNameToMidi('C', state.baseOctave);
    const midi = baseMidi + binding.offset;
    const instrument = getInstrumentForMidi(midi, 'keyboard');
    const holdId = 'kbd:' + code;

    computerKeysDown.set(code, { midi, holdId });
    noteOn(midi, 0.8, holdId, instrument);
    arrangerNoteOn(midi, 'keyboard');
  }

  function handleKeyUp(e) {
    const code = e.code;

    if (code === 'Space') {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      const isButtonLike = tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select' || tag === 'textarea';
      if (isButtonLike) return;
      e.preventDefault();
      if (state.sustain) {
        setSustain(false);
      }
      return;
    }

    const held = computerKeysDown.get(code);
    if (held) {
      e.preventDefault();
      noteOff(held.holdId, held.midi);
      arrangerNoteOff(held.midi);
      computerKeysDown.delete(code);
    }
  }

  function shiftOctave(delta) {
    const next = clamp(state.baseOctave + delta, 1, 6);
    if (next === state.baseOctave) return;
    // Release any held notes before shifting (DOM will be replaced)
    for (const [code, held] of computerKeysDown) {
      noteOff(held.holdId, held.midi);
    }
    computerKeysDown.clear();
    for (const [, info] of state.activePointerNotes) {
      noteOff(info.holdId, info.midi);
    }
    state.activePointerNotes.clear();
    AudioEngine.stopByPrefix('ptr:', 0.05);
    state.baseOctave = next;
    renderSingleKeyboard();
  }

  // ============================================================
  // 8. CHORD PLAYBACK (PLAY / LOOP / ARPEGGIO)
  // ============================================================

  function getCurrentChord() {
    return getChord(state.chordRoot, state.chordType, state.baseOctave);
  }

  function updateChordDisplay() {
    const chord = getCurrentChord();
    dom.chordName.textContent = chord.name;
    dom.chordNotes.textContent = chord.notes.map(n => n.noteName).join(' · ');
    dom.displayChord.textContent = chord.symbol;
    dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
    highlightChord(state.chordRoot, state.chordType);
  }

  function stopChordPlayback() {
    // Stop loop
    if (state.chordLoopTimer) {
      clearInterval(state.chordLoopTimer);
      state.chordLoopTimer = null;
    }
    // Stop arp
    if (state.chordArpTimer) {
      clearInterval(state.chordArpTimer);
      state.chordArpTimer = null;
    }
    state.chordLooping = false;
    state.chordArpeggiating = false;
    dom.chordLoopBtn.setAttribute('aria-pressed', 'false');
    dom.chordArpBtn.setAttribute('aria-pressed', 'false');
    dom.chordLoopBtn.classList.remove('is-active');
    dom.chordArpBtn.classList.remove('is-active');
    // Release chord voices
    AudioEngine.stopByPrefix('chord:', 0.12);
  }

  function stopProgressionPlayback() {
    if (state.progTimer) {
      clearInterval(state.progTimer);
      state.progTimer = null;
    }
    state.progLooping = false;
    state.progArpeggiating = false;
    state.progIndex = 0;
    dom.progLoopBtn.setAttribute('aria-pressed', 'false');
    dom.progArpBtn.setAttribute('aria-pressed', 'false');
    AudioEngine.stopByPrefix('prog:', 0.12);
    clearProgressionPlayingIndicator();
  }

  function stopSongPlayback() {
    if (state.songTimer) {
      clearInterval(state.songTimer);
      state.songTimer = null;
    }
    state.songLooping = false;
    state.songArpeggiating = false;
    state.songIndex = 0;
    dom.songLoopBtn.setAttribute('aria-pressed', 'false');
    dom.songArpBtn.setAttribute('aria-pressed', 'false');
    AudioEngine.stopByPrefix('song:', 0.12);
    clearSongStageHighlight();
  }

  function stopAllPlayback() {
    stopChordPlayback();
    stopProgressionPlayback();
    stopSongPlayback();
  }

  function playChordOnce(chord, sourcePrefix, durationMs) {
    if (!chord) chord = getCurrentChord();
    const prefix = sourcePrefix || 'chord';
    const instrument = state.instrument;
    const now = performance.now();

    // Stop previous voices from this source
    AudioEngine.stopByPrefix(prefix + ':', 0.08);

    chord.notes.forEach((note, i) => {
      const holdId = prefix + ':' + note.midi + ':' + i + ':' + now;
      noteOn(note.midi, 0.78, holdId, instrument);
      // For block chord, schedule release after duration
      const dur = durationMs || 900;
      setTimeout(() => {
        noteOff(holdId, note.midi);
      }, dur);
    });

    // Update display
    dom.displayChord.textContent = chord.symbol;
    dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
    dom.nowPlayingValue.textContent = chord.symbol;
  }

  function msPerBeat() {
    return 60000 / clamp(state.bpm, 40, 240);
  }

  function msPerStep() {
    // arpRate is in beats (0.25 = quarter note)
    return msPerBeat() * state.arpRate;
  }

  function startChordLoop() {
    stopProgressionPlayback();
    stopSongPlayback();
    stopChordPlayback();
    state.chordLooping = true;
    dom.chordLoopBtn.setAttribute('aria-pressed', 'true');

    const tick = () => {
      const chord = getCurrentChord();
      playChordOnce(chord, 'chord', msPerStep() * 3.5);
    };
    tick();
    // Loop interval: one chord per bar-ish (4 beats) or based on rate
    const interval = Math.max(300, msPerStep() * 4);
    state.chordLoopTimer = setInterval(tick, interval);
  }

  function buildArpSequence(midiNotes, pattern) {
    const notes = midiNotes.slice();
    switch (pattern) {
      case 'down':
        return notes.reverse();
      case 'updown': {
        if (notes.length <= 1) return notes;
        const up = notes.slice();
        const down = notes.slice(1, -1).reverse();
        return up.concat(down);
      }
      case 'downup': {
        if (notes.length <= 1) return notes;
        const down = notes.slice().reverse();
        const up = notes.slice(1, -1);
        return down.concat(up);
      }
      case 'random': {
        // Shuffle a copy
        const shuffled = notes.slice();
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
      }
      case 'pinky': {
        // Root, top, middle, top, root...
        if (notes.length <= 2) return notes;
        const root = notes[0];
        const top = notes[notes.length - 1];
        const mid = notes.slice(1, -1);
        const seq = [root, top];
        mid.forEach(m => { seq.push(m); seq.push(top); });
        return seq;
      }
      case 'up':
      default:
        return notes;
    }
  }

  function startChordArp() {
    stopProgressionPlayback();
    stopSongPlayback();
    stopChordPlayback();
    state.chordArpeggiating = true;
    dom.chordArpBtn.setAttribute('aria-pressed', 'true');

    let stepIndex = 0;
    let currentSeq = [];

    const tick = () => {
      const chord = getCurrentChord();
      const seq = buildArpSequence(chord.midiNotes, state.arpPattern);
      if (seq.length === 0) return;
      // Rebuild sequence if length changes
      if (currentSeq.length !== seq.length || stepIndex >= seq.length) {
        currentSeq = seq;
        stepIndex = stepIndex % Math.max(1, seq.length);
      } else {
        currentSeq = seq;
      }

      const midi = currentSeq[stepIndex % currentSeq.length];
      const holdId = 'chord:arp:' + midi + ':' + performance.now();
      const instrument = state.instrument;

      // Release previous arp notes gently
      AudioEngine.stopByPrefix('chord:arp:', 0.06);

      noteOn(midi, 0.78, holdId, instrument);
      const noteDur = msPerStep() * 0.85;
      setTimeout(() => noteOff(holdId, midi), noteDur);

      dom.displayChord.textContent = chord.symbol;
      // Individual note name is shown by noteOn(); keep chord context in the chord display.

      stepIndex = (stepIndex + 1) % currentSeq.length;
    };

    tick();
    state.chordArpTimer = setInterval(tick, Math.max(80, msPerStep()));
  }

  function toggleChordLoop() {
    if (state.chordLooping) {
      stopChordPlayback();
      return;
    }
    startChordLoop();
  }

  function toggleChordArp() {
    if (state.chordArpeggiating) {
      stopChordPlayback();
      return;
    }
    startChordArp();
  }

  function restartChordPlaybackIfActive() {
    // If a chord loop/arp is active, restart it so it picks up new settings
    if (state.chordLooping) {
      startChordLoop();
    } else if (state.chordArpeggiating) {
      startChordArp();
    }
  }

  // ============================================================
  // 9. PROGRESSION BUILDER
  // ============================================================

  function renderProgression() {
    const container = dom.progressionSlots;
    // Remove existing chips (keep empty message)
    container.querySelectorAll('.prog-chord').forEach(el => el.remove());

    if (state.progression.length === 0) {
      container.classList.remove('has-chords');
      dom.progressionEmpty.style.display = '';
      return;
    }

    container.classList.add('has-chords');
    dom.progressionEmpty.style.display = 'none';

    state.progression.forEach((item, index) => {
      const wrap = document.createElement('div');
      wrap.className = 'prog-chord';
      wrap.dataset.index = String(index);

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'prog-chord-main';
      main.textContent = formatChordSymbol(item.root, item.type);
      main.title = 'Play ' + formatChordName(item.root, item.type);
      main.addEventListener('click', (e) => {
        e.preventDefault();
        // Load this chord into the explorer
        setChordSelection(item.root, item.type);
        playChordOnce(getChord(item.root, item.type, state.baseOctave), 'chord', 900);
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'prog-chord-remove';
      remove.setAttribute('aria-label', 'Remove chord');
      remove.title = 'Remove';
      remove.textContent = '×';
      remove.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.progression.splice(index, 1);
        // If we removed something before current index, adjust
        if (state.progIndex >= state.progression.length) {
          state.progIndex = 0;
        }
        // If progression became empty, stop playback
        if (state.progression.length === 0) {
          stopProgressionPlayback();
        }
        renderProgression();
      });

      wrap.appendChild(main);
      wrap.appendChild(remove);
      container.appendChild(wrap);
    });
  }

  function addCurrentChordToProgression() {
    state.progression.push({ root: state.chordRoot, type: state.chordType });
    renderProgression();
    // Briefly flash the last chip
    const chips = dom.progressionSlots.querySelectorAll('.prog-chord');
    const last = chips[chips.length - 1];
    if (last) {
      last.classList.add('is-playing');
      setTimeout(() => {
        if (!state.progLooping && !state.progArpeggiating) {
          last.classList.remove('is-playing');
        }
      }, 300);
    }
  }

  function clearProgression() {
    stopProgressionPlayback();
    state.progression = [];
    renderProgression();
  }

  function clearProgressionPlayingIndicator() {
    dom.progressionSlots.querySelectorAll('.prog-chord').forEach(el => el.classList.remove('is-playing'));
  }

  function setProgressionPlayingIndicator(index) {
    const chips = dom.progressionSlots.querySelectorAll('.prog-chord');
    chips.forEach((el, i) => el.classList.toggle('is-playing', i === index));
  }

  function playProgressionOnce() {
    if (state.progression.length === 0) return;
    stopChordPlayback();
    stopSongPlayback();
    stopProgressionPlayback();

    const stepMs = Math.max(350, msPerStep() * 4);
    let i = 0;

    const playStep = () => {
      if (i >= state.progression.length) {
        clearProgressionPlayingIndicator();
        return;
      }
      const item = state.progression[i];
      setProgressionPlayingIndicator(i);
      const chord = getChord(item.root, item.type, state.baseOctave);
      playChordOnce(chord, 'prog', stepMs * 0.9);
      // Also update the explorer display to follow along
      dom.displayChord.textContent = chord.symbol;
      dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      highlightChord(item.root, item.type);
      i++;
      if (i < state.progression.length) {
        state.progTimer = setTimeout(playStep, stepMs);
      } else {
        state.progTimer = setTimeout(() => {
          clearProgressionPlayingIndicator();
          state.progTimer = null;
          // restore highlight to selected chord
          highlightChord(state.chordRoot, state.chordType);
        }, stepMs);
      }
    };

    playStep();
  }

  function startProgressionLoop() {
    if (state.progression.length === 0) return;
    stopChordPlayback();
    stopSongPlayback();
    stopProgressionPlayback();
    state.progLooping = true;
    dom.progLoopBtn.setAttribute('aria-pressed', 'true');

    const stepMs = Math.max(350, msPerStep() * 4);
    state.progIndex = 0;

    const tick = () => {
      if (state.progression.length === 0) { stopProgressionPlayback(); return; }
      const idx = state.progIndex % state.progression.length;
      const item = state.progression[idx];
      setProgressionPlayingIndicator(idx);
      const chord = getChord(item.root, item.type, state.baseOctave);
      playChordOnce(chord, 'prog', stepMs * 0.9);
      dom.displayChord.textContent = chord.symbol;
      dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      highlightChord(item.root, item.type);
      state.progIndex = (idx + 1) % state.progression.length;
    };

    tick();
    state.progTimer = setInterval(tick, stepMs);
  }

  function startProgressionArp() {
    if (state.progression.length === 0) return;
    stopChordPlayback();
    stopSongPlayback();
    stopProgressionPlayback();
    state.progArpeggiating = true;
    dom.progArpBtn.setAttribute('aria-pressed', 'true');

    let chordIndex = 0;
    let noteIndex = 0;
    let currentSeq = [];
    let currentChordKey = '';

    const tick = () => {
      if (state.progression.length === 0) { stopProgressionPlayback(); return; }
      const item = state.progression[chordIndex % state.progression.length];
      const chord = getChord(item.root, item.type, state.baseOctave);
      const chordKey = chord.symbol;

      if (chordKey !== currentChordKey) {
        currentChordKey = chordKey;
        currentSeq = buildArpSequence(chord.midiNotes, state.arpPattern);
        noteIndex = 0;
        setProgressionPlayingIndicator(chordIndex % state.progression.length);
        highlightChord(item.root, item.type);
        dom.displayChord.textContent = chord.symbol;
        dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      }

      if (currentSeq.length === 0) return;
      const midi = currentSeq[noteIndex % currentSeq.length];
      const holdId = 'prog:arp:' + midi + ':' + performance.now();
      AudioEngine.stopByPrefix('prog:arp:', 0.05);
      noteOn(midi, 0.76, holdId, state.instrument);
      setTimeout(() => noteOff(holdId, midi), msPerStep() * 0.85);
      dom.displayChord.textContent = chord.symbol;

      noteIndex++;
      if (noteIndex >= currentSeq.length) {
        // Move to next chord in progression
        noteIndex = 0;
        chordIndex = (chordIndex + 1) % state.progression.length;
        currentChordKey = '';
      }
    };

    tick();
    state.progTimer = setInterval(tick, Math.max(80, msPerStep()));
  }

  function toggleProgressionLoop() {
    if (state.progLooping) {
      stopProgressionPlayback();
      highlightChord(state.chordRoot, state.chordType);
      return;
    }
    startProgressionLoop();
  }

  function toggleProgressionArp() {
    if (state.progArpeggiating) {
      stopProgressionPlayback();
      highlightChord(state.chordRoot, state.chordType);
      return;
    }
    startProgressionArp();
  }

  // ============================================================
  // 10. SONG LIBRARY & SONG STAGE
  // ============================================================

  function getFilteredSongs() {
    const q = (dom.songSearch.value || '').trim().toLowerCase();
    const genre = dom.songGenre.value || 'all';
    return SONGS.filter(song => {
      if (genre !== 'all' && song.genre !== genre) return false;
      if (!q) return true;
      const hay = (song.title + ' ' + song.artist + ' ' + song.genre + ' ' + song.key + ' ' + song.mood).toLowerCase();
      return hay.includes(q);
    });
  }

  function renderSongList() {
    const songs = getFilteredSongs();
    dom.songList.innerHTML = '';
    dom.songsCount.textContent = songs.length + (songs.length === 1 ? ' song' : ' songs');

    if (songs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'song-empty';
      empty.textContent = 'No songs match that filter. Try another search or genre.';
      dom.songList.appendChild(empty);
      return;
    }

    songs.forEach(song => {
      const card = document.createElement('article');
      card.className = 'song-card' + (song.id === state.activeSongId ? ' is-active' : '');
      card.dataset.songId = song.id;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', 'Load ' + song.title + ' by ' + song.artist);

      const top = document.createElement('div');
      top.className = 'song-card-top';

      const titleWrap = document.createElement('div');
      const title = document.createElement('h3');
      title.className = 'song-title';
      title.textContent = song.title;
      const artist = document.createElement('p');
      artist.className = 'song-artist';
      artist.textContent = song.artist;
      titleWrap.appendChild(title);
      titleWrap.appendChild(artist);

      const badge = document.createElement('span');
      badge.className = 'song-genre-badge';
      badge.textContent = song.genre;

      top.appendChild(titleWrap);
      top.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'song-meta';
      meta.innerHTML =
        '<span class="song-meta-key">' + escapeHtml(song.key) + '</span>' +
        '<span>' + escapeHtml(String(song.bpm)) + ' BPM</span>' +
        '<span>' + escapeHtml(song.mood) + '</span>';

      const chordsPreview = document.createElement('div');
      chordsPreview.className = 'song-chords-preview';
      const maxPreview = 6;
      song.progression.slice(0, maxPreview).forEach(ch => {
        const chip = document.createElement('span');
        chip.className = 'song-chord-chip';
        chip.textContent = formatChordSymbol(ch.root, ch.type);
        chordsPreview.appendChild(chip);
      });
      if (song.progression.length > maxPreview) {
        const more = document.createElement('span');
        more.className = 'song-chord-chip is-more';
        more.textContent = '+' + (song.progression.length - maxPreview) + ' more';
        chordsPreview.appendChild(more);
      }

      const actions = document.createElement('div');
      actions.className = 'song-card-actions';

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn-song btn-song-primary';
      loadBtn.textContent = 'Load song';
      loadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        loadSong(song.id);
      });

      const progBtn = document.createElement('button');
      progBtn.type = 'button';
      progBtn.className = 'btn-song';
      progBtn.textContent = 'Send to builder';
      progBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendSongToProgression(song.id);
      });

      actions.appendChild(loadBtn);
      actions.appendChild(progBtn);

      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(chordsPreview);
      card.appendChild(actions);

      // Clicking the card loads the song
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        loadSong(song.id);
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('button')) return;
          e.preventDefault();
          loadSong(song.id);
        }
      });

      dom.songList.appendChild(card);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getSongById(id) {
    return SONGS.find(s => s.id === id) || null;
  }

  function loadSong(songId) {
    const song = getSongById(songId);
    if (!song) return;

    stopSongPlayback();
    state.activeSongId = song.id;
    state.songIndex = 0;

    // Update song stage
    dom.songStageTitle.textContent = song.title;
    dom.songStageMeta.textContent = song.artist + ' · ' + song.key + ' · ' + song.bpm + ' BPM · ' + song.mood;

    renderSongStageChords(song);
    renderSongList(); // refresh active state

    // Enable controls
    dom.songPlayBtn.disabled = false;
    dom.songLoopBtn.disabled = false;
    dom.songArpBtn.disabled = false;
    dom.songStopBtn.disabled = false;

    // Set BPM to song tempo (nice UX)
    setBpm(song.bpm);

    // Also highlight the first chord on the keyboard
    if (song.progression.length > 0) {
      const first = song.progression[0];
      highlightChord(first.root, first.type);
      dom.displayChord.textContent = formatChordSymbol(first.root, first.type);
      dom.displayNotes.textContent = getChordNotesForDisplay(first.root, first.type).join('  ');
    }
  }

  function renderSongStageChords(song) {
    dom.songStageChords.innerHTML = '';
    if (!song) return;

    song.progression.forEach((ch, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-chord';
      btn.dataset.index = String(index);
      btn.textContent = formatChordSymbol(ch.root, ch.type);
      btn.title = 'Play ' + formatChordName(ch.root, ch.type);
      btn.addEventListener('click', () => {
        // Play this chord and also update highlight
        setChordSelection(ch.root, ch.type);
        playChordOnce(getChord(ch.root, ch.type, state.baseOctave), 'song', 900);
        setSongStageHighlight(index);
        // Clear highlight after a moment if not looping
        if (!state.songLooping && !state.songArpeggiating) {
          setTimeout(() => {
            if (!state.songLooping && !state.songArpeggiating) clearSongStageHighlight();
          }, 900);
        }
      });
      dom.songStageChords.appendChild(btn);
    });
  }

  function setSongStageHighlight(index) {
    const chips = dom.songStageChords.querySelectorAll('.stage-chord');
    chips.forEach((el, i) => el.classList.toggle('is-current', i === index));
  }

  function clearSongStageHighlight() {
    dom.songStageChords.querySelectorAll('.stage-chord').forEach(el => el.classList.remove('is-current'));
  }

  function sendSongToProgression(songId) {
    const song = getSongById(songId);
    if (!song) return;
    state.progression = song.progression.map(ch => ({ root: ch.root, type: ch.type }));
    renderProgression();
    // Also load it as active song context
    loadSong(songId);
    // Scroll progression into view on small screens
    dom.progressionSlots.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function playSongOnce() {
    const song = getSongById(state.activeSongId);
    if (!song || song.progression.length === 0) return;
    stopChordPlayback();
    stopProgressionPlayback();
    stopSongPlayback();

    const stepMs = Math.max(350, msPerStep() * 4);
    let i = 0;

    const playStep = () => {
      if (!song.progression[i]) {
        clearSongStageHighlight();
        highlightChord(state.chordRoot, state.chordType);
        return;
      }
      const item = song.progression[i];
      setSongStageHighlight(i);
      const chord = getChord(item.root, item.type, state.baseOctave);
      playChordOnce(chord, 'song', stepMs * 0.9);
      dom.displayChord.textContent = chord.symbol;
      dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      highlightChord(item.root, item.type);
      i++;
      if (i < song.progression.length) {
        state.songTimer = setTimeout(playStep, stepMs);
      } else {
        state.songTimer = setTimeout(() => {
          clearSongStageHighlight();
          state.songTimer = null;
          highlightChord(state.chordRoot, state.chordType);
          dom.displayChord.textContent = formatChordSymbol(state.chordRoot, state.chordType);
        }, stepMs);
      }
    };

    playStep();
  }

  function startSongLoop() {
    const song = getSongById(state.activeSongId);
    if (!song || song.progression.length === 0) return;
    stopChordPlayback();
    stopProgressionPlayback();
    stopSongPlayback();
    state.songLooping = true;
    dom.songLoopBtn.setAttribute('aria-pressed', 'true');

    const stepMs = Math.max(350, msPerStep() * 4);
    state.songIndex = 0;

    const tick = () => {
      const s = getSongById(state.activeSongId);
      if (!s || s.progression.length === 0) { stopSongPlayback(); return; }
      const idx = state.songIndex % s.progression.length;
      const item = s.progression[idx];
      setSongStageHighlight(idx);
      const chord = getChord(item.root, item.type, state.baseOctave);
      playChordOnce(chord, 'song', stepMs * 0.9);
      dom.displayChord.textContent = chord.symbol;
      dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      highlightChord(item.root, item.type);
      state.songIndex = (idx + 1) % s.progression.length;
    };

    tick();
    state.songTimer = setInterval(tick, stepMs);
  }

  function startSongArp() {
    const song = getSongById(state.activeSongId);
    if (!song || song.progression.length === 0) return;
    stopChordPlayback();
    stopProgressionPlayback();
    stopSongPlayback();
    state.songArpeggiating = true;
    dom.songArpBtn.setAttribute('aria-pressed', 'true');

    let chordIndex = 0;
    let noteIndex = 0;
    let currentSeq = [];
    let currentChordKey = '';

    const tick = () => {
      const s = getSongById(state.activeSongId);
      if (!s || s.progression.length === 0) { stopSongPlayback(); return; }
      const item = s.progression[chordIndex % s.progression.length];
      const chord = getChord(item.root, item.type, state.baseOctave);
      const chordKey = chord.symbol + ':' + chordIndex;

      if (chordKey !== currentChordKey) {
        currentChordKey = chordKey;
        currentSeq = buildArpSequence(chord.midiNotes, state.arpPattern);
        noteIndex = 0;
        setSongStageHighlight(chordIndex % s.progression.length);
        highlightChord(item.root, item.type);
        dom.displayChord.textContent = chord.symbol;
        dom.displayNotes.textContent = chord.notes.map(n => n.name).join('  ');
      }

      if (currentSeq.length === 0) return;
      const midi = currentSeq[noteIndex % currentSeq.length];
      const holdId = 'song:arp:' + midi + ':' + performance.now();
      AudioEngine.stopByPrefix('song:arp:', 0.05);
      noteOn(midi, 0.76, holdId, state.instrument);
      setTimeout(() => noteOff(holdId, midi), msPerStep() * 0.85);
      dom.displayChord.textContent = chord.symbol;

      noteIndex++;
      if (noteIndex >= currentSeq.length) {
        noteIndex = 0;
        chordIndex = (chordIndex + 1) % s.progression.length;
        currentChordKey = '';
      }
    };

    tick();
    state.songTimer = setInterval(tick, Math.max(80, msPerStep()));
  }

  function toggleSongLoop() {
    if (state.songLooping) {
      stopSongPlayback();
      highlightChord(state.chordRoot, state.chordType);
      return;
    }
    startSongLoop();
  }

  function toggleSongArp() {
    if (state.songArpeggiating) {
      stopSongPlayback();
      highlightChord(state.chordRoot, state.chordType);
      return;
    }
    startSongArp();
  }

  // ============================================================
  // 11. UI CONTROLS & MODE
  // ============================================================

  function setMode(mode) {
    if (!['single', 'split', 'duet'].includes(mode)) return;
    state.mode = mode;

    // Update segmented buttons
    dom.modeButtons.forEach(btn => {
      const isActive = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });

    // Show/hide controls
    dom.splitControls.classList.toggle('is-visible', mode === 'split');
    dom.duetControls.classList.toggle('is-visible', mode === 'duet');

    // Show/hide keyboards
    if (mode === 'duet') {
      dom.keyboardArea.classList.add('duet-active');
      dom.singleKeyboardWrap.style.display = 'none';
      dom.duetWrap.classList.add('is-visible');
      dom.duetWrap.setAttribute('aria-hidden', 'false');
    } else {
      dom.keyboardArea.classList.remove('duet-active');
      dom.singleKeyboardWrap.style.display = '';
      dom.duetWrap.classList.remove('is-visible');
      dom.duetWrap.setAttribute('aria-hidden', 'true');
    }

    // Stop any held notes to avoid stuck sounds across mode changes
    AudioEngine.stopAll(0.05);
    clearAllPressedVisuals();
    computerKeysDown.clear();
    state.activePointerNotes.clear();

    renderAllKeyboards();
    updateModeDisplay();
  }

  function updateModeDisplay() {
    let label = 'Solo';
    if (state.mode === 'split') {
      const splitName = midiToNoteName(state.splitPoint);
      label = 'Split at ' + splitName;
    } else if (state.mode === 'duet') {
      label = 'Duet';
    }
    dom.displayMode.textContent = label;
  }

  function setSustain(on) {
    state.sustain = !!on;
    AudioEngine.setSustain(state.sustain);
    dom.sustainToggle.setAttribute('aria-pressed', state.sustain ? 'true' : 'false');
  }

  function setReverb(on) {
    state.reverb = !!on;
    AudioEngine.setReverb(state.reverb);
    dom.reverbToggle.setAttribute('aria-pressed', state.reverb ? 'true' : 'false');
  }

  function setVolume(value01) {
    state.volume = clamp(value01, 0, 1);
    AudioEngine.setMasterVolume(state.volume);
    dom.volumeValue.textContent = String(Math.round(state.volume * 100));
  }

  function setBpm(bpm) {
    state.bpm = clamp(Math.round(bpm), 50, 200);
    dom.bpmRange.value = String(state.bpm);
    dom.bpmValue.textContent = state.bpm + ' BPM';
  }

  function setChordSelection(root, type) {
    state.chordRoot = root;
    state.chordType = type;
    dom.chordRoot.value = root;
    dom.chordType.value = type;
    updateChordDisplay();
  }

  function syncChordFromControls() {
    state.chordRoot = dom.chordRoot.value;
    state.chordType = dom.chordType.value;
    updateChordDisplay();
    // Keep arranger in sync with manual chord selection
    if (typeof Arranger !== 'undefined') {
      Arranger.currentChord = { root: state.chordRoot, type: state.chordType };
      Arranger.detectedChord = null;
    }
    if (typeof syncArrangerUI === 'function') syncArrangerUI();
    // If loop/arp is active, restart so it uses the new chord
    restartChordPlaybackIfActive();
  }

  function refreshLabelsAndBindings() {
    document.querySelectorAll('.keyboard').forEach(kb => {
      kb.classList.toggle('show-labels', state.showLabels);
      kb.classList.toggle('show-bindings', state.showBindings);
    });
    // Bindings are rendered into the DOM; easiest to re-render the single keyboard
    // to add/remove binding hints.
    if (state.mode !== 'duet') {
      renderSingleKeyboard();
    }
  }


  // ============================================================
  // 12. ARRANGER (AUTO-ACCOMPANIMENT)
  // ============================================================

  const Arranger = {
    style: '16beat',
    running: false,
    syncStart: false,
    accOn: true,
    section: 'mainA',       // intro|mainA|mainB|fillA|fillB|ending
    nextSection: null,
    pendingSection: null,
    currentChord: { root: 'C', type: 'maj' },
    detectedChord: null,
    step: 0,
    transpose: 0,
    metronome: false,
    timer: null,
    nextTickTime: 0,
    scheduleAhead: 0.12, // seconds
    lookaheadMs: 25,
    // track active scheduled nodes for cleanup
    scheduledVoices: [],
    // for chord detection
    heldAccompMidis: new Set(),
    lastAccompTrigger: 0,
    // count-in / bar tracking
    barStep: 0,
    fillStepsRemaining: 0,
    endingStepsRemaining: 0,
    startedBySync: false
  };

  const ARRANGER_STYLES = {
    '8beat':   { name: '8-Beat Pop',    bpm: 120, swing: 0 },
    '16beat':  { name: '16-Beat Pop',   bpm: 118, swing: 0 },
    'rock':    { name: 'Rock',          bpm: 132, swing: 0 },
    'ballad':  { name: 'Slow Ballad',   bpm: 72,  swing: 0 },
    'disco':   { name: 'Disco Dance',   bpm: 124, swing: 0 },
    'bossa':   { name: 'Bossa Nova',    bpm: 120, swing: 0 },
    'reggae':  { name: 'Reggae',        bpm: 92,  swing: 0 },
    'waltz':   { name: 'Waltz',         bpm: 92,  swing: 0 },
    'gospel':  { name: 'Gospel Shuffle',bpm: 100, swing: 0.18 },
    'country': { name: 'Country',       bpm: 126, swing: 0 }
  };

  function arrangerBpm() {
    return clamp(state.bpm, 50, 200);
  }

  function secondsPer16th() {
    return 60 / arrangerBpm() / 4;
  }

  function getStyleDef() {
    return ARRANGER_STYLES[Arranger.style] || ARRANGER_STYLES['16beat'];
  }

  function ensureAudio() {
    AudioEngine.ensure();
    AudioEngine.resume();
    return AudioEngine.ready ? AudioEngine.ctx : null;
  }

  function drumKick(time, vel = 0.9) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.06);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.9 * vel, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    const click = ctx.createOscillator();
    click.type = 'square';
    click.frequency.setValueAtTime(220, t);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.15 * vel, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    osc.connect(gain); gain.connect(AudioEngine.compressor);
    click.connect(clickGain); clickGain.connect(AudioEngine.compressor);
    osc.start(t); osc.stop(t + 0.4);
    click.start(t); click.stop(t + 0.03);
  }

  function drumSnare(time, vel = 0.7) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    // noise
    const bufferSize = Math.floor(ctx.sampleRate * 0.2);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 1800;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.6 * vel, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    noise.connect(noiseFilter); noiseFilter.connect(noiseGain); noiseGain.connect(AudioEngine.compressor);

    // tone
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(250, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.03);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.45 * vel, t);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    osc.connect(oscGain); oscGain.connect(AudioEngine.compressor);

    noise.start(t); noise.stop(t + 0.2);
    osc.start(t); osc.stop(t + 0.1);
  }

  function drumHat(time, vel = 0.35, open = false) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    const dur = open ? 0.28 : 0.05;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 9000;
    bp.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((open ? 0.22 : 0.18) * vel, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(hp); hp.connect(bp); bp.connect(gain); gain.connect(AudioEngine.compressor);
    noise.start(t); noise.stop(t + dur + 0.01);
  }

  function drumCrash(time, vel = 0.5) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    const dur = 0.8;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.35 * vel, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    noise.connect(hp); hp.connect(gain); gain.connect(AudioEngine.compressor);
    noise.start(t); noise.stop(t + dur + 0.01);
  }

  function playAccompBass(midi, time, duration, vel = 0.55) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    const freq = midiToFreq(midi);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, t);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + Math.min(duration, 0.25));
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.38 * vel, t + 0.01);
    gain.gain.setValueAtTime(0.32 * vel, t + Math.max(0.03, duration - 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.45;
    osc.connect(filter);
    sub.connect(subGain); subGain.connect(filter);
    filter.connect(gain); gain.connect(AudioEngine.compressor);
    osc.start(t); osc.stop(t + duration + 0.05);
    sub.start(t); sub.stop(t + duration + 0.05);
  }

  function playAccompChord(midis, time, duration, vel = 0.28) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = time;
    midis.forEach((midi, i) => {
      const freq = midiToFreq(midi);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      // slight stagger for realism
      const start = t + i * 0.008;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, start);
      filter.frequency.exponentialRampToValueAtTime(900, start + Math.min(duration, 0.3));
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vel * (0.9 - i * 0.05), start + 0.015);
      gain.gain.setValueAtTime(vel * 0.55, start + Math.max(0.04, duration - 0.05));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(filter); filter.connect(gain); gain.connect(AudioEngine.compressor);
      osc.start(start); osc.stop(start + duration + 0.05);
    });
  }

  // ---- Pattern helpers ----
  // step: { d: [drumHits], b: bassSemitoneOffset|null, c: chordVel(0-1)|0 }
  // drumHits: 'K' kick, 'S' snare, 'H' closed hat, 'O' open hat, 'R' ride, 'C' crash, 'T' rim
  function st(d, b, c) { return { d: d || '', b: b === undefined ? null : b, c: c || 0 }; }

  // Build common drum patterns
  function drum8Beat() {
    // 16 steps = 1 bar
    return [
      st('KH', 0, 0.55), st('H', null, 0),   st('H', 0, 0.35),  st('H', null, 0),
      st('SH', 7, 0.55), st('H', null, 0),   st('H', 0, 0.35),  st('H', null, 0),
      st('KH', 0, 0.55), st('H', null, 0),   st('KH', 7, 0.35), st('H', null, 0),
      st('SH', 7, 0.55), st('H', null, 0),   st('H', 0, 0.35),  st('H', null, 0),
    ];
  }

  function drum16Beat() {
    return [
      st('KH', 0, 0.5),  st('H', null, 0),  st('H', 0, 0.25),  st('H', null, 0),
      st('SH', 7, 0.5),  st('H', null, 0),  st('H', 0, 0.25),  st('H', 7, 0),
      st('KH', 0, 0.5),  st('H', 7, 0),     st('KH', 0, 0.25), st('H', null, 0),
      st('SH', 7, 0.5),  st('H', null, 0),  st('H', 0, 0.25),  st('H', null, 0),
    ];
  }

  function drumRock() {
    return [
      st('KH', 0, 0.6),  st('H', null, 0),  st('KH', 0, 0.3),  st('H', null, 0),
      st('SH', 7, 0.6),  st('H', null, 0),  st('H', 7, 0.3),   st('H', null, 0),
      st('KH', 0, 0.6),  st('H', null, 0),  st('KH', 0, 0.3),  st('H', null, 0),
      st('SH', 7, 0.6),  st('H', null, 0),  st('H', 7, 0.3),   st('H', null, 0),
    ];
  }

  function drumBallad() {
    return [
      st('KH', 0, 0.4),  st('', null, 0),   st('H', null, 0.2), st('', null, 0),
      st('SH', 7, 0.4),  st('', null, 0),   st('H', null, 0.2), st('', null, 0),
      st('KH', 0, 0.4),  st('', null, 0),   st('H', 7, 0.2),    st('', null, 0),
      st('SH', 7, 0.4),  st('', null, 0),   st('H', null, 0.2), st('', null, 0),
    ];
  }

  function drumDisco() {
    return [
      st('KH', 0, 0.55), st('H', null, 0),  st('OH', 0, 0.3),  st('H', null, 0),
      st('KSH', 7, 0.55),st('H', null, 0),  st('OH', 0, 0.3),  st('H', null, 0),
      st('KH', 0, 0.55), st('H', null, 0),  st('OH', 7, 0.3),  st('H', null, 0),
      st('KSH', 7, 0.55),st('H', null, 0),  st('OH', 0, 0.3),  st('H', null, 0),
    ];
  }

  function drumBossa() {
    return [
      st('KH', 0, 0.4),  st('H', null, 0),  st('H', null, 0.25), st('K', 7, 0),
      st('SH', null, 0.35), st('H', null, 0), st('KH', 0, 0.2), st('H', null, 0),
      st('KH', 7, 0.4),  st('H', null, 0),  st('H', 0, 0.25),  st('K', null, 0),
      st('SH', 7, 0.35), st('H', null, 0),  st('H', null, 0.2), st('H', null, 0),
    ];
  }

  function drumReggae() {
    return [
      st('H', 0, 0.35),  st('', null, 0),   st('H', null, 0.2), st('', null, 0),
      st('KSH', 7, 0.55),st('', null, 0),   st('H', 0, 0.2),   st('', null, 0),
      st('H', 0, 0.35),  st('', null, 0),   st('H', null, 0.2), st('', null, 0),
      st('KSH', 7, 0.55),st('', null, 0),   st('H', 0, 0.2),   st('H', null, 0),
    ];
  }

  function drumWaltz() {
    // 12 steps (3/4 feel in 16th grid = 12 steps)
    return [
      st('KH', 0, 0.55), st('H', null, 0),  st('H', null, 0.2), st('H', null, 0),
      st('SH', 7, 0.4),  st('H', null, 0),  st('H', 0, 0.2),    st('H', null, 0),
      st('SH', 7, 0.4),  st('H', null, 0),  st('H', null, 0.2), st('H', null, 0),
    ];
  }

  function drumGospel() {
    return [
      st('KH', 0, 0.5),  st('H', 0, 0.2),   st('H', null, 0.35), st('H', 7, 0),
      st('SH', 7, 0.55), st('H', null, 0),  st('H', 0, 0.35),    st('KH', null, 0),
      st('KH', 0, 0.5),  st('H', 7, 0.2),   st('H', null, 0.35), st('H', 0, 0),
      st('SH', 7, 0.55), st('H', null, 0),  st('H', 0, 0.35),    st('H', null, 0),
    ];
  }

  function drumCountry() {
    return [
      st('KH', 0, 0.5),  st('H', null, 0),  st('KH', 7, 0.3),  st('H', null, 0),
      st('SH', 0, 0.55), st('H', null, 0),  st('KH', 7, 0.3),  st('H', null, 0),
      st('KH', 0, 0.5),  st('H', null, 0),  st('KH', 7, 0.3),  st('H', null, 0),
      st('SH', 0, 0.55), st('H', null, 0),  st('KH', 7, 0.3),  st('H', null, 0),
    ];
  }

  function makeFill(basePattern) {
    // Create a fill from the base pattern: add more snare hits in last quarter
    const p = basePattern.map(s => ({ d: s.d, b: s.b, c: s.c }));
    const len = p.length;
    const start = Math.floor(len * 0.75);
    for (let i = start; i < len; i++) {
      const step = p[i];
      // add snare/tom-like feel using snare + kick
      if (i % 2 === 0) step.d = (step.d || '') + 'S';
      if (i >= len - 2) step.d = (step.d || '') + 'S';
      step.c = step.c ? step.c : 0.25;
    }
    // crash on first step of next bar is handled by caller
    return p;
  }

  function makeIntro(basePattern) {
    const p = basePattern.map(s => ({ d: s.d, b: s.b, c: s.c }));
    // add crash on first hit
    if (p[0]) p[0] = { d: (p[0].d || '') + 'C', b: p[0].b, c: p[0].c || 0.6 };
    return p;
  }

  function makeEnding(basePattern) {
    const p = basePattern.map(s => ({ d: s.d, b: s.b, c: s.c }));
    if (p[0]) p[0] = { d: (p[0].d || '') + 'C', b: p[0].b, c: p[0].c || 0.7 };
    // last hit stronger
    const last = p.length - 1;
    if (p[last]) p[last] = { d: (p[last].d || '') + 'KS', b: 0, c: 0.8 };
    return p;
  }

  function clonePattern(p) {
    return p.map(s => ({ d: s.d, b: s.b, c: s.c }));
  }

  function buildStylePatterns() {
    const styles = {};
    const bases = {
      '8beat': drum8Beat(),
      '16beat': drum16Beat(),
      'rock': drumRock(),
      'ballad': drumBallad(),
      'disco': drumDisco(),
      'bossa': drumBossa(),
      'reggae': drumReggae(),
      'waltz': drumWaltz(),
      'gospel': drumGospel(),
      'country': drumCountry(),
    };

    for (const [id, base] of Object.entries(bases)) {
      // mainB is a slight variation (more open hats / different bass feel)
      const mainB = clonePattern(base).map((s, i) => {
        const ns = { ...s };
        if (i % 4 === 2 && ns.d.indexOf('H') >= 0) ns.d = ns.d.replace('H', 'O');
        if (ns.b === 7 && i % 8 === 6) ns.b = 5;
        if (i % 8 === 7) ns.c = ns.c ? ns.c : 0.2;
        return ns;
      });
      styles[id] = {
        mainA: base,
        mainB: mainB,
        fillA: makeFill(base),
        fillB: makeFill(mainB),
        intro: makeIntro(base),
        ending: makeEnding(base)
      };
    }
    return styles;
  }

  const STYLE_PATTERNS = buildStylePatterns();

  function getPattern(section) {
    const style = STYLE_PATTERNS[Arranger.style] || STYLE_PATTERNS['16beat'];
    return style[section] || style.mainA;
  }

  function currentAccompChord() {
    // Use detected chord if available, else use manually selected chord
    const c = Arranger.detectedChord || Arranger.currentChord || { root: state.chordRoot, type: state.chordType };
    return { root: c.root, type: c.type };
  }

  function chordToMidiNotes(root, type, baseOctave) {
    const chord = getChord(root, type, baseOctave);
    return chord.midiNotes;
  }

  function bassNoteForOffset(root, type, offset, bassOctave) {
    // offset is semitones relative to root; sometimes we want 5th, 7th etc.
    const rootPc = noteIndex(root);
    const pc = ((rootPc + (offset || 0)) % 12 + 12) % 12;
    return (bassOctave + 1) * 12 + pc;
  }

  function scheduleDrumHit(hitChar, time, vel) {
    switch (hitChar) {
      case 'K': drumKick(time, vel); break;
      case 'S': drumSnare(time, vel); break;
      case 'H': drumHat(time, vel, false); break;
      case 'O': drumHat(time, vel, true); break;
      case 'C': drumCrash(time, vel); break;
      case 'R': drumHat(time, vel * 0.8, false); break;
      case 'T': drumSnare(time, vel * 0.4); break;
    }
  }

  function scheduleStep(stepIndex, time) {
    const section = Arranger.section;
    const pattern = getPattern(section);
    const len = pattern.length;
    const idx = ((stepIndex % len) + len) % len;
    const step = pattern[idx];
    if (!step) return;

    const chord = currentAccompChord();
    const styleDef = getStyleDef();
    const velScale = 0.9;

    // Drums
    if (step.d) {
      for (const ch of step.d) {
        // Slightly accent beat 1
        const accent = (idx === 0) ? 1.0 : (idx % 4 === 0 ? 0.92 : 0.82);
        scheduleDrumHit(ch, time, velScale * accent);
      }
    }

    // Metronome click on quarter notes
    if (Arranger.metronome && idx % 4 === 0) {
      metronomeClick(time, idx === 0);
    }

    // Bass
    if (step.b !== null && step.b !== undefined && Arranger.accOn) {
      const bassMidi = bassNoteForOffset(chord.root, chord.type, step.b, 2) + Arranger.transpose;
      const dur = secondsPer16th() * 1.6;
      playAccompBass(bassMidi, time, dur, 0.55);
    }

    // Chord
    if (step.c && Arranger.accOn) {
      const oct = 4;
      const midis = chordToMidiNotes(chord.root, chord.type, oct);
      // keep voicing compact
      const compact = midis.map(m => {
        const t = m + Arranger.transpose;
        return t > 76 ? t - 12 : t;
      });
      const dur = secondsPer16th() * 1.8;
      playAccompChord(compact, time, dur, 0.26 * step.c);
    }
  }

  function metronomeClick(time, downbeat) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(downbeat ? 1760 : 1320, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(downbeat ? 0.18 : 0.1, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    osc.connect(gain); gain.connect(AudioEngine.compressor);
    osc.start(time); osc.stop(time + 0.05);
  }

  function arrangerTick() {
    const ctx = ensureAudio();
    if (!ctx || !Arranger.running) return;

    const lookahead = Arranger.scheduleAhead;
    const now = ctx.currentTime;

    // Prevent burst catch-up after tempo change or tab hiccup
    if (Arranger.nextTickTime < now - 0.25) {
      Arranger.nextTickTime = now;
    }

    while (Arranger.nextTickTime < now + lookahead) {
      const stepDur = secondsPer16th();
      const t = Math.max(now, Arranger.nextTickTime);
      const pattern = getPattern(Arranger.section);
      const len = pattern.length;
      const idx = ((Arranger.step % len) + len) % len;

      // Schedule this step
      scheduleStep(Arranger.step, t);

      // Advance
      Arranger.step++;
      Arranger.barStep = Arranger.step % len;
      Arranger.nextTickTime += stepDur;

      // Handle section transitions at pattern boundary
      if (Arranger.step % len === 0) {
        // End of pattern
        if (Arranger.section === 'intro') {
          Arranger.section = 'mainA';
          Arranger.step = 0;
          Arranger.nextSection = null;
          syncArrangerUI();
        } else if (Arranger.section === 'ending') {
          // Stop after ending
          Arranger.section = 'mainA';
          Arranger.step = 0;
          Arranger.nextSection = null;
          // schedule stop slightly after last note
          const stopAt = t + stepDur * 2;
          setTimeout(() => {
            if (Arranger.running) stopArranger(false);
          }, Math.max(0, (stopAt - ctx.currentTime) * 1000));
          syncArrangerUI();
          return;
        } else if (Arranger.section === 'fillA' || Arranger.section === 'fillB') {
          // After fill, go to the next main variation
          const target = Arranger.nextSection || (Arranger.section === 'fillA' ? 'mainB' : 'mainA');
          Arranger.section = target;
          Arranger.step = 0;
          Arranger.nextSection = null;
          syncArrangerUI();
        } else {
          // mainA/mainB looping: apply pending section if any
          if (Arranger.nextSection) {
            Arranger.section = Arranger.nextSection;
            Arranger.step = 0;
            Arranger.nextSection = null;
            syncArrangerUI();
          } else {
            Arranger.step = 0; // loop
          }
        }
      }
    }
  }

  function startArranger(fromSync) {
    const ctx = ensureAudio();
    if (!ctx) return;
    if (Arranger.running) return;

    Arranger.running = true;
    Arranger.startedBySync = !!fromSync;
    Arranger.step = 0;
    Arranger.barStep = 0;
    Arranger.nextTickTime = ctx.currentTime + 0.05;
    Arranger.timer = setInterval(arrangerTick, Arranger.lookaheadMs);
    syncArrangerUI();
    updateArrangerStatus('Playing — ' + (getStyleDef().name) + ' at ' + state.bpm + ' BPM.');
  }

  function stopArranger(resetSync) {
    Arranger.running = false;
    if (Arranger.timer) {
      clearInterval(Arranger.timer);
      Arranger.timer = null;
    }
    // stop any lingering accompaniment is handled by natural note decay
    if (resetSync !== false && Arranger.syncStart) {
      // keep sync armed
      updateArrangerStatus('Sync Start armed — play a chord in the lower keys to start.');
    } else {
      updateArrangerStatus('Stopped.');
    }
    syncArrangerUI();
  }

  function toggleArrangerStart() {
    if (Arranger.running) {
      stopArranger(false);
      updateArrangerStatus('Stopped.');
    } else {
      startArranger(false);
    }
  }

  function triggerSyncStartIfArmed() {
    if (!Arranger.syncStart) return false;
    if (Arranger.running) return false;
    startArranger(true);
    return true;
  }

  function setArrangerSection(section) {
    const valid = ['intro', 'mainA', 'mainB', 'fillA', 'fillB', 'ending'];
    if (!valid.includes(section)) return;

    if (!Arranger.running) {
      Arranger.section = section;
      Arranger.nextSection = null;
      syncArrangerUI();
      return;
    }

    if (section === 'fillA' || section === 'fillB') {
      // trigger fill immediately (next bar boundary is handled; for simplicity queue it)
      Arranger.nextSection = section === 'fillA' ? 'mainB' : 'mainA';
      // jump to fill now
      Arranger.section = section;
      Arranger.step = 0;
      syncArrangerUI();
      return;
    }

    if (section === 'intro' || section === 'ending') {
      // queue to play now
      Arranger.section = section;
      Arranger.step = 0;
      Arranger.nextSection = null;
      syncArrangerUI();
      return;
    }

    // mainA/mainB: queue for next boundary
    Arranger.nextSection = section;
    syncArrangerUI();
  }

  function updateArrangerStatus(text) {
    const el = document.getElementById('arrangerStatus');
    if (el) el.innerHTML = text;
  }

  function syncArrangerUI() {
    const startBtn = document.getElementById('arrangerStartBtn');
    const startLabel = document.getElementById('arrangerStartLabel');
    if (startBtn) startBtn.setAttribute('aria-pressed', Arranger.running ? 'true' : 'false');
    if (startLabel) startLabel.textContent = Arranger.running ? 'Stop' : 'Start';

    const syncBtn = document.getElementById('syncStartBtn');
    if (syncBtn) syncBtn.setAttribute('aria-pressed', Arranger.syncStart ? 'true' : 'false');
    const accBtn = document.getElementById('accToggleBtn');
    if (accBtn) {
      accBtn.setAttribute('aria-pressed', Arranger.accOn ? 'true' : 'false');
      const label = accBtn.querySelector('span:last-child');
      if (label) label.textContent = Arranger.accOn ? 'ACC On' : 'ACC Off';
    }
    const metroBtn = document.getElementById('metronomeBtn');
    if (metroBtn) metroBtn.setAttribute('aria-pressed', Arranger.metronome ? 'true' : 'false');

    // Section buttons
    const sections = ['intro','fillA','mainA','mainB','fillB','ending'];
    sections.forEach(sec => {
      const btn = document.getElementById(sec + 'Btn') || document.getElementById(sec.replace('A','A').replace('B','B') + 'Btn');
      // IDs are introBtn, fillABtn, mainABtn, mainBBtn, fillBBtn, endingBtn
    });
    const map = {
      intro: 'introBtn',
      fillA: 'fillABtn',
      mainA: 'mainABtn',
      mainB: 'mainBBtn',
      fillB: 'fillBBtn',
      ending: 'endingBtn'
    };
    Object.entries(map).forEach(([sec, id]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('is-active', Arranger.section === sec);
      btn.classList.toggle('is-pending', Arranger.nextSection === sec);
    });

    // Chord display
    const chord = currentAccompChord();
    const chordEl = document.getElementById('arrangerChordDisplay');
    if (chordEl) chordEl.textContent = formatChordSymbol(chord.root, chord.type);

    // Tempo display
    const tempoEl = document.getElementById('arrangerTempoValue');
    if (tempoEl) tempoEl.textContent = String(state.bpm);

    const transEl = document.getElementById('transposeValue');
    if (transEl) transEl.textContent = (Arranger.transpose > 0 ? '+' : '') + Arranger.transpose;
  }

  function detectChordFromPitchClasses(pcs) {
    // pcs: array of pitch class numbers (0-11), sorted
    const unique = Array.from(new Set(pcs.map(n => ((n % 12) + 12) % 12))).sort((a,b) => a-b);
    if (unique.length === 0) return null;
    if (unique.length === 1) {
      // single note - treat as major chord
      return { root: NOTE_NAMES[unique[0]], type: 'maj' };
    }

    // Try each note as potential root
    let best = null;
    let bestScore = -1;

    for (let r = 0; r < unique.length; r++) {
      const root = unique[r];
      const intervals = unique.map(pc => ((pc - root) % 12 + 12) % 12).sort((a,b) => a-b);
      // Match against known chord types (prefer richer matches)
      for (const [type, formula] of Object.entries(CHORD_FORMULAS)) {
        const formulaSet = new Set(formula.intervals.map(i => ((i % 12) + 12) % 12));
        const intervalSet = new Set(intervals);
        // All pressed notes must be in the formula
        let allMatch = true;
        for (const iv of intervalSet) {
          if (!formulaSet.has(iv)) { allMatch = false; break; }
        }
        if (!allMatch) continue;
        // Score: number of matched formula tones, bonus for exact length, bonus for common types
        let score = intervals.length * 2;
        if (formulaSet.size === intervalSet.size) score += 2;
        // prefer common types
        const common = { 'maj': 5, 'min': 5, '7': 4, 'min7': 4, 'maj7': 3, 'dim': 2, 'aug': 2, 'sus4': 2, 'sus2': 2 };
        score += (common[type] || 0);
        // prefer root being the lowest note
        if (r === 0) score += 2;
        if (score > bestScore) {
          bestScore = score;
          best = { root: NOTE_NAMES[root], type: type };
        }
      }
    }

    // Fallback: if no exact match, guess major/minor from third
    if (!best && unique.length >= 2) {
      const root = unique[0];
      const intervals = unique.map(pc => ((pc - root) % 12 + 12) % 12);
      if (intervals.includes(3)) best = { root: NOTE_NAMES[root], type: 'min' };
      else if (intervals.includes(4)) best = { root: NOTE_NAMES[root], type: 'maj' };
      else best = { root: NOTE_NAMES[root], type: 'maj' };
    }

    return best;
  }

  function updateDetectedChordFromHeld() {
    if (Arranger.heldAccompMidis.size === 0) return;
    const pcs = Array.from(Arranger.heldAccompMidis).map(m => ((m % 12) + 12) % 12);
    const detected = detectChordFromPitchClasses(pcs);
    if (detected) {
      Arranger.detectedChord = detected;
      Arranger.currentChord = { root: detected.root, type: detected.type };
      // Also sync the main chord explorer so the user sees it
      dom.chordRoot.value = detected.root;
      // Make sure type exists in select
      if (CHORD_FORMULAS[detected.type]) {
        dom.chordType.value = detected.type;
      }
      state.chordRoot = detected.root;
      state.chordType = CHORD_FORMULAS[detected.type] ? detected.type : state.chordType;
      updateChordDisplay();
      syncArrangerUI();
      // Trigger sync start if armed
      triggerSyncStartIfArmed();
    }
  }

  function isInAccompZone(midi, containerId) {
    // Accompaniment zone is active when the arranger is running or sync start is armed
    if (!Arranger.running && !Arranger.syncStart) return false;
    // In duet mode, don't hijack
    if (state.mode === 'duet') return false;
    // Below split point
    return midi < state.splitPoint;
  }

  function arrangerNoteOn(midi, containerId) {
    if (state.mode === 'duet') return;
    if (!Arranger.running && !Arranger.syncStart) return;
    if (midi < state.splitPoint) {
      Arranger.heldAccompMidis.add(midi);
      updateDetectedChordFromHeld();
    }
  }

  function arrangerNoteOff(midi) {
    if (Arranger.heldAccompMidis.has(midi)) {
      Arranger.heldAccompMidis.delete(midi);
      // Don't clear the detected chord when keys are released; keep last chord
      // (this is how real arrangers behave)
    }
  }

  // ============================================================
  // 13. EVENT WIRING
  // ============================================================

  function bindKeyboardEvents() {
    // Use event delegation on the keyboard area
    const area = dom.keyboardArea;

    area.addEventListener('pointerdown', handlePointerDown);
    area.addEventListener('pointermove', handlePointerMove);
    area.addEventListener('pointerup', handlePointerUp);
    area.addEventListener('pointercancel', handlePointerCancel);
    area.addEventListener('pointerleave', (e) => {
      // Only release if pointer is actually down (captured pointer won't leave, but just in case)
      if (state.activePointerNotes.has(e.pointerId)) {
        // Don't release on leave if pointer is captured; glissando is handled by pointermove
        // But if not captured, release.
      }
    });

    // Prevent context menu on long press
    area.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-midi]')) e.preventDefault();
    });

    // Global pointerup safety
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    // Computer keyboard
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Release everything when tab loses visibility
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (typeof stopArranger === 'function' && Arranger.running) {
          stopArranger(false);
          updateArrangerStatus('Paused (tab hidden).');
        }
        AudioEngine.stopAll(0.05);
        clearAllPressedVisuals();
        computerKeysDown.clear();
        state.activePointerNotes.clear();
      }
    });

    window.addEventListener('blur', () => {
      // Release held computer keys when window loses focus
      for (const [code, held] of computerKeysDown) {
        noteOff(held.holdId, held.midi);
      }
      computerKeysDown.clear();
      if (state.sustain) {
        // don't force sustain off, but do release stuck visuals
      }
    });
  }

  function bindControlEvents() {
    // Instrument
    dom.instrumentSelect.addEventListener('change', () => {
      state.instrument = dom.instrumentSelect.value;
    });

    // Volume
    dom.masterVolume.addEventListener('input', () => {
      setVolume(parseInt(dom.masterVolume.value, 10) / 100);
    });

    // Reverb / sustain
    dom.reverbToggle.addEventListener('click', () => setReverb(!state.reverb));
    dom.sustainToggle.addEventListener('click', () => setSustain(!state.sustain));

    // Mode buttons
    dom.modeButtons.forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    // Split controls
    dom.splitPoint.addEventListener('change', () => {
      state.splitPoint = parseInt(dom.splitPoint.value, 10);
      if (state.mode === 'split') {
        // DOM will be replaced; clear active pointers to avoid stuck notes
        for (const [, info] of state.activePointerNotes) { noteOff(info.holdId, info.midi); }
        state.activePointerNotes.clear();
        AudioEngine.stopByPrefix('ptr:', 0.05);
        renderSingleKeyboard();
        updateModeDisplay();
      }
    });
    dom.splitLeftInstrument.addEventListener('change', () => {
      state.splitLeftInstrument = dom.splitLeftInstrument.value;
    });
    dom.splitRightInstrument.addEventListener('change', () => {
      state.splitRightInstrument = dom.splitRightInstrument.value;
    });

    // Duet controls
    dom.duetLowerInstrument.addEventListener('change', () => {
      state.duetLowerInstrument = dom.duetLowerInstrument.value;
      dom.duetLowerLabel.textContent = INSTRUMENT_NAMES[state.duetLowerInstrument] || state.duetLowerInstrument;
    });
    dom.duetUpperInstrument.addEventListener('change', () => {
      state.duetUpperInstrument = dom.duetUpperInstrument.value;
      dom.duetUpperLabel.textContent = INSTRUMENT_NAMES[state.duetUpperInstrument] || state.duetUpperInstrument;
    });

    // Chord explorer
    dom.chordRoot.addEventListener('change', syncChordFromControls);
    dom.chordType.addEventListener('change', syncChordFromControls);

    dom.chordPlayOnce.addEventListener('click', () => {
      playChordOnce(getCurrentChord(), 'chord', 1100);
    });
    dom.chordPlayBtn.addEventListener('click', () => {
      stopChordPlayback();
      playChordOnce(getCurrentChord(), 'chord', 1100);
    });
    dom.chordLoopBtn.addEventListener('click', toggleChordLoop);
    dom.chordArpBtn.addEventListener('click', toggleChordArp);

    dom.arpPattern.addEventListener('change', () => {
      state.arpPattern = dom.arpPattern.value;
      restartChordPlaybackIfActive();
      // If song/prog arp active, they'll pick up pattern on next chord change; restart for immediacy
      if (state.progArpeggiating) startProgressionArp();
      if (state.songArpeggiating) startSongArp();
    });

    dom.bpmRange.addEventListener('input', () => {
      setBpm(parseInt(dom.bpmRange.value, 10));
      // Restart any active playback so tempo takes effect
      if (state.chordLooping) startChordLoop();
      if (state.chordArpeggiating) startChordArp();
      if (state.progLooping) startProgressionLoop();
      if (state.progArpeggiating) startProgressionArp();
      if (state.songLooping) startSongLoop();
      if (state.songArpeggiating) startSongArp();
    });

    dom.arpRate.addEventListener('change', () => {
      state.arpRate = parseFloat(dom.arpRate.value);
      if (state.chordLooping) startChordLoop();
      if (state.chordArpeggiating) startChordArp();
      if (state.progLooping) startProgressionLoop();
      if (state.progArpeggiating) startProgressionArp();
      if (state.songLooping) startSongLoop();
      if (state.songArpeggiating) startSongArp();
    });

    // Progression
    dom.addToProgression.addEventListener('click', addCurrentChordToProgression);
    dom.progPlayBtn.addEventListener('click', playProgressionOnce);
    dom.progLoopBtn.addEventListener('click', toggleProgressionLoop);
    dom.progArpBtn.addEventListener('click', toggleProgressionArp);
    dom.progClearBtn.addEventListener('click', clearProgression);

    // Keyboard toolbar
    dom.showNoteLabels.addEventListener('change', () => {
      state.showLabels = dom.showNoteLabels.checked;
      refreshLabelsAndBindings();
    });
    dom.showKeyBindings.addEventListener('change', () => {
      state.showBindings = dom.showKeyBindings.checked;
      refreshLabelsAndBindings();
    });
    dom.octaveDown.addEventListener('click', () => shiftOctave(-1));
    dom.octaveUp.addEventListener('click', () => shiftOctave(1));

    // Song library
    dom.songSearch.addEventListener('input', renderSongList);
    dom.songGenre.addEventListener('change', renderSongList);

    // Song stage
    dom.songPlayBtn.addEventListener('click', playSongOnce);
    dom.songLoopBtn.addEventListener('click', toggleSongLoop);
    dom.songArpBtn.addEventListener('click', toggleSongArp);
    dom.songStopBtn.addEventListener('click', () => {
      stopSongPlayback();
      highlightChord(state.chordRoot, state.chordType);
      dom.displayChord.textContent = formatChordSymbol(state.chordRoot, state.chordType);
    });

    // Landscape controls toggle
    const controlsToggle = document.getElementById('controlsToggle');
    if (controlsToggle) {
      controlsToggle.addEventListener('click', () => {
        const app = document.getElementById('app');
        const collapsed = app.classList.toggle('controls-collapsed');
        controlsToggle.setAttribute('aria-pressed', collapsed ? 'false' : 'true');
        controlsToggle.querySelector('.btn-toggle-text').textContent = collapsed ? 'Show controls' : 'Controls';
      });
    }

    // ---- Arranger controls ----
    const styleSelect = document.getElementById('styleSelect');
    const tempoDown = document.getElementById('tempoDown');
    const tempoUp = document.getElementById('tempoUp');
    const transposeDown = document.getElementById('transposeDown');
    const transposeUp = document.getElementById('transposeUp');
    const syncStartBtn = document.getElementById('syncStartBtn');
    const accToggleBtn = document.getElementById('accToggleBtn');
    const metronomeBtn = document.getElementById('metronomeBtn');
    const arrangerStartBtn = document.getElementById('arrangerStartBtn');
    const arrangerStopBtn = document.getElementById('arrangerStopBtn');

    if (styleSelect) {
      styleSelect.addEventListener('change', () => {
        Arranger.style = styleSelect.value;
        const def = getStyleDef();
        if (def && def.bpm) {
          setBpm(def.bpm);
          // update arranger display
          const tempoEl = document.getElementById('arrangerTempoValue');
          if (tempoEl) tempoEl.textContent = String(state.bpm);
        }
        updateArrangerStatus('Style: ' + (def ? def.name : Arranger.style) + '.');
      });
    }

    if (tempoDown) tempoDown.addEventListener('click', () => {
      setBpm(state.bpm - 5);
      const tempoEl = document.getElementById('arrangerTempoValue');
      if (tempoEl) tempoEl.textContent = String(state.bpm);
    });
    if (tempoUp) tempoUp.addEventListener('click', () => {
      setBpm(state.bpm + 5);
      const tempoEl = document.getElementById('arrangerTempoValue');
      if (tempoEl) tempoEl.textContent = String(state.bpm);
    });

    if (transposeDown) transposeDown.addEventListener('click', () => {
      Arranger.transpose = clamp(Arranger.transpose - 1, -12, 12);
      syncArrangerUI();
    });
    if (transposeUp) transposeUp.addEventListener('click', () => {
      Arranger.transpose = clamp(Arranger.transpose + 1, -12, 12);
      syncArrangerUI();
    });

    if (syncStartBtn) syncStartBtn.addEventListener('click', () => {
      Arranger.syncStart = !Arranger.syncStart;
      if (Arranger.syncStart && !Arranger.running) {
        updateArrangerStatus('Sync Start armed — play a chord in the lower keys to start.');
      } else if (!Arranger.syncStart) {
        updateArrangerStatus(Arranger.running ? 'Sync Start off.' : 'Accompaniment ready.');
      }
      syncArrangerUI();
    });

    if (accToggleBtn) accToggleBtn.addEventListener('click', () => {
      Arranger.accOn = !Arranger.accOn;
      if (!Arranger.accOn) {
        // also clear held accomp notes so they don't linger
        Arranger.heldAccompMidis.clear();
      }
      updateArrangerStatus(Arranger.accOn ? 'Auto-accompaniment ON.' : 'Auto-accompaniment OFF (drums/metronome only).');
      syncArrangerUI();
    });

    if (metronomeBtn) metronomeBtn.addEventListener('click', () => {
      Arranger.metronome = !Arranger.metronome;
      syncArrangerUI();
    });

    const sectionMap = {
      introBtn: 'intro',
      fillABtn: 'fillA',
      mainABtn: 'mainA',
      mainBBtn: 'mainB',
      fillBBtn: 'fillB',
      endingBtn: 'ending'
    };
    Object.entries(sectionMap).forEach(([id, section]) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', () => {
        setArrangerSection(section);
        if (section === 'intro' || section === 'ending') {
          if (!Arranger.running) startArranger(false);
        }
        updateArrangerStatus('Section: ' + section.replace(/([A-Z])/g, ' $1').trim() + (Arranger.nextSection ? ' (next: ' + Arranger.nextSection + ')' : ''));
      });
    });

    if (arrangerStartBtn) arrangerStartBtn.addEventListener('click', toggleArrangerStart);
    if (arrangerStopBtn) arrangerStopBtn.addEventListener('click', () => {
      stopArranger(false);
      updateArrangerStatus('Stopped.');
    });

    // Keep arranger tempo display in sync when BPM slider changes elsewhere
    dom.bpmRange.addEventListener('input', () => {
      const tempoEl = document.getElementById('arrangerTempoValue');
      if (tempoEl) tempoEl.textContent = String(state.bpm);
    });

    // Unlock audio on first gesture (mobile Safari etc.)
    const unlock = () => {
      AudioEngine.ensure();
      AudioEngine.resume();
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('touchstart', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('touchstart', unlock, true);
    document.addEventListener('keydown', unlock, true);
  }

  // ============================================================
  // 13. INIT
  // ============================================================

  function init() {
    // Sync controls to state
    dom.instrumentSelect.value = state.instrument;
    dom.masterVolume.value = String(Math.round(state.volume * 100));
    dom.volumeValue.textContent = String(Math.round(state.volume * 100));
    dom.reverbToggle.setAttribute('aria-pressed', state.reverb ? 'true' : 'false');
    dom.sustainToggle.setAttribute('aria-pressed', state.sustain ? 'true' : 'false');

    dom.splitPoint.value = String(state.splitPoint);
    dom.splitLeftInstrument.value = state.splitLeftInstrument;
    dom.splitRightInstrument.value = state.splitRightInstrument;
    dom.duetLowerInstrument.value = state.duetLowerInstrument;
    dom.duetUpperInstrument.value = state.duetUpperInstrument;

    dom.chordRoot.value = state.chordRoot;
    dom.chordType.value = state.chordType;
    dom.arpPattern.value = state.arpPattern;
    dom.bpmRange.value = String(state.bpm);
    dom.bpmValue.textContent = state.bpm + ' BPM';
    dom.arpRate.value = String(state.arpRate);

    dom.showNoteLabels.checked = state.showLabels;
    dom.showKeyBindings.checked = state.showBindings;

    // Render
    renderAllKeyboards();
    updateChordDisplay();
    renderProgression();
    renderSongList();

    // Load a default song so the stage is not empty
    loadSong('let-it-be');

    // Wire events
    bindKeyboardEvents();
    bindControlEvents();

    // Set initial mode (renders correctly)
    setMode('single');

    // Restore the song highlight after setMode re-rendered keyboards
    const defaultSong = getSongById(state.activeSongId);
    if (defaultSong && defaultSong.progression.length > 0) {
      highlightChord(defaultSong.progression[0].root, defaultSong.progression[0].type);
      dom.displayChord.textContent = formatChordSymbol(defaultSong.progression[0].root, defaultSong.progression[0].type);
      dom.displayNotes.textContent = getChordNotesForDisplay(defaultSong.progression[0].root, defaultSong.progression[0].type).join('  ');
    }

    // Arranger init
    const styleSelect = document.getElementById('styleSelect');
    if (styleSelect) styleSelect.value = Arranger.style;
    const styleDef = getStyleDef();
    if (styleDef && styleDef.bpm) {
      setBpm(styleDef.bpm);
    }
    Arranger.accOn = true;
    Arranger.syncStart = false;
    Arranger.currentChord = { root: state.chordRoot, type: state.chordType };
    syncArrangerUI();
    updateArrangerStatus('Accompaniment ready — press <strong>Sync Start</strong> then play a chord in the lower keys, or press <strong>Start</strong>.');

    // On compact landscape screens (phones rotated sideways), start with controls
    // collapsed so the keyboard is immediately playable. The user can tap "Show controls".
    const compactLandscapeQuery = window.matchMedia('(max-height: 560px) and (orientation: landscape)');
    const applyCompactLandscape = (isCompact) => {
      const app = document.getElementById('app');
      const controlsToggle = document.getElementById('controlsToggle');
      if (isCompact) {
        app.classList.add('controls-collapsed');
        if (controlsToggle) {
          controlsToggle.setAttribute('aria-pressed', 'false');
          const label = controlsToggle.querySelector('.btn-toggle-text');
          if (label) label.textContent = 'Show controls';
        }
      } else {
        app.classList.remove('controls-collapsed');
        if (controlsToggle) {
          controlsToggle.setAttribute('aria-pressed', 'true');
          const label = controlsToggle.querySelector('.btn-toggle-text');
          if (label) label.textContent = 'Controls';
        }
      }
    };
    if (compactLandscapeQuery.matches) {
      applyCompactLandscape(true);
    }
    // Auto-adjust when the user rotates the device
    const onOrientationChange = () => {
      applyCompactLandscape(compactLandscapeQuery.matches);
    };
    if (compactLandscapeQuery.addEventListener) {
      compactLandscapeQuery.addEventListener('change', onOrientationChange);
    } else if (compactLandscapeQuery.addListener) {
      compactLandscapeQuery.addListener(onOrientationChange);
    }
    window.addEventListener('orientationchange', () => {
      // small delay so viewport dimensions settle
      setTimeout(() => applyCompactLandscape(window.matchMedia('(max-height: 560px) and (orientation: landscape)').matches), 150);
    });

    // Show a friendly ready message in console
    console.info('Maestro piano ready.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
