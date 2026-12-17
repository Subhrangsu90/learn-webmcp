export const todos = [];
let nextId = 1;

// Fires "change" every time the list changes (in step 8)
export const changes = new EventTarget();

// Add a new todo to the list and re-render the UI
export function addTodo(text) {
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
	console.log(input.value.trim());
	addTodo(input.value.trim());
	input.value = "";
});
