# Staff timesheet + restaurant menu for Vercel

## Pages
| Address | What it is |
|---|---|
| `/` (index.html) | Staff timesheet: login, check in/out, reports |
| `/menu.html` | Customer menu: browse, order, review. Add `?table=5` to fill in the table number |
| `/reception.html` | Reception: see who ordered, change order status, edit the menu, read reviews, print table QR codes |

## Files
- `index.html`, `menu.html`, `reception.html`, `shared.css`, `local-api.js` – the pages (`local-api.js` lets menu.html and reception.html work as a demo when opened as a file on your computer)
- `api/timesheet.js` – server part for the timesheet
- `api/menu.js` – server part for the menu, orders and reviews
- `package.json`

Upload ALL of these (keep the `api` folder as a folder) to the same project.

## Set up (about 10 minutes, once)
1. Put these files in your project and deploy to Vercel again.
2. In Vercel open your project, go to **Storage** (or **Marketplace**), add **Upstash Redis** (free plan) and connect it to this project.
3. In **Settings > Environment Variables** add `SETUP_KEY` with a secret word you choose (8+ characters). Keep it safe.
4. Redeploy.
5. Test the server part: open `https://YOUR-SITE.vercel.app/api/menu`. You should see `{"error":"Use POST."}`.

## First use of the menu
1. Open `/reception.html`, create the reception login (needs the setup key).
2. Menu tab, top box: change the page title and tagline, and upload a header picture or logo (press Save title after typing). Below it: add dishes, press Edit to change a dish name, price or description, and press Add photo, Change photo or Remove photo next to a dish. Photos are shrunk automatically. Customers see changes after they reload the menu page.
3. Table QR codes tab: choose the number of tables and print the codes. Each code opens the menu with the table number filled in.
4. Customers scan, order with their name and phone, and reception sees who ordered on the Orders tab. The Orders tab refreshes by itself and beeps for a new order.
5. Press **Print** on any order to print a ticket (restaurant name, order number, customer, phone, table, dishes, total, note). It is sized for a 72 mm receipt printer but works on normal paper too.
6. When you press Complete on an order, the customer's menu page asks them to rate each dish they ordered. A cancelled order does not ask for reviews.

## Try it first (demo)
Double-click `reception.html` or `menu.html` on your computer (use Chrome or Edge). They open in demo mode: you create a reception username and password, upload photos and place test orders. Everything stays in that one browser, so customers on other phones cannot see it. Put the files on Vercel for real orders.

## Forgot a password?
Press "Forgot password?" on the login screen and enter the setup key.

Optional setting: `TIMEZONE` (default `Asia/Phnom_Penh`).
