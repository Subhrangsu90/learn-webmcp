# WebMCP Learning Notes

My own notes while learning WebMCP by building a to-do app.
Step-by-step course: [../README.md](../README.md)
How it works under the hood: [webmcp-deep-dive.md](webmcp-deep-dive.md)
Main source: [Chrome docs: WebMCP](https://developer.chrome.com/docs/ai/webmcp)

**Contents**

1. [What WebMCP is](#1-what-webmcp-is)
2. [Setup](#2-setup)
3. [Anatomy of a tool](#3-anatomy-of-a-tool)
4. [Imperative API reference](#4-imperative-api-reference)
5. [Annotations](#5-annotations)
6. [Unregistering and cancellation](#6-unregistering-and-cancellation)
7. [Declarative API (forms as tools)](#7-declarative-api-forms-as-tools)
8. [Testing and debugging](#8-testing-and-debugging)
9. [Best practices and security](#9-best-practices-and-security)
10. [My to-do app: progress](#10-my-to-do-app-progress)

---

## 1. What WebMCP is

WebMCP lets a web page give AI agents a list of **tools**. A tool is a named function
with a description and an input schema, and an agent can call it directly. The agent
doesn't have to guess by clicking buttons or reading the screen. It calls the same
functions your UI already uses.

- **Status:** a proposed web standard. Chrome runs an origin trial from Chrome 149.
  Explainer: [webmachinelearning/webmcp](https://github.com/webmachinelearning/webmcp).
- **Two ways to make tools:**
    - The _imperative_ API: JavaScript, with `document.modelContext.registerTool`.
    - The _declarative_ API: HTML attributes on a `<form>`.
- **Human in the loop:** it's designed for a user who is on the page, in their own
  browser, watching the agent act.
- **Name:** MCP = Model Context Protocol. WebMCP brings the same tool idea into the page,
  so no separate server is needed.

---

## 2. Setup

WebMCP starts at Chrome 149, but my course needs **Chrome 156 or later**, with one flag
turned on. The page must be served over http, not opened as a file.

1. Check the version at `chrome://version`.
2. Open `chrome://flags/#enable-webmcp-testing`, set it to **Enabled**, and relaunch Chrome.
3. Serve the folder with `npx serve .` (port 3000) or `python -m http.server` (port 8000).
   ES modules don't load from `file://`.
4. Check that the API exists before you use it:

```js
const mc = document.modelContext;
if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
}
```

The API lives on `document.modelContext`. Some older posts say `navigator.modelContext`, but
Chrome 152 removed that. The docs' [updates page](https://developer.chrome.com/docs/ai/webmcp/updates)
detects it with `document.modelContext || navigator.modelContext`; the second half is only
for Chrome 151 and older.

For a live site, register for the
[WebMCP origin trial](https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241).

---

## 3. Anatomy of a tool

A tool is a plain object. The agent reads `name`, `description` and `inputSchema` to
decide when and how to call it. The browser runs `execute`.

| Field          | What it is                            | Rule of thumb                                                                          |
| -------------- | ------------------------------------- | -------------------------------------------------------------------------------------- |
| `name`         | The short ID the agent calls          | snake_case, based on its purpose, 30 characters or fewer                               |
| `description`  | What the tool does                    | Positive wording, 500 characters or fewer                                              |
| `inputSchema`  | A JSON Schema of the arguments        | Specific types (`integer`, `enum`); each property described in 150 characters or fewer |
| `execute`      | `async (input, { signal }) => result` | Calls your real app functions and returns a string or JSON                             |
| `annotations`  | Optional hints                        | See [Annotations](#5-annotations)                                                      |
| `outputSchema` | Optional JSON Schema of the result    | Chrome 159+                                                                            |

My first tool, from `webmcp.js`:

```js
const addTodoTool = {
	name: "add_todo",
	description:
		"Adds a new item to the user's to-do list. Use it when the user wants to remember or plan something.",
	inputSchema: {
		type: "object",
		properties: {
			text: {
				type: "string",
				description:
					'What the user needs to do, for example "Buy milk". Up to 200 characters.',
			},
		},
		required: ["text"],
	},
	annotations: { untrustedContentHint: true }, // the result repeats the to-do text
	execute: async ({ text }) => {
		try {
			const todo = addTodo(text); // the same function the Add button uses
			return `Added todo #${todo.id}: ${todo.text}`;
		} catch (err) {
			if (err instanceof InputError) return `Not added: ${err.message}`;
			throw err; // a real bug
		}
	},
};
```

- `input` arrives as a JavaScript object, so don't `JSON.parse` it. The caller passes an
  object to `executeTool` too. A JSON string there is the old form: deprecated in Chrome
  155, and Chrome 159 rejects it.
- The agent reads the string you return, so make it say what happened.
- `throw new Error('...')` marks the call as failed, and DevTools shows the message. The
  caller of `executeTool` doesn't get it: in Chrome 159 it only sees `OperationError: Tool
execution failed.` If the agent needs the reason, return it as a normal result. See
  [deep dive, section 5](webmcp-deep-dive.md#5-errors-what-the-agent-really-sees).

---

## 4. Imperative API reference

Everything is on `document.modelContext`. The page uses `registerTool`. An agent, or
you in the console, uses `getTools` and `executeTool`.

| Method or event                       | What it does                                  | Notes                                                                                                 |
| ------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `registerTool(tool, options?)`        | Adds a tool                                   | Awaited. `options.signal` = an AbortSignal that unregisters it; `options.exposedTo` = trusted origins |
| `getTools(options?)`                  | Lists the tools, sorted by name               | Same origin only, unless you set `options.fromOrigins`                                                |
| `executeTool(tool, input?, options?)` | Runs a tool the way an agent would            | Returns the result, or `null` if the tool navigates. `options.signal` cancels it                      |
| `waitForToolsUntil(promise)`          | Tells the browser the tools are still loading | Chrome 160+. The tools count as ready when the promises settle, or after 10 seconds                   |
| `toolchange` event                    | Fires when the tool list changes              | `mc.addEventListener('toolchange', ...)`                                                              |

`registerTool` returns a promise. Modules allow top-level `await`, so you can write it
directly. No async wrapper is needed:

```js
await mc.registerTool(addTodoTool);
```

There's no `unregisterTool`. You unregister with an AbortSignal ([section 6](#6-unregistering-and-cancellation)).

Call a tool from the console:

```js
const tools = await document.modelContext.getTools();
const addTool = tools.find((t) => t.name === "add_todo");
await document.modelContext.executeTool(addTool, { text: "Buy milk" });
// → "Added todo #1: Buy milk"
```

---

## 5. Annotations

Annotations are honest hints that tell the agent how careful to be with a tool. They're
all booleans, and they all default to `false`.

| Annotation             | Set it to `true` when                                                                   | Example in my app                      |
| ---------------------- | --------------------------------------------------------------------------------------- | -------------------------------------- |
| `readOnlyHint`         | The tool only reads and changes nothing                                                 | `list_todos`, `suggest_todos`          |
| `consequentialHint`    | The action is important, irreversible or high-stakes, so the agent should confirm first | `delete_todo`, `clear_completed`       |
| `untrustedContentHint` | The output holds user-generated or outside content that could carry a prompt injection  | `suggest_todos` (outside data), `list_todos` (to-do text) |
| `debugging`            | The tool is only for debugging                                                          | Chrome 156+                            |

```js
annotations: { readOnlyHint: true, untrustedContentHint: true }
```

---

## 6. Unregistering and cancellation

`AbortController` does two different jobs here. It removes a tool from the list, and it
stops a tool that is running.

### Unregister: a tool exists only while it can be used

Pass a signal when you register, then call `abort()` to remove the tool. For example,
`clear_completed` exists only while at least one to-do is done.

```js
let clearController = null; // null = not registered

async function syncClearCompletedTool() {
	const hasDone = todos.some((t) => t.done);
	if (hasDone && !clearController) {
		clearController = new AbortController();
		await mc.registerTool(clearCompletedTool, {
			signal: clearController.signal,
		});
	} else if (!hasDone && clearController) {
		clearController.abort(); // unregisters the tool
		clearController = null;
	}
}

mc.addEventListener("toolchange", async () => {
	console.log(
		"tools now:",
		(await mc.getTools()).map((t) => t.name).join(", "),
	);
});
```

The same trick gives you all-or-nothing registration. Register every tool with one shared
signal, and call `abort()` on it if any registration fails.

In my app, `syncToolGroups` in `webmcp.js` does this for groups of tools. `update_todo` and
`delete_todo` exist only while the list has to-dos.

### Cancel: stop a tool that is running

`execute` receives `{ signal }` as its second argument. Pass it to `fetch()` and to any
other long work, so that cancelling really stops it.

```js
execute: async (_input, { signal }) => {
	const res = await fetch("./ideas.json", { signal });
	return "Ideas: " + (await res.json()).join(", ");
};
```

The caller runs `executeTool(tool, input, { signal: ctrl.signal })` and later calls
`ctrl.abort()`. DevTools then logs the call as **Canceled**.

---

## 7. Declarative API (forms as tools)

Add attributes to a `<form>` that already exists, and the browser builds the tool and its
schema for you. No JavaScript is needed. Without `toolautosubmit`, the agent fills in the
form, but the user still clicks Submit.

| Attribute              | Goes on  | Meaning                                                                                             |
| ---------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `toolname`             | `<form>` | The tool name. Removing it or `tooldescription` unregisters the tool                                |
| `tooldescription`      | `<form>` | What the tool does                                                                                  |
| `toolparamdescription` | A field  | The parameter description. If it's missing, Chrome uses the `<label>` text, then `aria-description` |
| `toolautosubmit`       | `<form>` | The agent's call also submits the form                                                              |

```html
<form
	id="feedback"
	toolname="send_feedback"
	tooldescription="Sends feedback about the to-do app to its developers."
	toolautosubmit>
	<select
		name="topic"
		required>
		…
	</select>
	<!-- the options become an enum -->
	<textarea
		name="message"
		required
		toolparamdescription="The feedback text, in the user's own words."></textarea>
	<button type="submit">Send</button>
</form>
```

### Answering the agent

The submit event gets two additions:

- `e.agentInvoked` is `true` when an agent submitted the form.
- `e.respondWith(promise)` sends the resolved value back as the tool's output. Call
  `e.preventDefault()` first.

```js
form.addEventListener("submit", (e) => {
	e.preventDefault();
	const message = "Thanks! Your feedback was received.";
	status.textContent = message; // update the UI first
	if (e.agentInvoked) e.respondWith(Promise.resolve(message));
});
```

### Showing that an agent is working

| Hook                                             | When it applies                          |
| ------------------------------------------------ | ---------------------------------------- |
| `toolactivated` event on `document.modelContext` | After the agent has filled in the fields |
| `toolcancel` event on `document.modelContext`    | When the call is cancelled (see below)   |
| `form:tool-form-active` CSS                      | While the agent is working on the form   |
| `:tool-submit-active` CSS                        | On the submit button, during that time   |

The docs say `reset()` fires `toolcancel` too, but in Chrome 159 it ended the call without
firing the event.

Both events carry `e.toolName`. Listen for them on `document.modelContext`, because
`window.ontoolactivated` isn't supported from Chrome 156.

---

## 8. Testing and debugging

Test every tool by hand in DevTools before you give it to a real agent. If the agent then
picks the wrong tool, improve the `description`.

| Tool                                                                                                                                | Needs                                                | Use it to                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| DevTools → Application → **WebMCP**                                                                                                 | Nothing extra                                        | See the live tools, their call counts and a log of each call (status, Input, Output). Click a tool, then **Run tool** |
| Console: `getTools()` / `executeTool()`                                                                                             | Nothing extra                                        | Call tools the way an agent does, and test cancellation                                                               |
| [Model Context Tool Inspector](https://chromewebstore.google.com/detail/model-context-tool-inspec/gbpdfapgefenggkahomfgkhfehlcenpd) | A Gemini API key                                     | Chat with an agent that uses your tools                                                                               |
| [Example Agentic Chrome Extension](https://github.com/GoogleChromeLabs/webmcp-extension/)                                           | A Node server and an OpenAI, Google or Anthropic key | The same, with your choice of model                                                                                   |
| Chrome DevTools MCP                                                                                                                 | `--categoryExperimentalWebmcp` in the server args    | Let a coding agent such as Claude Code call `list_webmcp_tools` and `execute_webmcp_tool`                             |

The Invoked tools log shows one of four statuses: Completed, Canceled, In Progress or
Error. A schema violation appears in the output pane.

---

## 9. Best practices and security

Good tools are small, honest and safe. Tick an item when every tool in the app meets it.

**Design**

- [x] One job per tool, with no overlapping tools.
- [x] Names separate doing from starting: `create_event` vs `start_event_creation`.
- [x] Descriptions say what the tool does, in positive words.
- [x] Specific types (`integer`, `enum`), with the choices explained in plain words.
- [x] A tool is registered only while it can be used. Tools are registered in batches:
      all succeed, or none stay.

**Behavior**

- [x] The UI updates before the tool returns success.
- [x] Validation is strict in code and loose in the schema, with descriptive errors.
- [x] `signal` is passed to long work, and there's a clear point after which the action
      can no longer be cancelled.
- [x] Actions point at exact values (an id, not "the first one") so they don't act on
      stale state.

**Security**

- [x] Annotations are honest: `readOnlyHint`, `consequentialHint`, `untrustedContentHint`.
- [x] Output from outside sources or other users is marked `untrustedContentHint`,
      because of prompt injection.
- [x] Tools stay same-origin unless you share them with trusted sites via `exposedTo`.
      An iframe needs `allow="tools"`.
- [x] Size limits: tool and parameter names 30 characters, parameter description 150, tool description 500,
      output 1,500.

Sources: [best practices](https://developer.chrome.com/docs/ai/webmcp/best-practices),
[secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools)

---

## 10. My to-do app: progress

Tick a step when you finish it in [README.md](../README.md).

| Done | Step | Feature                          | Tool or API                                           |
| :--: | ---- | -------------------------------- | ----------------------------------------------------- |
|  ✅  | 0    | Chrome flag and local server     | `chrome://flags/#enable-webmcp-testing`               |
|  ✅  | 1    | Plain to-do app, with styles     | `app.js`, `style.css`                                 |
|  ✅  | 2    | Feature detection                | `document.modelContext`                               |
|  ✅  | 3    | First tool                       | `add_todo`                                            |
|  ✅  | 4    | Test in DevTools and the console | `getTools`, `executeTool`                             |
|  ✅  | 5    | Read-only tool                   | `list_todos`, `readOnlyHint`                          |
|  ✅  | 6    | Enums and validation             | `update_todo`                                         |
|  ✅  | 7    | Risky tool                       | `delete_todo`, `consequentialHint`                    |
|  ✅  | 8    | Dynamic tool                     | `clear_completed`, AbortSignal, `toolchange`          |
|  ✅  | 9    | Slow tool and cancellation       | `suggest_todos`, `signal`                             |
|  ✅  | 10   | All-or-nothing registration      | A shared AbortController                              |
|  ✅  | 11   | A form as a tool                 | `send_feedback` (declarative)                         |
|  ✅  | 12   | Agent submits and gets a reply   | `toolautosubmit`, `respondWith`                       |
|  ✅  | 13   | Show when an agent is working    | `toolactivated`, `:tool-form-active`                  |
|  ✅  | 14   | Newer Chrome extras              | `outputSchema`, `waitForToolsUntil`                   |
|  ✅  | 15   | Test with a real agent           | The Inspector extension or DevTools MCP               |
|  ✅  | 16   | Best-practice review             | [The checklist above](#9-best-practices-and-security) |
|  ⬜  | 17   | Tool that needs a permission     | `remind_me`, `Notification.permission`                |

✅ done · ⏳ in progress · ⬜ not started
