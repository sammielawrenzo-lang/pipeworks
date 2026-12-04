const app = (id, name, mark, color, detail) => ({ id, name, mark, color, detail });

export const actions = {
  schedule: { title: 'Run on a schedule', role: 'Input', field: { label: 'Cron schedule (UTC)', sample: '0 9 * * 1' }, apps: [
    app('vercel-cron', 'Vercel Cron', 'C', 'green', 'Trigger a server run on a recurring schedule'),
    app('manual-trigger', 'Manual trigger', '▶', 'gray', 'Start the workflow from the generated app'),
  ] },
  calendar: { title: 'Read calendar', role: 'Input', apps: [
    app('gcal', 'Google Calendar', '31', 'blue', 'Import events and busy blocks'),
    app('outlook', 'Outlook Calendar', 'O', 'sky', 'Read work or school events'),
    app('ical', 'iCal feed', 'iC', 'pink', 'Read a portable calendar feed'),
    app('ical-import', 'Imported calendar', 'IC', 'blue', 'Read events from your imported calendar file'),
  ] },
  tasks: { title: 'Collect tasks', role: 'Input', apps: [
    app('todoist', 'Todoist', '✓', 'red', 'Read tasks with priorities'),
    app('notion', 'Notion', 'N', 'gray', 'Use a task database'),
    app('trello', 'Trello', 'T', 'blue', 'Collect cards from a board'),
    app('csv-import', 'Imported tasks', 'CSV', 'green', 'Read tasks from your imported CSV file'),
  ] },
  feeds: { title: 'Read news feeds', role: 'Input', apps: [
    app('rss', 'RSS feeds', '◔', 'orange', 'Combine published feeds'),
    app('feedly', 'Feedly', 'F', 'green', 'Read from a saved collection'),
  ] },
  inbox: { title: 'Read incoming requests', role: 'Input', apps: [
    app('gmail', 'Gmail', 'M', 'red', 'Read sample inbox messages'),
    app('forms', 'Google Forms', 'F', 'purple', 'Read submitted form responses'),
  ] },
  weather: { title: 'Check the weather', role: 'Input', apps: [
    app('openmeteo', 'Open-Meteo', '☀', 'sky', 'Read a daily forecast'),
    app('weatherapi', 'WeatherAPI', 'W', 'blue', 'Read a sample city forecast'),
  ] },
  manual: { title: 'Use the workflow brief', role: 'Input', apps: [
    app('manual-input', 'Manual input', 'M', 'gray', 'Pass the original brief into the pipe'),
    app('webhook', 'Webhook', 'W', 'purple', 'Read a sample incoming request'),
  ] },
  plan: { title: 'Find open time slots', role: 'Logic', apps: [
    app('planner', 'Pipeworks Scheduler', '◷', 'green', 'Fit priority tasks into free time'),
    app('motion', 'Motion', 'M', 'purple', 'Simulate scheduling with a buffer'),
  ] },
  filter: { title: 'Filter items', role: 'Logic', field: { label: 'Keep items containing', sample: 'e.g. AI' }, apps: [
    app('filter', 'Pipeworks Filter', '≡', 'green', 'Match keywords in item titles'),
    app('zapier', 'Zapier Filter', 'Z', 'orange', 'Simulate the same condition in Zapier'),
  ] },
  digest: { title: 'Build a digest', role: 'Logic', apps: [
    app('digest', 'Pipeworks Digest', '≡', 'green', 'Summarize up to three items'),
    app('formatter', 'Zapier Formatter', 'Z', 'orange', 'Format up to five items'),
  ] },
  save: { title: 'Save items', role: 'Output', apps: [
    app('sheets', 'Google Sheets', '▤', 'green', 'Preview rows in a spreadsheet'),
    app('notion', 'Notion', 'N', 'gray', 'Preview database entries'),
    app('todoist', 'Todoist', '✓', 'red', 'Preview new to-do items'),
    app('trello', 'Trello', 'T', 'blue', 'Preview new board cards'),
  ] },
  writeCalendar: { title: 'Add blocks to calendar', role: 'Output', apps: [
    app('gcal', 'Google Calendar', '31', 'blue', 'Preview new calendar events'),
    app('outlook', 'Outlook Calendar', 'O', 'sky', 'Preview new calendar appointments'),
  ] },
  notify: { title: 'Send a summary', role: 'Output', field: { label: 'Recipient or channel', sample: 'e.g. #daily-plan' }, apps: [
    app('slack', 'Slack', '#', 'purple', 'Preview a channel message'),
    app('gmail', 'Gmail', 'M', 'red', 'Preview an email'),
    app('discord', 'Discord', 'D', 'blue', 'Preview a channel post'),
  ] },
};

