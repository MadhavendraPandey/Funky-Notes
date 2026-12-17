window.addEventListener(
  "message",
  async (event) => {
    if (event.source !== parent || typeof event.data !== "string") return;
    try {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        maxTextSize: 30000,
        maxEdges: 300,
        flowchart: { htmlLabels: false },
      });
      const { svg } = await mermaid.render("chart", event.data);
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      document.body.replaceChildren(img);
    } catch (e) {
      console.error(String(e));
      document.body.textContent = "Diagram unavailable";
    }
  },
  { once: true },
);
