import { photoIds, photoPath } from "./photos.mjs";
import { topics, validate } from "./schema.mjs";

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = str => str.replace(/[&<>"']/g, c => entities[c]);
const fields = (list, fn) => list.map(fn).join("\n");

function prose(body, foundation) {
  // Text stays escaped, including inside the three supported formatting shortcuts.
  function inline(line) {
    return esc(line).replace(/\ball budgets\b/g, "<strong>all budgets</strong>")
      .replace(/Science for All Foundation website/g, () =>
        '<a class="text-link" href="' + esc(foundation) + '">Science for All Foundation website</a>');
  }
  return fields(body.split(/\n\s*\n/), block => {
    const lines = block.trim().split("\n");
    if (lines.every(line => line.startsWith("- "))) {
      const items = fields(lines, line => {
        const [name, ...rest] = line.slice(2).split(" · ");
        return rest.length
          ? `<li><strong>${esc(name)}</strong> · ${esc(rest.join(" · "))}</li>`
          : `<li>${esc(name)}</li>`;
      });
      return `<ul>${items}</ul>`;
    }
    return fields(lines, line => {
      if (line.startsWith("## ")) return `<h3>${esc(line.slice(3))}</h3>`;
      if (line.startsWith("> ")) return `<p><cite>${esc(line.slice(2))}</cite></p>`;
      return `<p>${inline(line)}</p>`;
    });
  });
}

const defaultHero = `<picture class="hero-image">
        <source media="(max-width: 700px)" srcset="assets/images/microscope-mobile.webp">
        <img width="1923" height="818" fetchpriority="high" alt="" src="assets/images/microscope.webp">
      </picture>`;

function photoFigure(photo, src, hero=false) {
  const url = esc(src(photo.id));
  const text = photo.caption ? `<figcaption>${esc(photo.caption)}</figcaption>` : "";
  const loading = hero ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<figure class="work-photo">
    <a href="${url}" target="_blank" rel="noopener" aria-label="Open full photo — ${esc(photo.alt)}">
      <img ${loading} decoding="async" src="${url}" alt="${esc(photo.alt)}">
    </a>${text}</figure>`;
}

function gallery(photos, src) {
  if (!photos?.length) return "";
  return `<div class="work-gallery">${fields(photos,photo=>photoFigure(photo,src))}</div>`;
}

function coverImage(cover, domain) {
  if (cover === "foundation") {
    return `<span class="site-cover" aria-hidden="true"><span class="site-frame">
      <span class="site-domain">${esc(domain)}</span>
      <img class="foundation-mark" loading="lazy" src="assets/images/foundation.webp" alt="" width="548" height="673">
    </span></span>`;
  }
  return `<img loading="lazy" src="assets/images/${cover}.webp" alt="" width="787" height="475">`;
}

function project(item, contact, src) {
  const [coverPhoto,...others] = item.photos ?? [];
  const {title, topic, label, cover, summary, body, linkType, linkText, url} = item;
  const domain = new URL(contact.foundation).hostname;
  const destination = {
    email: "mailto:" + contact.email + "?subject=" + encodeURIComponent(title),
    url, foundation: contact.foundation, none: "",
  }[linkType];
  return `<details class="project" data-topic="${topic}">
    <summary>
      ${coverPhoto ? `<img class="custom-cover" loading="lazy" src="${esc(src(coverPhoto.id))}" alt="${esc(coverPhoto.alt)}">` : coverImage(cover,domain)}
      <span class="eyebrow">${esc(label)}</span>
      <span class="project-name">${esc(title)}</span>
      <span class="abstract">${esc(summary)}</span>
      <span class="more">View project</span>
    </summary>
    <div class="story">
      ${coverPhoto?.caption ? `<p class="cover-caption">${esc(coverPhoto.caption)}</p>` : ""}
      ${prose(body, contact.foundation)}
      ${gallery(others,src)}
      ${destination ? `<a class="text-link" href="${esc(destination)}">${esc(linkText)}</a>` : ""}
    </div>
  </details>`;
}

function roleDates(dates) {
  const months = "January February March April May June July August September October November December".split(" ");
  const [month, year] = dates.split(" ");
  if (!months.includes(month) || !/^\d{4}$/.test(year)) return esc(dates);
  const iso = year + "-" + String(months.indexOf(month) + 1).padStart(2,"0");
  return `<time datetime="${iso}">${month} ${year}</time>` + esc(dates.slice(month.length+5));
}

export function render(template, content, showEditorLink = false, src = photoPath) {
  const {profile, contact, about, projects, highlights, experience, metrics, roles} = validate(content);
  const {given, family, role, lead, location} = profile;
  const categories = Object.keys(topics).filter(id => projects.some(project => project.topic === id));
  const [portrait, ...more] = profile.photos ?? [];
  const usesIllustration = !portrait || projects.some(p => !p.photos?.length && p.cover !== "foundation");
  const values = {
    defaultHero:portrait ? "" : defaultHero,
    heroClass:portrait ? " with-portrait" : "",
    portrait:portrait ? photoFigure(portrait,src,true) : "",
    profileGallery:more.length ? `<div class="wrap profile-gallery">${gallery(more,src)}</div>` : "",
    experienceGallery:gallery(experience.photos,src),
    aboutGallery:gallery(about.photos,src),
    contactGallery:gallery(contact.photos,src),
    photoCredit:!usesIllustration ? "" : photoIds(content).size
      ? "<span>Some images are AI-generated illustrations.</span>"
      : "<span>Photographic scenes are AI-generated illustrations.</span>",
    given:esc(given), family:esc(family), full:esc(given+" "+family), role:esc(role), lead:esc(lead),
    brand:esc(given.split(/\s/)[0]+" "+family), location:esc(location),
    filters:fields(categories,id => `<button aria-pressed="false" data-filter="${id}">${esc(topics[id])}</button>`),
    projects:fields(projects,p => project(p,contact,src)),
    highlights:fields(highlights, (h,i) => `<section class="highlights" aria-labelledby="highlights-${i}">
      <h3 id="highlights-${i}">${esc(h.title)}</h3>
      <div><h4>${esc(h.heading1)}</h4> <p>${esc(h.text1)}</p></div>
      <div><h4>${esc(h.heading2)}</h4> <p>${esc(h.text2)}</p></div>
      ${gallery(h.photos,src)}
    </section>`),
    experienceIntro:esc(experience.intro),
    metrics:metrics.length ? `<h3 class="eyebrow">${esc(experience.metricsTitle)}</h3>
      <ul class="programme-reach">${fields(metrics,m=>`<li><strong>${esc(m.value)}</strong> ${esc(m.label)}</li>`)}</ul>` : "",
    roles:fields(roles, (r,i) => `<details${i===0 ? " open":""}>
      <summary><span class="eyebrow">${roleDates(r.dates)}</span>${esc(r.title)}</summary>
      <p>${esc(r.organisation)}</p> ${prose(r.body,contact.foundation)}${gallery(r.photos,src)}</details>`),
    aboutIntro:esc(about.intro), bio:esc(about.bio),
    about:fields(["Education","Training","Tools","Languages","Interests"], name =>
      `<div><dt>${name}</dt><dd>${esc(about[name.toLowerCase()])}</dd></div>`),
    contactIntro:esc(contact.intro), email:esc(contact.email),
    linkedin:contact.linkedin ? `<a href="${esc(contact.linkedin)}" class="button outline"><svg aria-hidden="true"><use href="#network"/></svg>LinkedIn</a>` : "",
    editorLink:showEditorLink ? '<a href="/edit" rel="nofollow">Edit portfolio</a>' : "",
  };
  return template.replace(/{{(\w+)}}/g, (_,key) => {
    if (!Object.hasOwn(values,key)) throw Error("Unknown page field");
    return values[key];
  });
}
