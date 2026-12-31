# Band sheets

A practice site for a band: read your part while it plays, and turn yourself off to play along with the others.
Plain HTML, CSS and JavaScript, no build step.

- `index.html` is the song list, `song.html?id=<song>&part=guitar|bass|drums|band` is the player.
- `songs/index.json` lists the songs, in the order shown.
- `songs/<song>/` holds one song: `song.json` (sections, chords, bar times and positions), page pictures, one mp3 per instrument, PDFs.
- Try it locally: `python3 -m http.server` in this folder.

The arrangements are for rehearsal. The songs belong to their authors. The sounds are played by MuseScore, not taken from the records.
The typeface is Archivo (SIL Open Font License).
