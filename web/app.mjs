import {downloadAndroidHtml} from './android-export.mjs';
import {mountResearch} from './research-ui.mjs';
import { actions, draftPipeline, examples, makeStep, simulate } from './model.mjs';
import { projectZip } from './generator.mjs';
import { executeWorkflow,defaultInputs } from './runtime.mjs';
import { exportProject } from './export.mjs';
import { importOptions,resolveConnectorInputs } from './connectors.mjs';
import { getConnectionRecords,mountConnections } from './connections-ui.mjs';

const byId = id => document.getElementById(id);
const nodeLayer = byId('node-layer');
const pipeLayer = byId('pipe-layer');
const stage = byId('graph-stage');
const inspector = byId('inspector');
const brief = byId('brief');
const storageKey = 'pipeworks-graph-v2';
const resultId = 'result-summary';
const nodeWidth = 222;
const resultWidth = 270;
const stageWidth = 820;
const stageHeight = 700;

const colors = {
  blue: ['#e7effe', '#2456a1'],
  sky: ['#e0eff8', '#245977'],
  green: ['#e4efda', '#365a2b'],
  red: ['#fce9e4', '#9d3d31'],
  purple: ['#efe8f7', '#623b74'],
  gray: ['#eaece8', '#37413b'],
  orange: ['#faedde', '#8b4a15'],
  pink: ['#fae8ee', '#893552'],
};

const paletteGroups = [
  { label: 'Inputs', types: ['schedule', 'calendar', 'tasks', 'feeds', 'inbox', 'weather'] },
  { label: 'Logic', types: ['plan', 'filter', 'digest'] },
  { label: 'Outputs', types: ['notify', 'save', 'writeCalendar'] },
];

const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const edge = (from, to) => ({ id: crypto.randomUUID(), from, to });

function appFor(node) {
  return node.candidates?.find(option => option.id === node.service) || actions[node.type]?.apps.find(option => option.id === node.service);
}

function registerCandidates(graph) {
  for(const node of graph?.nodes || []) for(const candidate of node.candidates || []) {
    if(actions[node.type] && !actions[node.type].apps.some(a=>a.id===candidate.id)) actions[node.type].apps.push(candidate);
  }
}

function researchedGraph(plan,value) {
  const graph=graphFromBrief(value).graph;
  graph.title=plan.title; graph.research=plan;
  graph.nodes=plan.steps.map(step=>{
    const candidates=step.candidates.map((c,i)=>({...c,id:'researched-'+crypto.randomUUID(),mark:c.name.slice(0,1),color:['green','blue','purple'][i],detail:c.reason}));
    return {...makeStep(step.type),title:step.title,setting:step.setting,purpose:step.purpose,candidates,service:candidates[0].id,x:0,y:0};
  });
  graph.nodes.push(resultNode()); registerCandidates(graph); applyLayout(graph);
  const inputs=graph.nodes.filter(n=>n.type!=='result'&&actions[n.type].role==='Input');
  const rest=graph.nodes.filter(n=>n.type!=='result'&&actions[n.type].role!=='Input');
  graph.edges=inputs.map(n=>edge(n.id,rest[0]?.id||resultId));
  rest.forEach((n,i)=>graph.edges.push(edge(n.id,rest[i+1]?.id||resultId)));
  return graph;
}

function resultNode() {
  return {
    id: resultId,
    type: 'result',
    title: 'Result summary',
    service: 'Preview',
    setting: '',
    x: 335,
    y: 486,
  };
}

function titleFromBrief(value) {
  if (/\b(plan|schedule|calendar).*\b(day|tasks?)\b|\bday planner\b/i.test(value)) return 'Day planner';
  if (/\b(news|rss|digest|feedly)\b/i.test(value)) return 'News digest';
  if (/\b(inbox|requests?|capture)\b/i.test(value)) return 'Task inbox';
  const words = value.trim().replace(/[.!?].*$/, '').split(/\s+/).slice(0, 4);
  return words.length ? words.join(' ').replace(/^./, letter => letter.toUpperCase()) : 'Untitled workflow';
}

function graphFromBrief(value) {
  const { steps, recognized } = draftPipeline(value);
  const nodes = steps.map(step => ({ ...step, x: 0, y: 0 }));
  nodes.push(resultNode());
  const graph = {
    title: titleFromBrief(value),
    brief: value,
    builtBrief: value,
    nodes,
    edges: [],
    resultData: null,
  };
  applyLayout(graph);

  const workNodes = graph.nodes.filter(node => node.type !== 'result');
  const inputs = workNodes.filter(node => actions[node.type].role === 'Input');
  const downstream = workNodes.filter(node => actions[node.type].role !== 'Input');
  if (downstream.length) {
    for (const input of inputs) graph.edges.push(edge(input.id, downstream[0].id));
    for (let index = 0; index < downstream.length - 1; index += 1) {
      graph.edges.push(edge(downstream[index].id, downstream[index + 1].id));
    }
    graph.edges.push(edge(downstream.at(-1).id, resultId));
    const lastLogic = [...downstream].reverse().find(node => actions[node.type].role === 'Logic');
    const lastNode = downstream.at(-1);
    if (lastLogic && lastLogic.id !== lastNode.id) graph.edges.push(edge(lastLogic.id, resultId));
  } else {
    for (const input of inputs) graph.edges.push(edge(input.id, resultId));
  }
  return { graph, recognized };
}

