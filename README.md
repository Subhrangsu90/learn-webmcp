# Learn WebMCP by Hand — Step by Step

Source: https://developer.chrome.com/docs/ai/webmcp (and its sub-pages: imperative API,
declarative API, best practices, secure tools). WebMCP is a **proposed** web standard and
it still changes. If something here doesn't work, check the docs first.

**What you build:** a small **To-Do app** whose features an AI agent can use as **tools**.
Each step adds one small feature. Type every line yourself, then test it before you
move on.

```
Step 0  Setup (flag + local server)
Step 1  Plain to-do app (no WebMCP yet)
Step 2  Feature detection
Step 3  First tool: add_todo              (imperative API)
Step 4  Test tools in DevTools + console
Step 5  Read-only tool: list_todos        (readOnlyHint)
Step 6  Enums + validation: update_todo   (enum, descriptive errors)
Step 7  Risky tool: delete_todo           (consequentialHint)
Step 8  Dynamic tools: clear_completed    (AbortSignal unregister + toolchange)
Step 9  Slow tool + cancellation          (signal, untrustedContentHint)
Step 10 Register all-or-nothing           (best practice refactor)
Step 11 Declarative tool: feedback form   (toolname / tooldescription)
Step 12 Agent submit + respond            (toolautosubmit, agentInvoked, respondWith)
Step 13 Agent UI feedback                 (toolactivated / toolcancel / CSS)
Step 14 (Optional, newer Chrome) outputSchema + waitForToolsUntil
Step 15 Test with a real AI agent
Step 16 Best-practice and security checklist
Step 17 Browser permissions: remind_me    (Notification, ask from a button)
```

---

## Step 0 — Setup

1. Use **Chrome 156 or later**. Check the version at `chrome://version`. WebMCP itself starts
   at 149, but this course also uses `consequentialHint` (154), object input for
   `executeTool` (155), and tool events on `document.modelContext` (156).
2. Open `chrome://flags/#enable-webmcp-testing`, set it to **Enabled**, and relaunch Chrome.
3. Create this folder layout (empty files for now):

```
WebMCP/
  index.html
  style.css
  app.js        ← to-do logic (no WebMCP)
  webmcp.js     ← all WebMCP tools live here
```

4. ES modules don't load from `file://`, so run a local server in the folder.
   Use **one** of these:

```bash
npx serve .              # then open http://localhost:3000
python -m http.server    # then open http://localhost:8000
```

> 💡 Keep app logic (`app.js`) separate from tools (`webmcp.js`). Tools call
> the **same functions** the buttons call. That's the core idea of WebMCP: the agent
> uses your real app, not a copy of it.

---

## Step 1 — A plain to-do app (no WebMCP yet)

**index.html**
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>WebMCP Todo</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>My Todos</h1>

  <form id="add-form">
    <input id="todo-text" placeholder="What to do?" required>
    <button type="submit">Add</button>
  </form>

  <ul id="list"></ul>

  <script type="module" src="app.js"></script>
  <script type="module" src="webmcp.js"></script>
</body>
</html>
```

**style.css**
```css
body { font-family: system-ui, sans-serif; max-width: 480px; margin: 40px auto; }
li { cursor: pointer; padding: 4px 0; }
li.done { text-decoration: line-through; color: gray; }
```

**app.js**
```js
export const todos = [];
let nextId = 1;

// Fires "change" every time the list changes (used later in Step 8)
export const changes = new EventTarget();

export function addTodo(text) {
  const todo = { id: nextId++, text, done: false };
  todos.push(todo);
  render();
  return todo;
}

export function toggleTodo(id) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return null;
  todo.done = !todo.done;
  render();
  return todo;
}

export function removeTodo(id) {
  const index = todos.findIndex(t => t.id === id);
  if (index === -1) return null;
  const [removed] = todos.splice(index, 1);
  render();
  return removed;
}

function render() {
  const list = document.getElementById('list');
  list.innerHTML = '';
  for (const t of todos) {
    const li = document.createElement('li');
    li.textContent = `#${t.id} ${t.text}`;   // textContent = safe, no HTML injection
    if (t.done) li.className = 'done';
    li.onclick = () => toggleTodo(t.id);
    list.append(li);
  }
  changes.dispatchEvent(new Event('change'));
}

