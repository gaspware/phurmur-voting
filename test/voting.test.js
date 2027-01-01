import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { language, start, texts } from './helpers.js'

let f, bo, cy, moe
before(async () => {
  f = await start()
  await f.sql`INSERT INTO sections (name, slug) VALUES ('Ideas', 'ideas'), ('Help', 'help')`
  await f.forum.permissions.load(f.sql)
  const id = Object.fromEntries((await f.sql`SELECT id, slug FROM sections`).map((s) => [s.slug, s.id]))
  await f.admin.post('/admin/extensions/voting/settings', { [`answers.${id.help}`]: 'yes', [`suggestions.${id.ideas}`]: 'yes' })
  ;[bo, cy, moe] = [await f.member('bo'), await f.member('cy'), await f.member('moe', 'Moderators')]
})
after(() => f.close())
const topicId = (path) => path.split('/')[2]
const postId = async (path, number) => (await f.sql`SELECT id FROM posts WHERE topic_id = ${topicId(path)} AND number = ${number}`)[0].id

test('votes on replies show the best one, and nobody votes for themselves', async () => {
  const topic = (await bo.post('/s/help/new', { title: 'How?', body: 'Text' })).location
  await cy.post(`/t/${topicId(topic)}/reply`, { body: 'Like this' })
  await moe.post(`/t/${topicId(topic)}/reply`, { body: 'Or that' })
  const [first, second, third] = [await postId(topic, 1), await postId(topic, 2), await postId(topic, 3)]
  assert.equal((await cy.post(`/x/voting/${second}`, { vote: 'yes' })).status, 404)
  assert.equal((await cy.post(`/x/voting/${first}`, { vote: 'yes' })).status, 404)
  assert.equal((await f.visitor().post(`/x/voting/${second}`, { vote: 'yes' })).status, 404)
  assert.equal((await bo.post(`/x/voting/${third}`, { vote: 'yes' })).location, `${topic}#post-3`)
  await bo.post(`/x/voting/${third}`, { vote: 'yes' })
  let page = (await f.visitor().get(topic)).text
  assert.match(page, /most votes, by moe<\/a> \(1\)/)
  assert.match(page, /1 vote</)
  await bo.post(`/x/voting/${third}`, { vote: 'no' })
  page = (await bo.get(topic)).text
  assert.doesNotMatch(page, /most votes/)
  assert.equal(page.match(/aria-pressed="false" title="This helps"/g).length, 2)
  assert.deepEqual(f.errors, [])
})

test('suggestions are sorted by votes and get a status', async () => {
  const one = (await bo.post('/s/ideas/new', { title: 'Blue theme', body: 'Text' })).location
  const two = (await bo.post('/s/ideas/new', { title: 'Green theme', body: 'Text' })).location
  await cy.post(`/x/voting/${await postId(one, 1)}`, { vote: 'yes' })
  assert.match((await cy.get('/s/ideas')).text, /x\/voting\/\?section=ideas/)
  assert.match((await cy.get('/s/ideas')).text, /▲ 1/)
  const list = (await f.visitor().get('/x/voting/?section=ideas')).text
  assert.ok(list.indexOf('Blue theme') < list.indexOf('Green theme') && list.includes('Green theme'))
  assert.equal((await cy.get('/x/voting/?section=help')).status, 404)

  assert.doesNotMatch((await bo.get(one)).text, /What happens with it/)
  assert.equal((await bo.post(`/x/voting/status/${topicId(one)}`, { status: 'done' })).status, 404)
  assert.equal((await moe.post(`/x/voting/status/${topicId(one)}`, { status: 'wrong' })).status, 404)
  assert.equal((await moe.post(`/x/voting/status/${topicId(one)}`, { status: 'done' })).status, 303)
  await f.forum.jobs.run()
  for (const who of [bo, cy]) assert.match((await who.get('/notifications')).text, /“Blue theme” is now: Done/)
  assert.doesNotMatch((await cy.get('/x/voting/')).text, /Blue theme/)
  assert.match((await cy.get('/x/voting/?show=done')).text, /Blue theme/)
  assert.match((await moe.get('/moderation/log')).text, /Voting: done/)
  assert.equal((await cy.post(`/x/voting/${await postId(one, 1)}`, { vote: 'no' })).status, 404)
  assert.equal((await moe.post(`/x/voting/status/${topicId(two)}`, { status: '' })).status, 303)
  assert.deepEqual(f.errors, [])
})

test('hidden sections stay hidden', async () => {
  const [{ id }] = await f.sql`SELECT id FROM sections WHERE slug = 'ideas'`
  const [{ id: members }] = await f.sql`SELECT id FROM groups WHERE system = 'members'`
  await f.sql`INSERT INTO permissions (group_id, section_id, permission, allowed) VALUES (${members}, ${id}, 'section.view', false)`
  await f.forum.permissions.load(f.sql)
  const [post] = await f.sql`SELECT p.id FROM posts p JOIN topics t ON t.id = p.topic_id WHERE t.title = 'Green theme' AND p.number = 1`
  assert.equal((await cy.get('/x/voting/')).status, 404)
  assert.equal((await cy.post(`/x/voting/${post.id}`, { vote: 'yes' })).status, 404)
})

test('every text is in Norwegian', () => {
  assert.deepEqual(texts().filter((text) => !(text in language('nb'))), [])
})