function applyLayout(target = state) {
  const columns = {
    Input: target.nodes.filter(node => node.type !== 'result' && actions[node.type].role === 'Input'),
    Logic: target.nodes.filter(node => node.type !== 'result' && actions[node.type].role === 'Logic'),
    Output: target.nodes.filter(node => node.type !== 'result' && actions[node.type].role === 'Output'),
  };
  const x = { Input: 48, Logic: 335, Output: 555 };
  for (const [role, nodes] of Object.entries(columns)) {
    const spacing = Math.min(170, 470 / Math.max(nodes.length - 1, 1));
    const blockHeight = spacing * (nodes.length - 1);
    const startY = Math.max(65, 270 - blockHeight / 2);
    nodes.forEach((node, index) => {
      node.x = x[role];
      node.y = Math.round(startY + index * spacing);
    });
  }
  const result = target.nodes.find(node => node.id === resultId);
  if (result) {
    result.x = 335;
    result.y = 486;
  }
}

function validGraph(value) {
  if (!value || typeof value.brief !== 'string' || typeof value.builtBrief !== 'string') return false;
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return false;
  const ids = new Set(value.nodes.map(node => node.id));
  const nodesValid = value.nodes.every(node => (
    typeof node.id === 'string'
    && typeof node.title === 'string'
    && Number.isFinite(node.x)
    && Number.isFinite(node.y)
    && (node.type === 'result' || (
      Object.hasOwn(actions, node.type)
      && actions[node.type].apps.some(option => option.id === node.service)
      && typeof node.setting === 'string'
    ))
  ));
  return nodesValid
    && ids.has(resultId)
    && value.edges.every(item => ids.has(item.from) && ids.has(item.to) && item.from !== item.to);
}

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    registerCandidates(saved);
    if (validGraph(saved)) return saved;
  } catch {
    // A fresh example is used when local storage is unavailable or incomplete.
  }
  return graphFromBrief(examples.planner).graph;
}

const state = readState();
let selectedId = state.nodes.find(node => node.id !== resultId)?.id ?? resultId;
let connectingFrom = null;
let runningNode = null;
let runningEdge = null;
let runTrace = {};
let saveTimer;
let currentPage = location.hash.slice(1) || 'describe';
let currentProject;
let currentFile = 'index.html';
brief.value = state.brief;

function saveState() {
  byId('saved-status').textContent = 'Saving…';
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { byId('saved-status').textContent = 'Saved locally'; }, 350);
  } catch {
    byId('saved-status').textContent = 'Local save unavailable';
  }
}

function announce(message) {
  byId('announce').textContent = message;
}

function icon(option, extraClass = '') {
  const [background, ink] = colors[option.color];
  return `<span class="mini-icon ${extraClass}" aria-hidden="true" style="--app-bg:${background};--app-ink:${ink}">${escapeHTML(option.mark)}</span>`;
}

function renderPalette() {
  byId('palette').innerHTML = paletteGroups.map(group => `
    <div class="palette-group">
      <h3>${group.label}</h3>
      <div class="palette-buttons">${group.types.map(type => {
        const action = actions[type];
        return `<button class="palette-button" type="button" data-add-type="${type}">${icon(action.apps[0])}<span>${escapeHTML(action.title)}</span></button>`;
      }).join('')}</div>
    </div>
  `).join('');
}

function resultMarkup() {
  const data = state.resultData;
  if (!data) return '<p class="result-empty">Connect a node here, then run the workflow.</p>';
  const lines = data.lines?.slice(0, 5) ?? [];
  return `
    <p class="result-status">${escapeHTML(data.status)}</p>
    ${lines.length ? `<ul class="result-lines">${lines.map(line => `<li>${escapeHTML(line)}</li>`).join('')}</ul>` : '<p class="result-empty">No output lines were produced.</p>'}
    <span class="run-badge"><i></i> Last run just now</span>
  `;
}

function nodeMarkup(node, index) {
  if (node.type === 'result') {
    return `<article class="flow-node result-node${selectedId === node.id ? ' selected' : ''}" data-node-id="${node.id}" tabindex="0" style="left:${node.x}px;top:${node.y}px" aria-label="Result summary node">
      <button class="port in-port${connectingFrom ? ' ready' : ''}" type="button" data-input="${node.id}" aria-label="Connect into Result summary"></button>
      <div class="node-head"><span class="node-number">RESULT</span><span class="node-role">MERGE</span></div>
      <div class="result-summary"><strong>Result summary</strong>${resultMarkup()}</div>
    </article>`;
  }
  const action = actions[node.type];
  const option = appFor(node);
  const role = action.role;
  const completed = runTrace[node.id] ? ' done' : '';
  const active = runningNode === node.id ? ' running-node' : '';
  return `<article class="flow-node${selectedId === node.id ? ' selected' : ''}${completed}${active}${role === 'Input' ? ' source' : ''}" data-node-id="${node.id}" tabindex="0" style="left:${node.x}px;top:${node.y}px" aria-label="${escapeHTML(node.title)} node">
    <button class="port in-port${connectingFrom ? ' ready' : ''}" type="button" data-input="${node.id}" aria-label="Connect into ${escapeHTML(node.title)}"></button>
    <button class="port out-port${connectingFrom === node.id ? ' ready' : ''}" type="button" data-output="${node.id}" aria-label="Connect from ${escapeHTML(node.title)}"></button>
    <div class="node-head"><span class="node-number">${String(index + 1).padStart(2, '0')}</span><span class="node-role">${role}</span></div>
    <div class="node-body">${icon(option)}<span class="node-copy"><strong>${escapeHTML(node.title)}</strong><small>${escapeHTML(option.name)}</small></span></div>
  </article>`;
}

