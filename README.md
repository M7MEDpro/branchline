# Branchline

An automation platform. You draw the steps, watch the data travel along them, and when a step fails you carry on from that step instead of starting again. React, TypeScript, Node and Postgres.

[![Watch the promo](media/preview.webp)](media/promo.mp4)

[Watch the full promo, with sound](media/promo.mp4)

![Branchline](media/cover.png)

## What's in it

- A canvas where a line of steps is drawn like a railway. Drag a track out to add a step, or press the track between two cards to put one there.
- Runs you can watch. A carriage takes the data from step to step, stops short of a red signal, and goes on when it turns green.
- Carrying on from a failed step. What was already done stays done, so the customer doesn't get the email twice.
- An honest third answer. If the connection drops while something is being sent, nobody can know whether it arrived. Branchline doesn't send it again by itself. It stops and asks you.
- Data picked from a list. Values from earlier steps drop into a text box as chips, so there is nothing to spell.
- Ten kinds of step: webhook, schedule, by hand, web request, email, sheet row, Slack message, only if, prepare data and wait.
- Undo and redo, unsaved changes that survive a look at another page, and a warning when somebody else saved the same line first.
- Works by keyboard, at 320 pixels wide, with storage blocked, and calmly for people who ask for less motion. On a phone the line runs downwards.

## Running it

```
npm install
npm run dev
```

That is the demo. Everything runs in the browser, with three lines to try. To see a line fail, open Trial apps, then Courier, and switch it to Down.

## With the real server

```
npm start
```

Then open http://localhost:4280. Now webhooks and schedules are real, web requests leave from the server, and everything is kept in a Postgres database in the `data` folder. It is [PGlite](https://pglite.dev), so there is nothing else to install.

Each line that starts with a webhook shows its address. Send it JSON:

```
curl -d @order.json http://localhost:4280/hook/<the line's key>
```

`PORT`, `HOST` and `BRANCHLINE_DATA` change the port, the address it listens on and the folder. There is no login. By default it only answers this machine, so put it behind something that asks who you are before you open it to others.

## How it avoids doing things twice

One engine in `src/engine` runs in both places. It is plain TypeScript with no dependencies, and the browser and the server each give it a clock, a way to call the web, and a place to save.

A run is saved before and after every step. When a step writes something, the thing it did and the word "done" are saved in one transaction, under a key made of the run and the step. The key is unique in the database, so the same step of the same run can't leave two emails.

A request to somebody else's service can't be part of that transaction, so it is handled by what is known:

- The service answered with an error on its side, or never picked up. It is tried again after 2 seconds, then after 6. All the tries carry the same `Idempotency-Key`.
- The service said the request is wrong. It stops at once, because sending it again won't help.
- It was sent, and then the connection dropped or the server lost power. A request that only reads is repeated. Anything else stops and asks.

A webhook that is delivered twice with the same `Idempotency-Key`, Shopify or GitHub delivery id starts one run.

A run keeps the version of the line it started with. If you mend the line while a run is stopped, the rest of that run uses the mended one, as long as the steps already done are still in it.

## Tests

```
npm test
```

The engine is run with the power cut before and after every single save, and has to finish with nothing done twice. The server is tested with real sockets: ten copies of a webhook at once, a service that hangs up in the middle, two people saving at once, and the process killed while it is sending.

`film/check.mjs` walks the running app through eight widths, contrast, the keyboard, a courier that is down, two tabs at once, broken storage and reduced motion. `film/check-server.mjs` does the same for the server, with a webhook from outside.

## Good to know

- Email, sheets and Slack are trial versions. What they would send lands in Trial apps, and nothing goes to anybody. There is no Gmail, Google or Slack sign-in.
- The courier and the warehouse are made up, and so are the shop, its orders and its customers.
- In the browser demo, a web request can only reach services that allow it from a page. The server has no such limit.
- No loops, no code steps, no accounts and no teams.
- Checked in Chrome, on a desktop and at phone sizes. Not yet in Safari or on a real phone. The server has run on Windows with Node 26.

## Credits

The typeface is Hanken Grotesk, under the Open Font License. Icons from Lucide.

`film/` holds the scripts that recorded the promo from the real app, frame by frame.
