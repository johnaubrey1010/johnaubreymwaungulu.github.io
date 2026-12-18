# John Aubrey Mwaungulu

A mobile-friendly portfolio for John's work in science education, innovation, programme management, medical laboratory science and research in Malawi.

## Edit the GitHub Pages site

Open the live site from **Settings → Pages** in your repository, then choose **Edit portfolio** in the footer. After an account rename, verify the new address in GitHub before entering a token. The editor works on GitHub Pages without another hosting service.

1. Follow the link to create a fine-grained personal access token in the GitHub account that owns this repository. Choose a short expiry. The link suggests seven days.
2. Select **Only select repositories** and choose **johnaubreymwaungulu.github.io** alone. Give **Contents** read and write access. Leave all other permissions at the defaults.
3. Paste the token only on the HTTPS editor page above. Select **Open editor**. Keep the token private. Never send it through chat or add it to your portfolio, a backup, a commit or a URL.
4. Edit the sections, review the preview, then choose **Publish changes**. The changes go to the public repository and GitHub Pages rebuilds. Allow up to ten minutes for the public page to refresh. Check the deployment status in the repository’s **Actions** tab if needed.
5. Choose **Sign out** when finished. A reload also requires entering the token again. Revoke an unused or exposed token in [GitHub settings](https://github.com/settings/personal-access-tokens). Use a trusted device and decline browser prompts to save the token.

GitHub hosts a public sign-in page. The editor sends the token directly to GitHub over HTTPS and keeps it in memory. It checks the owner ID and repository before opening the workspace. GitHub enforces write permissions. Anyone with a copy of your token could change the repository, including its code. Review repository collaborators and other sites on the same GitHub Pages origin before granting access.

The public site reads pre-rendered HTML. Its text, CV and photos are public, including files removed from the visible page. Replaced media and past commits can remain accessible. Publish only material you intend to share permanently. The editor checks the current branch before uploading files and uses a single fast-forward update to publish them together. If there is a conflict, export a copy and reload before reconciling changes. Use **Export a copy** before major edits. **Import a copy** loads a draft for review.

## Optional Netlify deployment

1. Go to [Netlify](https://app.netlify.com/start) and use **Add new project → Import an existing project → GitHub**. Use the Free plan. Grant access to the portfolio repository and select the branch containing this file and `netlify.toml`.
2. Keep the base directory at the repository root. The supplied settings build with `npm run build`, publish `public` and serve the backend from `netlify/functions`.
3. Set the environment variable `PORTFOLIO_EDITOR_EMAIL` in Netlify to the address you want to use for private sign-in. Include the Functions scope if the dashboard offers scopes. Keep the variable out of Git. Deploy the project. If you add or change a variable later, trigger another deploy.
4. In **Project configuration → Identity**, enable Netlify Identity. In **Registration preferences** choose **Invite only** before inviting anyone. Keep email verification enabled. Under Identity, invite the same address you configured in step 3.
5. Open your invitation on the new site and choose a unique password. Open `/edit` to sign in. The first successful publication binds future changes to the same Identity user ID as well as the configured email. Changing the contact email in the portfolio leaves sign-in unchanged.
6. Verify the live site in a private browser window. Check that `/edit` asks you to sign in, that the CV opens and that all photos load. Save a backup before testing a change. Check the new page after publishing, then sign out.

Use a free `.netlify.app` address to avoid domain charges. Netlify Free has usage limits. Monitor usage and keep paid upgrades off. GitHub Pages uses the GitHub API for publishing. The two deployments store changes independently.

## Editing and transferring your work

Open **Edit portfolio** in the footer of the Netlify site. Change a section, add or replace photos, describe each photo, review the preview, and choose **Publish changes**. A draft stays in the current tab. Export a copy before closing the tab if you need to finish later.

Use **Export a copy** to save a private JSON backup that includes the CV and photos. To move later edits from another copy of the editor, export there and use **Import a copy** on the destination. Check the preview and CV, then publish. The GitHub Pages and Netlify sites are independent. A rollback of the deployed code leaves stored content in place. To restore information, import a known good backup and publish it.

The editor has no field word limits. Safety limits include a 5 MiB publish request on Netlify, 3 MiB plain PDF, 12 photos per group, and 1.5 MiB per optimised upload. Use photographs you have permission to publish. Removing a photo from the site hides its live photo route. Originals in the repository, downloads, backups and stored historical uploads may remain. Avoid publishing confidential information.

## Development

Use Node.js 24 and npm. Run `npm ci`, `npm test` and `npm audit` in this directory. Tests build the project, then exercise the forms, preview, storage, upload validation, sign-in screens and server access rules. They use isolated fixtures. A real invitation and live sign-in require a configured Netlify project.

To check the site locally, run `npm run build` and serve the generated `docs` folder with a static server, or use the Netlify CLI command `netlify dev` for the application. Keep local configuration in an untracked `.env` using `.env.example` as a template. The GitHub editor only enables its token field at the configured Pages address in the site’s `edit/` directory. Use isolated API fixtures in tests. The Netlify deployment requires Netlify Identity for sign-in.

## Updating the GitHub editor code

The editor supports the account change from `johnaubrey1010` to `johnaubreymwaungulu`. It chooses between those accounts using the exact HTTPS Pages origin. The matching repository becomes a root site under the new login. The repository name in `editor/github-site.mjs` sets the GitHub API destination and the Pages path. The owner ID and repository ID protect publishing if a name is reused. After a rename, check the Pages address in GitHub, update the repository name and rebuild.

The **portfolio-app** branch contains the editable source and tests. **main** holds the deployed GitHub Pages site. After the initial deployment, the current content on **main** is authoritative. The application branch contains the original seed data.

After testing a code change, copy only the rebuilt files `docs/edit/index.html`, `docs/edit/editor.js` and `docs/edit/editor.css` into `edit/` on a fresh checkout of **main**. Preserve the current `edit/content.json`, homepage, CV and photos. Rebuilding the entire public site from the original seed would replace live edits. Push with normal fast-forward checks. Revert a specific code commit to roll back an editor release.

The browser client in `editor/github-api.mjs` uses GitHub's authenticated REST API. It reads the main branch revision and checks file paths before sending changed blobs, a new tree and commit, then updating the branch without force. The deployment does not contain a token or a credentials file. The generated GitHub Pages editor and the Netlify app share the renderer, fields, media preparation, preview controls and backup format.

## How the Netlify site works

- `editor/content.json`, `initial-photos` and `source` hold the initial public text, images, fonts and CV. `scripts/build.mjs` verifies photo hashes and creates the Netlify assets, server bundle and the initial GitHub Pages site.
- `editor` contains the shared renderer, forms, validation and browser sign-in. `netlify/functions/portfolio.mjs` obtains the server identity and storage context. `worker` handles requests and publication. `netlify/storage.mjs` uses strongly consistent Netlify Blobs.
- Visitors can read the homepage, CV and currently published photos. The editor and its API require the configured owner. GET and PUT on `/api/portfolio` read and publish a revision. POST on `/api/photos` stages a validated JPEG or WebP. Writes must come from the same origin with the editor header. A conflicting revision returns 409. Export your work and reload before reconciling changes.
- If the editor stops responding, check Netlify's deploy and function logs and verify the configured email, invitation and login. A failed deployment can be rolled back under **Deploys**. Keep the original Identity account and site store intact. A replacement account requires a controlled migration using a backup.