function renderNodes() {
  const workNodes = state.nodes.filter(node => node.type !== 'result');
  const numbered = new Map(workNodes.map((node, index) => [node.id, index]));
  nodeLayer.innerHTML = state.nodes.map(node => nodeMarkup(node, numbered.get(node.id) ?? 0)).join('');
}

function nodeGeometry(node) {
  const width = node.type === 'result' ? resultWidth : nodeWidth;
  const height = node.type === 'result' ? 174 : 108;
  return {
    inputX: node.x,
    outputX: node.x + width,
    centerY: node.y + height / 2,
  };
}

function pipePath(from, to) {
  const start = nodeGeometry(from);
  const end = nodeGeometry(to);
  const distance = Math.max(70, Math.abs(end.inputX - start.outputX) * .48);
  return `M ${start.outputX} ${start.centerY} C ${start.outputX + distance} ${start.centerY}, ${end.inputX - distance} ${end.centerY}, ${end.inputX} ${end.centerY}`;
}

function renderPipes() {
  pipeLayer.innerHTML = state.edges.map(item => {
    const from = state.nodes.find(node => node.id === item.from);
    const to = state.nodes.find(node => node.id === item.to);
    if (!from || !to) return '';
    return `<path class="pipe-path${runningEdge === item.id ? ' running' : ''}" d="${pipePath(from, to)}" data-edge-id="${item.id}"></path>`;
  }).join('');
}

function renderConnectionHelp() {
  const helper = byId('connection-help');
  const cancel = byId('cancel-connection');
  if (connectingFrom) {
    const node = state.nodes.find(item => item.id === connectingFrom);
    helper.textContent = `Connecting from “${node.title}”. Choose an input dot.`;
    cancel.hidden = false;
  } else {
    helper.textContent = 'Drag nodes to arrange them. Click an output dot, then an input dot, to draw a pipe.';
    cancel.hidden = true;
  }
}

function optionList(node) {
  return (node.candidates || actions[node.type].apps).map(option => `
    <label class="candidate">
      <input type="radio" name="service" value="${option.id}"${node.service === option.id ? ' checked' : ''}>
      ${icon(option)}
      <span class="candidate-copy"><strong>${escapeHTML(option.name)}</strong><small>${escapeHTML(option.detail)}</small></span>
    </label>
  `).join('');
}

function connectionsFor(node) {
  return state.edges.filter(item => item.from === node.id || item.to === node.id);
}

function connectionRows(node) {
  const connections = connectionsFor(node);
  if (!connections.length) return '<p class="connection-empty">No pipes connected yet.</p>';
  return `<div class="connection-list">${connections.map(item => {
    const otherId = item.from === node.id ? item.to : item.from;
    const other = state.nodes.find(candidate => candidate.id === otherId);
    const direction = item.from === node.id ? 'To' : 'From';
    return `<div class="connection-row"><span><b>${direction}</b> · ${escapeHTML(other.title)}</span><button class="remove-edge" type="button" data-remove-edge="${item.id}" aria-label="Remove pipe ${direction.toLowerCase()} ${escapeHTML(other.title)}">×</button></div>`;
  }).join('')}</div>`;
}

function renderInspector() {
  const node = state.nodes.find(item => item.id === selectedId);
  if (!node) {
    inspector.innerHTML = '<div class="inspector-empty"><div class="eyebrow"><span>03</span> EDIT</div><h2>Select a node</h2><p>Choose any block on the canvas to edit its action, app, or connections.</p></div>';
    return;
  }
  if (node.type === 'result') {
    inspector.innerHTML = `
      <div class="inspector-head"><div class="eyebrow"><span>03</span> RESULT NODE</div><h2>Result summary</h2><p>Every pipe connected here contributes to the final preview.</p></div>
      <section class="inspector-section"><h3>Incoming pipes</h3>${connectionRows(node)}</section>
      <section class="inspector-section"><h3>Last simulation</h3>${resultMarkup()}</section>
    `;
    return;
  }
  const action = actions[node.type];
  const typeOptions = Object.entries(actions).map(([type, details]) => `<option value="${type}"${node.type === type ? ' selected' : ''}>${escapeHTML(details.title)}</option>`).join('');
  inspector.innerHTML = `
    <div class="inspector-head"><div class="eyebrow"><span>03</span> NODE EDITOR</div><h2>${escapeHTML(node.title)}</h2><p>${action.role} node · changes save automatically</p></div>
    <section class="inspector-section">
      <label class="field"><span>Node name</span><input id="node-title" type="text" value="${escapeHTML(node.title)}" maxlength="65"></label>
      <label class="field"><span>Action</span><select id="node-type">${typeOptions}</select></label>
      ${action.field ? `<label class="field"><span>${escapeHTML(action.field.label)}</span><input id="node-setting" type="text" value="${escapeHTML(node.setting)}" placeholder="${escapeHTML(action.field.sample)}" maxlength="90"></label>` : ''}
    </section>
    <section class="inspector-section"><h3>Candidate apps</h3><div class="candidate-list">${optionList(node)}</div></section>
    <section class="inspector-section"><h3>Connected pipes</h3>${connectionRows(node)}</section>
    <div class="danger-zone"><button class="danger-button" id="remove-node" type="button">Remove this node</button></div>
  `;
}

