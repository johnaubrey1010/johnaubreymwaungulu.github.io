"use strict";

const header = document.querySelector(".masthead");
const menuToggle = header.querySelector(".menu-toggle");
const nav = document.getElementById("navigation");
const navLinks = [...nav.querySelectorAll("a"), header.querySelector(".contact-link")];
const sections = navLinks.map(link => document.querySelector(link.hash));

function showMenu(isOpen) {
  nav.classList.toggle("open", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
  menuToggle.querySelector("use").setAttribute("href", isOpen ? "#close" : "#menu");
}

function setUpNavigation() {
  menuToggle.hidden = false;
  header.classList.add("enhanced");
  menuToggle.addEventListener("click", () => {
    const opening = !nav.classList.contains("open");
    showMenu(opening);
    if (opening) navLinks[0].focus();
  });

  document.addEventListener("click", event => {
    if (!menuToggle.contains(event.target) && nav.classList.contains("open")) showMenu(false);
  });
  header.addEventListener("focusout", event => {
    if (!header.contains(event.relatedTarget)) showMenu(false);
  });
  header.addEventListener("keydown", event => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      showMenu(false);
      menuToggle.focus();
    }
  });
  window.matchMedia("(max-width: 900px)").addEventListener("change", () => showMenu(false));

  let currentSection = 0;
  function updateLocation() {
    const threshold = header.offsetHeight + window.innerHeight * 0.2;
    let active = 0;
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top <= threshold) active = index;
    });
    // The final block can be shorter than the viewport.
    if (Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight) {
      active = sections.length - 1;
    }
    if (active === currentSection) return;
    navLinks[currentSection]?.removeAttribute("aria-current");
    navLinks[active].setAttribute("aria-current", "location");
    currentSection = active;
  }
  updateLocation();
  window.addEventListener("scroll", updateLocation, { passive: true });
  window.addEventListener("resize", updateLocation);
}

const projectGrid = document.querySelector(".projects");
const projects = [...projectGrid.querySelectorAll(".project")];
const filters = document.querySelector(".filters");

function setUpFilters() {
  filters.hidden = false;
  const controls = filters.querySelectorAll("button");
  const compact = document.createElement("label");
  compact.className = "compact-filter";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Filter work");
  controls.forEach(button => select.add(new Option(button.textContent, button.dataset.filter)));
  compact.append(select);
  filters.after(compact);

  function applyFilter(selected) {
    const topic = selected.dataset.filter;
    select.value = topic;
    controls.forEach(button => button.setAttribute("aria-pressed", String(button === selected)));
    projects.forEach(project => {
      project.hidden = topic !== "all" && topic !== project.dataset.topic;
    });
    const count = projects.filter(project => !project.hidden).length;
    projectGrid.classList.toggle("single", count === 1);
    document.getElementById("filter-status").textContent = topic === "all"
      ? "Showing all work."
      : selected.textContent + ", " + count + (count === 1 ? " project." : " projects.");
  }
  select.addEventListener("change", () => applyFilter(controls[select.selectedIndex]));
  filters.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button) applyFilter(button);
  });
}

// Keep the original details elements readable even if scripts or dialogs are unavailable.
function setUpProjects() {
  const dialog = document.getElementById("project-dialog");
  if (!dialog.showModal) return;

  for (const project of projects) {
    const summary = project.querySelector("summary");
    summary.setAttribute("aria-haspopup", "dialog");
    summary.addEventListener("click", event => {
      event.preventDefault();
      dialog.querySelector(":scope > img")?.remove();
      if (navigator.onLine) {
        const cover = summary.querySelector("img").cloneNode();
        cover.addEventListener("error", () => cover.remove(), { once: true });
        cover.loading = "eager";
        dialog.prepend(cover);
      }
      dialog.querySelector(".eyebrow").textContent = summary.querySelector(".eyebrow").textContent;
      dialog.querySelector("h2").textContent = summary.querySelector(".project-name").textContent;
      dialog.querySelector(".description").replaceChildren(project.querySelector(".story").cloneNode(true));
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  }
  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom;
    if (outside) dialog.close();
  });
}

function setUpContact() {
  if (!navigator.clipboard?.writeText) return;
  const button = document.getElementById("copy-email");
  const status = document.getElementById("copy-status");
  const address = document.querySelector(".address");
  let timer;
  button.hidden = false;
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(address.textContent);
      status.textContent = "Email address copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(address);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = "Copy the selected address using your device’s copy command.";
    }
    timer = window.setTimeout(() => { status.textContent = ""; }, 5500);
  });
}

setUpNavigation();
setUpFilters();
setUpProjects();
setUpContact();