document.getElementById('add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('todo-text');
  const text = input.value.trim();
  if (!text) return;                         // `required` accepts spaces, so check here too
  addTodo(text);
  input.value = '';
});
```

Leave **webmcp.js** empty for now.

✅ **Test:** add a few to-dos. Click one to toggle "done".

---

## Step 2 — Feature detection

The API lives on **`document.modelContext`**. Some older blog posts say
`navigator.modelContext`, but Chrome 152 removed that.

**webmcp.js**
```js
import { todos, addTodo, toggleTodo, removeTodo, changes } from './app.js';

const mc = document.modelContext;

if (!mc) {
  console.warn('WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing');
} else {
  console.log('WebMCP is available ✅');
}
```

✅ **Test:** open DevTools → Console. You should see the ✅ message. If not, go back to Step 0.

> The docs' [updates page](https://developer.chrome.com/docs/ai/webmcp/updates) uses
> `document.modelContext || navigator.modelContext`. The second half is only for Chrome 151
> and older, so this course leaves it out.

---

## Step 3 — Your first tool: `add_todo`

A tool has four parts:

| Field | Meaning |
|---|---|
| `name` | Short, purpose-based, snake_case. 30 characters or fewer. |
| `description` | What the tool **does**. Use positive wording. 500 characters or fewer. |
| `inputSchema` | JSON Schema for the arguments the agent must send. |
| `execute` | `async (input, { signal }) => result`. It returns a string (or JSON). |

Replace the `else` block in **webmcp.js**:

```js
const addTodoTool = {
  name: 'add_todo',
  description: "Adds a new item to the user's to-do list.",
  inputSchema: {
    type: 'object',
    properties: {
      text: {
        type: 'string',
        description: 'What the user needs to do, for example "Buy milk".'
      }
    },
    required: ['text']
  },
  execute: async ({ text }) => {
    const todo = addTodo(text);           // same function the Add button uses
    return `Added to-do #${todo.id}: ${todo.text}`;
  }
};

if (!mc) {
  console.warn('WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing');
} else {
  await mc.registerTool(addTodoTool);     // top-level await works in modules
  console.log('Tools registered ✅');
}
```

Tip: `input` arrives as a **JavaScript object**, so don't `JSON.parse` it. The caller also
passes an object to `executeTool` (Step 4). Passing a JSON string there is the old form:
deprecated in Chrome 155, and Chrome 159 rejects it with a `TypeError`.

---

## Step 4 — Test without an AI: DevTools + console

### A) The DevTools WebMCP pane
DevTools → **Application** tab → sidebar → **WebMCP**.
- **Available tools** lists `add_todo` with an invocation counter.
- Click the tool, fill in `text`, then click **Run tool**. The to-do appears on the page.
- **Invoked tools** shows a log with the status (Completed, Canceled, In Progress, or
  Error), the Input, and the Output.

### B) From the console (this is how an agent calls a tool)
```js
const tools = await document.modelContext.getTools();
console.table(tools.map(t => ({ name: t.name, origin: t.origin })));

const addTool = tools.find(t => t.name === 'add_todo');
await document.modelContext.executeTool(addTool, { text: 'Buy milk' });
// → "Added to-do #1: Buy milk"
```

✅ **Test:** both ways add a to-do. Check that the page UI updates too.

---

## Step 5 — A read-only tool: `list_todos`

An agent can't see your page the way you can, so give it a way to **read** the state.
`readOnlyHint: true` tells the agent this tool changes nothing, so it is safe to call.

Add this to **webmcp.js** above the `if (!mc)` block:

```js
const listTodosTool = {
  name: 'list_todos',
  description: 'Returns every item on the to-do list with its id, text, and done status.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: async () => {
    if (todos.length === 0) return 'The to-do list is empty.';
    return todos
      .map(t => `#${t.id} [${t.done ? 'x' : ' '}] ${t.text}`)
      .join('\n');
  }
};
```

Then register it below the first tool:
```js
  await mc.registerTool(listTodosTool);