export const examples = {
  planner: 'Every weekday, check my calendar and to-do list, find time for my top tasks, then send me a summary on Slack.',
  digest: 'Read tech news from RSS, build a short digest, then email it to me.',
  capture: 'Read new requests from Gmail, then save them as tasks in Notion.',
};

const aliases = {
  'vercel-cron': /every|daily|weekly|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday/i,
  'manual-trigger': /manual|on demand/i,
  gcal: /google calendar/i, outlook: /outlook/i, ical: /\b(ical|ics)\b/i,
  todoist: /todoist/i, notion: /notion/i, trello: /trello/i, feedly: /feedly/i,
  gmail: /gmail|\bemail\b/i, forms: /google forms|\bform responses\b/i,
  weatherapi: /weatherapi/i, motion: /\bmotion\b/i, slack: /slack/i,
  discord: /discord/i, sheets: /sheets|spreadsheet/i, zapier: /zapier/i,
  formatter: /zapier/i, webhook: /webhook/i,
};

export function makeStep(type, service = actions[type].apps[0].id, setting = '') {
  return { id: crypto.randomUUID(), type, title: actions[type].title, service, setting };
}

function chooseService(type, brief) {
  const { apps } = actions[type];
  const matches = apps.flatMap(option => {
    const alias = aliases[option.id];
    if (!alias) return [];
    const index = brief.search(alias);
    return index === -1 ? [] : [{ id: option.id, index }];
  });
  matches.sort((a, b) => a.index - b.index);
  return matches[0]?.id ?? apps[0].id;
}