function renderMeta() {
  const workCount = state.nodes.filter(node => node.type !== 'result').length;
  byId('graph-count').textContent = `${workCount} ${workCount === 1 ? 'node' : 'nodes'} · ${state.edges.length} ${state.edges.length === 1 ? 'pipe' : 'pipes'}`;
  byId('canvas-title').textContent = state.title;
}

function renderAll() {
  renderNodes();
  renderPipes();
  renderInspector();
  renderConnectionHelp();
  renderMeta();
}

function analysisDescription(node, option) {
  if(['ical-import','csv-import'].includes(node.service))return 'Reads your imported file in this browser. The source is a snapshot, not a live account connection. Reimport to refresh it.';
  if(node.purpose) return node.purpose + ' ' + (option.integration || '') + ' Runtime: simulated; account not connected.';
  const role = actions[node.type].role;
  if (role === 'Input') return `${option.name} supplies the starting data for this branch of the workflow.`;
  if (role === 'Logic') return `${option.name} transforms incoming data according to “${node.title}”.`;
  return `${option.name} delivers the finished data through “${node.title}”.`;
}

function renderAnalysis() {
  const workNodes = state.nodes.filter(node => node.type !== 'result');
  const active = ancestorsOfResult();
  const ordered = topologicalOrder(active) ?? workNodes;
  const appCount = new Set(workNodes.map(node => node.service)).size;
  const roleCount = role => workNodes.filter(node => actions[node.type].role === role).length;
  const resultLines = state.resultData?.lines ?? [];
  const flow = ordered.map((node, index) => {
    const option = appFor(node);
    return `<div class="flow-report-step">
      <span class="order">${String(index + 1).padStart(2, '0')}</span>
      ${icon(option)}
      <span><strong>${escapeHTML(node.title)}</strong><small>${escapeHTML(option.name)}</small></span>
      <em>${actions[node.type].role}</em>
    </div>`;
  }).join('');
  const integrations = workNodes.map(node => {
    const option = appFor(node);
    const incoming = state.edges.filter(item => item.to === node.id).length;
    const outgoing = state.edges.filter(item => item.from === node.id).length;
    return `<article class="integration-card">
      <div class="integration-card-top">${icon(option)}<div><strong>${escapeHTML(option.name)}</strong><small>${escapeHTML(node.title)}</small></div></div>
      <p>${escapeHTML(analysisDescription(node, option))}</p>
      ${option.uiPattern?`<p><b>Visible pattern:</b> ${escapeHTML(option.uiPattern)}</p><p><b>Feature to adapt:</b> ${escapeHTML(option.notableFeature)}</p>`:''}
      <div class="integration-meta"><span>${actions[node.type].role.toUpperCase()}</span><span>${incoming} IN · ${outgoing} OUT</span></div>
    </article>`;
  }).join('');
  byId('analysis-content').innerHTML = `
    ${state.research?.product?`<section class="report-card product-blueprint"><div class="report-card-head"><h2>One product from your selected apps</h2><p>A unified direction guided by the researched features and visible interface patterns.</p></div><div class="blueprint-inner"><div><span class="page-label">PRODUCT CONCEPT</span><h3>${escapeHTML(state.research.product.name)}</h3><p>${escapeHTML(state.research.product.visualDirection)}</p><p><b>Primary action:</b> ${escapeHTML(state.research.product.primaryAction)}</p></div><ul>${state.research.product.combinedFeatures.map(f=>`<li>${escapeHTML(f)}</li>`).join('')}</ul></div></section>`:''}
    <div class="analysis-stats">
      <div class="stat-card"><span>WORKFLOW NODES</span><strong>${workNodes.length}</strong></div>
      <div class="stat-card"><span>SELECTED APPS</span><strong>${appCount}</strong></div>
      <div class="stat-card"><span>DATA INPUTS</span><strong>${roleCount('Input')}</strong></div>
      <div class="stat-card"><span>FINAL OUTPUTS</span><strong>${roleCount('Output')}</strong></div>
    </div>
    <div class="analysis-grid">
      <section class="report-card">
        <div class="report-card-head"><h2>Data journey</h2><p>The execution order inferred from the connected pipes.</p></div>
        <div class="flow-report">${flow || '<p class="analysis-empty">Connect nodes to the result to create an executable path.</p>'}</div>
        <div class="analysis-result">
          <strong>${state.resultData ? escapeHTML(state.resultData.status) : 'Run the workflow to populate the visual result'}</strong>
          ${resultLines.length ? `<ul>${resultLines.slice(0, 6).map(line => `<li>${escapeHTML(line)}</li>`).join('')}</ul>` : ''}
        </div>
      </section>
      <section class="report-card">
        <div class="report-card-head"><h2>App-by-app analysis</h2><p>Each selected service and the job it performs in the generated solution.</p></div>
        <div class="integration-grid">${integrations || '<p class="analysis-empty">Add at least one workflow node to begin the analysis.</p>'}</div>
      </section>
    </div>
  `;
}

function refreshCodeView() {
  if (!currentProject) return;
  const viewer = byId('generated-code');
  if (viewer) viewer.textContent = currentProject.files[currentFile];
  document.querySelectorAll('[data-file]').forEach(button => button.classList.toggle('active', button.dataset.file === currentFile));
}

