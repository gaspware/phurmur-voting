# Voting for Phurmur

Members vote for the best answers, and for the suggestions they want most. An official extension for [Phurmur](https://github.com/gaspware/phurmur) 0.15 or newer, in English and Norwegian.

- **Answers:** members vote on replies in the sections you choose. The reply with the most votes gets a link at the top of the topic.
- **Suggestions:** members vote on topics in the sections you choose. They get a page sorted by votes at `/x/voting/`. Moderators say whether a suggestion is planned, being made, done or declined, and everyone who voted gets a notification.
- The block **Most wanted** shows the open suggestions with the most votes.

Choose the sections on the page of the extension under **Admin → Extensions**. Votes only go up, and nobody votes for their own posts. Who votes and who decides are permissions under **Admin → Groups**. It works beside **Marked answers**, which comes with Phurmur.

## Installing

Install the zip from a release under **Admin → Extensions**, and turn it on. To make the zip yourself, run `npm run pack`.

## Working on it

There is nothing to build and there are no packages to install. The tests run in a real Phurmur, so put a copy of its repository beside this one, run `npm ci` there, and start PostgreSQL as its README says. Then run `npm test` here. `PHURMUR_DIR` is for a copy somewhere else.

A new version needs its number in `phurmur.json` and a tag such as `v1.0.1`, which makes the release. Never change a file in `migrations/` that has been released.

Licence: [MPL 2.0](LICENSE).
