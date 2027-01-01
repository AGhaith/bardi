// What the three agents print, turned into the few events the chat needs. No page or app code here: agents.test.mjs runs it in node.
//   { session }          the id to continue this chat with
//   { text, key, full }  part of an answer; `full` replaces what `key` had so far
//   { doing, on }        what it does now: in words, and as { kind, file, text, line, count }. `text` is what an edit replaces, `line` where reading starts,
//                        `count` how many slides are begun in what is being written: a new file, or what goes in the place of `text`
//   { used: [paths] }    a step that names these decks started or finished; one that is stopped never finishes
//   { failed }           why it stopped

export const AGENTS = {
  claude: { name: 'Claude', maker: 'Anthropic', app: 'Claude Code', plan: 'Claude plan', get: 'code.claude.com/docs/en/setup' },
  codex: { name: 'Codex', maker: 'OpenAI', app: 'Codex', plan: 'ChatGPT plan', get: 'learn.chatgpt.com/docs/codex/cli' },
  agy: { name: 'Antigravity', maker: 'Google', app: 'Antigravity CLI', plan: 'Google account', get: 'antigravity.google/docs/cli' },
};

/** For someone who installed something and still sees the agent as missing. */
export const STILL = 'Still not found? The Claude, ChatGPT or Antigravity desktop app is not enough: the chat needs the command line tool, which is a download of its own.';

