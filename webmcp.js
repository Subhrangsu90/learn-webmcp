import {
	todos,
	addTodo,
	toggleTodo,
	removeTodo,
	changes,
	setDone,
	clearCompleted,
	InputError,
} from "./app.js";

const mc = document.modelContext;

// Keeps tool output under the recommended 1,500 characters.
const MAX_LIST_CHARS = 1400;
const MAX_ERROR_LIST_CHARS = 1000;

// Returns the first items whose text fits in maxChars.
function takeFitting(items, maxChars, toText) {
	let used = 0;
	const end = items.findIndex((item) => {
		used += toText(item).length + 2; // + 2 for the separator
		return used > maxChars;
	});
	return end === -1 ? items : items.slice(0, end);
}

// Shared by update_todo and delete_todo.
const todoIdSchema = {
	type: "integer",
	description:
		"The to-do's permanent id from list_todos, for example 3. Each id always belongs to the same to-do.",
};

// "#1 Buy milk, #2 Call mom", cut short when the list is long.
function describeTodos(list) {
	const toText = (t) => `#${t.id} ${t.text}`;
	const shown = takeFitting(list, MAX_ERROR_LIST_CHARS, toText);
	const hidden = list.length - shown.length;
	return (
		(shown.map(toText).join(", ") || "none") +
		(hidden ? `, and ${hidden} more (call list_todos)` : "")
	);
}

// Includes the current to-dos so the agent can recover without another call.
// Returned, not thrown: the caller of executeTool never sees a thrown message.
function todoNotFound(id) {
	return `No to-do with id ${id}. It may already be deleted. Current to-dos: ${describeTodos(todos)}. Do not guess: ask the user if it is unclear which one they mean.`;
}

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
			const todo = addTodo(text); // same function the add button uses
			return `Added todo #${todo.id}: ${todo.text}`;
		} catch (err) {
			if (err instanceof InputError) return `Not added: ${err.message}`;
			throw err; // a real bug
		}
	},
};

const listTodosTool = {
	name: "list_todos",
	description:
		"Returns the user's to-do list. Use it to see what is on the list or to find a to-do's id. A long list comes in pages.",
	inputSchema: {
		type: "object",
		properties: {
			after_id: {
				type: "integer",
				description:
					"For the next page: the last id of the previous page. Leave it out to start at the first item.",
			},
		},
	},
	outputSchema: {
		type: "object",
		properties: {
			items: {
				type: "array",
				items: {
					type: "object",
					properties: {
						id: { type: "integer" },
						text: { type: "string" },
						done: { type: "boolean" },
					},
					required: ["id", "text", "done"],
				},
			},
			remaining: {
				type: "integer",
				description: "How many to-dos come after this page.",
			},
			error: { type: "string" },
		},
		required: ["items", "remaining"],
	},
	// To-do text can come from outside, for example from suggest_todos.
	annotations: { readOnlyHint: true, untrustedContentHint: true },
	execute: async ({ after_id = 0 }) => {
		if (!Number.isInteger(after_id)) {
			return {
				items: [],
				remaining: todos.length,
				error: "after_id must be a whole number, like 12.",
			};
		}
		const rest = todos.filter((t) => t.id > after_id); // ids only go up
		const page = takeFitting(rest, MAX_LIST_CHARS, JSON.stringify);
		return {
			items: page.map((t) => ({ ...t })),
			remaining: rest.length - page.length,
		};
	},
};

const updateTodoTool = {
	name: "update_todo",
	description:
		"Marks one to-do as complete or not complete. Use it when the user has finished a task or wants to reopen it.",
	inputSchema: {
		type: "object",
		properties: {
			id: todoIdSchema,
			action: {
				type: "string",
				enum: ["complete", "reopen", "toggle"],
				description:
					"complete = mark as done, reopen = mark as not done, toggle = switch to the other state, when the user asks for a switch.",
			},
		},
		required: ["id", "action"],
	},
	annotations: { untrustedContentHint: true }, // the result contains to-do text
	execute: async ({ id, action }) => {
		const todo = todos.find((t) => t.id === id);
		if (!todo) return todoNotFound(id);
		if (!["complete", "reopen", "toggle"].includes(action)) {
			return `Nothing changed: action must be complete, reopen, or toggle.`;
		}
		if (action === "toggle") toggleTodo(id);
		else setDone(id, action === "complete");
		return `To-do #${id} "${todo.text}" is now ${todo.done ? "done" : "not done"}.`;
	},
};

