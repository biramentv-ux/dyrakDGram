// Local, offline QR rendering for the official TDLib login token.
// NEVER send tg://login tokens to a QR API, analytics, logs or storage.
(function (root) {
  "use strict";
  const LINK=/^tg:\/\/login\?token=[A-Za-z0-9_-]{16,768}={0,2}$/;
  function validLink(link) {
    // JS '
  }
  function clear(canvas) {
    if (!canvas) return;
    // Resizing wipes the old authorization QR pixels and their decoded token.
    canvas.width=1;
    canvas.height=1;
    canvas.hidden=true;
  }
  function render(canvas, link) {
    if (!validLink(link)) throw new Error("Invalid official Telegram QR login link");
    if (!canvas || typeof canvas.getContext!=="function" || typeof root.qrcode!=="function")
      throw new Error("Local QR encoder is unavailable");
    const code=root.qrcode(0,"M");
    code.addData(link,"Byte");
    code.make();
    const modules=code.getModuleCount();
    if (!Number.isInteger(modules) || modules<21 || modules>177)
      throw new Error("Invalid QR matrix");
    const quiet=4,cell=Math.max(2,Math.floor(320/(modules+2*quiet)));
    const side=(modules+2*quiet)*cell;
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("No local 2D canvas");
    canvas.width=canvas.height=side;
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,side,side);
    ctx.fillStyle="#000";
    for(let row=0;row<modules;row++){
      for(let col=0;col<modules;col++){
        if(code.isDark(row,col))ctx.fillRect((col+quiet)*cell,(row+quiet)*cell,cell,cell);
      }
    }
    canvas.hidden=false;
    return {modules,side};
  }
  root.DyrakQrLogin=Object.freeze({validLink,render,clear});
})(typeof window!=="undefined"?window:globalThis);
 can match before a trailing newline: reject all controls first.
    return typeof link==="string" && link.length<=1024 &&
      !/[\\x00-\\x1f\\x7f\\u2028\\u2029]/.test(link) && LINK.test(link);
  }
  function clear(canvas) {
    if (!canvas) return;
    // Resizing wipes the old authorization QR pixels and their decoded token.
    canvas.width=1;
    canvas.height=1;
    canvas.hidden=true;
  }
  function render(canvas, link) {
    if (!validLink(link)) throw new Error("Invalid official Telegram QR login link");
    if (!canvas || typeof canvas.getContext!=="function" || typeof root.qrcode!=="function")
      throw new Error("Local QR encoder is unavailable");
    const code=root.qrcode(0,"M");
    code.addData(link,"Byte");
    code.make();
    const modules=code.getModuleCount();
    if (!Number.isInteger(modules) || modules<21 || modules>177)
      throw new Error("Invalid QR matrix");
    const quiet=4,cell=Math.max(2,Math.floor(320/(modules+2*quiet)));
    const side=(modules+2*quiet)*cell;
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("No local 2D canvas");
    canvas.width=canvas.height=side;
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,side,side);
    ctx.fillStyle="#000";
    for(let row=0;row<modules;row++){
      for(let col=0;col<modules;col++){
        if(code.isDark(row,col))ctx.fillRect((col+quiet)*cell,(row+quiet)*cell,cell,cell);
      }
    }
    canvas.hidden=false;
    return {modules,side};
  }
  root.DyrakQrLogin=Object.freeze({validLink,render,clear});
})(typeof window!=="undefined"?window:globalThis);
