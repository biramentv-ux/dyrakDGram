// One-time TDLib scheduling, explicit user consent only. No network or timers.
(function (root) {
  "use strict";
  const max = 367 * 86400;
  function options(candidateMs, nowMs=Date.now()) {
    if (!Number.isFinite(candidateMs) || !Number.isFinite(nowMs)) throw new RangeError("Invalid time");
    const when=Math.floor(candidateMs/1000),now=Math.floor(nowMs/1000);
    if (!Number.isSafeInteger(when) || when<now+60 || when>now+max || when>2147483647)
      throw new RangeError("Schedule must be between 60 seconds and 367 days ahead");
    return {"@type":"messageSendOptions",scheduling_state:{"@type":"messageSchedulingStateSendAtDate",send_date:when,repeat_period:0}};
  }
  function parseLocal(value,nowMs=Date.now()){
    if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
      throw new RangeError("Select valid date and time");
    const d=new Date(value);
    const pad=n=>String(n).padStart(2,"0");
    const roundtrip=d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes());
    if(!Number.isFinite(d.getTime()) || roundtrip!==value) throw new RangeError("Invalid calendar date");
    return options(d.getTime(),nowMs);
  }
  root.DyrakSchedule=Object.freeze({options,parseLocal});
})(typeof window!=="undefined"?window:globalThis);
