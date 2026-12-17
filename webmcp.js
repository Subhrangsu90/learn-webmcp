import { todos, addTodo, toggleTodo, removeTodo, changes } from "./app.js";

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
		const todo = addTodo(text); // same funnction the add button uses
		return `Added todo #${todo.id}: ${todo.text}`;
	},
};

const listTodosTool = {
	name: "list_todos",
	description:
		"Returns every item on the to-do list with its id, text, done status and a remove button for each item.",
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

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	await mc.registerTool(addTodoTool); // top-level await works in modules, but not in scripts, so we wrap it in an async IIFE
	await mc.registerTool(listTodosTool); // top-level await works in modules, but not in scripts, so we wrap it in an async IIFE
	console.log("Tools registered ✅");
}
