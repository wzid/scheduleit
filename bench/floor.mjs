// The lower bound. A hand-written page per route with no framework, no stylesheet, no font and no
// analytics: one small HTML response that still shows every grid cell and still passes the same
// probes (calendar, dropdown, recording, dragging, creating an event). The app cannot beat it
// through this network and browser; whatever it costs is not the app's doing.
//
// Two variants:
//   network  every visit fetches the page (event pages wait for one database round trip)
//   cached   repeat visits come straight from the HTTP cache, with no network at all: what is left
//            is the browser's own cost of navigating, parsing and painting
import http from 'node:http';
import { EVENTS } from './config.mjs';

const doc = (body, script) =>
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>floor</title>${body}<script>${script}</script>`;

const GRID_CSS = `<style>#g{display:grid;grid-auto-rows:10px;gap:0 1px}#g *{background:#555}#g .x{background:#f70}</style>`;

const grid = (cells, columns) =>
  `<div id=g style="grid-template-columns:repeat(${columns},80px)">` +
  Array.from(
    { length: cells },
    (_, i) => `<i data-slot=${i % columns},${Math.floor(i / columns)}></i>`
  ).join('') +
  '</div>';

// edit mode relabels the existing cells; a drag repaints the rectangle between anchor and pointer
const EVENT_JS = `
var g=document.getElementById('g'),C=g.children,n=COLS,a=-1,q=s=>document.querySelector(s);
function edit(){for(var i=0;i<C.length;i++){var c=C[i];c.dataset.dayIndex=i%n;c.dataset.timeIndex=i/n|0;delete c.dataset.slot}}
function view(){for(var i=0;i<C.length;i++){var c=C[i];c.dataset.slot=i;delete c.dataset.dayIndex;c.className=''}}
var at=e=>[].indexOf.call(C,document.elementFromPoint(e.clientX,e.clientY));
g.onpointerdown=e=>{a=at(e);e.preventDefault();C[a].className='x'};
onpointermove=e=>{if(a<0)return;var b=at(e);if(b<0)return;var x=Math.min(a%n,b%n),X=Math.max(a%n,b%n),y=Math.min(a/n|0,b/n|0),Y=Math.max(a/n|0,b/n|0);for(var i=y*n;i<(Y+1)*n;i++)if(i%n>=x&&i%n<=X&&!C[i].className)C[i].className='x'};
onpointerup=()=>a=-1;
onkeydown=e=>{if(e.key=='Escape')view()};
q('ul button').onclick=edit;
q('#r').onclick=()=>{if(!q('#f')){var f=document.createElement('form');f.id='f';f.action='?/addUser';f.innerHTML='<input placeholder="Your name"><button type=submit>+</button>';f.onsubmit=e=>{e.preventDefault();fetch('/add',{method:'POST'}).then(edit)};q('#r').after(f)}};`;

const eventBody = (cells, columns) =>
  `<h1>Event</h1><button id=r>Record availability</button><ul><li>Ana <button>edit</button></ul>${GRID_CSS}${grid(cells, columns)}`;

const CREATE_HTML = `<h1>Schedule It!</h1><form><input placeholder="Your event name..."><button type=button id=d>Specific dates</button><div><header><button type=button id=p>&lt;</button><b id=m>1</b><button type=button id=n>&gt;</button></header><table><tr>${Array.from({ length: 35 }, (_, i) => `<td role=gridcell><div>${i + 1}</div>${i % 7 === 6 ? '<tr>' : ''}`).join('')}</table></div><button type=submit>Create event</button></form>`;
const CREATE_JS = `
var q=s=>document.querySelector(s);
q('#n').onclick=()=>{q('#m').textContent++};
q('#d').onclick=()=>{if(!q('[role=option]'))q('#d').insertAdjacentHTML('afterend','<div role=option>Specific dates</div><div role=option>Days of the week</div>')};
q('form').onsubmit=e=>{e.preventDefault();fetch('/new',{method:'POST'}).then(r=>r.text()).then(h=>{history.pushState(0,'','/e/new');document.body.innerHTML=h})};`;

export async function floorServer(databaseUrl, cached) {
  // one round trip: the least a page that shows live data can do
  const query = () =>
    fetch(`${databaseUrl}/v2/pipeline`, {
      method: 'POST',
      body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql: 'SELECT 1' } }] })
    }).then((r) => r.arrayBuffer());

  const pages = {
    '/': doc(CREATE_HTML, CREATE_JS),
    [`/e/${EVENTS.small.id}`]: doc(eventBody(EVENTS.small.cells, 3), EVENT_JS.replace('COLS', '3')),
    [`/e/${EVENTS.heavy.id}`]: doc(eventBody(EVENTS.heavy.cells, 3), EVENT_JS.replace('COLS', '3'))
  };
  const server = http.createServer(async (req, res) => {
    req.resume();
    if (req.url.startsWith('/e/') || req.method === 'POST') await query();
    if (req.method === 'POST') return res.end(req.url === '/new' ? eventBody(64, 2) : 'ok');
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (cached) res.setHeader('cache-control', 'max-age=3600');
    if (!pages[req.url]) res.statusCode = 404;
    res.end(pages[req.url] ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}
