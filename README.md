# Checkwire website

The website for **checkwire.news**. It is a fast static site: homepage, section pages (Nigeria, UK, World, Fact Checks), a page for every story, and About / Standards / Corrections / Contact pages. Google-ready (sitemaps, news sitemap, structured data for articles and fact checks, RSS).

## Go live (one-time setup, about 20 minutes)

You need two free accounts: **GitHub** (stores the site files) and **Cloudflare** (hosts the site).

1. **GitHub:** sign up at github.com, click **New repository**, name it `checkwire-site`, set it to **Private**, and create it. On the empty repo page click **uploading an existing file**, drag in everything inside this folder (not the `node_modules` folder if you have one), and click **Commit changes**.
2. **Cloudflare:** sign up at dash.cloudflare.com. Go to **Workers & Pages → Create → Pages → Connect to Git**, pick `checkwire-site`, and use these settings:
   - Framework preset: **None**
   - Build command: `npm run build`
   - Build output directory: `dist`

   Click **Save and Deploy**. After about a minute you get a working address like `checkwire-site.pages.dev`.
3. **Connect checkwire.news:** in the Pages project go to **Custom domains → Set up a custom domain**, enter `checkwire.news`, and follow the steps. It's easiest if the domain is bought at, or moved to, Cloudflare. Add `www.checkwire.news` too.
4. **Google:** go to search.google.com/search-console, add `checkwire.news` as a **Domain** property, verify it, then under **Sitemaps** submit `sitemap.xml` and `news-sitemap.xml`.

## Publish a story

1. In GitHub, open `content/stories/`, open `_example.md`, and copy its text.
2. Click **Add file → Create new file**. Name it after the story, for example `uk-graduate-visa-changes.md` (lowercase, hyphens, no spaces). That name becomes the web address.
3. Paste the template, fill in the fields, write the story, and click **Commit changes**.
4. Cloudflare rebuilds the site automatically. The story is live in about a minute.

To **update** a story, edit its file, add an `updated:` time and, if you corrected something, a `corrections:` entry. To **hide** a story, set `draft: true`.

**Labels** (use exactly one): Confirmed, Developing, Unverified, False, Misleading, Missing context. Their meanings are on the Standards page. Put quote marks around text that contains a colon.

If a story has a mistake in its fields (missing title, wrong section, unknown label), it's skipped rather than breaking the site, and the Cloudflare build log says which file and why.

## Change site details

Edit `site.config.json` for the tagline, description, contact emails, social links and section descriptions. Edit files in `content/pages/` for About, Standards, Corrections and Contact.

## For developers

```
npm install
npm run build     # writes the site to dist/
npm run preview   # builds and serves locally
```
