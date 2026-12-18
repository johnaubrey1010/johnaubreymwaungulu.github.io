import { photoControls } from "./photo-controls.mjs";
import { topics, covers, linkTypes, checkLink } from "./schema.mjs";

const bodyHint = "Leave a blank line between paragraphs. Start a line with ## for a heading, > for a citation or - for a list item. Put a space after the symbol.";
const fields = {
  profile: [
    ["given", "First and middle names", { half: true }],
    ["family", "Surname", { half: true }],
    ["location", "Location"],
    ["role", "Professional title and organisation"],
    ["lead", "Introduction", { rows: 4, hint: "This appears below your title on the homepage." }],
  ],
  projects: [
    ["title", "Project title"],
    ["topic", "Filter category", { choices: topics, half: true }],
    ["cover", "Default cover image", { choices: covers, half: true }],
    ["label", "Label above the title"],
    ["summary", "Short summary", { rows: 3 }],
    ["body", "Project details", { rows: 10, hint: bodyHint }],
    ["linkType", "Project link", { choices: linkTypes, hint: "Email and Foundation links use the addresses in Contact." }],
    ["linkText", "Link text"],
    ["url", "Website address", { type: "url" }],
  ],
  highlights: [
    ["title", "Group title"],
    ["heading1", "First heading"],
    ["text1", "First highlight", { rows: 3 }],
    ["heading2", "Second heading"],
    ["text2", "Second highlight", { rows: 3 }],
  ],
  experience: [
    ["intro", "Career overview", { rows: 4 }],
    ["metricsTitle", "Heading for key figures"],
  ],
  metrics: [
    ["value", "Number or figure", { half: true }],
    ["label", "Description"],
  ],
  roles: [
    ["title", "Job title"],
    ["organisation", "Organisation or department"],
    ["dates", "Dates"],
    ["body", "Responsibilities and achievements", { rows: 8, hint: bodyHint }],
  ],
  about: [
    ["intro", "Introduction", { rows: 3 }],
    ["bio", "Biography", { rows: 6 }],
    ["education", "Education", { rows: 3 }],
    ["training", "Training", { rows: 3 }],
    ["tools", "Tools", { rows: 3 }],
    ["languages", "Languages", { rows: 2 }],
    ["interests", "Interests", { rows: 2 }],
  ],
  contact: [
    ["intro", "Invitation to get in touch", { rows: 4 }],
    ["email", "Public email address", { type: "email", hint: "This also updates project email links. Your sign-in stays the same." }],
    ["linkedin", "LinkedIn profile (optional)", { type: "url", hint: "Leave blank to hide the LinkedIn button." }],
    ["foundation", "Foundation website", { type: "url", hint: "This updates the Foundation links across your portfolio." }],
  ],
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, onClick, disabled = false) {
  const node = element("button", "", label);
  node.type = "button";
  node.disabled = disabled;
  node.addEventListener("click", onClick);
  return node;
}

function fieldGrid(group, path, record, notify, media) {
  const grid = element("div", "field-grid");
  const controls = {};
  for (const [key, label, options = {}] of fields[group]) {
    const { choices, rows, type, half, hint } = options;
    const wrap = element("div", half ? "field half" : "field");
    const input = element(choices ? "select" : rows ? "textarea" : "input");
    controls[key] = input;
    input.name = path + "." + key;
    input.id = "field-" + input.name.replaceAll(".", "-");
    const caption = element("label", "", label);
    caption.htmlFor = input.id;
    if (choices) {
      for (const [value, title] of Object.entries(choices)) input.add(new Option(title, value));
    } else {
      if (rows) input.rows = rows;
      if (type) input.type = type;
      if (type === "url") input.placeholder = "https://";
    }
    input.value = record[key];
    input.required = key !== "linkedin";
    wrap.append(caption, input);
    if (hint) {
      const note = element("small", "", hint);
      note.id = input.id + "-hint";
      input.setAttribute("aria-describedby", note.id);
      wrap.append(note);
    }

    function validateField() {
      let error = "";
      const value = input.value.trim();
      if (input.required && input.value && !value) error = "Please enter " + label.toLowerCase() + ".";
      if (type === "url" && value && !checkLink(key, value)) {
        error = key === "linkedin" ? "Enter your full HTTPS LinkedIn address." : "Enter a complete website address starting with https://.";
      }
      input.setCustomValidity(error);
    }
    validateField();
    input.addEventListener(choices ? "change" : "input", () => {
      record[key] = input.value;
      validateField();
      if (key === "linkType") updateLinkFields();
      notify();
    });
    grid.append(wrap);
  }

  function updateLinkFields() {
    const active = { url: record.linkType === "url", linkText: record.linkType !== "none" };
    for (const [key, enabled] of Object.entries(active)) {
      const input = controls[key];
      input.parentElement.hidden = !enabled;
      input.disabled = !enabled;
      input.required = enabled;
      record[key] = enabled ? input.value : "";
    }
  }
  if (group === "projects") updateLinkFields();
  if (group !== "metrics") grid.append(photoControls(record,group,notify,media));
  return grid;
}

