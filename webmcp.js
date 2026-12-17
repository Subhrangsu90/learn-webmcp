import { addTodo } from "./app.js";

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

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	await mc.registerTool(addTodoTool); // top-level await works in modules, but not in scripts, so we wrap it in an async IIFE
	console.log("Todo registered ✅");
}
