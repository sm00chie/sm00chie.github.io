'use strict';
const finite = Number.isFinite;
const degToCardinal = d => ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
const localTime = d => new Date(d).toLocaleTimeString('en-US', {timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'});
const localDate = d => new Date(d).toLocaleDateString('en-US', {timeZone:'America/Los_Angeles',month:'short',day:'numeric'});
const text = (id, value) => { document.getElementById(id).textContent = value; };
const hour = 3600000;
function windDirection(from, speed, gust) {
  if (!finite(from)) return '';
  const d = ((from % 360) + 360) % 360;
  const name = d >= 45 && d <= 135 ? 'offshore' : d >= 225 && d <= 315 ? 'onshore' : 'cross-shore';
  return speed <= 4 && (!finite(gust) || gust <= 8) ? 'light' : name;
}
async function json(url, timeout=10000) {
  const r = await fetch(url, {signal:AbortSignal.timeout(timeout),cache:'no-store'});
  if (!r.ok) throw new Error('Data request failed');
  const data = await r.json();
  if (data.error) throw new Error('Data unavailable');
  return data;
}
async function snapshot(name, usable) {
  // Scheduled commits do not necessarily rebuild Pages, so prefer raw GitHub.
  const base = 'https://raw.githubusercontent.com/sm00chie/sm00chie.github.io/main/surf/data/';
  for (const url of [base + name + '.json', './data/' + name + '.json']) {
    try {
      const data = await json(url);
      if (usable(data)) return data;
    } catch {}
  }
  throw new Error('No current snapshot');
}
function recentModel(c) { return finite(c?.time) && Math.abs(Date.now() - c.time * 1000) <= 3 * hour; }
function tidePoints(predictions) {
  return (Array.isArray(predictions) ? predictions : []).map(p => ({
    time: Date.parse(String(p.t).replace(' ','T')+'Z'),
    value: p.v == null || p.v === '' ? NaN : Number(p.v), type:p.type
  })).filter(t => finite(t.time) && finite(t.value)).sort((a,b)=>a.time-b.time);
}
function nextTide(data, now=Date.now()) {
  if(data?.timeZone !== 'UTC') return;
  return tidePoints(data.predictions).find(p=>p.time>=now && p.time<=now+24*hour && ['H','L'].includes(p.type));
}
async function liveTides() {
  const now=new Date();
  const fmt=d=>d.toISOString().slice(0,10).replace(/-/g,'');
  const base='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?';
  const params={product:'predictions',application:'sd-surf-cams',begin_date:fmt(now),end_date:fmt(new Date(+now+36*hour)),datum:'MLLW',station:'9410170',time_zone:'gmt',units:'english',format:'json'};
  const query=interval=>json(base+new URLSearchParams({...params,interval}),8000);
  const [extremes,curve]=await Promise.allSettled([query('hilo'),query('h')]);
  if(extremes.status==='fulfilled') {
    const data={timeZone:'UTC',predictions:extremes.value.predictions,hourly:curve.status==='fulfilled'?curve.value.predictions:[]};
    if(nextTide(data)) return data;
  }
  return snapshot('tides',data=>Boolean(nextTide(data)));
}
function drawTide(data, now=Date.now()) {
  const chart=document.getElementById('tide-chart');
  chart.hidden=true;
  const points=tidePoints(data.hourly);
  const end=now+24*hour;
  const before=points.filter(p=>p.time<=now).pop();
  const after=points.find(p=>p.time>=end);
  if(!before || !after || now-before.time>hour || after.time-end>hour) return;
  const range=points.filter(p=>p.time>=before.time && p.time<=after.time);
  if(range.length<24 || range.some((p,i)=>i && p.time-range[i-1].time>hour*1.1)) return;
  const interpolate=(a,b,t)=>a.value+(b.value-a.value)*(t-a.time)/(b.time-a.time || 1);
  const plot=[{time:now,value:interpolate(range[0],range[1],now)},...range.filter(p=>p.time>now && p.time<end),{time:end,value:interpolate(range.at(-2),range.at(-1),end)}];
  const low=Math.min(...plot.map(p=>p.value)),high=Math.max(...plot.map(p=>p.value));
  const path=plot.map((p,i)=>(i?'L':'M')+((p.time-now)/(24*hour)*196+2).toFixed(1)+' '+(40-(p.value-low)/Math.max(high-low,.1)*38).toFixed(1)).join(' ');
  document.getElementById('tide-line').setAttribute('d',path);
  chart.querySelector('svg').setAttribute('aria-label','Predicted tide, next 24 hours: '+low.toFixed(1)+' to '+high.toFixed(1)+' feet');
  chart.hidden=false;
}
async function loadConditions() {
  const marine = 'https://marine-api.open-meteo.com/v1/marine?latitude=32.82&longitude=-117.33&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature&timeformat=unixtime';
  const weather = 'https://api.open-meteo.com/v1/forecast?latitude=32.82&longitude=-117.27&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=mph&timeformat=unixtime';
  const [mr,wr,tr] = await Promise.allSettled([json(marine),json(weather),liveTides()]);
  let available = 0;
  for (const key of ['swell','wind','tide','water']) { text(key,'—'); text(key+'Detail',''); }
  text('swellLabel','Swell');
  document.getElementById('tide-chart').hidden=true;
  if (mr.status === 'fulfilled' && recentModel(mr.value.current)) {
    const c = mr.value.current, hasSwell = finite(c.swell_wave_height);
    const h = hasSwell ? c.swell_wave_height : c.wave_height;
    const p = hasSwell ? c.swell_wave_period : c.wave_period;
    const d = hasSwell ? c.swell_wave_direction : c.wave_direction;
    text('swellLabel',hasSwell?'Swell':'Waves');
    if (finite(h) && h >= 0) {
      available++;
      text('swell',(h*3.28084).toFixed(1)+' ft');
      text('swellDetail',[finite(d)?'From '+degToCardinal(d):'',finite(p)?p.toFixed(0)+'s period':''].filter(Boolean).join(' · '));
    }
    if (finite(c.sea_surface_temperature)) {
      available++;
      text('water',Math.round(c.sea_surface_temperature*9/5+32)+'°F');
      text('waterDetail','Modeled surface temp.');
    }
  }
  if (wr.status === 'fulfilled' && recentModel(wr.value.current)) {
    const c = wr.value.current;
    if (finite(c.wind_speed_10m) && c.wind_speed_10m >= 0) {
      available++;
      text('wind',Math.round(c.wind_speed_10m)+' mph');
      const cue=windDirection(c.wind_direction_10m,c.wind_speed_10m,c.wind_gusts_10m);
      text('windDetail',[finite(c.wind_direction_10m)?'From '+degToCardinal(c.wind_direction_10m)+(cue?' · '+cue:''):'',finite(c.wind_gusts_10m)?'Gusts '+Math.round(c.wind_gusts_10m)+' mph':''].filter(Boolean).join(' · '));
    }
  }
  if (tr.status === 'fulfilled') {
    const next=nextTide(tr.value);
    if(next) {
      available++;
      text('tide',next.value.toFixed(1)+' ft');
      text('tideDetail',(next.type==='H'?'High':'Low')+' · '+(localDate(next.time)!==localDate(Date.now())?localDate(next.time)+' ':'')+localTime(next.time)+' PT');
      drawTide(tr.value);
    }
  }
  text('updated',(available===4?'Checked':available?'Checked (some data unavailable)':'Conditions unavailable · checked')+' '+localTime(Date.now())+' PT');
}
function waveTime(w) {
  return typeof w?.observedAt==='string' ? Date.parse(w.observedAt) : NaN;
}
function freshWave(w, now=Date.now()) {
  const age=now-waveTime(w);
  return finite(w?.hsFt) && w.hsFt>=0 && finite(w?.tpS) && w.tpS>0 && age>=-hour && age<=3*hour;
}
async function loadWaves() {
  const rows=[...document.querySelectorAll('.wave[data-mop]')];
  const now=Date.now();
  let shown=0, latest=0;
  for(const row of rows) { row.textContent=''; row.removeAttribute('title'); }
  try {
    const data=await snapshot('waves',d=>Object.values(d.spots||{}).some(w=>freshWave(w,now)));
    for(const row of rows) {
      const w=data.spots?.[row.dataset.mop];
      if (!freshWave(w,now)) continue;
      shown++; latest=Math.max(latest,waveTime(w));
      row.textContent=w.hsFt.toFixed(1)+' ft · '+Math.round(w.tpS)+'s'+(finite(w.direction)?' · '+degToCardinal(w.direction):'');
      row.title='CDIP modeled nearshore reading · '+localTime(waveTime(w))+' PT';
    }
  } catch {}
  text('wave-status', shown ? 'Nearshore data · '+(shown<rows.length?'some spots unavailable · ':'')+localTime(latest)+' PT' : 'Current nearshore readings unavailable');
}
if (typeof document !== 'undefined') {
  loadConditions(); loadWaves();
  setInterval(loadConditions,15*60*1000); setInterval(loadWaves,10*60*1000);
}
if(typeof module !== 'undefined') module.exports={waveTime,freshWave,tidePoints,nextTide,windDirection,degToCardinal};
