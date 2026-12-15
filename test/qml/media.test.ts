// What plays, music or a video, from the MPRIS player's words alone; the tempo's cache key; the beat at a point
// of the track.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchor, beatAt, DEFAULT_TEMPO, danceEnergy, mediaKind, songSeed, trackKey } from '../../qml/music/media.mjs';

const kind = (m: object) => mediaKind(m).kind;

test('YouTube watch pages are videos, YouTube Music is music', () => {
  assert.equal(kind({ identity: 'Mozilla Firefox', url: 'https://www.youtube.com/watch?v=EdZOBzZvNxo' }), 'video');
  assert.equal(kind({ identity: 'Chromium', url: 'https://youtu.be/EdZOBzZvNxo' }), 'video');
  assert.equal(kind({ identity: 'Chromium', url: 'https://m.youtube.com/shorts/abc' }), 'video');
  assert.equal(kind({ identity: 'Chromium', url: 'https://music.youtube.com/watch?v=x', title: 'Song' }), 'music');
  // Firefox gives no URL: the title, then the picture, then the album decide
  assert.equal(kind({ identity: 'Mozilla Firefox', title: 'BMO dancing - YouTube' }), 'video');
  assert.equal(
    kind({ identity: 'Mozilla Firefox', title: 'A song', artist: 'Channel', artW: 1280, artH: 720 }),
    'video',
  );
  assert.equal(kind({ identity: 'Mozilla Firefox', title: 'Song', artist: 'Band', album: 'Record' }), 'music');
  assert.equal(kind({ identity: 'Mozilla Firefox', title: 'Song', artist: 'Band', artW: 544, artH: 544 }), 'music');
  assert.equal(kind({ identity: 'Mozilla Firefox', title: 'Some clip' }), 'video');
});

test('music services and players are music', () => {
  assert.equal(kind({ identity: 'Spotify', title: 'No Wonder I', artist: 'x' }), 'music');
  assert.equal(kind({ identity: 'Chromium', url: 'https://open.spotify.com/track/1' }), 'music');
  assert.equal(kind({ identity: 'Chromium', url: 'https://soundcloud.com/a/b' }), 'music');
  assert.equal(kind({ identity: 'Rhythmbox' }), 'music');
  assert.equal(kind({ identity: 'Amberol' }), 'music');
  assert.equal(kind({ dbusName: 'org.mpris.MediaPlayer2.ncspot' }), 'music');
  // a square cover from an unknown player
  assert.equal(kind({ identity: 'Thing', artW: 600, artH: 600 }), 'music');
});

test('mpv and VLC: the file, then the picture, then the tags decide', () => {
  assert.equal(kind({ identity: 'mpv', url: 'file:///home/u/Music/song.flac' }), 'music');
  assert.equal(kind({ identity: 'mpv', url: 'file:///home/u/Videos/film.mkv' }), 'video');
  assert.equal(kind({ identity: 'VLC media player', url: 'file:///tmp/clip%20one.MP4?x=1' }), 'video');
  assert.equal(kind({ identity: 'mpv', url: '/tmp/click-110.wav' }), 'music');
  assert.equal(kind({ identity: 'mpv', title: 'stream', artW: 1920, artH: 1080 }), 'video');
  assert.equal(kind({ identity: 'mpv', title: 'stream', artist: 'Someone' }), 'music');
  assert.equal(kind({ identity: 'mpv', title: 'stream' }), 'video');
  assert.equal(kind({ identity: 'Celluloid' }), 'video');
  assert.equal(kind({ identity: 'Plexamp' }), 'music');
  // a video site wins over a music-ish player name
  assert.equal(kind({ identity: 'mpv', url: 'https://www.youtube.com/watch?v=1' }), 'video');
});

test('nothing known: music, so he dances', () => {
  assert.equal(kind({}), 'music');
  assert.equal(kind(null as any), 'music');
  assert.match(mediaKind({ identity: 'Spotify' }).why, /player/);
});

test('the tempo is kept by artist and title, else by URL or track id', () => {
  assert.equal(trackKey({ title: ' No Wonder I ', artist: 'Ian JD' }), 'ian jd\nno wonder i');
  assert.equal(trackKey({ title: 'Alone' }), 'alone');
  assert.equal(trackKey({ url: 'file:///a.mp3' }), 'url:file:///a.mp3');
  assert.equal(trackKey({ trackId: '/org/mpd/Tracks/12' }), 'id:/org/mpd/Tracks/12');
  assert.equal(trackKey({ trackId: '/org/mpris/MediaPlayer2/TrackList/NoTrack' }), '');
  assert.equal(trackKey({}), '');
});

test('beat n falls at offset + n * 60 / bpm in track time', () => {
  const t = { bpm: 120, offset: 0.25, energy: 0.5 };
  assert.equal(beatAt(0.25, t), 0);
  assert.equal(beatAt(0.75, t), 1);
  assert.equal(beatAt(60.25, t), 120);
  assert.equal(beatAt(0, t), -0.5);
  const a = anchor(10.25, t, 3, 99);
  assert.deepEqual(a, { bpm: 120, t0: 3, b0: 20, energy: 0.5, seed: 99 });
  // the face's beat a second later on its clock: two beats on
  assert.equal(a.b0 + ((4 - a.t0) * a.bpm) / 60, 22);
  assert.equal(DEFAULT_TEMPO.bpm, 110);
  // heard energies (0.15 slow rap to 0.57 fast) reach the calm and the wild sets
  assert.equal(danceEnergy(0.15), 0);
  assert.ok(danceEnergy(0.56) > 0.7);
  assert.equal(danceEnergy(0.9), 1);
});

test('a song always gets the same seed, another song another one', () => {
  assert.equal(songSeed('band\nsong'), songSeed('band\nsong'));
  assert.notEqual(songSeed('band\nsong'), songSeed('band\nother'));
  assert.ok(Number.isInteger(songSeed('x')) && songSeed('x') >= 0);
});