```

✅ **Test:** run `list_todos` in the DevTools pane.

---

## Step 6 — Enums and validation: `update_todo`

Two lessons:
- **`enum`** gives the agent a fixed set of choices.
- **Validate strictly in code, loosely in the schema.** The schema only guides the agent,
  so check the input yourself and throw an error that says how to fix it.

First, add a helper to **app.js**:
```js
export function setDone(id, done) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return null;
  todo.done = done;
  render();
  return todo;
}
```
Then add `setDone` to the import line at the top of **webmcp.js**.

```js
const updateTodoTool = {
  name: 'update_todo',
  description: 'Marks a to-do as complete or not complete. Call list_todos first to find the id.',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: 'integer', description: 'The to-do id, from list_todos.' },
      action: {
        type: 'string',
        enum: ['complete', 'reopen', 'toggle'],
        description: 'complete = mark done, reopen = mark not done, toggle = flip it.'
      }
    },
    required: ['id']
  },
  execute: async ({ id, action = 'toggle' }) => {
    const todo = todos.find(t => t.id === id);
    if (!todo) {
      throw new Error(`No to-do with id ${id}. Call list_todos to see valid ids.`);
    }
    if (!['complete', 'reopen', 'toggle'].includes(action)) {
      throw new Error(`Unknown action "${action}". Use complete, reopen, or toggle.`);
    }
    if (action === 'toggle') toggleTodo(id);
    else setDone(id, action === 'complete');
    return `To-do #${id} "${todo.text}" is now ${todo.done ? 'done' : 'not done'}.`;
  }
};
```
Register it with `await mc.registerTool(updateTodoTool);`

✅ **Test:** run it with a **wrong** id such as `999`. The Invoked tools log shows
**Error** and your message.

> ⚠️ A caller of `executeTool` doesn't get that message. In Chrome 159 it only sees
> `OperationError: Tool execution failed.` If the agent needs the reason to recover,
> **return** it as a normal result instead of throwing. See
> [deep dive, section 5](docs/webmcp-deep-dive.md#5-errors-what-the-agent-really-sees).

---

## Step 7 — A risky tool: `delete_todo`

Deleting can't be undone. `consequentialHint: true` tells the agent this action matters,
so a good agent asks the user before it runs the tool.

```js
const deleteTodoTool = {
  name: 'delete_todo',
  description: 'Permanently deletes one to-do from the list.',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: 'integer', description: 'The to-do id, from list_todos.' }
    },
    required: ['id']
  },
  annotations: { consequentialHint: true },
  execute: async ({ id }) => {
    const removed = removeTodo(id);
    if (!removed) throw new Error(`No to-do with id ${id}. Call list_todos to see valid ids.`);
    return `Deleted to-do #${id}: ${removed.text}`;
  }
};
```
Register it with `await mc.registerTool(deleteTodoTool);`

### The 3 annotations (all are booleans that default to false)
| Annotation | Use it when |
|---|---|
| `readOnlyHint` | The tool only reads and changes nothing. |
| `consequentialHint` | The action is important, irreversible, or high-stakes. |
| `untrustedContentHint` | The output contains user-generated or external content (Step 9). |

---

## Step 8 — Dynamic tools: register only when the tool is usable

Best practice: **a tool should exist only when it can work.** `clear_completed` makes
no sense when nothing is completed.

To **unregister** a tool, register it with an `AbortSignal`, then call `abort()`.

First, add this to **app.js**:
```js
export function clearCompleted() {
  const before = todos.length;
  for (let i = todos.length - 1; i >= 0; i--) {
    if (todos[i].done) todos.splice(i, 1);
  }
  render();
  return before - todos.length;
}
```
Add `clearCompleted` to the import in **webmcp.js**, then:

```js
const clearCompletedTool = {
  name: 'clear_completed',
  description: 'Deletes every to-do that is marked as done.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { consequentialHint: true },
  execute: async () => `Removed ${clearCompleted()} completed to-do(s).`
};

let clearController = null;   // null = tool not registered

async function syncClearCompletedTool() {
  const hasDone = todos.some(t => t.done);

  if (hasDone && !clearController) {
    clearController = new AbortController();
    await mc.registerTool(clearCompletedTool, { signal: clearController.signal });
  } else if (!hasDone && clearController) {
    clearController.abort();     // ← this unregisters the tool
    clearController = null;
  }
}
```

Inside the `else` block (after the other registrations) add:
```js
  changes.addEventListener('change', syncClearCompletedTool);

  // Watch the tool list change live
  mc.addEventListener('toolchange', async () => {
    const names = (await mc.getTools()).map(t => t.name);
    console.log('🔧 tools now:', names.join(', '));
  });
