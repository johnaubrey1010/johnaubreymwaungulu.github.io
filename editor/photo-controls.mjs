import { maxSectionPhotos as limit, photoPattern } from "./photos.mjs";

const types = ["image/jpeg", "image/png", "image/webp"];
let serial = 0;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function action(text, run, disabled = false) {
  const button = node("button", "", text);
  button.type = "button";
  button.disabled = disabled;
  button.addEventListener("click", run);
  return button;
}

export function photoControls(record, group, onChange, media) {
  const key = "photos-" + ++serial;
  const photos = record.photos ?? [];
  const lead = group === "profile" ? "Homepage photo" : group === "projects" ? "Project cover" : "";
  const root = node("div", "photo-controls");
  const top = node("div", "photo-heading");
  const count = node("small");
  const note = node("small", "photo-note",
    "Use JPEG, PNG or WebP. Only share photos you have permission to publish. Check for visible names and private details.");
  note.id = key + "-notice";
  const info = node("p", "photo-status");
  info.setAttribute("role", "status");
  info.tabIndex = -1;
  const list = node("div", "photo-list");
  let busy = false;

  function message(text, error = false) {
    info.textContent = text;
    info.classList.toggle("photo-error", error);
  }

  function picker(index) {
    const input = node("input");
    input.type = "file";
    input.accept = types.join(",");
    input.multiple = index === undefined;
    input.hidden = true;
    const title = input.multiple ? "Add photos" : "Replace";
    input.setAttribute("aria-label", input.multiple ? title : "Replace photo " + (index + 1));
    input.addEventListener("change", () => {
      const files = Array.from(input.files);
      input.value = "";
      if (files.length && !busy) processFiles(files, index);
    });
    const button = action(title, () => input.click());
    button.setAttribute("aria-describedby", note.id);
    return [button, input];
  }
  const [add, upload] = picker();
  top.append(node("strong", "", "Photos"), count, add, upload);
  root.append(top);
  if (lead) {
    const original = group === "profile" ? "the original homepage image" : "the selected cover image";
    root.append(node("small", "photo-note", "The first photo replaces " + original +
      ". Other photos appear in the gallery. Remove all photos to restore " + original + "."));
  }
  root.append(note, info, list);

  function update(index) {
    if (photos.length) record.photos = photos;
    else delete record.photos;
    draw();
    onChange();
    const row = list.children[index];
    const target = row?.querySelector("textarea") || add;
    target.focus();
  }

  async function processFiles(files, index) {
    const replace = index !== undefined;
    if (files.length > (replace ? 1 : limit - photos.length)) {
      message(replace ? "Select a single replacement." : "Choose fewer files. Each group can hold up to " + limit + " photos.", true);
      info.focus();
      return;
    }

    const first = index ?? photos.length;
    const selected = [];
    let failure = "";
    busy = true;
    media.busy(true);
    try {
      // Process one at a time to keep memory use low on phones.
      for (const [i, file] of files.entries()) {
        message("Preparing photo " + (i + 1) + " of " + files.length + "…");
        if (!types.includes(file.type)) throw Error("Choose a JPEG, PNG or WebP photo.");
        const id = await media.add(file);
        if (!photoPattern.test(id)) throw Error("Could not prepare this photo. Try another file.");
        if (selected.includes(id) || photos.some((p, n) => n !== index && p.id === id)) {
          throw Error("That photo is already in this group.");
        }
        selected.push(id);
      }
    } catch (error) {
      failure = error.message || "Could not prepare these photos. Try again.";
    } finally {
      busy = false;
      media.busy(false);
    }
    // Commit the selection as a unit. Failed batches leave the draft untouched.
    if (failure) {
      message(failure, true);
      info.focus();
      return;
    }
    if (replace) photos[index].id = selected[0];
    else photos.push(...selected.map(id => ({id, alt:"", caption:""})));
    message(replace ? "Photo replaced. Review its description and caption." : "Add a description for each new photo.");
    update(first);
  }

  function draw() {
    list.replaceChildren();
    count.textContent = photos.length + " of " + limit;
    add.disabled = photos.length >= limit;
    for (const [index, photo] of photos.entries()) {
      const row = node("fieldset", "photo-card");
      const legend = node("legend", "", !index && lead ? lead : "Photo " + (index + 1));
      const body = node("div", "photo-body");
      const img = node("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = photo.alt;
      img.src = media.src(photo.id);
      const fields = node("div", "photo-fields");
      for (const name of ["alt", "caption"]) {
        const label = node("label", "", name === "alt" ? "Image description (required)" : "Caption (optional)");
        const input = node("textarea");
        input.id = key + "-" + index + "-" + name;
        label.htmlFor = input.id;
        input.rows = 2;
        input.required = name === "alt";
        if (input.required) input.placeholder = "Describe the scene for someone who cannot see it.";
        input.value = photo[name];
        input.addEventListener("input", () => {
          photo[name] = input.value;
          if (name === "alt") {
            img.alt = input.value;
            input.setCustomValidity(input.value.trim() ? "" : "Describe this photo.");
          }
          message("");
          onChange();
        });
        fields.append(label, input);
      }
      function move(step) {
        const to = index + step;
        photos.splice(index, 1);
        photos.splice(to, 0, photo);
        message("Moved to position " + (to + 1) + " of " + photos.length + ".");
        update(to);
      }
      function remove() {
        if (!window.confirm("Remove photo " + (index + 1) + " from your draft?")) return;
        photos.splice(index, 1);
        message(!photos.length && lead ? "Default image restored." : "Photo removed.");
        update(Math.min(index, photos.length - 1));
      }
      const controls = node("div", "photo-actions");
      const discard = action("Remove", remove);
      discard.className = "photo-remove";
      controls.append(...picker(index), action("Move up", () => move(-1), index === 0),
        action("Move down", () => move(1), index === photos.length - 1), discard);
      body.append(img, fields);
      row.append(legend, body, controls);
      list.append(row);
    }
  }
  draw();
  return root;
}