function renderGenerator() {
  currentProject = null;
  if(!state.androidId){state.androidId=crypto.randomUUID();saveState();}
  const snapshot=structuredClone(state);
  try{snapshot.initialInputs=resolveConnectorInputs(state,getConnectionRecords(),defaultInputs);}catch(error){byId('generator-content').innerHTML=`<div class="notice"><strong>Reconnect your inputs</strong><p>${escapeHTML(error.message)}</p><button class="primary-btn" data-route="connections">Open connections</button></div>`;return;}
  snapshot.nodes.forEach(node=>{if(node.type!=='result')node.appName=appFor(node)?.name||node.service;});
  const id=crypto.randomUUID();
  try {localStorage.setItem('pipeworks-app-'+id,JSON.stringify(snapshot));} catch {announce('Storage is full. Download your app instead.');}
  byId('generator-content').innerHTML = `
    <section class="launch-card"><div><span class="page-label">YOUR WORKFLOW, AS AN APP</span><h2>${escapeHTML(state.title)}</h2><p>${escapeHTML(state.builtBrief)}</p><div class="page-actions"><a class="primary-btn" href="app.html?id=${id}" target="_blank" rel="noopener">Open app in new tab</a><button class="secondary-btn" id="workflow-apk" disabled>Download Android APK</button><button class="secondary-btn" id="download-html" disabled>Preparing download…</button></div></div><div class="launch-symbol" aria-hidden="true">▦</div></section>
    <div class="notice"><strong>What works now</strong><p>The researched product concept, selected app patterns, editable inputs, workflow steps and result live together in one preview. Run the connected steps and save the result. File inputs are included in the preview; downloads omit imported data. External account actions remain previews. Features beyond the supported workflow templates are design guidance, not working integrations.</p></div>
    <details class="advanced"><summary>Advanced · source code & hosting</summary><p>Download the source ZIP, extract it, and open index.html. No install, terminal, GitHub or Vercel needed. Optional: import the static files into a host of your choice. This does not automatically transfer your app to Wix or Lovable.</p><button class="secondary-btn" id="download-project" disabled>Preparing ZIP…</button><div class="code-card"><div class="card-bar"><strong>Generated source</strong><button class="icon-btn" id="copy-file">Copy selected file</button></div><div class="file-tabs" id="file-tabs"></div><pre class="code-view" id="generated-code"></pre></div></details>
  `;
  if(state.discovery?.buildId){
    const host=byId('generator-content'), details=document.createElement('details');
    const summary=document.createElement('summary');summary.textContent='Workflow simulator and template export';
    details.className='advanced';details.append(summary,...Array.from(host.childNodes));host.replaceChildren(details);
  }
  exportProject(snapshot).then(project=>{
    if(!byId('download-html'))return;
    currentProject=project;
    byId('workflow-apk').disabled=false;
    byId('download-html').disabled=false;byId('download-html').textContent='Download app (one file)';
    byId('download-project').disabled=false;byId('download-project').textContent='Download source ZIP';
    byId('file-tabs').innerHTML=Object.keys(project.files).map(name=>`<button data-file="${name}">${name}</button>`).join('');refreshCodeView();
  }).catch(()=>{byId('download-html').textContent='Download unavailable — reload to retry';});
}

function safeSource(url){try{return new URL(url).protocol==='https:'?url:'#';}catch{return '#';}}
function renderChoices(){
  const research=state.research;
  byId('choose-content').innerHTML=`<div class="notice"><strong>${research?'AI plan · web researched':'Sample catalog · not live research'}</strong><p>${escapeHTML(research?.summary||'Use Describe → Research & build workflow for personalized web recommendations. You can still edit and run this example.')}</p>${research?`<small>Checked ${escapeHTML(new Date(research.researchedAt).toLocaleString())}. Ranked for your prompt, not a universal best-app list.</small><p>${escapeHTML(research.limitations)}</p>`:''}</div>`+state.nodes.filter(n=>n.type!=='result').map(node=>`<section class="choice-group"><div class="choice-heading"><h2>${escapeHTML(node.title)}</h2><p>${escapeHTML(node.purpose||actions[node.type].title)}</p></div><div class="choice-grid">${(node.candidates||actions[node.type].apps).slice(0,3).map((c,i)=>`<article class="choice-card ${node.service===c.id?'chosen':''}"><div class="choice-top">${icon(c)}<span>${i===0?'Suggested fit':'Alternative'}</span></div><h3>${escapeHTML(c.name)}</h3><p>${escapeHTML(c.reason||c.detail)}</p>${c.uiPattern?`<div class="design-evidence"><b>Interface pattern</b><p>${escapeHTML(c.uiPattern)}</p><b>Feature to adapt</b><p>${escapeHTML(c.notableFeature)}</p></div>`:''}<p class="integration-note">${escapeHTML(c.integration||'Demo connector. No account is connected.')}</p>${c.url?`<a href="${escapeHTML(safeSource(c.url))}" target="_blank" rel="noopener noreferrer">Official source</a>`:''}<button class="${node.service===c.id?'primary-btn':'secondary-btn'}" data-choose-node="${node.id}" data-choose-app="${c.id}" aria-pressed="${node.service===c.id}">${node.service===c.id?'Selected':'Choose '+escapeHTML(c.name)}</button></article>`).join('')}</div></section>`).join('');
}

