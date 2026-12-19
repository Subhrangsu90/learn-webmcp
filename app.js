export const todos = [];
let nextId = 1;

// Fires "change" every time the list changes (in step 8)
export const changes = new EventTarget();

const MAX_TEXT_LENGTH = 200;

// Wrong input, not a bug. Its message is safe to show to the user or the agent.
export class InputError extends Error {}

// Add a new todo to the list and re-render the UI.
// Validation lives here, so the Add button and the agent's add_todo tool both get it.
export function addTodo(rawText) {
	if (typeof rawText !== "string") {
		throw new InputError("A to-do must be text.");
	}
	const text = rawText.trim();
	if (!text) {
		throw new InputError("A to-do needs some text.");
	}
	if (text.length > MAX_TEXT_LENGTH) {
		throw new InputError(
			`A to-do can be at most ${MAX_TEXT_LENGTH} characters (got ${text.length}).`,
		);
	}
	const todo = { id: nextId++, text, done: false };
	todos.push(todo);
	render();
	return todo;
}

// Toggle the "done" state of a todo and re-render the UI
export function toggleTodo(id) {
	const todo = todos.find((t) => t.id === id);
	if (!todo) return null;
	todo.done = !todo.done;
	render();
	return todo;
}

export function setDone(id, done) {
	const todo = todos.find((t) => t.id === id);
	if (!todo) return null;
	todo.done = done;
	render();
	return todo;
}

// Remove a todo from the list and re-render the UI
export function removeTodo(id) {
	const index = todos.findIndex((t) => t.id === id);
	if (index === -1) return null;
	const [removed] = todos.splice(index, 1);
	render();
	return removed;
}

//
export function clearCompleted() {
	const before = todos.length;
	for (let i = todos.length - 1; i >= 0; i--) {
		if (todos[i].done) todos.splice(i, 1);
	}
	render();
	return before - todos.length;
}

// Render the UI based on the current state of the todos array
function render() {
	const list = document.getElementById("list");
	list.innerHTML = "";
	for (const t of todos) {
		const li = document.createElement("li");
		li.textContent = `#${t.id} ${t.text}`;
		if (t.done) li.className = "done";
		li.onclick = () => toggleTodo(t.id);
		list.append(li);

		const removeButton = document.createElement("button");
		removeButton.textContent = "Remove";
		removeButton.onclick = (e) => {
			e.stopPropagation(); // Prevent toggling when clicking remove
			removeTodo(t.id);
		};
		li.append(removeButton);
	}
	changes.dispatchEvent(new Event("change"));
}

document.getElementById("add-form").addEventListener("submit", (e) => {
	e.preventDefault();
	const input = document.getElementById("todo-text");
	try {
		addTodo(input.value);
		input.value = "";
	} catch (err) {
		// Show the error as the browser's own validation bubble on the input
		input.setCustomValidity(err.message);
		input.reportValidity();
	}
});

// Clear the error as soon as the user types again
document.getElementById("todo-text").addEventListener("input", (e) => {
	e.target.setCustomValidity("");
});