export function draftPipeline(brief) {
  const saving = /\b(save|store|log|record|export|capture|archive)\b/.test(brief.toLowerCase());
  const outputStart = brief.search(/\b(?:send|notify|post|save|store|export|email (?:it|me|a|the)|(?:add|write|put|push)\b[^.!?]{0,40}\bcalendar)\b/i);
  const source = outputStart > 0 ? brief.slice(0, outputStart) : brief;
  const destination = outputStart > 0 ? brief.slice(outputStart) : brief;
  const planner = /\b(schedule planner|day planner|daily planner|plan (?:my |the )?(?:day|schedule)|(?:make|create|build) (?:a |my |the )?(?:daily )?schedule|time[- ]?block|find (?:time|room|open|available|free)|open time slots|fit .*tasks|schedule (?:my |the )?tasks)\b/i.test(brief);
  const calendarOutput = /\b(?:add|create|write|put|push|save|block)\b[^.!?]{0,55}\b(?:on|to|in|into)\b[^.!?]{0,30}\bcalendar\b/i.test(destination);
  const calendarInput = /\b(?:read|check|pull|import|look at|from)\b[^.!?]{0,45}\bcalendar\b/i.test(source)
    || (/\b(calendar|iCal)\b/i.test(source) && !calendarOutput);
  const taskInput = /\b(to[- ]?do(?: list)?|tasks|assignments|todoist|trello)\b/i.test(source)
    && (!saving || /\b(?:from|read|collect|check|pull|import)\b/i.test(source));
  const hasFeed = /\b(rss|news|feedly|feeds?|headlines|articles)\b/i.test(source);
  const hasInbox = /\b(inbox|email|mailbox|requests?|submissions?|google forms|form responses|gmail)\b/i.test(source)
    && !(source === destination && /\b(?:send|notify|post|message|email)\b[^.!?]{0,40}\bgmail\b/i.test(source));
  const notify = /\b(send|notify|remind|post|text me|email (?:it|me|a|the)|message me|slack|discord)\b/i.test(destination);
  const channel = destination.match(/(?:^|\s)(#[a-z0-9_-]+|[\w.+-]+@[\w.-]+\.[a-z]{2,})(?=\s|[.!?,;]|$)/i)?.[1] ?? '';
  const keyword = brief.match(/\b(?:containing|matching|with the keyword)\s+["']?([^"',.!?]+?)(?=\s+(?:then|and then|and send|and post|and save)\b|["',.!?]|$)/i)?.[1]?.trim() ?? '';
  const types = [];
  const scheduled = /\b(every|daily|weekly|each (?:weekday|week|month))\b/i.test(brief);
  const cron = /\bevery monday\b/i.test(brief) ? '0 9 * * 1'
    : /\bevery tuesday\b/i.test(brief) ? '0 9 * * 2'
      : /\bevery wednesday\b/i.test(brief) ? '0 9 * * 3'
        : /\bevery thursday\b/i.test(brief) ? '0 9 * * 4'
          : /\bevery friday\b/i.test(brief) ? '0 9 * * 5'
            : /\bevery weekday\b/i.test(brief) ? '0 9 * * 1-5'
              : /\b(?:daily|every day)\b/i.test(brief) ? '0 9 * * *'
                : '0 9 * * 1';
  if (scheduled) types.push(['schedule', brief, cron]);
  if (calendarInput || planner) types.push(['calendar', source]);
  if (taskInput || planner) types.push(['tasks', source]);
  if (hasFeed) types.push(['feeds', source]);
  if (hasInbox) types.push(['inbox', source]);
  if (/\b(weather|forecast|rain chance)\b/i.test(source)) types.push(['weather', source]);
  const recognized = types.length > 0 || planner || notify || saving || calendarOutput || keyword;
  if (!types.length) types.push(['manual', source]);
  if (/\bfilter\b/i.test(brief) || keyword) types.push(['filter', brief, keyword]);
  if (planner) types.push(['plan', brief]);
  if (/\b(digest|summari[sz]e)\b/i.test(brief)) types.push(['digest', brief]);
  if (calendarOutput) types.push(['writeCalendar', destination]);
  if (saving && !calendarOutput) types.push(['save', destination]);
  if (notify) types.push(['notify', destination, channel]);
  return {
    recognized: Boolean(recognized || types.length > 1),
    steps: types.map(([type, context, setting]) => makeStep(type, chooseService(type, context), setting)),
  };
}

const calendarFixtures = {
  gcal: [{ title: 'Team stand-up', start: 540, end: 570 }, { title: 'Project review', start: 660, end: 720 }, { title: 'Office hours', start: 870, end: 930 }],
  outlook: [{ title: 'Team sync', start: 570, end: 630 }, { title: 'Advisor meeting', start: 780, end: 840 }],
  ical: [{ title: 'Class', start: 600, end: 675 }, { title: 'Lab', start: 810, end: 900 }],
};
const taskFixtures = {
  todoist: [{ title: 'Finish project outline', duration: 60 }, { title: 'Review lecture notes', duration: 45 }, { title: 'Reply to project team', duration: 30 }],
  notion: [{ title: 'Draft research notes', duration: 90 }, { title: 'Update the project board', duration: 30 }],
  trello: [{ title: 'Review prototype', duration: 60 }, { title: 'Triage cards', duration: 30 }],
};
const feedFixtures = {
  rss: ['What small language models can do', 'AI study tools compared', 'A guide to building better workflows'],
  feedly: ['This week in open-source AI', 'How browser automation is changing', 'A practical introduction to local-first apps'],
};
const inboxFixtures = {
  gmail: ['Review the workshop outline', 'Send feedback on the prototype', 'Pick a time for the planning call'],
  forms: ['Book a lab tour', 'Request access to the study group', 'Suggest a workshop topic'],
};

function time(minutes) {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

function linesFor(items) {
  return items.map(item => {
    if (item.start !== undefined) return `${time(item.start)}–${time(item.end)} · ${item.title}`;
    if (item.duration !== undefined) return `${item.title} · ${item.duration} min`;
    return item.title;
  });
}

function findSlots(tasks, events, buffer) {
  const occupied = [...events, { start: 720, end: 780 }];
  const blocks = [];
  const remaining = [];
  for (const task of tasks) {
    let start = 540;
    for (const event of [...occupied, ...blocks].sort((a, b) => a.start - b.start)) {
      if (start + task.duration + buffer <= event.start) break;
      start = Math.max(start, event.end + buffer);
    }
    if (start + task.duration <= 1020) {
      blocks.push({ title: task.title, start, end: start + task.duration });
    } else {
      remaining.push(task.title);
    }
  }
  return { blocks: blocks.sort((a, b) => a.start - b.start), remaining };
}

export function simulate(steps, brief) {
  const state = { events: null, tasks: null, blocks: null, items: [], digest: null };
  return steps.map(step => {
    const integration = actions[step.type].apps.find(option => option.id === step.service);
    const service = integration.name;
    const report = (message, lines = [], warning = false) => ({ title: step.title, service, message, lines, warning });
    const replace = items => {
      state.items = items;
      state.digest = null;
    };
    switch (step.type) {
      case 'calendar':
        state.events = calendarFixtures[step.service] || calendarFixtures.gcal;
        replace(state.events);
        return report(`Read ${state.events.length} sample events`, linesFor(state.events));
      case 'schedule':
        return report('Recurring schedule preview only', [`Cron: ${step.setting || '0 9 * * 1'} UTC · not activated`]);
      case 'tasks':
        state.tasks = taskFixtures[step.service] || taskFixtures.todoist;
        replace(state.tasks);
        return report(`Collected ${state.tasks.length} sample tasks`, linesFor(state.tasks));
      case 'feeds':
      case 'inbox': {
        const fixture = step.type === 'feeds' ? feedFixtures : inboxFixtures;
        replace((fixture[step.service] || Object.values(fixture)[0]).map(title => ({ title })));
        return report(`Read ${state.items.length} sample items`, linesFor(state.items));
      }
      case 'weather':
        replace([{ title: step.service === 'openmeteo' ? 'Madison, SD · 54°F · Clear' : 'Madison, SD · 53°F · Partly cloudy' }]);
        return report('Read one sample forecast', linesFor(state.items));
      case 'manual':
        replace([{ title: step.service === 'webhook' ? `Sample request · ${brief}` : brief }]);
        return report('Loaded the workflow brief', linesFor(state.items));
      case 'plan': {
        if (!state.events || !state.tasks) return report('Planner needs a calendar step and a task step above it.', [], true);
        const { blocks, remaining } = findSlots(state.tasks, state.events, step.service === 'motion' ? 10 : 0);
        state.blocks = blocks;
        replace(blocks);
        return report(`Scheduled ${blocks.length} of ${state.tasks.length} tasks in a sample 9 AM–5 PM day`, [
          ...linesFor(blocks), ...remaining.map(title => `Unscheduled · ${title}`),
        ], remaining.length > 0);
      }
      case 'filter': {
        const term = step.setting.trim().toLowerCase();
        if (!term) return report('Filter skipped. Enter a keyword in the step editor.', [], true);
        const count = state.items.length;
        const filtered = state.items.filter(item => item.title.toLowerCase().includes(term));
        if (state.items === state.tasks) state.tasks = filtered;
        if (state.items === state.blocks) state.blocks = filtered;
        replace(filtered);
        return report(`Kept ${state.items.length} of ${count} items`, linesFor(state.items));
      }
      case 'digest':
        state.digest = linesFor(state.items.slice(0, step.service === 'formatter' ? 5 : 3));
        return report(`Prepared a digest with ${state.digest.length} items`, state.digest);
      case 'save':
        if (!state.items.length) return report(`No items available to save in ${service}.`, [], true);
        return report(`Would save ${state.items.length} items in ${service}`, linesFor(state.items));
      case 'writeCalendar':
        if (!state.blocks?.length) return report('This step needs scheduled time blocks from a planner above it.', [], true);
        return report(`Would add ${state.blocks.length} events to ${service}`, linesFor(state.blocks));
      case 'notify': {
        const lines = state.digest ?? linesFor(state.items);
        if (!lines.length) return report(`No items available to send via ${service}.`, [], true);
        const recipient = step.setting.trim();
        return report(`Would send a summary via ${service}${recipient ? ` to ${recipient}` : ''}`, lines);
      }
    }
  });
}
