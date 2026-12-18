import {
	todos,
	addTodo,
	toggleTodo,
	removeTodo,
	changes,
	setDone,
} from "./app.js";

const mc = document.modelContext;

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

const updateTodosTool = {
	name: "update_todo",
	description: "Mark a to-do as complete or not complete.",
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "integer",
				description: "The to-do id, from the list_todos tool.",
			},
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
		if (!todo) {
			throw new Error(
				`No to-do with id ${id}. Call list_todos to see valid ids.`,
			);
		}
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
			id: {
				type: "integer",
				description: "The to-do id, from the list_todos tool.",
			},
		},
		required: ["id"],
	},
	annotations: { consequentialHint: true },
	execute: async ({ id }) => {
		const removed = removeTodo(id);
		if (!removed)
			throw new Error(
				`No to-do with id ${id}. Call list_todos to see valid ids.`,
			);

		return `Deleted to-do #${id}: ${removed.text}`;
	},
};

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	// webmcp.js is a module (type="module"), so top-level await works here without an async wrapper
	await mc.registerTool(deleteTodoTool);
	await mc.registerTool(updateTodosTool);
	await mc.registerTool(addTodoTool);
	await mc.registerTool(listTodosTool);
	console.log("Tools registered ✅");
}
