import { createMedia } from "./media.mjs";
import { makeForms } from "./fields.mjs";
import { validate } from "./schema.mjs";
import { maxPdfBytes, checkPdf, decodePdf } from "./pdf.mjs";

const el = id => document.getElementById(id);

function downloadBackup(copy) {
  const file = new Blob([JSON.stringify(copy,null,2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "portfolio-" + new Date().toISOString().slice(0,10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function encodePdf(bytes) {
  let chars = "";
  for (let pos=0; pos<bytes.length; pos+=16384) {
    chars += String.fromCharCode(...bytes.subarray(pos,pos+16384));
  }
  return btoa(chars);
}

export async function startEditor(adapter) {
  const form = document.querySelector("form");
  const tabs = document.querySelectorAll("[data-section]");
  const viewer = el("viewer");
  const frame = viewer.querySelector("iframe");
  const state = el("state");
  const apply = el("apply");
  const bar = document.querySelector(".bar");
  const file = el("replacement");
  const backup = el("backup");
  let section = "profile", original, data, pdf = "", fileUrl = "", busy = false, dirty = false;

  const media = createMedia(locked => {
    busy = locked;
    el("workspace").inert = locked;
    bar.inert = locked;
    if (locked) state.textContent = "Preparing photos…";
    else status();
  }, adapter.media);

  function feedback(message = "", error = false) {
    const area = el("feedback");
    area.classList.toggle("error",error);
    area.textContent = message;
    if (message) area.focus();
  }

  function show(name) {
    section = name;
    for (const panel of form.querySelectorAll("section")) panel.hidden = panel.id !== section;
    for (const tab of tabs) {
      if (tab.dataset.section === section) tab.setAttribute("aria-current","page");
      else tab.removeAttribute("aria-current");
    }
  }

  function status() {
    dirty = pdf !== "" || JSON.stringify(original) !== JSON.stringify(data);
    state.textContent = dirty ? "Unpublished changes" : adapter.cleanText;
    el("discard").disabled = !dirty;
    apply.disabled = busy || (adapter.needsChanges && !dirty);
  }

  function changed() {
    media.retain(data);
    feedback();
    status();
  }

  function setPdf(base64, name = "") {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    pdf = base64;
    fileUrl = "";
    file.value = "";
    const info = el("file-status");
    info.replaceChildren();
    el("cancel-file").hidden = !pdf;
    if (!pdf) return;
    fileUrl = URL.createObjectURL(new Blob([decodePdf(pdf)], {type:"application/pdf"}));
    const link = document.createElement("a");
    link.href = fileUrl;
    link.download = "review-cv.pdf";
    link.textContent = "Check selected PDF";
    info.append(name,link);
  }

  function populate(content, replacement = "") {
    data = structuredClone(content);
    makeForms(el("fields"),data,changed,media);
    setPdf(replacement, "Imported CV");
    show(section);
    status();
  }

  function checkedData() {
    const invalid = form.querySelector("input:invalid, select:invalid, textarea:invalid");
    if (invalid) {
      show(invalid.closest("section").id);
      const item = invalid.closest("details");
      if (item) item.open = true;
      invalid.focus();
      invalid.reportValidity();
      return null;
    }
    try { return validate(data); }
    catch (e) { feedback(e.message,true); return null; }
  }

  async function run(message,action) {
    if (busy) return;
    busy = true;
    el("workspace").inert = true;
    bar.inert = true;
    state.textContent = message;
    feedback();
    try { await action(); }
    catch (e) { feedback(e.message || "Something went wrong. Please try again.",true); }
    finally {
      el("workspace").inert = false;
      bar.inert = false;
      busy = false;
      status();
    }
  }

  el("reload").onclick = () => location.reload();
  try {
    original = validate(await adapter.load());
    populate(original);
    feedback();
    el("workspace").hidden = false;
    bar.hidden = false;
    apply.textContent = adapter.action;
    el("explain").textContent = adapter.hint;
  } catch (e) {
    feedback(e.message,true);
    el("reload").hidden = false;
    return;
  }

  for (const tab of tabs) tab.onclick = () => show(tab.dataset.section);
  form.onsubmit = e => e.preventDefault();
  window.addEventListener("beforeunload", e => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  el("discard").onclick = () => {
    if (confirm("Discard all changes since the last save?")) {
      media.clear();
      populate(original);
      feedback("Draft discarded.");
    }
  };

  el("preview").onclick = () => {
    const content = checkedData();
    if (!content) return;
    try {
      frame.srcdoc = adapter.preview(content,fileUrl,media.src,pdf);
      viewer.showModal();
    } catch (e) { feedback(e.message,true); }
  };
  el("close").onclick = () => viewer.close();
  viewer.onclose = () => frame.removeAttribute("srcdoc");

  file.onchange = () => {
    const picked = file.files[0];
    if (!picked) return;
    run("Checking PDF…",async () => {
      file.value = "";
      if (picked.size > maxPdfBytes || !/\.pdf$/i.test(picked.name)) throw Error("Choose a PDF up to 3 MB.");
      const bytes = new Uint8Array(await picked.arrayBuffer());
      checkPdf(bytes);
      setPdf(encodePdf(bytes),picked.name);
    });
  };
  el("cancel-file").onclick = () => { setPdf(""); changed(); };

  backup.onclick = () => {
    const content = checkedData();
    if (!content) return;
    run("Saving a copy…",async () => {
      const current = pdf || encodePdf(await adapter.readCV());
      decodePdf(current);
      const photos = await media.backup(content);
      downloadBackup({version:2,content,pdf:current,photos});
      feedback("Backup saved with the draft, photos and CV. Keep this file private.");
    });
  };

  const restore = el("restore");
  el("import").onclick = () => restore.click();
  restore.onchange = () => {
    const selected = restore.files[0];
    if (!selected) return;
    restore.value = "";
    run("Checking backup…",async () => {
      let content, replacement;
      try {
        if (selected.size > 128*1024*1024) throw Error();
        const copy = JSON.parse(await selected.text());
        if (![1,2].includes(copy.version)) throw Error();
        content = validate(copy.content);
        replacement = copy.pdf;
        decodePdf(replacement);
        if (dirty && !confirm("Replace the current draft with this copy?")) return;
        await media.restore(content,copy.photos);
      } catch { throw Error("Choose an unmodified JSON file from Export a copy."); }
      populate(content,replacement);
      feedback("Imported as a draft. Preview the information and CV before sharing.");
    });
  };

  apply.onclick = () => {
    const content = checkedData();
    if (!content || !confirm(adapter.confirmation)) return;
    run(adapter.progress,async () => {
      const progress = message => { state.textContent = message; };
      let message;
      if (adapter.saveTogether) {
        message = await adapter.saveTogether(content, pdf, media.changes(content), progress, media.src);
      } else {
        await media.publish(content, progress);
        progress(adapter.progress);
        message = await adapter.save(content,pdf);
      }
      media.clear();
      if (adapter.needsChanges) {
        original = content;
        populate(original);
      }
      feedback(message);
    });
  };
}
