import test from 'node:test';
import assert from 'node:assert/strict';
import { isInsideFrame, playerControlsState, playerLayout } from '../src/services/playerControls.js';

const nest = (...children) => Object.assign([...children]);

test('player messages are accepted only from inside our own player', () => {
  const video = nest();
  const player = nest(nest(), nest(video));
  assert.equal(isInsideFrame(player, video), true);
  assert.equal(isInsideFrame(player, nest()), false);
  assert.equal(isInsideFrame(null, video), false);
  const message = (source, data) => ({ source, data });
  assert.equal(playerControlsState(message(video, { type: 'CINEPHILE_PLAYER', state: 'ready' }), player), 'ready');
  assert.equal(playerControlsState(message(nest(), { type: 'CINEPHILE_PLAYER', state: 'ready' }), player), null);
  assert.equal(playerControlsState(message(video, { type: 'CINEPHILE_PLAYER', state: 'x' }), player), null);
  assert.equal(playerControlsState(message(video, 'PLAYER_EVENT'), player), null);
});

test('the player gets the layout for the screen it is on', () => {
  const touch = (matches) => { globalThis.window = { matchMedia: () => ({ matches }) }; };
  touch(true);
  assert.equal(playerLayout(false), 'touch');
  assert.equal(playerLayout(true), 'tv', 'a TV may report a touch screen');
  touch(false);
  assert.equal(playerLayout(false), null);
  delete globalThis.window;
});