function list(group, entries, singular, onChange, media) {
  const minimum = group === "projects" || group === "roles" ? 1 : 0;
  const wrapper = element("div", "entry-group");
  const items = element("div", "entry-list");
  const add = button("Add " + singular, () => {
    const entry = Object.fromEntries(fields[group].map(([key]) => [key, ""]));
    if (group === "projects") Object.assign(entry, { topic: "other", cover: "outreach", linkType: "none" });
    entries.push(entry);
    expanded.add(entry);
    redraw();
    items.lastElementChild.querySelector("input").focus();
    onChange();
  });
  add.className = "entry-add";
  wrapper.append(items, add);
  const expanded = new Set();
  function redraw() {
    items.replaceChildren();
    add.disabled = entries.length >= 24;
    for (const [index, entry] of entries.entries()) {
      const card = element("details", "entry");
      const summary = element("summary");
      const getTitle = () => (entry.title ?? entry.label).trim() || "New " + singular;
      const refresh = () => { summary.textContent = getTitle(); };
      refresh();
      card.open = expanded.has(entry);
      card.addEventListener("toggle", () => {
        if (!card.isConnected) return;
        if (card.open) expanded.add(entry);
        else expanded.delete(entry);
      });
      function move(step) {
        const next = index + step;
        entries.splice(index, 1);
        entries.splice(next, 0, entry);
        expanded.add(entry);
        redraw();
        items.children[next].querySelector("summary").focus();
        onChange();
      }
      function remove() {
        if (!window.confirm("Remove “" + getTitle() + "” from your draft?")) return;
        entries.splice(index, 1);
        expanded.delete(entry);
        redraw();
        const next = items.children[index] || items.lastElementChild;
        (next?.querySelector("summary") || add).focus();
        onChange();
      }
      const actions = element("div", "entry-actions");
      const discard = button("Remove", remove, entries.length <= minimum);
      discard.className = "entry-remove";
      actions.append(button("Move up", () => move(-1), !index),
        button("Move down", () => move(1), index === entries.length - 1), discard);
      const grid = fieldGrid(group, group + "." + index, entry, () => { refresh(); onChange(); }, media);
      card.append(summary, grid, actions);
      items.append(card);
    }
  }
  redraw();
  return wrapper;
}

export function makeForms(root, content, onChange, media) {
  root.replaceChildren();
  function section(id, title) {
    const panel = element("section");
    panel.id = id;
    const heading = element("h2", "", title);
    heading.id = id + "-heading";
    panel.setAttribute("aria-labelledby", heading.id);
    panel.append(heading);
    root.append(panel);
    return panel;
  }
  const grid = key => fieldGrid(key, key, content[key], onChange, media);
  const entries = (key, singular) => list(key, content[key], singular, onChange, media);
  section("profile", "Profile").append(grid("profile"));
  section("projects", "Selected work").append(entries("projects", "project"));
  section("highlights", "Highlights").append(entries("highlights", "highlight group"));
  section("experience", "Experience").append(
    grid("experience"),
    element("h3", "", "Key figures"), entries("metrics", "figure"),
    element("h3", "", "Roles"), entries("roles", "role")
  );
  section("about", "About me").append(grid("about"));
  section("contact", "Contact").append(grid("contact"));
}
