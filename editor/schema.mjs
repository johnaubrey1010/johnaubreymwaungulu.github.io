import { cleanPhotos } from "./photos.mjs";

export const topics = {sci4o: "Science for All", laboratory: "Laboratory", research: "Research", leadership: "Leadership", other: "Other"};
export const covers = {outreach:"Science clubs", foundation:"Foundation logo", quiz:"Science quiz", laboratory:"Laboratory", research:"Research", leadership:"Learning centre"};
export const linkTypes = {none:"No link", email:"Contact email", foundation:"Foundation website", url:"Other website"};

const layout = {
  profile: "given family location role lead",
  projects: "title topic cover label summary body linkType linkText url",
  highlights: "title heading1 text1 heading2 text2",
  experience: "intro metricsTitle",
  metrics: "value label",
  roles: "dates title organisation body",
  about: "intro bio education training tools languages interests",
  contact: "intro email linkedin foundation",
};

export function checkLink(key, value) {
  if (!/^https:\/\//i.test(value) || /[\s<>"'\\]/.test(value)) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.username || url.password || !url.hostname.includes(".")) return false;
  return key !== "linkedin" || /(^|\.)linkedin\.com$/i.test(url.hostname);
}

function checkItem(section, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Missing section " + section);
  const result = {};
  for (const key of layout[section].split(" ")) {
    const raw = input[key];
    if (typeof raw !== "string" || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(raw)) {
      throw Error("Check the " + key + " field in " + section + ".");
    }
    const value = raw.trim();
    if (!value && key !== "linkedin" && !(key === "url" && input.linkType !== "url") &&
        !(key === "linkText" && input.linkType === "none")) {
      throw Error("Complete the " + key + " field in " + section + ".");
    }
    if (key === "email" && !/^[a-z0-9_+.\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) {
      throw Error("Enter a valid contact email address.");
    }
    if (value && ["url","foundation","linkedin"].includes(key) && !checkLink(key, value)) {
      throw Error(key === "linkedin" ? "Enter your full HTTPS LinkedIn address." : "Use a complete HTTPS website address in " + section + ".");
    }
    result[key] = value;
  }
  if (section === "projects") {
    if (!Object.hasOwn(topics,result.topic) || !Object.hasOwn(covers,result.cover) || !Object.hasOwn(linkTypes,result.linkType)) {
      throw Error("Choose a valid project category, cover and link type.");
    }
  }
  if (section !== "metrics" && input.photos !== undefined) {
    const photos = cleanPhotos(input.photos);
    if (photos.length) result.photos = photos;
  }
  return result;
}

// Build a fresh, allowlisted object for both server rendering and storage.
export function validate(content) {
  const clean = {};
  for (const section of Object.keys(layout)) {
    const data = content?.[section];
    if (["projects","roles","metrics","highlights"].includes(section)) {
      const min = ["metrics","highlights"].includes(section) ? 0 : 1;
      if (!Array.isArray(data) || data.length < min || data.length > 24) throw Error("Check the number of items in " + section + ".");
      clean[section] = data.map(item => checkItem(section,item));
    } else {
      clean[section] = checkItem(section,data);
    }
  }
  return clean;
}
