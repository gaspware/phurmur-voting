const PAGE = 20
const isId = (text) => /^[1-9]\d{0,17}$/.test(text ?? '')
const STATUSES = ['planned', 'started', 'done', 'declined']

/** @param {import('../phurmur/src/extensions/api.ts').ExtensionApi} phurmur */
export default function (phurmur) {
  const { html, sql, t, tn } = phurmur
  const answers = new Set(phurmur.setting('answers'))
  const suggestions = new Set(phurmur.setting('suggestions'))

  phurmur.permission({ id: 'vote', label: 'Vote', scope: 'section', defaults: ['members', 'moderators'] })
  phurmur.permission({ id: 'status', label: 'Say what happens with a suggestion', scope: 'section', defaults: ['moderators'] })

  const statusName = (status) => ({ planned: t('Planned'), started: t('Being made'), done: t('Done'), declined: t('Declined') })[status]
  const statusTag = (status) => status && html`<span class="tag voting-${status}">${statusName(status)}</span>`
  const closed = (status) => status === 'done' || status === 'declined'
  const votable = (post, topic) => (post.number === 1 ? suggestions : answers).has(topic.sectionId)
  const statusOf = async (topicId) => (await sql`SELECT status FROM statuses WHERE topic_id = ${topicId}`)[0]?.status ?? null
  const mayVote = (post, topic, status, { member, can }) =>
    !!member && post.authorId !== member.id && !(post.number === 1 && closed(status)) && can('vote', topic.sectionId)

  phurmur.slot('post.footer', {
    prepare: async (posts, { topic, member }) => {
      const ids = posts.filter((p) => votable(p, topic)).map((p) => p.id)
      if (!ids.length) return null
      const [rows, status] = await Promise.all([
        sql`SELECT post_id, count(*)::int AS n, coalesce(bool_or(user_id = ${member?.id ?? null}), false) AS mine FROM votes WHERE post_id = ANY (${ids}::bigint[]) GROUP BY post_id`,
        statusOf(topic.id),
      ])
      return { votes: new Map(rows.map((r) => [r.post_id, r])), status }
    },
    render: (post, context, found) => {
      if (!found || !votable(post, context.topic)) return null
      const { n = 0, mine = false } = found.votes.get(post.id) ?? {}
      const count = tn('{n} vote', '{n} votes', n)
      if (!mayVote(post, context.topic, found.status, context)) return html`<p class="voting-count"><span aria-hidden="true">▲</span> ${count}</p>`
      return html`<form class="voting" method="post" action="${phurmur.url(post.id)}">
        <button name="vote" value="${mine ? 'no' : 'yes'}" aria-pressed="${mine ? 'true' : 'false'}" title="${mine ? t('Take your vote back') : post.number === 1 ? t('I want this too') : t('This helps')}"><span aria-hidden="true">▲</span> ${count}</button>
      </form>`
    },
  })

  phurmur.slot('topic.header', {
    render: async (topic, { can }) => {
      const parts = []
      if (suggestions.has(topic.sectionId)) {
        const status = await statusOf(topic.id)
        if (status) parts.push(html`<p>${statusTag(status)}</p>`)
        if (can('status', topic.sectionId)) {
          parts.push(html`<form class="row voting-status" method="post" action="${phurmur.url(`status/${topic.id}`)}">
            <label for="voting-status">${t('What happens with it')}</label>
            <select id="voting-status" name="status"><option value="">${t('Not decided')}</option>${STATUSES.map((s) => html`<option value="${s}"${s === status && html` selected`}>${statusName(s)}</option>`)}</select>
            <button class="button quiet">${t('Save')}</button>
          </form>`)
        }
      }
      if (answers.has(topic.sectionId) && topic.replyCount > 1) {
        const [best] = await sql`SELECT p.number, u.username, count(*)::int AS n FROM votes v JOIN public.posts p ON p.id = v.post_id LEFT JOIN public.users u ON u.id = p.author_id
          WHERE p.topic_id = ${topic.id} AND p.number > 1 AND p.state = 'shown' GROUP BY p.number, u.username ORDER BY n DESC, p.number LIMIT 1`
        if (best) parts.push(html`<p class="voting-best"><span aria-hidden="true">▲</span> <a href="${phurmur.topics.url(topic, best.number)}">${best.username ? t('The reply with the most votes, by {name}', { name: best.username }) : t('The reply with the most votes')}</a> (${best.n})</p>`)
      }
      return parts.length > 0 && html`${parts}`
    },
  })

  phurmur.slot('topic.row', {
    prepare: async (topics) => {
      const ids = topics.filter((x) => suggestions.has(x.sectionId)).map((x) => x.id)
      const rows = !ids.length ? [] : await sql`SELECT p.topic_id, s.status, (SELECT count(*)::int FROM votes v WHERE v.post_id = p.id) AS n
        FROM public.posts p LEFT JOIN statuses s ON s.topic_id = p.topic_id WHERE p.number = 1 AND p.topic_id = ANY (${ids}::bigint[])`
      return new Map(rows.map((r) => [r.topic_id, r]))
    },
    render: (topic, context, found) => {
      const r = found.get(topic.id)
      return r && html`<span class="tag" title="${tn('{n} vote', '{n} votes', r.n)}"><span aria-hidden="true">▲ ${r.n}</span><span class="unseen">${tn('{n} vote', '{n} votes', r.n)}</span></span>${statusTag(r.status)}`
    },
  })

  phurmur.slot('section.header', {
    render: (section) => suggestions.has(section.id) && html`<p><a class="button quiet" href="${phurmur.url('')}?section=${section.slug}"><span aria-hidden="true">▲</span> ${t('Sorted by votes')}</a></p>`,
  })

  // The suggestions, most wanted first

  const mostWanted = ({ sections, show = 'open', limit = PAGE, offset = 0 }) => sql`
    SELECT t.id, s.status, count(v.user_id)::int AS n, count(*) OVER ()::int AS total
    FROM public.topics t JOIN public.posts p ON p.topic_id = t.id AND p.number = 1 LEFT JOIN votes v ON v.post_id = p.id LEFT JOIN statuses s ON s.topic_id = t.id
    WHERE t.state = 'shown' AND t.section_id = ANY (${sections}::bigint[])
      AND ${show === 'open' ? sql`(s.status IS NULL OR s.status IN ('planned', 'started'))` : sql`s.status = ${show}`}
    GROUP BY t.id, s.status ORDER BY n DESC, t.id DESC LIMIT ${limit} OFFSET ${offset}`
  const visible = async (can) => (await phurmur.sections.list()).filter((s) => suggestions.has(s.id) && can('section.view', s.id))

  phurmur.route('GET', '', async ({ query, can }) => {
    const sections = await visible(can)
    const chosen = query.section && sections.find((s) => s.slug === query.section)
    if (!sections.length || (query.section && !chosen)) return null
    const show = STATUSES.includes(query.show) ? query.show : 'open'
    const page = /^[1-9]\d{0,4}$/.test(query.page ?? '') ? Number(query.page) : 1
    const rows = await mostWanted({ sections: (chosen ? [chosen] : sections).map((s) => s.id), show, offset: (page - 1) * PAGE })
    const topics = new Map((await phurmur.topics.list(rows.map((r) => r.id))).map((x) => [x.id, x]))
    const address = (change) => `${phurmur.url('')}?${new URLSearchParams(Object.entries({ section: chosen?.slug, show, ...change }).filter(([, v]) => v && v !== 'open'))}`
    return {
      title: chosen ? t('Most wanted in {section}', { section: chosen.name }) : t('Most wanted'),
      body: html`
        ${chosen && html`<p><a href="/s/${chosen.slug}">${t('Back to {section}', { section: chosen.name })}</a></p>`}
        <nav class="tabs" aria-label="${t('Show')}">${['open', ...STATUSES].map((s) => html`<a href="${address({ show: s })}"${s === show && html` aria-current="page"`}>${s === 'open' ? t('Open') : statusName(s)}</a>`)}</nav>
        ${rows.length ? html`<ul class="list">${rows.filter((r) => topics.has(r.id)).map((r) => {
          const topic = topics.get(r.id)
          return html`<li><span class="voting-number" title="${tn('{n} vote', '{n} votes', r.n)}"><span aria-hidden="true">▲</span><b>${r.n}</b></span><div><h2><a href="${phurmur.topics.url(topic)}">${topic.title}</a> ${statusTag(r.status)}</h2><p class="meta">${topic.author ?? t('Deleted member')} · ${phurmur.date(topic.createdAt)} · ${tn('{n} reply', '{n} replies', topic.replyCount)}</p></div></li>`
        })}</ul>` : html`<p>${t('Nothing here yet.')}</p>`}
        <p class="row">${page > 1 && html`<a href="${address({ page: page - 1 })}">${t('Previous')}</a>`}${(rows[0]?.total ?? 0) > page * PAGE && html`<a href="${address({ page: page + 1 })}">${t('Next')}</a>`}</p>`,
    }
  })

  phurmur.block({
    slug: 'wanted',
    name: 'Most wanted',
    description: 'The open suggestions with the most votes',
    schema: { fields: [
      { name: 'title', label: 'Title', type: 'text', default: 'Most wanted' },
      { name: 'limit', label: 'How many', type: 'number', default: 5, min: 1, max: 30 },
    ] },
    render: async ({ title, limit }, { can }) => {
      const sections = (await visible(can)).map((s) => s.id)
      const rows = sections.length ? await mostWanted({ sections, limit }) : []
      const topics = new Map((await phurmur.topics.list(rows.map((r) => r.id))).map((x) => [x.id, x]))
      return topics.size > 0 && html`<section class="panel">${title && html`<h2>${title}</h2>`}
        <ul class="lines">${rows.filter((r) => topics.has(r.id)).map((r) => html`<li class="voting-line"><span class="meta">▲ ${r.n}</span> <a href="${phurmur.topics.url(topics.get(r.id))}">${topics.get(r.id).title}</a></li>`)}</ul>
        <p><a href="${phurmur.url('')}">${t('All suggestions')}</a></p></section>`
    },
  })

  // Forms

  phurmur.route('POST', ':post', async ({ params, form, member, can }) => {
    const post = isId(params.post) ? await phurmur.posts.get(params.post) : null
    const topic = post && (await phurmur.topics.get(post.topicId))
    if (!topic || !can('section.view', topic.sectionId) || !votable(post, topic) || !mayVote(post, topic, await statusOf(topic.id), { member, can })) return null
    if (form.vote === 'yes') await sql`INSERT INTO votes (post_id, user_id) VALUES (${post.id}, ${member.id}) ON CONFLICT DO NOTHING`
    else await sql`DELETE FROM votes WHERE post_id = ${post.id} AND user_id = ${member.id}`
    return { redirect: phurmur.topics.url(topic, post.number) }
  })

  phurmur.route('POST', 'status/:topic', async ({ params, form, member, can }) => {
    const topic = isId(params.topic) ? await phurmur.topics.get(params.topic) : null
    const status = form.status || null
    if (!topic || !member || !suggestions.has(topic.sectionId) || !can('section.view', topic.sectionId) || !can('status', topic.sectionId) || (status && !STATUSES.includes(status))) return null
    if (status !== (await statusOf(topic.id))) {
      if (status) await sql`INSERT INTO statuses (topic_id, status) VALUES (${topic.id}, ${status}) ON CONFLICT (topic_id) DO UPDATE SET status = excluded.status, changed_at = now()`
      else await sql`DELETE FROM statuses WHERE topic_id = ${topic.id}`
      const post = (await phurmur.posts.first([topic.id])).get(topic.id)
      if (post) await phurmur.posts.moderated({ post, memberId: member.id, what: status ?? 'not decided' })
      if (status) await phurmur.jobs.add('tell', { topicId: topic.id, status, by: member.id })
    }
    return { redirect: phurmur.topics.url(topic) }
  })

  /** Tells the author and those who voted, unless it was changed again in the meantime. */
  phurmur.jobs.define('tell', async ({ topicId, status, by }) => {
    const topic = await phurmur.topics.get(topicId)
    if (!topic || (await statusOf(topicId)) !== status) return
    const people = await sql`SELECT author_id AS id FROM public.topics WHERE id = ${topicId} AND author_id IS NOT NULL
      UNION SELECT v.user_id FROM votes v JOIN public.posts p ON p.id = v.post_id WHERE p.topic_id = ${topicId} AND p.number = 1`
    for (const { id } of people) {
      if (id === by || !(await phurmur.members.can(id, 'section.view', topic.sectionId))) continue
      await phurmur.notify(id, () => ({ text: t('“{title}” is now: {status}', { title: topic.title, status: statusName(status) }), path: phurmur.topics.url(topic) }))
    }
  })

  phurmur.memberData({
    export: (member) => sql`SELECT post_id AS post, voted_at AS "votedAt" FROM votes WHERE user_id = ${member.id} ORDER BY voted_at`,
  })
}
