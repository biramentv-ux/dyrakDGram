import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = (name) => readFileSync(new URL('../web/app/' + name, import.meta.url), 'utf8');

class Element {
  constructor(tagName='DIV', id='') {
    this.nodeType=1;
    this.tagName=tagName;
    this.id=id;
    this.parentElement=null;
    this.children=[];
    this.attributes=new Map();
    this.value='';
  }
  append(node) {node.parentElement=this;this.children.push(node);return node;}
  getAttribute(key) {return this.attributes.has(key)?this.attributes.get(key):null;}
  setAttribute(key,value) {this.attributes.set(key,String(value));}
  addEventListener(name,fn) {this.listener=fn;}
}
class TextNode {
  constructor(value) {this.nodeType=3;this.nodeValue=value;this.parentElement=null;}
}
function makeClient(initial='bg') {
  const values=new Map([['dyrakdgram.ui.language.v1',initial]]);
  const body=new Element('BODY');
  const picker=body.append(new Element('SELECT','language-picker'));
  const label=body.append(new Element('SPAN'));
  const labelText=label.append(new TextNode('Изпрати'));
  const search=body.append(new Element('INPUT'));
  search.setAttribute('placeholder','Напиши съобщение…');
  const chats=body.append(new Element('DIV','messages'));
  const external=chats.append(new Element('SPAN'));
  const privateText=external.append(new TextNode('Изпрати'));
  const userChatHeader=body.append(new Element('H2','chat-title'));
  const chatTitle=userChatHeader.append(new TextNode('Изпрати'));
  const document={
    readyState:'complete',
    body,
    documentElement:{lang:'bg'},
    getElementById: (id)=>id==='language-picker'?picker:null,
    createTreeWalker(start) {
      const entries=[];
      function visit(n) {for(const child of n.children||[]){entries.push(child);visit(child);}}
      visit(start);let index=-1;
      return {currentNode:null,nextNode(){index++;this.currentNode=entries[index];return index<entries.length;}};
    },
  };
  const root={
    localStorage: {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},
    navigator: {language:'ru-RU'},
    document,
  };
  const context={window:root,document};
  runInNewContext(source('i18n_packs.js'),context,{filename:'i18n_packs.js'});
  runInNewContext(source('i18n.js'),context,{filename:'i18n.js'});
  return {root,values,picker,labelText,search,privateText,chatTitle,document};
}

test('BG EN RU translations work offline and persist without touching Telegram message text',()=>{
  const app=makeClient('bg');
  assert.equal(app.labelText.nodeValue,'Изпрати');
  assert.equal(app.privateText.nodeValue,'Изпрати');
  assert.equal(app.root.DyrakI18n.setLanguage('en'),true);
  assert.equal(app.labelText.nodeValue,'Send');
  assert.equal(app.search.getAttribute('placeholder'),'Write a message…');
  assert.equal(app.privateText.nodeValue,'Изпрати');
  assert.equal(app.chatTitle.nodeValue,'Изпрати');
  assert.equal(app.document.documentElement.lang,'en');
  assert.equal(app.values.get('dyrakdgram.ui.language.v1'),'en');
  assert.equal(app.root.DyrakI18n.setLanguage('ru'),true);
  assert.equal(app.labelText.nodeValue,'Отправить');
  assert.equal(app.search.getAttribute('placeholder'),'Напишите сообщение…');
  assert.equal(app.privateText.nodeValue,'Изпрати');
  assert.equal(app.root.DyrakI18n.setLanguage('bg'),true);
  assert.equal(app.labelText.nodeValue,'Изпрати');
});

test('Unsupported language is rejected and unknown content is not silently translated',()=>{
  const app=makeClient('en');
  const i18n=app.root.DyrakI18n;
  assert.equal(i18n.locale,'en');
  assert.equal(i18n.t('Плъгини'),'Plugins');
  assert.equal(i18n.t('Случаен личен текст'),'Случаен личен текст');
  assert.equal(i18n.t('Private account 123'),'Private account 123');
  assert.equal(i18n.setLanguage('xx'),false);
  assert.equal(i18n.locale,'en');
  assert.equal(app.privateText.nodeValue,'Изпрати');
});
