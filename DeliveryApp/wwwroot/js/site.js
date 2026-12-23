if (document.querySelector('[data-active="True"]')) {
    let editing = false;
    document.addEventListener("input", () => editing = true);
    setInterval(() => {
        if (document.getElementById("connection")?.textContent !== "Live" &&
            !editing && !document.hidden && !document.querySelector("form:focus-within,details[open]"))
            location.reload();
    }, 20000);
}

for (const table of document.querySelectorAll(".table-responsive table")) {
    const headings = [...table.querySelectorAll("thead th")];
    for (const row of table.querySelectorAll("tbody tr")) {
        [...row.cells].forEach((cell, index) => cell.dataset.label = headings[index].textContent);
    }
    table.classList.add("stacked");
}

const reveal = document.querySelector(".reveal");
reveal?.addEventListener("click", () => {
    const password = document.getElementById("Password");
    const show = password.type === "password";
    password.type = show ? "text" : "password";
    reveal.setAttribute("aria-label", show ? "Hide password" : "Show password");
    reveal.firstElementChild.className = show ? "ri-eye-off-line" : "ri-eye-line";
});

const menu = document.querySelector("#sidebar");
if (menu) {
    const toggle = document.querySelector("#toggle");
    const group = menu.querySelector(".group-toggle");
    const setOpen = open => {
        document.body.classList.toggle("menu-open", open);
        toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => setOpen(!document.body.classList.contains("menu-open")));
    document.addEventListener("click", event => {
        if (!menu.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") setOpen(false);
    });
    group.addEventListener("click", () => {
        const expanded = group.getAttribute("aria-expanded") === "true";
        group.setAttribute("aria-expanded", String(!expanded));
        document.getElementById("submenu").inert = expanded;
    });
    for (const link of menu.querySelectorAll("nav a")) {
        if (location.pathname === link.pathname || location.pathname.startsWith(link.pathname + "/"))
            link.setAttribute("aria-current", "page");
    }
}