function renderRoute() {
  const pages = ['describe', 'choose', 'canvas', 'analysis', 'generate', 'connections'];
  if (!pages.includes(currentPage)) currentPage = 'describe';
  document.querySelectorAll('[data-page]').forEach(page => { page.hidden = page.dataset.page !== currentPage; });
  document.querySelectorAll('.page-nav [data-route]').forEach(button => {
    const active = button.dataset.route === currentPage;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  if (currentPage === 'analysis') {
    renderAnalysis();
    if(state.discovery?.kept?.length) {
      const card=document.createElement('section');card.className='notice';
      card.innerHTML='<h2>Selected product features</h2><ul>'+state.discovery.kept.map(f=>'<li>'+escapeHTML(f.name)+' · <a target="_blank" rel="noreferrer" href="'+escapeHTML(safeSource(f.url))+'">'+escapeHTML(f.product)+'</a></li>').join('')+'</ul>';
      byId('analysis-content').prepend(card);
    }
  }
  if (currentPage === 'choose') renderChoices();
  if (currentPage === 'describe') researchStudio.render();
  if (currentPage === 'generate') {researchStudio.renderBuild();renderGenerator();}
  if (currentPage === 'connections') refreshConnections();
}

function navigate(page) {
  currentPage = page;
  if (location.hash.slice(1) === page) renderRoute();
  else location.hash = page;
}

function selectedNode() {
  return state.nodes.find(node => node.id === selectedId);
}

function clearRun() {
  runTrace = {};
  state.resultData = null;
  runningNode = null;
  runningEdge = null;
}

function markChanged() {
  clearRun();
  renderNodes();
  renderPipes();
  renderInspector();
  saveState();
}

function hasPath(startId, goalId) {
  const seen = new Set();
  const visit = nodeId => {
    if (nodeId === goalId) return true;
    if (seen.has(nodeId)) return false;
    seen.add(nodeId);
    return state.edges.filter(item => item.from === nodeId).some(item => visit(item.to));
  };
  return visit(startId);
}

function connectNodes(fromId, toId) {
  const target = state.nodes.find(node => node.id === toId);
  if (!target || fromId === toId) return announce('A node cannot connect to itself.');
  if (target.type !== 'result' && actions[target.type].role === 'Input') return announce('Input nodes only start a workflow.');
  if (state.edges.some(item => item.from === fromId && item.to === toId)) return announce('Those nodes are already connected.');
  if (hasPath(toId, fromId)) return announce('That pipe would create a loop.');
  state.edges.push(edge(fromId, toId));
  connectingFrom = null;
  selectedId = toId;
  markChanged();
  renderConnectionHelp();
  renderMeta();
  announce(`Connected to ${target.title}.`);
}

function addNode(type) {
  const step = makeStep(type);
  const role = actions[type].role;
  const x = { Input: 65, Logic: 350, Output: 560 }[role];
  const sameRole = state.nodes.filter(node => node.type !== 'result' && actions[node.type].role === role);
  const slots = [60, 200, 340, 480];
  const y = slots.find(candidate => sameRole.every(node => Math.abs(node.y - candidate) >= 125))
    ?? 70 + (sameRole.length * 137) % 500;
  state.nodes.push({ ...step, x, y });
  selectedId = step.id;
  connectingFrom = null;
  clearRun();
  renderAll();
  saveState();
  announce(`Added ${step.title}. Connect it using the dots on its sides.`);
}

function beginDrag(event, node, element) {
  if (event.button !== 0) return;
  selectedId = node.id;
  renderInspector();
  nodeLayer.querySelectorAll('.flow-node').forEach(item => item.classList.toggle('selected', item.dataset.nodeId === node.id));
  const startX = event.clientX;
  const startY = event.clientY;
  const originX = node.x;
  const originY = node.y;
  const width = node.type === 'result' ? resultWidth : nodeWidth;
  const height = node.type === 'result' ? 174 : 108;
  element.setPointerCapture(event.pointerId);

  const move = moveEvent => {
    const nextX = Math.max(12, Math.min(stageWidth - width - 12, originX + moveEvent.clientX - startX));
    const nextY = Math.max(12, Math.min(stageHeight - height - 12, originY + moveEvent.clientY - startY));
    node.x = Math.round(nextX);
    node.y = Math.round(nextY);
    element.style.left = `${node.x}px`;
    element.style.top = `${node.y}px`;
    renderPipes();
  };
  const end = () => {
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', end);
    element.removeEventListener('pointercancel', end);
    saveState();
  };
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
}

function ancestorsOfResult() {
  const active = new Set();
  const visit = id => {
    for (const item of state.edges.filter(candidate => candidate.to === id)) {
      if (item.from !== resultId && !active.has(item.from)) {
        active.add(item.from);
        visit(item.from);
      }
    }
  };
  visit(resultId);
  return active;
}

function ancestorsOfNode(nodeId) {
  const active = new Set([nodeId]);
  const visit = id => {
    for (const item of state.edges.filter(candidate => candidate.to === id)) {
      if (item.from !== resultId && !active.has(item.from)) {
        active.add(item.from);
        visit(item.from);
      }
    }
  };
  visit(nodeId);
  return active;
}

function topologicalOrder(active) {
  const nodes = state.nodes.filter(node => active.has(node.id));
  const indegree = new Map(nodes.map(node => [node.id, 0]));
  for (const item of state.edges) {
    if (active.has(item.from) && active.has(item.to)) indegree.set(item.to, indegree.get(item.to) + 1);
  }
  const queue = nodes.filter(node => indegree.get(node.id) === 0);
  const order = [];
  while (queue.length) {
    const node = queue.shift();
    order.push(node);
    for (const item of state.edges.filter(candidate => candidate.from === node.id && active.has(candidate.to))) {
      indegree.set(item.to, indegree.get(item.to) - 1);
      if (indegree.get(item.to) === 0) queue.push(nodes.find(candidate => candidate.id === item.to));
    }
  }
  return order.length === nodes.length ? order : null;
}

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function runWorkflow() {
  const active = ancestorsOfResult();
  if (!active.size) {
    state.resultData = { status: 'Nothing reached the result', lines: ['Connect at least one node to the Result summary.'] };
    selectedId = resultId;
    renderAll();
    navigate('analysis');
    return;
  }
  const order = topologicalOrder(active);
  if (!order) {
    state.resultData = { status: 'Workflow contains a loop', lines: ['Remove one of the circular connections and run it again.'] };
    selectedId = resultId;
    renderAll();
    navigate('analysis');
    return;
  }
  byId('run').disabled = true;
  runTrace = {};
  state.resultData = null;
  for (const node of order) {
    runningNode = node.id;
    const outgoing = state.edges.find(item => item.from === node.id && (active.has(item.to) || item.to === resultId));
    runningEdge = outgoing?.id ?? null;
    renderNodes();
    renderPipes();
    await pause(160);
  }
  try {
    const result=executeWorkflow(state,resolveConnectorInputs(state,getConnectionRecords(),defaultInputs));runTrace=result.trace;
    state.resultData={status:result.status,lines:[...result.lines,...result.warnings]};
  }catch(error){state.resultData={status:'Workflow needs attention',lines:[error.message]};}
  runningNode = null;
  runningEdge = null;
  selectedId = resultId;
  byId('run').disabled = false;
  renderAll();
  saveState();
  announce(`Workflow complete. ${state.resultData.status}.`);
  navigate('analysis');
}

byId('composer').addEventListener('click', event => {
  const example = event.target.closest('[data-example]')?.dataset.example;
  if (!example) return;
  brief.value = examples[example];
  brief.dispatchEvent(new Event('input'));
  brief.focus();
});

brief.addEventListener('input', () => {
  state.brief = brief.value;
  byId('brief-note').textContent = brief.value.trim() === state.builtBrief ? '' : 'Generate the graph to apply this description.';
  saveState();
});

function applyGraph(graph){
  Object.keys(state).forEach(key=>delete state[key]);
  Object.assign(state,graph);selectedId=state.nodes[0].id;connectingFrom=null;runTrace={};renderAll();saveState();navigate('choose');
}
byId('use-sample').addEventListener('click',()=>applyGraph(graphFromBrief(brief.value.trim()||examples.planner).graph));
byId('choose-content').addEventListener('click',event=>{
  const button=event.target.closest('[data-choose-node]');if(!button)return;
  const node=state.nodes.find(n=>n.id===button.dataset.chooseNode);node.service=button.dataset.chooseApp;clearRun();saveState();renderChoices();renderAll();
});
byId('composer').addEventListener('submit', async event => {
  event.preventDefault();
  const value = brief.value.trim();
  if (!value) return brief.reportValidity();
  if(event.submitter?.id!=='connector-research') {await researchStudio.search(value);return;}
  const button=byId('connector-research');button.disabled=true;byId('use-sample').disabled=true;
  button.textContent='Researching apps…';byId('brief-note').textContent='Breaking down your idea and checking official app sources. This can take a couple of minutes.';
  try{
    const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brief:value}),signal:AbortSignal.timeout(195000)});
    const plan=await response.json();if(!response.ok)throw new Error(plan.error||'Research failed.');
    applyGraph(researchedGraph(plan,value));byId('brief-note').textContent='Your researched workflow is ready.';
  }catch(error){byId('brief-note').textContent=error.name==='TimeoutError'?'Research timed out. Try again or use the sample workflow.':error.message;}
  finally{button.disabled=false;byId('use-sample').disabled=false;button.textContent='Research apps per workflow step';}
});