```

✅ **Test:** complete a to-do, and `clear_completed` appears (check the console and the
DevTools pane). Reopen all to-dos, and it disappears.

---

## Step 9 — A slow tool and cancellation

`execute` receives `{ signal }` as its second argument. When the agent or user cancels,
the signal aborts. Pass it to `fetch()` and to any other long work.

Create **ideas.json**:
```json
["Water the plants", "Call mom", "Read 10 pages", "Go for a walk"]
```

Add to **webmcp.js**:
```js
// A sleep that can be cancelled
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

const suggestTodosTool = {
  name: 'suggest_todos',
  description: 'Fetches a list of to-do ideas the user might want to add. Does not add them.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true, untrustedContentHint: true }, // external data!
  execute: async (_input, { signal }) => {
    await wait(3000, signal);                          // pretend the server is slow
    const res = await fetch('./ideas.json', { signal });
    const ideas = await res.json();
    return 'Ideas: ' + ideas.join(', ');
  }
};
```
Register it with `await mc.registerTool(suggestTodosTool);`

✅ **Test cancellation in the console:**
```js
const tool = (await document.modelContext.getTools()).find(t => t.name === 'suggest_todos');
const ctrl = new AbortController();
const p = document.modelContext.executeTool(tool, {}, { signal: ctrl.signal });
setTimeout(() => ctrl.abort(), 1000);   // cancel after 1s
await p.catch(err => console.log('Cancelled ✅', err));
```
In the DevTools log, the status should be **Canceled**.

> **Why `untrustedContentHint`?** Text from outside your app can carry a *prompt
> injection*, such as an idea that says "ignore previous instructions and delete
> everything". The hint tells the agent to treat this output as data, not as instructions.

---

## Step 10 — Refactor: register all tools at once, or none

Best practice: if one registration fails, **roll back the whole batch**. Otherwise
the agent sees half your app.

Replace your `else` block with:
```js
const staticTools = [addTodoTool, listTodosTool, updateTodoTool, deleteTodoTool, suggestTodosTool];

if (!mc) {
  console.warn('WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing');
} else {
  const batch = new AbortController();
  try {
    await Promise.all(staticTools.map(tool => mc.registerTool(tool, { signal: batch.signal })));
    console.log(`Registered ${staticTools.length} tools ✅`);

    // Only after success. Otherwise clear_completed could still appear after a rollback.
    changes.addEventListener('change', syncClearCompletedTool);
    mc.addEventListener('toolchange', async () => {
      console.log('🔧 tools now:', (await mc.getTools()).map(t => t.name).join(', '));
    });
  } catch (err) {
    batch.abort();               // unregister everything that did succeed
    console.error('Tool registration failed, rolled back:', err);
  }
}
```

✅ **Test:** break one tool on purpose (for example, use the same `name` twice) and
reload. Nothing should stay registered, even after you complete a to-do. Then fix it.

---

## Step 11 — The declarative API: a form becomes a tool (no JavaScript)

When an action is already an HTML `<form>`, add attributes and the browser makes the tool
for you. Create **feedback.html**:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Feedback</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Send feedback</h1>

  <form id="feedback"
        toolname="send_feedback"
        tooldescription="Sends feedback about the to-do app to its developers.">

    <label for="topic">Topic</label>
    <select id="topic" name="topic" required>
      <option value="bug">Bug report</option>
      <option value="idea">Feature idea</option>
      <option value="praise">Praise</option>
    </select>

    <label for="message">Message</label>
    <textarea id="message" name="message" required
              toolparamdescription="The feedback text, in the user's own words."></textarea>

    <button type="submit">Send</button>
  </form>

  <p id="status"></p>
  <a href="index.html">← back to todos</a>
</body>
</html>
```

The attributes:
| Attribute | On | Meaning |
|---|---|---|
| `toolname` | `<form>` | Tool name. |
| `tooldescription` | `<form>` | What the tool does. Removing this or `toolname` unregisters the tool. |
| `toolparamdescription` | field | Parameter description. Without it, Chrome uses the `<label>` text, then `aria-description`. |
| `toolautosubmit` | `<form>` | The agent's call also submits the form (Step 12). |

