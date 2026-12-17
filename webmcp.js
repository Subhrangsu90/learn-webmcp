import {} from "./app.js";

const mc = document.modelContext;

if (!mc) {
	console.warn(
		"WebMCP is not available. Enable chrome://flags/#enable-webmcp-testing",
	);
} else {
	console.log("WebMCP is available ✅");
}
