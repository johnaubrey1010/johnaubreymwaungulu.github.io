# John Aubrey Mwaungulu

A mobile-friendly portfolio for John's work in science education, innovation, programme management, medical laboratory science and research in Malawi.

## Get the editable site online

1. Go to [Netlify](https://app.netlify.com/start) and use **Add new project → Import an existing project → GitHub**. Use the Free plan. Grant access to the portfolio repository and select the branch containing this file and `netlify.toml`.
2. Keep the base directory at the repository root. The supplied settings build with `npm run build`, publish `public` and serve the backend from `netlify/functions`.
3. Set the environment variable `PORTFOLIO_EDITOR_EMAIL` in Netlify to the address you want to use for private sign-in. Include the Functions scope if the dashboard offers scopes. Keep the variable out of Git. Deploy the project. If you add or change a variable later, trigger another deploy.
4. In **Project configuration → Identity**, enable Netlify Identity. In **Registration preferences** choose **Invite only** before inviting anyone. Keep email verification enabled. Under Identity, invite the same address you configured in step 3.
5. Open your invitation on the new site and choose a unique password. Open `/edit` to sign in. The first successful publication binds future changes to the same Identity user ID as well as the configured email. Changing the contact email in the portfolio leaves sign-in unchanged.
6. Verify the live site in a private browser window. Check that `/edit` asks you to sign in, that the CV opens and that all photos load. Save a backup before testing a change. Check the new page after publishing, then sign out.

Use a free `.netlify.app` address to avoid domain charges. Netlify Free has usage limits. Monitor usage and keep paid upgrades off. GitHub Pages can display the public snapshot. It cannot run Netlify Functions, authentication or online publishing.

## Editing and transferring your work

Open **Edit portfolio** in the footer of the Netlify site. Change a section, add or replace photos, describe each photo, review the preview, and choose **Publish changes**. A draft stays in the current tab. Export a copy before closing the tab if you need to finish later.

Use **Export a copy** to save a private JSON backup that includes the CV and photos. To move later edits from another copy of the editor, export there and use **Import a copy** on the destination. Check the preview and CV, then publish. The sites and GitHub snapshot are independent. A rollback of the deployed code leaves stored content in place. To restore information, import a known good backup and publish it.

The editor has no field word limits. Safety limits include a 5 MiB publish request, 3 MiB plain PDF, 12 photos per group, and 1.5 MiB per optimised upload. Use photographs you have permission to publish. Removing a photo from the site hides its live photo route. Originals in the repository, downloads, backups and stored historical uploads may remain. Avoid publishing confidential information.

## Development

Use Node.js 24 and npm. Run `npm ci`, `npm test` and `npm audit` in this directory. Tests build the project, then exercise the forms, preview, storage, upload validation, sign-in screens and server access rules. They use isolated fixtures. A real invitation and live sign-in require a configured Netlify project.

To check the site locally, run `npm run build` and serve the generated `docs` folder with a static server, or use the Netlify CLI command `netlify dev` for the application. Keep local configuration in an untracked `.env` using `.env.example` as a template. For a free public GitHub Pages snapshot, put the contents of `docs` at the root of a separate public Pages branch and choose that branch and **/(root)** in **Settings → Pages**. The snapshot is built from the repository content.

## How the site works

- `editor/content.json`, `initial-photos` and `source` hold the initial public text, images, fonts and CV. `scripts/build.mjs` verifies photo hashes and creates the Netlify assets, server bundle and static snapshot.
- `editor` contains the shared renderer, forms, validation and browser sign-in. `netlify/functions/portfolio.mjs` obtains the server identity and storage context. `worker` handles requests and publication. `netlify/storage.mjs` uses strongly consistent Netlify Blobs.
- Visitors can read the homepage, CV and currently published photos. The editor and its API require the configured owner. GET and PUT on `/api/portfolio` read and publish a revision. POST on `/api/photos` stages a validated JPEG or WebP. Writes must come from the same origin with the editor header. A conflicting revision returns 409. Export your work and reload before reconciling changes.
- If the editor stops responding, check Netlify's deploy and function logs and verify the configured email, invitation and login. A failed deployment can be rolled back under **Deploys**. Keep the original Identity account and site store intact. A replacement account requires a controlled migration using a backup.