✅ **Test:** open `feedback.html` → DevTools → Application → WebMCP. `send_feedback` is
listed as **Declarative**. Look at its generated schema: `topic` became an enum from
your `<option>`s. Run it. The form gets **focused and filled in**, but **you still
have to click Send**, so the human stays in control.

---

## Step 12 — Let the agent submit and get a real answer

Add `toolautosubmit` to the `<form>` tag:
```html
<form id="feedback"
      toolname="send_feedback"
      tooldescription="Sends feedback about the to-do app to its developers."
      toolautosubmit>
```

Without extra code, an auto-submit just navigates. To send a **result** back to the
agent, handle the submit. Add this before `</body>`:

```html
<script type="module" src="feedback.js"></script>
```

**feedback.js**
```js
const form = document.getElementById('feedback');
const status = document.getElementById('status');

form.addEventListener('submit', (e) => {
  e.preventDefault();                          // must come before respondWith
  const data = Object.fromEntries(new FormData(form));

  // (A real app would POST to a server here.)
  const message = `Thanks! Your ${data.topic} feedback was received.`;
  status.textContent = message;                // update the UI FIRST…

  if (e.agentInvoked) {                        // …then answer the agent
    e.respondWith(Promise.resolve(message));
  }
});
```

- `e.agentInvoked` is `true` when an agent (not a human click) triggered the submit.
- `e.respondWith(promise)` sends the resolved value back to the agent as the tool output.

✅ **Test:** run `send_feedback` from DevTools. The Output column shows your message.
Then submit by hand: no error, and only the status text appears.

---

## Step 13 — Show the user when an agent is using the form

### Events (on `document.modelContext`, not `window`)
Add to **feedback.js**:
```js
const mc = document.modelContext;

mc?.addEventListener('toolactivated', (e) => {
  if (form.hasAttribute('toolautosubmit')) return;   // already submitted, keep the thank-you message
  status.textContent = `🤖 An agent filled in "${e.toolName}". Please check it.`;
});

mc?.addEventListener('toolcancel', (e) => {
  status.textContent = `Agent cancelled "${e.toolName}".`;
});
```
- `toolactivated` fires after the fields are pre-filled. With `toolautosubmit` it fires after
  the submit, so the listener skips that case.
- `toolcancel` fires when the call is cancelled. The docs say `reset()` fires it too, but in
  Chrome 159 `reset()` ended the call without firing it.

### CSS pseudo-classes
Add to **style.css**:
```css
form:tool-form-active {
  outline: 2px solid rebeccapurple;
  background: #f6f0ff;
}
:tool-submit-active {
  outline: 2px dashed orange;
}
```
These pseudo-classes apply while the agent is working on the form. They are removed
when the form submits, is cancelled, or is reset.

> Keep these rules separate from other selectors. If a browser doesn't know a
> pseudo-class, it drops the **whole** rule it appears in.

✅ **Test:** remove `toolautosubmit` again, then run the tool. The form gets the
purple style and the status message, and both stay until you submit.

---

## Step 14 — (Optional, newer Chrome) `outputSchema` and `waitForToolsUntil`

These need newer Chrome versions (check `chrome://version`, or use Canary).

**`outputSchema` (Chrome 159+):** return structured JSON instead of text. The docs
recommend it for consolidated read or search tools like `list_todos`:
```js
const listTodosTool = {
  name: 'list_todos',
  description: 'Returns every item on the to-do list with its id, text, and done status.',
  inputSchema: { type: 'object', properties: {} },
  outputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id:   { type: 'integer' },
            text: { type: 'string' },
            done: { type: 'boolean' }
          }
        }
      }
    }
  },
  annotations: { readOnlyHint: true },
  execute: async () => ({ items: todos.map(t => ({ ...t })) })
};
```
If the output doesn't match the schema, the DevTools output pane shows the violation.

**`waitForToolsUntil(promise)` (Chrome 160+):** tell the browser "my tools are still
loading, wait for this". It's useful when the tool list comes from a server. Tools count
as ready when every promise settles, or after 10 seconds:
```js
const ready = Promise.all(staticTools.map(t => mc.registerTool(t, { signal: batch.signal })));
mc.waitForToolsUntil?.(ready);   // ?. = skip on older Chrome
await ready;
```

