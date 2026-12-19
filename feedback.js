const form = document.getElementById("feedback");
const statusElement = document.getElementById("status");
const mc = document.modelContext;

form.addEventListener("submit", async (e) => {
	e.preventDefault(); // must come before respondWith
	const data = Object.fromEntries(new FormData(form));

	// (A real app would POST to a server here.)
	// `required` accepts spaces, so check here too.
	const message = data.message.trim()
		? `Thanks! Your ${data.topic} feedback has been received.`
		: "Not sent: please write a message first.";
	statusElement.textContent = message; // update the UI FIRST

	if (e.agentInvoked) {
		// ....then answer the agent's question with the same message
		e.respondWith(Promise.resolve(message));
	}
});

mc?.addEventListener("toolactivated", (e) => {
	// With auto-submit this fires after the submit, so it would replace the thank-you message.
	if (form.hasAttribute("toolautosubmit")) return;
	statusElement.textContent = `🤖 An agent filled in "${e.toolName}". Please check it.`;
});

mc?.addEventListener("toolcancel", (e) => {
	statusElement.textContent = `🤖 Agent cancelled "${e.toolName}".`;
});
