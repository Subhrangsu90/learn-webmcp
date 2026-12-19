import {
	todos,
	addTodo,
	toggleTodo,
	removeTodo,
	changes,
	setDone,
	clearCompleted,
} from "./app.js";

const mc = document.modelContext;

// Shared by update_todo and delete_todo.
const todoIdSchema = {
	type: "integer",
	description:
		"The to-do's permanent id from list_todos. This is not its position in the list. Ids never change and are never reused.",
};

// Includes the current to-dos so the agent can recover without another call.
function todoNotFound(id) {
	const current = todos.map((t) => `#${t.id} ${t.text}`).join(", ") || "none";
	return new Error(
		`No to-do with id ${id}. It may already be deleted. Current to-dos: ${current}. Do not guess: ask the user if it is unclear which one they mean.`,
	);
}

const addTodoTool = {
	name: "add_todo",
	description: "Add a new item to the user's todo list.",
	inputSchema: {
		type: "object",
		properties: {
			text: {
				type: "string",
				description:
					'What the user needs to do, for example "Buy milk".',
			},
		},
		required: ["text"],
	},
	execute: async ({ text }) => {
		const todo = addTodo(text); // same function the add button uses
		return `Added todo #${todo.id}: ${todo.text}`;
	},
};

const listTodosTool = {
	name: "list_todos",
	description:
		"Returns every item on the to-do list with its id, text, and done status, one item per line.",
	inputSchema: {
		type: "object",
		properties: {},
	},
	annotations: { readOnlyHint: true },
	execute: async () => {
		if (todos.length === 0) return "The to-do list is empty.";
		return todos
			.map((t) => `#${t.id} [${t.done ? "x" : " "}] ${t.text}`)
			.join("\n");
	},
};

const updateTodoTool = {
	name: "update_todo",
	description: "Mark a to-do as complete or not complete.",
	inputSchema: {
		type: "object",
		properties: {
			id: todoIdSchema,
			action: {
				type: "string",
				enum: ["complete", "reopen", "toggle"],
				description:
					"complete = mark as done, reopen = mark as not done, toggle = switch between done and not done.",
			},
		},
		required: ["id"],
	},
	execute: async ({ id, action = "toggle" }) => {
		const todo = todos.find((t) => t.id === id);
		if (!todo) throw todoNotFound(id);
		if (!["complete", "reopen", "toggle"].includes(action)) {
			throw new Error(
				`Unknown action "${action}". Use complete, reopen, or toggle.`,
			);
		}
		if (action === "toggle") toggleTodo(id);
		else setDone(id, action === "complete");
		return `To-do #${id} "${todo.text}" is now ${todo.done ? "done" : "not done"}.`;
	},
};

const deleteTodoTool = {
	name: "delete_todo",
	description: "Permanently deletes one to-do from the list.",
	inputSchema: {
		type: "object",
		properties: {
			id: todoIdSchema,
		},
		required: ["id"],
	},
	annotations: { consequentialHint: true },
	execute: async ({ id }) => {
		const removed = removeTodo(id);
		if (!removed) throw todoNotFound(id);

		return `Deleted to-do #${id}: ${removed.text}`;
	},
};

const clearCompletedTool = {
	name: "clear_completed",
	description: "Deletes every to-do that is marked as done.",
	inputSchema: { type: "object", properties: {} },
	annotations: { consequentialHint: true },
	execute: async () => `Removed ${clearCompleted()} completed to-do(s).`,
};

let clearController = null; // null = tool not registered

async function syncClearCompletedTool() {
	const hasDone = todos.some((t) => t.done);

	if (hasDone && !clearController) {
		clearController = new AbortController();
		await mc.registerTool(clearCompletedTool, {
			signal: clearController.signal,
		});
	} else if (!hasDone && clearController) {
		clearController.abort(); // ← this unregisters the tool
		clearController = null;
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
		"Fetches a list of to-do ideas the user might want to add. Does not add them.",
	inputSchema: { type: "object", properties: {} },
	annotations: { readOnlyHint: true, untrustedContentHint: true }, // external data!
	execute: async (_input, { signal }) => {
		await wait(3000, signal); // pretend the server is slow
		const res = await fetch("./ideas.json", { signal });
		const ideas = await res.json();
		return "Ideas: " + ideas.join(", ");
	},
};
const staticTools = [
	addTodoTool,
	listTodosTool,
	updateTodoTool,
	deleteTodoTool,
	suggestTodosTool,
];

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	const batch = new AbortController();
	try {
		await Promise.all(
			staticTools.map((tool) =>
				mc.registerTool(tool, { signal: batch.signal }),
			),
		);
		console.log(`Registered ${staticTools.length} tools ✅`);

		// Only after success. Otherwise clear_completed could still appear after a rollback.
		changes.addEventListener("change", syncClearCompletedTool);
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