byId('palette').addEventListener('click', event => {
  const type = event.target.closest('[data-add-type]')?.dataset.addType;
  if (type) addNode(type);
});

nodeLayer.addEventListener('click', event => {
  const output = event.target.closest('[data-output]')?.dataset.output;
  const input = event.target.closest('[data-input]')?.dataset.input;
  if (output) {
    connectingFrom = connectingFrom === output ? null : output;
    renderNodes();
    renderConnectionHelp();
    announce(connectingFrom ? 'Choose a node input to finish the pipe.' : 'Connection cancelled.');
    return;
  }
  if (input && connectingFrom) {
    connectNodes(connectingFrom, input);
    return;
  }
  const element = event.target.closest('[data-node-id]');
  if (element) {
    selectedId = element.dataset.nodeId;
    renderNodes();
    renderInspector();
  }
});

nodeLayer.addEventListener('keydown', event => {
  const element = event.target.closest('[data-node-id]');
  if (element && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    selectedId = element.dataset.nodeId;
    renderNodes();
    renderInspector();
  }
});

nodeLayer.addEventListener('pointerdown', event => {
  const head = event.target.closest('.node-head');
  const element = event.target.closest('[data-node-id]');
  if (!head || !element) return;
  const node = state.nodes.find(item => item.id === element.dataset.nodeId);
  beginDrag(event, node, element);
});

