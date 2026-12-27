// node app/tests/agents.test.mjs
import assert from 'node:assert/strict';
import { blocks, models, reader } from '../ui/agents.js';

const play = (agent, ...events) => { const read = reader(agent); return events.flatMap(e => read(typeof e === 'string' ? e : JSON.stringify(e))); };

assert.deepEqual(play('claude', 'not json', 'null',
  { type: 'stream_event', session_id: 's', event: { type: 'content_block_start', content_block: { type: 'text' } } },
  { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'C:\\Bardi\\decks\\a.html' } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't' }] } },
  { type: 'result', is_error: true, result: 'Limit reached' }),
[{ session: 's' }, { text: 'Hi', key: 1 }, { doing: 'Changing a.html' }, { used: ['decks/a.html'] }, { doing: 'Thinking' }, { failed: 'Limit reached' }]);
assert.deepEqual(play('claude', { type: 'result', is_error: true, errors: ['No conversation found with session ID: x'] }), [{ failed: 'No conversation found with session ID: x' }]);

assert.deepEqual(play('codex',
  { type: 'thread.started', thread_id: 't' }, { type: 'turn.started' },
  { type: 'item.started', item: { id: '1', type: 'command_execution', command: 'ls' } },
  { type: 'item.completed', item: { id: '2', type: 'file_change', changes: [{ path: '/x/decks/b.html', kind: 'update' }] } },
  { type: 'item.completed', item: { id: '3', type: 'agent_message', text: 'Done' } },
  { type: 'turn.failed', error: { message: 'No quota' } }),
[{ session: 't' }, { doing: 'Running a command' }, { used: ['decks/b.html'] }, { doing: 'Thinking' }, { text: 'Done', key: '3', full: true }, { failed: 'No quota' }]);

assert.deepEqual(play('agy',
  { event: 'init', conversation_id: 'c', init: {} },
  { event: 'step_update', step_update: { step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'ap' } },
  { event: 'step_update', step_update: { step_index: 3, state: 'ACTIVE', step_type: 'tool', tool_name: 'write_to_file', tool_info: { parameters: { TargetFile: '/x/decks/c d.html' } } } },
  { event: 'step_update', step_update: { step_index: 3, state: 'DONE', step_type: 'tool', tool_info: { parameters: { TargetFile: '/x/decks/c d.html' } } } },
  { event: 'result', result: { status: 'ERROR', error: 'authentication required' } }),
[{ session: 'c' }, { text: 'ap', key: 2 }, { doing: 'Changing c d.html' }, { used: ['decks/c d.html'] }, { doing: 'Thinking' }, { failed: 'authentication required' }]);

assert.deepEqual(models('codex', '{"models":[{"slug":"a","display_name":"A","visibility":"list"},{"slug":"b","visibility":"hide"}]}'), [{ id: '', name: 'Default' }, { id: 'a', name: 'A' }]);
assert.equal(models('codex', 'broken').length, 1);
assert.deepEqual(models('agy', 'Fetching available models...\ngemini-3.8-flash-high         Gemini 3.8 Flash (High)\n')[1], { id: 'gemini-3.8-flash-high', name: 'Gemini 3.8 Flash (High)' });

assert.deepEqual(blocks('# Done\nI did:\n- one\n  more\n- two\n\n1. a\n```css\nb {}\n\nc\n```\nend\nline'),
  [{ tag: 'h', text: 'Done' }, { tag: 'p', text: 'I did:' }, { tag: 'ul', items: ['one more', 'two'] }, { tag: 'ol', items: ['a'] }, { tag: 'pre', text: 'b {}\n\nc' }, { tag: 'p', text: 'end\nline' }]);
// deck names in any script, and never more than the name
for (const [input, used] of [['/x/decks/قهوة-اليوم.html', ['decks/قهوة-اليوم.html']], ["cp decks/é.html 'decks/日本 2.html'", ['decks/é.html', 'decks/日本 2.html']], ['ls decks/ "a.html"', []]])
  assert.deepEqual(play('codex', { type: 'item.completed', item: { id: '1', type: 'command_execution', command: input } })[0], { used });
console.log('agents ok');
