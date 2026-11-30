# 2027 El Reno Spring Classic

Static site for the 2027 El Reno Spring Classic, February 13, 2027 at El Reno High School.

## What is in this folder

| File | Purpose |
| --- | --- |
| `index.html` | Public schedule page. This is the page you share with teams. |
| `admin.html` | Admin editor. Password protected. |
| `styles.css` | All styling for both pages and all printouts. |
| `public.js` | Logic for the public page, filters, and print buttons. |
| `admin.js` | Logic for the admin editor, drag and drop, officials, publishing. |
| `schedule-data.js` | Helper library plus the built in fallback schedule. |
| `published-data.js` | The live schedule. This is the file the site actually displays. |
| `crest.png` | Full size team crest. |
| `crest-sm.png` | Small crest used in the footer and print headers. |
| `favicon.png` | Browser tab icon. |
| `package.json` | Node project file with a start script. Needed only for the Web Service route. |
| `server.js` | Tiny dependency free static server. Needed only for the Web Service route. |

There is no build step and no dependencies. Every file is plain HTML, CSS, and JavaScript. The bundle works as either a Render Static Site or a Render Web Service.

## Deploying on Render

You have two options. Option A is simpler and is the recommended one.

### Option A: Static Site (recommended)

1. Sign in at render.com and choose **New**, then **Static Site**.
2. Connect the repository or choose the option to upload, then point Render at this folder.
3. Set these values:
   - **Build Command:** leave empty
   - **Publish Directory:** `.` if the files sit at the repository root, or the folder name if you keep them in a subfolder
4. Click **Create Static Site**.

No `package.json` is required for this route. Render serves `index.html` at the root, so the public page is your main URL and the editor is at `/admin.html`.

### Option B: Web Service (Node)

Use this only if you specifically want a Node service. The included `package.json` and `server.js` handle it with no dependencies.

1. Choose **New**, then **Web Service**.
2. Point Render at this folder.
3. Set these values:
   - **Runtime:** Node
   - **Build Command:** `npm install` or leave empty
   - **Start Command:** `npm start`
4. Click **Create Web Service**.

The server listens on `process.env.PORT`, which Render sets for you, and serves the same files. It falls back to port 10000 when run locally.

Do not set both up for the same repository. Pick one route and use it.

## Admin password

The default password lives in one place: the `DEFAULT_PASS` constant near the top of `schedule-data.js`.

```js
const DEFAULT_PASS = 'elreno';
```

Change that line and commit, and every browser that has not set its own password will use the new one. This is the way to change the password for everyone.

You can also change it in the admin under **Settings**, but that only writes to the browser you are sitting in. It does not travel with the files. If you set a password in Settings and later deploy, other browsers still fall back to `DEFAULT_PASS`. Use the Settings box for a quick local change and edit `DEFAULT_PASS` when you want it to stick for the whole site.

Either way, this is a front door lock, not real security. The password is checked in the browser, so a determined person can read the files. It keeps casual visitors out of the editor, which is all it is meant to do.

## Restoring from a backup

The admin Publish tab can download a full JSON backup of the schedule. To restore one, replace `published-data.js` with a file that wraps it:

```js
window.PUBLISHED_DATA = { ...the JSON contents... };
```

The current `published-data.js` in this folder is already in that shape, so you can copy its first few lines and paste your JSON under them. `schedule-data.js` holds the same schedule as `DEFAULT_DATA`, which is the fallback when no published file has loaded. Keep the two in step if you edit by hand.

## Updating the schedule

1. Open `/admin.html` and unlock with the password.
2. Make your edits on the Schedule, Teams, or Officials tabs.
3. Go to the **Publish** tab and click **Download publish file**.
4. Replace `published-data.js` in this folder with the downloaded file.
5. Commit and push. Render redeploys automatically.

## Officials and pay

The Officials tab has an Arbiter number column. Type the number the Arbiter Sports assigning app gave each game, or paste a whole list into the import box and click Assign in schedule order. A pasted line can be the number alone, or the number plus the two officials separated by commas or tabs.

Below that is Individual official pay sheets. Set the pay per game, default $50, and the tab lists every official it found in the Official 1 and Official 2 columns with their match count, their Arbiter numbers, and their money total. Print sheet gives that one person a single page with their matches, the Arbiter numbers, and the total due. Print all official sheets puts every official on their own page in one print job.

Name matching is by exact spelling, ignoring case and extra spaces. If you type Jane Smith on one game and J. Smith on another, they become two sheets, so keep the spelling consistent.

## Invoices

The Invoices tab bills teams and anyone else connected to the event.

Invoice settings at the top apply to every invoice: organization name, address, email, phone, invoice prefix, default amount, default due date, payment instructions, and terms. Set these once.

Team invoices gives every team in the event a row with an invoice number, an amount, a paid checkbox, a date paid, and a note. Create missing invoices fills in one row per team at the default amount and numbers them in order. Print gives that team a single page. Print all team invoices prints every invoice in one job, one page per team. Print unpaid only does the same but skips anyone already marked paid. The line under the table shows how many teams are invoiced, how many are paid, and the billed, collected, and outstanding totals.

Custom invoices covers anything that is not a team entry fee: officials, field rentals, gate help. New invoice adds a card with bill-to, address, email, invoice number, date, due date, date paid, any number of line items with quantity and rate, and a note. Each card prints on its own page with a PAID stamp when the box is checked.

Invoice amounts stay private. The publish file and the share link both strip the invoice data, so teams and anyone with the public link never see what other teams were billed. The full backup from the Publish tab does include invoices, so keep that file to yourself.

## Printouts

Every printout is sized for letter paper. The board grid prints landscape, and the team and field lists print portrait. Use the print buttons on the public page or in the admin Print tab.

## Why a new published-data.js sometimes did not show up

Two things used to hide an uploaded schedule. Both are fixed now.

1. **The admin panel kept its own copy.** The admin board saved a draft in the
   browser and loaded that draft first, so an older draft would keep showing
   even after a newer `published-data.js` was uploaded. Every data file now
   carries a `rev` value. When the file on the server has a different `rev`
   than the saved draft, the draft is thrown away and the new file is loaded.
2. **Browser caching.** The script tags now include a version query such as
   `published-data.js?v=20270213r2`. Bump that string whenever you replace
   `published-data.js` so browsers fetch the new copy.

The Publish tab also stamps a fresh `rev` into the file it downloads, so a
normal publish through the admin needs no manual edits.