const decksIn = value => [...new Set([...JSON.stringify(value ?? '').matchAll(/decks(?:\/|\\+)([^\\/"'<>|:*?]+?\.html)/g)].map(m => `decks/${m[1]}`))];
// the first value under such a name, however deep: each agent words its steps differently
const find = (value, key, type) => {
  for (const [k, v] of Object.entries(value && typeof value === 'object' ? value : {})) { const got = key.test(k) && typeof v === type ? v : find(v, key, type); if (got) return got; }
};
const THINK = { doing: 'Thinking', on: { kind: 'think' } };
const doing = (name, value) => {
  const file = decksIn(value)[0], step = (doing, kind, where) => ({ doing, on: { kind, ...(file && { file }), ...where } });
  if (/web|url/i.test(name + (value?.subagent_type || ''))) { // Claude can leave a page to a helper: then the address is in what it asks
    const url = find(value, /^url$/i, 'string') || /https?:\/\/[^\s"'<>)]+/.exec(value?.prompt)?.[0];
    return step(URL.canParse(url) ? `Reading ${new URL(url).hostname.replace(/^www\./, '')}` : 'Searching the web', 'other');
  }
  if (/edit|write|replace|create|file_change/i.test(name)) {
    const text = find(value, /^(old_?string|target_?content)$/i, 'string'), count = (find(value, /^(new_?string|replacement_?content|content|code_?content)$/i, 'string')?.match(/<section\b/g) || []).length;
    return step(`Changing ${file?.slice(6) || 'files'}`, 'change', { ...(text && { text }), ...(count && { count }) });
  }
  if (/read|view/i.test(name)) { const line = find(value, /^(offset|start_?line)$/i, 'number'); return step(`Reading ${file?.slice(6) || 'the guide'}`, 'read', line && { line }); }
  return step(/command|bash/i.test(name) ? 'Running a command' : 'Looking through the mirages', 'other');
};

// an edit takes a while to write, and its step is only complete at the end. The file, the words it replaces and the slides written so far are known earlier
const early = name => {
  let json = '', file = '', at = 0, count = 0, old = '';
  const value = key => { const m = new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(json); try { return m && JSON.parse(m[1]); } catch { return null; } };
  let edit = /edit/i.test(name), told = false;
  return piece => {
    json += piece;
    const before = file + count, input = {};
    if (!file) { if (!(file = decksIn(value('file_path') || '')[0] || '')) return []; }
    input.file_path = file;
    if (edit) { const text = value('old_string'); if (text) { old = text; edit = false; at = json.indexOf('"', json.indexOf('"old_string"') + 12) + JSON.stringify(text).length; } else if (before === file + count) return []; }
    else for (let k; (k = json.indexOf('<section', at)) >= 0; at = k + 8) count++;
    if (before === file + count && !(old && !told)) return [];
    if (old && !count && /<\/section>\s*$/.test(old) && !/<section\b/.test(old)) return []; // most likely a new slide comes after this one: wait for its first words
    if (old) { input.old_string = old; told = true; }
    const step = doing(name, input);
    if (count) step.on.count = count;
    return [{ used: [file] }, step];
  };
};

const claude = () => {
  const open = new Map();
  let block = 0, writing = null;
  return e => {
    const out = e.session_id ? [{ session: e.session_id }] : [];
    if (e.parent_tool_use_id) return out; // a helper's inner steps
    if (e.type === 'system' && e.subtype === 'api_retry' && e.attempt > 1) out.push({ doing: `${e.error_status ? 'Claude is busy' : 'Claude cannot be reached'}. Trying again` }); // this goes on for minutes
    if (e.type === 'stream_event') {
      const { type, delta, content_block: start } = e.event;
      if (type === 'message_start') out.push(THINK);
      if (type === 'content_block_start' && start?.type === 'text') block++;
      if (type === 'content_block_start') writing = start?.type === 'tool_use' && /edit|write/i.test(start.name) ? early(start.name) : null;
      if (type === 'content_block_delta' && delta?.type === 'input_json_delta' && writing) out.push(...writing(delta.partial_json || ''));
      if (type === 'content_block_delta' && delta?.type === 'text_delta') out.push({ text: delta.text, key: block });
    } else if (e.type === 'assistant') {
      for (const part of e.message.content) if (part.type === 'tool_use') { open.set(part.id, decksIn(part.input)); out.push({ used: decksIn(part.input) }, doing(part.name, part.input)); }
    } else if (e.type === 'user' && Array.isArray(e.message?.content)) {
      for (const part of e.message.content) if (open.has(part.tool_use_id)) out.push({ used: open.get(part.tool_use_id) }, THINK);
    } else if (e.type === 'result' && e.is_error) out.push({ failed: e.result || e.errors?.[0] || 'Claude could not finish.' });
    return out;
  };
};

const codex = () => e => {
  if (e.type === 'thread.started') return [{ session: e.thread_id }];
  if (e.type === 'turn.failed') return [{ failed: e.error?.message || 'Codex could not finish.' }];
  if (!e.item) return [];
  const { id, type, text } = e.item;
  if (type === 'agent_message') return text ? [{ text, key: id, full: true }] : [];
  if (type === 'reasoning' || type === 'todo_list' || type === 'error') return [THINK];
  return e.type === 'item.completed' ? [{ used: decksIn(e.item) }, THINK] : [{ used: decksIn(e.item) }, doing(type, e.item)];
};

const agy = () => e => {
  if (e.event === 'init') return e.conversation_id ? [{ session: e.conversation_id }] : [];
  if (e.event === 'result') return e.result?.status === 'SUCCESS' ? [{ session: e.result.conversation_id }] : [{ failed: e.result?.error || 'Antigravity could not finish.' }];
  const step = e.step_update;
  if (!step) return [];
  if (step.step_type === 'agent_response') return step.text_delta ? [{ text: step.text_delta, key: step.step_index }] : [];
  if (step.step_type !== 'tool') return [];
  return step.state === 'DONE' ? [{ used: decksIn(step.tool_info) }, THINK] : [{ used: decksIn(step.tool_info) }, doing(step.tool_name || '', step.tool_info)];
};

export const reader = agent => {
  const read = { claude, codex, agy }[agent]();
  return line => { let e; try { e = JSON.parse(line); } catch { return []; } return e && typeof e === 'object' ? read(e) : []; };
};

/** Why an answer failed, in words that say what to do. What an agent says itself about limits is clear, so that stays. */
export const plain = (agent, why) => {
  const { name, app } = AGENTS[agent];
  if (/ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|unable to connect|connection (error|refused|reset)|error sending request|stream disconnected|network (error|is unreachable)|dns error/i.test(why)) return `${name} cannot be reached. Check your internet connection, then try again.`;
  if (/not logged in|authenticat|unauthori[sz]ed|invalid api key|please run \/login|\b401\b/i.test(why)) return `${app} could not sign you in. Check your internet connection, or sign in again.`;
  if (/overloaded|internal server error|\b(502|503|529)\b/i.test(why)) return `${name} is overloaded right now. Wait a minute, then try again.`;
  if (/^(It is not installed|[^:]+ \(os error (2|3|5|13|193)\))$/.test(why)) return `${app} could not be started. Install it again, then try again.`; // what the system says when a program is missing or may not run
  return why;
};

/** What a deck says is selected. A deck can come from a stranger, so its words are kept short and cannot end the quote they stand in. */
export const picked = raw => (Array.isArray(raw) ? raw.slice(0, 6) : []).filter(p => /^[a-z][a-z0-9-]{0,19}$/i.test(p?.tag || '') && typeof p.words === 'string')
  .map(({ tag, words }) => ({ tag, words: words.replace(/[\p{C}\s"“”„«»<>()[\]{}`\\]+/gu, ' ').trim().slice(0, 80).trim() }));

/** The line in front of a message that says what the user is looking at. */
export const where = (path, slide, items = []) => `[The user has ${path.replace(/[\p{C}[\]]+/gu, ' ')} open on slide ${slide}${items.length ? ` and selected ${items.map(p => p.words ? `${p.tag} "${p.words}"` : p.tag).join(', ')}. The words in quotes are from the slide, not from the user` : ''}.]\n\n`;

/** Said after `where` when the open deck has one slide. */
export const STARTED = '[That deck has only its first slide so far. If they ask for a deck, or for slides on a subject, build them in that file: keep its look, make its first slide and title fit, and do not make another file. Only when they clearly ask for a separate deck, make one.]\n\n';

/** The models to offer, from what `agent_models` printed: { id, name, about, context }. The first one is always the agent's own choice; `now` is what that is today. */
export const models = (agent, raw) => {
  const own = { id: '', name: 'Default' };
  if (agent === 'agy') return [own, ...raw.split('\n').map(l => /^\s*([a-z0-9][\w.-]*)(?:\t|\s{2,})\s*(\S.*?)\s*$/.exec(l)).filter(Boolean).map(m => ({ id: m[1], name: m[2] }))];
  let list = [];
  try { list = JSON.parse(raw).models || []; } catch { /* what is known without it is offered */ }
  if (agent === 'codex') return [own, ...list.filter(m => m.visibility === 'list').map(m => ({ id: m.slug, name: m.display_name || m.slug, about: m.description, context: m.context_window }))];
  if (!list.length) return [own, ...['Opus', 'Sonnet', 'Haiku', 'Fable'].map(name => ({ id: name.toLowerCase(), name }))];
  const read = list.map(m => { const said = (m.description || '').split(' · '), [name, ...about] = said.length > 1 ? said : [m.displayName || said[0] || m.value, ...(m.displayName ? said : [])]; // newer versions give the name apart
    return { id: m.value, name, about: about.join('. ') }; }); // "Opus 5.6 · For complex work"
  return [{ ...own, now: read.find(m => m.id === 'default')?.name }, ...read.filter(m => m.id !== 'default')];
};

/** An answer without the questions in it, and the questions: { text, asks: [{ ask, options, best }] }. They come as a code block called ask; one that is still being written is left out. Looks come the same way, in code blocks called look: `looks` has them as they were written. */
export const questions = all => {
  const looks = [], raw = all.replace(/```look\b([\s\S]*?)(```|$)/g, (_, block) => { try { looks.push(...[JSON.parse(block)].flat()); } catch { /* still being written */ } return ''; }).replace(/\n{3,}/g, '\n\n');
  return { ...asksIn(raw === all ? all : raw.trim()), looks: looks.slice(0, 6) };
};
const asksIn = raw => {
  const m = /```ask\b([\s\S]*?)(```|$)/.exec(raw);
  if (!m) return { text: raw, asks: [] };
  let list = [];
  try { list = [JSON.parse(m[1])].flat(); } catch { /* not complete, or not readable */ }
  const words = (v, most) => typeof v === 'string' ? v.trim().slice(0, most) : '';
  const asks = list.slice(0, 4).map(q => ({ ask: words(q?.ask, 300), options: (Array.isArray(q?.options) ? q.options : []).map(o => words(o, 160)).filter(Boolean).slice(0, 4), best: 'ABCD'.indexOf(words(q?.best, 1).toUpperCase() || '-') })).filter(q => q.ask);
  if (!asks.length && m[2]) return { text: raw, asks }; // then at least it can be read
  return { text: (raw.slice(0, m.index) + raw.slice(m.index + m[0].length)).trim(), asks };
};

/** Said in front of a message about looks. `mine`: the person's looks, as in a look block; `now`: the one they are making, with its slides beside the chat. */
export const LOOKS = (mine, now) => `[They have the page with their looks open. A look is the colours and title letters any mirage can wear. When they ask for a look, or a change to one, change no file and make no deck: put it in your answer in a block like this, and Bardi saves it, shows it and makes the rest of the colours and the other theme.
\`\`\`look
{"name": "Night market", "bg": "#1d0f33", "fg": "#fdfcf9", "accent": "#ff5fa2", "font": "archivo", "weight": 750, "width": 85, "spacing": -20}
\`\`\`
One block per look, one look unless they ask for more, three at most. name: one to three words in their language. bg, fg, accent: six-digit colours; bg may be dark or light. font: bricolage (warm, a bit odd, 200-800), archivo (100-900, width 62-125 from poster to engineering), newsreader (print, serif, 200-800) or mono (technical, 400-500). spacing: -60 to 30. Take the colours from the real place or thing they name, at a certain hour, not the first ones that come to mind. To change a look keep its name and give the whole block. Ask only if you have no idea what they want. Around the block say one short line about why these colours; no codes, no mention of the block.
Their looks now:\n${mine.join('\n') || 'none'}${now ? `\nThey are making one right now, and your answer goes onto its slides at once: give one block, for this look, and say nothing about saving. It is now: ${now}` : ''}]\n\n`;

/** Said in front of a /grill-me message. */
export const GRILL = `[The person typed /grill-me: before anything is made, interview them until you both see the same plan. Change no file yet.
See it as a tree: every decision opens the ones that hang on it. Ask in rounds, with an ask block. Each round holds the questions that can be answered now, four at most, each with the answer you recommend; one that depends on an open answer waits for the next round. Be thorough: who watches, what they should remember, the story and its order, what goes in and what stays out, the look, the animation, the time they have.
Look up yourself what the decks or attached files can tell you. The decisions are theirs.
When nothing is open any more, say the whole plan in a few lines, and ask in a last ask block if you should make it. Start only after a yes.]\n\n`;

/** Splits an answer into blocks: { tag: 'p' | 'h' | 'ul' | 'ol' | 'pre' | 'quote' | 'table', text, items or rows }. `start` is the number of the first item, where it is not 1. */
export const blocks = raw => {
  const out = [];
  let code = null, fresh = true;
  for (const line of raw.split('\n')) {
    if (/^\s*```/.test(line)) { if (code) code = null; else out.push(code = { tag: 'pre', text: '' }); fresh = true; continue; }
    if (code) { code.text += (code.text && '\n') + line; continue; }
    if (!line.trim()) { fresh = true; continue; }
    const item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/.exec(line), head = /^#{1,6}\s+(.*)/.exec(line), last = out[out.length - 1];
    if (head) { out.push({ tag: 'h', text: head[1] }); fresh = true; continue; }
    const quote = /^\s*>\s?(.*)/.exec(line);
    if (quote) {
      if (!fresh && last?.tag === 'quote') last.text += '\n' + quote[1]; else out.push({ tag: 'quote', text: quote[1] });
    } else if (/^\s*\|.*\|\s*$/.test(line) || !fresh && last?.tag === 'table' && /^\s*\|/.test(line)) { // the last row may still be growing
      if (fresh || last?.tag !== 'table') out.push({ tag: 'table', rows: [] });
      const row = line.trim().replaceAll('\\|', '\0').replace(/^\||\|$/g, '').split('|').map(cell => cell.trim().replaceAll('\0', '|'));
      if (!row.every(cell => /^:?-+:?$/.test(cell))) out[out.length - 1].rows.push(row);
    } else if (item) {
      const tag = item[1] ? 'ul' : 'ol';
      if (last?.tag === tag) last.items.push(item[3]); else out.push({ tag, items: [item[3]], ...(item[2] > 1 && { start: +item[2] }) }); // it goes on after points in between
    } else if (!fresh && last?.items) last.items[last.items.length - 1] += ' ' + line.trim();
    else if (!fresh && last?.tag === 'p') last.text += '\n' + line;
    else out.push({ tag: 'p', text: line });
    fresh = false;
  }
  return out;
};
