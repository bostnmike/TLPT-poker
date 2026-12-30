// Keep the tree's portraits off the initial loading path of the anniversary journal.
(() => {
  const section = document.getElementById("family-tree");
  const canvas = section.querySelector("#tree-canvas");
  const picker = section.querySelector("#tree-picker");
  const zoom = section.querySelector("#tree-zoom");
  const trace = section.querySelector("#tree-trace");
  const template = canvas.querySelector("template");
  const tree = template.content.querySelector("svg");
  const people = new Map([...tree.querySelectorAll("[data-name]")].map(node => [node.dataset.name, node]));
  const lines = tree.querySelectorAll("[data-to], [data-join]");
  const compact = () => canvas.clientWidth < 840;
  const branch = name => {
    const chain = [];
    while (name) {
      chain.unshift(name);
      name = people.get(name).dataset.parent;
    }
    return chain;
  };
  const chains = new Map([...people.keys()].map(name => [name, branch(name)]));

  function highlight(name) {
    const path = chains.get(name) || [];
    const visible = player => !name || path.includes(player) || chains.get(player).includes(name);
    for (const [player, node] of people) {
      node.classList.toggle("dim", !visible(player));
      node.setAttribute("aria-pressed", String(picker.value === player));
    }
    for (const line of lines) {
      line.classList.toggle("dim", !visible(line.dataset.to || line.dataset.join));
    }
    trace.textContent = name
      ? path.join(" → ") + (path.length === 1 ? " · OG" : "")
      : compact() && canvas.classList.contains("enlarged")
        ? "Swipe to explore. Tap a portrait to trace a branch."
        : "Select a portrait to trace a branch.";
  }

  function center(name) {
    const node = people.get(name);
    const x = node ? node.transform.baseVal.getItem(0).matrix.e / tree.viewBox.baseVal.width : 0.5;
    canvas.scrollLeft = x * canvas.scrollWidth - canvas.clientWidth / 2;
  }

  function setZoom(enlarged) {
    canvas.classList.toggle("enlarged", enlarged);
    zoom.textContent = enlarged ? "Fit tree" : "Zoom in";
    highlight(picker.value);
    center(picker.value);
  }

  function select(name) {
    picker.value = name;
    if (name && compact()) return setZoom(true);
    highlight(name);
    if (name) center(name);
  }

  for (const name of [...people.keys()].sort((a, b) => a.localeCompare(b))) {
    picker.add(new Option(name, name));
    const node = people.get(name);
    const toggle = () => select(picker.value === name ? "" : name);
    node.addEventListener("click", toggle);
    node.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle();
      }
    });
    node.addEventListener("pointerenter", event => {
      if (!picker.value && event.pointerType === "mouse") highlight(name);
    });
    node.addEventListener("pointerleave", () => {
      if (!picker.value) highlight("");
    });
  }

  picker.addEventListener("change", () => select(picker.value));
  zoom.addEventListener("click", () => setZoom(!canvas.classList.contains("enlarged")));
  canvas.addEventListener("click", event => {
    if (!event.target.closest("[data-name]")) select("");
  });
  section.addEventListener("keydown", event => {
    if (event.key === "Escape") select("");
  });

  // Reserve the full frame before its images load, including on direct links.
  section.querySelectorAll("[hidden]").forEach(element => { element.hidden = false; });
  let wasCompact = compact();
  setZoom(wasCompact);
  const mount = () => template.replaceWith(tree);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      mount();
      center(picker.value);
    }, {rootMargin: "700px"});
    observer.observe(section);
  } else {
    mount();
    center(picker.value);
  }
  new ResizeObserver(() => {
    if (compact() !== wasCompact) {
      wasCompact = compact();
      setZoom(wasCompact);
    } else {
      center(picker.value);
    }
  }).observe(canvas);
})();
