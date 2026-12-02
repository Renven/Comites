import {test} from 'node:test';
import assert from 'node:assert/strict';

test('the desktop laser button sends one transient action and follows current settings', async () => {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      value: '', parentElement: {}, disabled: true, events: new Map(),
      classList: {add() {}, remove() {}, toggle() {}}, setAttribute() {},
      addEventListener(type, handler) { this.events.set(type, handler); },
    });
    return elements.get(id);
  }
  let finishAction;
  const commands = [], listeners = new Map();
  const settings = {pet: 'spider', mode: 'observe', language: 'zh-CN', platform: 'windows',
    visible: true, paused: false, size: 0.5, speed: 1.25};
  Object.assign(globalThis, {
    document: {getElementById: element, querySelectorAll: () => [], documentElement: {}, body: element('body')},
    window: {addEventListener() {}, __TAURI__: {
      core: {invoke(command, payload) {
        commands.push({command, payload});
        if (command === 'get_settings') return Promise.resolve(settings);
        assert.equal(command, 'trigger_pet_action');
        return new Promise(resolve => { finishAction = resolve; });
      }},
      event: {async listen(event, handler) { listeners.set(event, handler); return () => {}; }},
    }},
  });
  await import('../dist/controls.js');
  const render = (pet, paused = false, visible = true) => listeners.get('pet-settings')({payload: {...settings, pet, paused, visible}});
  const button = element('laserChase');
  const click = () => button.events.get('click')({currentTarget: button});
  assert.equal(button.disabled, true);
  await click();
  render('cat-realistic');
  assert.equal(button.hidden, false);
  assert.equal(button.disabled, false);
  const pending = click();
  assert.equal(button.disabled, true);
  await click();
  render('cat-cute', true);
  finishAction(true);
  await pending;
  assert.equal(button.disabled, true);
  await click();
  render('cat-cute', false, false);
  assert.equal(button.disabled, true);
  await click();
  render('cat-cute');
  assert.equal(button.disabled, false);
  assert.deepEqual(commands, [
    {command: 'get_settings', payload: undefined},
    {command: 'trigger_pet_action', payload: {action: 'laser-chase'}},
  ]);
});
