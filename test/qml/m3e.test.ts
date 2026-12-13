// The M3E tokens (qml/common/M3E.qml), headless on a fake DMS Theme: every colour role comes from the theme's
// matching colour, the scales are the spec's, and every Theme property it reads exists in the installed DMS.
// Needs Qt 6's `qml` (skipped without it); the last check needs DMS (skipped without it).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const here = import.meta.dirname;
const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);
const DMS_THEME = '/usr/share/quickshell/dms/Common/Theme.qml';
const source = readFileSync(join(here, '../../qml/common/M3E.qml'), 'utf8');

function tokens() {
  const run = spawnSync(QML!, ['-I', join(here, 'fake'), join(here, 'M3eProbe.qml')], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
    encoding: 'utf8',
    timeout: 40000,
  });
  assert.equal(run.status, 0, run.stderr);
  // the warnings, without the printed tokens (onErrorContainer…)
  assert.doesNotMatch(run.stderr.replace(/M3E .*/, ''), /Error|undefined/, run.stderr);
  return JSON.parse(run.stderr.match(/M3E (.*)/)?.[1] ?? 'null');
}

test("M3E: the colour roles are the theme's, the scales the spec's", { skip: !QML }, () => {
  const t = tokens();
  // the fake Theme gives each role its own grey: the map took the right one
  assert.deepEqual(t.color, {
    primary: '#010101',
    onPrimary: '#212121',
    primaryContainer: '#020202',
    onPrimaryContainer: '#222222',
    secondary: '#030303',
    onSecondary: '#090909',
    secondaryContainer: '#040404',
    onSecondaryContainer: '#232323',
    tertiary: '#050505',
    tertiaryContainer: '#060606',
    onTertiaryContainer: '#242424',
    error: '#070707',
    onError: '#252525',
    errorContainer: '#080808',
    onErrorContainer: '#262626',
    surface: '#090909',
    onSurface: '#0a0a0a',
    onSurfaceVariant: '#0b0b0b',
    surfaceDim: '#0c0c0c',
    surfaceBright: '#0d0d0d',
    surfaceContainerLowest: '#0e0e0e',
    surfaceContainerLow: '#0f0f0f',
    surfaceContainer: '#101010',
    surfaceContainerHigh: '#111111',
    surfaceContainerHighest: '#121212',
    outline: '#131313',
    outlineVariant: '#141414',
    inverseSurface: '#151515',
    inverseOnSurface: '#161616',
    inversePrimary: '#171717',
    scrim: '#181818',
  });
  // BMO's green over the same roles: the screen's own, the user's for the rest
  assert.deepEqual(Object.keys(t.bmo), Object.keys(t.color));
  assert.equal(t.bmo.primary, '#6fc596');
  assert.equal(t.bmo.surfaceContainer, '#21322a');
  assert.equal(t.bmo.tertiary, t.color.tertiary);
  assert.deepEqual(t.shape, {
    none: 0,
    extraSmall: 4,
    small: 8,
    medium: 12,
    large: 16,
    largeIncreased: 20,
    extraLarge: 28,
    extraLargeIncreased: 32,
    extraExtraLarge: 48,
  });
  assert.equal(t.full, 20);
  assert.equal(t.font, 'Plain Sans');
  assert.equal(t.mono, 'Plain Mono');
  // sizes follow the shell's font scale (1.25 on the fake): body medium 14/20 becomes 18/25
  assert.deepEqual(t.type.bodyMedium, { size: 18, line: 25, weight: 400, emphasized: 500, tracking: 0.25 });
  assert.deepEqual(t.type.labelLarge, { size: 18, line: 25, weight: 500, emphasized: 700, tracking: 0.1 });
  assert.equal(Object.keys(t.type).length, 15);
  // the expressive springs and their web stand-ins
  assert.deepEqual(t.motion.defaultSpatial, {
    damping: 0.8,
    stiffness: 380,
    duration: 500,
    curve: [0.38, 1.21, 0.22, 1, 1, 1],
  });
  assert.deepEqual(t.motion.fastSpatial.damping, 0.6);
  for (const [name, spring] of Object.entries<{ damping: number; curve: number[] }>(t.motion)) {
    assert.equal(spring.curve.length, 6, name);
    assert.deepEqual(spring.curve.slice(4), [1, 1], name);
    // only the spatial springs bounce
    assert.equal(spring.damping < 1, name.endsWith('Spatial'), name);
  }
  assert.equal(t.easing.emphasized.length, 12);
  assert.equal(t.duration.short4, 200);
  assert.equal(t.duration.extraLong4, 1000);
  assert.equal(t.state.hover, 0.08);
  // white at 8 % over black
  assert.equal(t.layer, '#141414');
  assert.equal(t.size.target, 48);
});

test('M3E reads only Theme properties DMS has', { skip: !existsSync(DMS_THEME) }, () => {
  const theme = readFileSync(DMS_THEME, 'utf8');
  const used = [...new Set([...source.matchAll(/Theme\.(\w+)/g)].map((m) => m[1]))];
  assert.ok(used.length > 25);
  const missing = used.filter((name) => !new RegExp(`property [\\w<>]+ ${name}\\b`).test(theme));
  assert.deepEqual(missing, []);
});