inspector.addEventListener('input', event => {
  const node = selectedNode();
  if (!node || node.type === 'result') return;
  if (event.target.id === 'node-title') {
    node.title = event.target.value.trim() || actions[node.type].title;
    renderNodes();
    inspector.querySelector('.inspector-head h2').textContent = node.title;
  }
  if (event.target.id === 'node-setting') node.setting = event.target.value;
  clearRun();
  renderPipes();
  saveState();
});

inspector.addEventListener('change', event => {
  const node = selectedNode();
  if (!node || node.type === 'result') return;
  if (event.target.id === 'node-type') {
    delete node.candidates;delete node.purpose;
    const replacement = makeStep(event.target.value);
    Object.assign(node, replacement, { id: node.id, x: node.x, y: node.y });
    if (actions[node.type].role === 'Input') state.edges = state.edges.filter(item => item.to !== node.id);
    markChanged();
    renderMeta();
  } else if (event.target.name === 'service') {
    node.service = event.target.value;
    markChanged();
  }
});

inspector.addEventListener('click', event => {
  const edgeId = event.target.closest('[data-remove-edge]')?.dataset.removeEdge;
  if (edgeId) {
    state.edges = state.edges.filter(item => item.id !== edgeId);
    markChanged();
    renderMeta();
    announce('Pipe removed.');
    return;
  }
  if (event.target.id === 'remove-node') {
    const node = selectedNode();
    if (!node || node.id === resultId) return;
    state.nodes = state.nodes.filter(item => item.id !== node.id);
    state.edges = state.edges.filter(item => item.from !== node.id && item.to !== node.id);
    selectedId = resultId;
    markChanged();
    renderMeta();
    announce(`${node.title} removed.`);
  }
});

byId('cancel-connection').addEventListener('click', () => {
  connectingFrom = null;
  renderNodes();
  renderConnectionHelp();
});

byId('auto-layout').addEventListener('click', () => {
  applyLayout();
  renderNodes();
  renderPipes();
  saveState();
  announce('Graph arranged by input, logic, and output.');
});

byId('run').addEventListener('click', runWorkflow);
document.addEventListener('click', event => {
  const route = event.target.closest('[data-route]')?.dataset.route;
  if (route) navigate(route);
});

byId('analysis-generate').addEventListener('click', () => {
  if(state.discovery?.kept?.length) {navigate('describe');researchStudio.build();}
  else navigate('generate');
});

byId('generator-content').addEventListener('click', async event => {
  if(event.target.id==='workflow-apk' && currentProject){
    const button=event.target;button.disabled=true;button.textContent='Signing APK…';
    try {await downloadAndroidHtml(state.androidId,state.title,currentProject.files['index.html'],downloadBlob);}
    catch(error){announce(error.message);}
    finally{button.disabled=false;button.textContent='Download Android APK';}
    return;
  }
  if(event.target.id==='download-project'&&currentProject){downloadBlob(projectZip(currentProject),currentProject.slug+'.zip');return;}
  if(event.target.id==='download-html'&&currentProject){downloadBlob(new Blob([currentProject.files['index.html']],{type:'text/html'}),currentProject.slug+'.html');return;}
  const file = event.target.closest('[data-file]')?.dataset.file;
  if (file) {
    currentFile = file;
    refreshCodeView();
    return;
  }
  if (event.target.id === 'copy-file') {
    try {
      await navigator.clipboard.writeText(currentProject.files[currentFile]);
      event.target.textContent = 'Copied';
      event.target.classList.add('copy-feedback');
      setTimeout(() => {
        event.target.textContent = 'Copy selected file';
        event.target.classList.remove('copy-feedback');
      }, 1200);
    } catch {
      announce('Clipboard access is unavailable. Select the code in the viewer to copy it.');
    }
  }
});

function downloadBlob(blob,name){
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce(`${name} downloaded.`);
}

window.addEventListener('hashchange', () => {
  currentPage = location.hash.slice(1) || 'describe';
  renderRoute();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && connectingFrom) {
    connectingFrom = null;
    renderNodes();
    renderConnectionHelp();
  }
});

const refreshConnections=mountConnections(byId('connections-content'),{
  onChange(){clearRun();saveState();},
  onUse(kind){
    const option=importOptions[kind];let node=state.nodes.find(n=>n.type===kind);
    if(!node){node={...makeStep(kind,option.id),x:0,y:0};state.nodes.push(node);const target=state.nodes.find(n=>n.type==='plan')||state.nodes.find(n=>actions[n.type]?.role==='Logic')||state.nodes.find(n=>n.type==='result');state.edges.push(edge(node.id,target.id));applyLayout();}
    node.service=option.id;node.title=kind==='calendar'?'Read imported calendar':'Read imported tasks';delete node.purpose;
    if(node.candidates&&!node.candidates.some(c=>c.id===option.id))node.candidates.unshift(option);
    selectedId=node.id;markChanged();renderMeta();navigate('canvas');announce('Imported source applied to the workflow.');
  }
});
const researchStudio=mountResearch({
  graph:state,save:saveState,navigate,escape:escapeHTML,download:downloadBlob,
  startGraph(idea) {
    if(state.builtBrief===idea) return;
    const draft=graphFromBrief(idea).graph;
    Object.keys(state).forEach(key=>delete state[key]);Object.assign(state,draft);
    selectedId=state.nodes[0].id;connectingFrom=null;runTrace={};renderAll();
  }
});
renderPalette();
renderAll();
renderRoute();
if (state.brief.trim() !== state.builtBrief) byId('brief-note').textContent = 'Generate the graph to apply this description.';