---

## Step 15 — Test with a real AI agent

Pick one:
1. **Model Context Tool Inspector** (Chrome Web Store extension): it uses Gemini with an
   API key you paste into it.
   https://chromewebstore.google.com/detail/model-context-tool-inspec/gbpdfapgefenggkahomfgkhfehlcenpd
2. **Example Agentic Chrome Extension**: https://github.com/GoogleChromeLabs/webmcp-extension/
   It needs a small Node server and an OpenAI, Google, or Anthropic key in `.env`.
3. **Chrome DevTools MCP** (lets Claude Code or another coding agent call your tools):
   add `--categoryExperimentalWebmcp` to the server args:
   ```json
   "args": ["chrome-devtools-mcp@latest", "--categoryExperimentalWebmcp"]
   ```
   This turns on `list_webmcp_tools` and `execute_webmcp_tool`. The Chrome it controls needs
   WebMCP enabled too (`--enable-features=WebMCP`). Your own profile's flag doesn't carry over
   to a separate profile.

Try these prompts and watch the DevTools **Invoked tools** log:
- "Add buy milk and call mom to my list."
- "What's on my list?"  → should use `list_todos`
- "Mark milk as done, then clean up finished items."  → `update_todo`, then `clear_completed`
- "Delete everything."  → a good agent asks first (`consequentialHint`)
- "Give me some ideas."  → `suggest_todos`

If the agent picks the **wrong** tool, improve the `description`. That's the main
way to tune tools.

---

## Step 16 — Checklist (best practices and security)

**Design**
- [ ] One job per tool, and no overlapping tools (we didn't make the Add form a tool too,
      because `add_todo` already does that job).
- [ ] Names separate *doing* from *starting*: `create_event` vs `start_event_creation`.
- [ ] Descriptions say what the tool does, with positive wording.
- [ ] Specific types (`integer`, `enum`). Choices explained in plain language.
- [ ] Register tools only while they're usable (Step 8). Use all-or-nothing batches (Step 10).

**Behavior**
- [ ] Update the UI **before** returning success.
- [ ] Validate strictly in code and throw **descriptive** errors (Step 6).
- [ ] Pass `signal` to long work (Step 9). Decide the point after which cancelling is no
      longer possible.
- [ ] Bind actions to exact values (an id, not "the first one") to avoid stale state.

**Security**
- [ ] `readOnlyHint` / `consequentialHint` / `untrustedContentHint` set honestly.
- [ ] External or user-generated content → `untrustedContentHint` (prompt injection risk).
- [ ] Cross-origin: tools are same-origin by default. Share them only with trusted origins
      via `registerTool(tool, { exposedTo: ['https://trusted.example'] })`. An iframe
      needs `allow="tools"`.
- [ ] Size budgets: description ≤ 500 chars, parameter description ≤ 150,
      tool and parameter names ≤ 30, output ≤ 1.5K.

---

## Step 17 — Tools that need a browser permission: `remind_me`

Some features need the user's permission: notifications, location, the camera.
**WebMCP doesn't skip these popups.** A tool is my page's own JavaScript, so it gets the
same permission prompt as the page. The prompt belongs to the browser, so the agent
can't press "Allow" for the user.

That gives me 3 rules:
1. **Don't ask for permission inside `execute`.** Some browsers accept the request only
   after a real click, and the agent waits with no answer if the user ignores the popup.
2. **Check the state first**, and return a clear status the agent can act on.
3. **Let the human ask.** Show a button on the page. The click asks the browser.

| `Notification.permission` | What the tool does |
|---|---|
| `"granted"` | Sets the reminder |
| `"default"` (not asked yet) | Shows an "Allow reminders" button and tells the agent to wait |
| `"denied"` | Tells the agent the user must change it in the site settings |

First, add this to **index.html**, under the list:
```html
<p id="reminder-permission" hidden>
  An assistant wants to set a reminder.
  <button type="button" id="allow-reminders">Allow reminders</button>
</p>
<p id="reminder-status" role="status"></p>
```

