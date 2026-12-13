'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const api={};for(const n of ['snapshot','detail','roster','visitHistory','execute','qr','workspace','exportPdf'])api[n]=(...args)=>ipcRenderer.invoke(`desk:${n}`,...args);
contextBridge.exposeInMainWorld('desk',api);