const deleteTodoTool = {
	name: "delete_todo",
	description:
		"Permanently deletes one to-do from the list. Use it when the user wants a specific to-do removed.",
	inputSchema: {
		type: "object",
		properties: {
			id: todoIdSchema,
		},
		required: ["id"],
	},
	annotations: { consequentialHint: true, untrustedContentHint: true },
	execute: async ({ id }) => {
		const removed = removeTodo(id);
		if (!removed) return todoNotFound(id);

		return `Deleted to-do #${id}: ${removed.text}`;
	},
};

const clearCompletedTool = {
	name: "clear_completed",
	description:
		"Permanently deletes all completed to-dos. Use it when the user wants to clean up finished items.",
	inputSchema: {
		type: "object",
		properties: {
			ids: {
				type: "array",
				items: { type: "integer" },
				description:
					"The ids of all completed to-dos from list_todos, as approved by the user.",
			},
		},
		required: ["ids"],
	},
	annotations: { consequentialHint: true, untrustedContentHint: true },
	execute: async ({ ids }) => {
		if (!Array.isArray(ids)) {
			return "Nothing deleted: ids must be a list of to-do ids, like [1, 3].";
		}
		// Delete only what the user approved: the list may have changed since then.
		const done = todos.filter((t) => t.done);
		const approved = new Set(ids);
		const isSame =
			approved.size === done.length && done.every((t) => approved.has(t.id));
		if (!isSame) {
			return `Nothing deleted: ids must match the completed to-dos exactly. Completed now: ${describeTodos(done)}. Ask the user to approve this list, then try again.`;
		}
		return `Removed ${clearCompleted()} completed to-do(s).`;
	},
};

// Tools that exist only while they can be used.
// The tools in a group share one controller: all of them register, or none stay.
const toolGroups = [
	{
		tools: [updateTodoTool, deleteTodoTool],
		isUsable: () => todos.length > 0,
		controller: null, // null = not registered
	},
	{
		tools: [clearCompletedTool],
		isUsable: () => todos.some((t) => t.done),
		controller: null,
	},
];

function syncToolGroups() {
	toolGroups.forEach(syncToolGroup);
}

async function syncToolGroup(group) {
	const usable = group.isUsable();

	if (usable && !group.controller) {
		const controller = new AbortController();
		group.controller = controller; // set before await, so fast changes can't register twice
		try {
			await Promise.all(
				group.tools.map((t) =>
					mc.registerTool(t, { signal: controller.signal }),
				),
			);
		} catch (err) {
			if (controller.signal.aborted) return; // no longer usable before registration finished
			controller.abort(); // unregister the ones that did succeed
			group.controller = null;
			console.error("Tool registration failed, rolled back:", err);
		}
	} else if (!usable && group.controller) {
		group.controller.abort(); // ← this unregisters the tools
		group.controller = null;
	}
}

function wait(ms, signal) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true },
		);
	});
}
const suggestTodosTool = {
	name: "suggest_todos",
	description:
		"Fetches to-do ideas for the user to choose from. Use it when the user asks for ideas.",
	inputSchema: { type: "object", properties: {} },
	annotations: { readOnlyHint: true, untrustedContentHint: true }, // external data!
	execute: async (_input, { signal }) => {
		await wait(3000, signal); // pretend the server is slow
		const res = await fetch("./ideas.json", { signal });
		const ideas = await res.json();
		return "Ideas: " + ideas.join(", ");
	},
};
const staticTools = [addTodoTool, listTodosTool, suggestTodosTool];

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	const batch = new AbortController();
	try {
		const ready = Promise.all(
			staticTools.map((t) =>
				mc.registerTool(t, { signal: batch.signal }),
			),
		);
		mc.waitForToolsUntil?.(ready); // Chrome 160+
		await ready;
		// await Promise.all(
		// 	staticTools.map((tool) =>
		// 		mc.registerTool(tool, { signal: batch.signal }),
		// 	),
		// );
		console.log(`Registered ${staticTools.length} tools ✅`);

		// Only after success. Otherwise these tools could still appear after a rollback.
		changes.addEventListener("change", syncToolGroups);
		syncToolGroups(); // a to-do may have been added while the tools were loading
		mc.addEventListener("toolchange", async () => {
			console.log(
				"🔧 tools now:",
				(await mc.getTools()).map((t) => t.name).join(", "),
			);
		});
	} catch (err) {
		batch.abort(); // unregister everything that did succeed
		console.error("Tool registration failed, rolled back:", err);
	}
}