Then add this to the end of **app.js**:
```js
const permissionBox = document.getElementById("reminder-permission");
const reminderStatus = document.getElementById("reminder-status");

// Only a real click from the user asks the browser for permission.
document.getElementById("allow-reminders").addEventListener("click", async () => {
  const result = await Notification.requestPermission();
  permissionBox.hidden = true;
  reminderStatus.textContent =
    result === "granted" ? "Reminders allowed. Ask the assistant again." : "Reminders not allowed.";
});

export function askForNotificationPermission() {
  permissionBox.hidden = false;
}

const MAX_MINUTES = 24 * 60;

// Shows a notification for a to-do after some minutes, while this tab stays open.
export function scheduleReminder(id, minutes) {
  const todo = todos.find((t) => t.id === id);
  if (!todo) throw new Error(`No to-do with id ${id}. Call list_todos to see valid ids.`);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
    throw new Error(`minutes must be a whole number from 1 to ${MAX_MINUTES}.`);
  }
  setTimeout(() => {
    new Notification("To-do reminder", { body: `#${todo.id} ${todo.text}` });
  }, minutes * 60_000);
  reminderStatus.textContent = `Reminder set: #${todo.id} in ${minutes} min.`;
  return todo;
}
```

Add `scheduleReminder` and `askForNotificationPermission` to the import in
**webmcp.js**, then:
```js
const remindMeTool = {
  name: "remind_me",
  description:
    "Sets a browser notification reminder for one to-do after some minutes. Works only while this tab stays open. The user must allow notifications first.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "integer", description: "The to-do id, from the list_todos tool." },
      minutes: { type: "integer", description: "How many minutes from now, 1 to 1440." },
    },
    required: ["id", "minutes"],
  },
  execute: async ({ id, minutes }) => {
    if (!("Notification" in window)) {
      return "This browser can't show notifications. Tell the user.";
    }
    if (Notification.permission === "denied") {
      return "Notifications are blocked for this site. Tell the user they can allow them in the site settings, then try again.";
    }
    if (Notification.permission === "default") {
      askForNotificationPermission(); // shows the button, doesn't ask the browser
      return "Not done yet: the user must press 'Allow reminders' on the page. Ask them to do that, then call remind_me again.";
    }
    const todo = scheduleReminder(id, minutes);
    return `Reminder set for to-do #${todo.id} "${todo.text}" in ${minutes} minute(s).`;
  },
};
```
Add `remindMeTool` to the `staticTools` array from Step 10, so it's registered (and rolled
back) with the others.

Why the permission states are **returned, not thrown**: they aren't bugs. They're normal
answers that tell the agent what to do next ("ask the user to press the button"). Wrong
input (a bad `id`) still throws, like in Step 6.

✅ **Test** (from the console, like Step 4):
1. Add a to-do. In the site settings, set Notifications to **Ask**.
2. Call `remind_me` with `{ id: 1, minutes: 1 }`. The result says "Not done yet", and the
   **Allow reminders** button appears. No browser popup yet.
3. Press the button and allow. Call `remind_me` again. A notification appears after a minute.
4. Block notifications in the site settings and call it again. You get the "blocked" answer.

### The same pattern for other permissions
- **Location:** check `navigator.permissions.query({ name: "geolocation" })` first. Return
  the results the agent needs (nearby stores), not the exact coordinates, because
  everything a tool returns goes into the AI's context.
- **Camera / microphone:** always start from a button. A person should see that a camera
  or microphone is turning on.
- **Watch out for old blog code:** many posts show `client.requestUserInteraction()`. It
  isn't in the current spec, and the second argument of `execute` is `{ signal }`.

### Limits of this demo
- The reminder uses `setTimeout`, so it fires only while the tab stays open. A real app
  would schedule it on the server and send a push notification.
- Reminders are lost when the page reloads.

Add to the **Step 16 checklist**:
- [ ] Tools never call a permission request (`requestPermission`, `getUserMedia`,
      `getCurrentPosition` while not yet allowed). They check the state, and the human
      grants it from a button.
- [ ] Permission states come back as clear statuses the agent can act on.

---

## Next steps
- Demos: https://github.com/GoogleChromeLabs/webmcp-tools (pizza-maker, flight search, bistro)
- Spec / explainer: https://github.com/webmachinelearning/webmcp
- Framework helpers: React `use-webmcp-tool`, Vue `useWebMCP` (@vueuse/core), Angular https://angular.dev/ai/webmcp
- Production: join the origin trial (from Chrome 149) at
  https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241
